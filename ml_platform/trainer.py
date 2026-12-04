"""Hardware-aware two-phase PyTorch training orchestrator with pre-flight validation & checkpoint resume."""
from contextlib import nullcontext
from datetime import datetime, timezone
import json
from pathlib import Path
import random
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image
from sklearn.metrics import f1_score
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

try:
    from .backbones import build_backbone_classifier
    from .calibration_ood import OODCalibrator
    from .data_loader import (
        AgriMateImageDataset,
        build_transforms,
        compute_class_imbalance_report,
        make_balanced_sampler,
        verify_split_isolation,
    )
    from .env_inspector import detect_hardware_resources
    from .evaluator import evaluate_multiclass_predictions, evaluate_multilabel_predictions
except ImportError:  # pragma: no cover
    from backbones import build_backbone_classifier
    from calibration_ood import OODCalibrator
    from data_loader import (
        AgriMateImageDataset,
        build_transforms,
        compute_class_imbalance_report,
        make_balanced_sampler,
        verify_split_isolation,
    )
    from env_inspector import detect_hardware_resources
    from evaluator import evaluate_multiclass_predictions, evaluate_multilabel_predictions


class TrainingInputError(ValueError):
    """Raised when pre-training dataset integrity, class mapping, or split checks fail."""


def set_reproducible_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def resolve_device_and_batch_size(training_cfg: Dict[str, Any]) -> Tuple[torch.device, int, bool]:
    """Select CPU/CUDA device, hardware-safe batch size, and mixed precision setting."""
    hw = detect_hardware_resources()
    req_dev = str(training_cfg.get("device", "auto")).lower()
    use_cuda = (req_dev == "cuda" or (req_dev == "auto" and hw["cuda_available"])) and torch.cuda.is_available()
    device = torch.device("cuda" if use_cuda else "cpu")

    bs_cfg = training_cfg.get("batch_size", "auto")
    if isinstance(bs_cfg, int) and bs_cfg > 0:
        batch_size = bs_cfg
    elif use_cuda:
        vram = hw["gpus"][0]["vram_gb"] if hw["gpus"] else 4.0
        batch_size = 32 if vram >= 8.0 else 16 if vram >= 4.0 else 8
    else:
        batch_size = int(training_cfg.get("cpu_max_batch_size", 16))

    use_amp = bool(training_cfg.get("mixed_precision", True)) and use_cuda
    return device, max(1, batch_size), use_amp


def validate_training_inputs(
    split_records: Dict[str, List[Dict[str, Any]]],
    class_names: List[str],
    label_fn,
    min_samples_per_class: int = 2,
    verify_images: bool = True,
) -> Dict[str, Any]:
    """Enforce pre-training checks for empty splits, missing/corrupt images, labels, class coverage & leakage."""
    if not class_names or len(class_names) < 2:
        raise TrainingInputError("At least 2 target classes are required for classification training.")

    verify_split_isolation(split_records)
    train_rows = split_records.get("train", [])
    val_rows = split_records.get("validation", [])
    if len(train_rows) < 2 or len(val_rows) < 1:
        raise TrainingInputError(
            f"Empty or insufficient splits: train={len(train_rows)}, validation={len(val_rows)}."
        )

    class_to_idx = {name: i for i, name in enumerate(class_names)}
    train_counts: Dict[str, int] = {name: 0 for name in class_names}

    for sp_name in ("train", "validation", "test", "external_test"):
        for row in split_records.get(sp_name, []):
            fp = Path(row.get("resolved_path") or row.get("file_path") or "")
            if not fp.exists() or not fp.is_file():
                raise TrainingInputError(f"Missing image file in split '{sp_name}': {fp}")
            if verify_images:
                try:
                    with Image.open(fp) as im:
                        im.verify()
                except Exception as exc:
                    raise TrainingInputError(f"Corrupt image in split '{sp_name}': {fp} ({exc})") from exc

            try:
                y = int(label_fn(row, class_to_idx))
            except Exception as exc:
                raise TrainingInputError(
                    f"Label mapping failure in split '{sp_name}' for row '{row.get('image_id', fp)}': {exc}"
                ) from exc
            if not (0 <= y < len(class_names)):
                raise TrainingInputError(f"Mapped label index {y} out of bounds for {len(class_names)} classes.")
            if sp_name == "train":
                train_counts[class_names[y]] += 1

    missing_or_starved = [c for c, cnt in train_counts.items() if cnt < min_samples_per_class]
    if missing_or_starved:
        raise TrainingInputError(
            f"Classes below min_samples_per_class ({min_samples_per_class}) in train split: {missing_or_starved}"
        )

    return {"valid": True, "train_class_counts": train_counts}


@torch.no_grad()
def extract_predictions(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, List[str], List[str], float]:
    """Run deterministic inference across loader; also return mean inference ms per image."""
    model.eval()
    all_logits: List[np.ndarray] = []
    all_feats: List[np.ndarray] = []
    all_labels: List[np.ndarray] = []
    domains: List[str] = []
    paths: List[str] = []
    total_infer_s = 0.0
    total_samples = 0

    for x, y, meta in loader:
        x = x.to(device)
        t0 = time.perf_counter()
        logits, feats = model.forward_with_features(x)
        total_infer_s += time.perf_counter() - t0
        total_samples += len(x)

        all_logits.append(logits.detach().cpu().numpy())
        all_feats.append(feats.detach().cpu().numpy())
        all_labels.append(y.detach().cpu().numpy())

        srcs = meta.get("source_type", [""] * len(x))
        geos = meta.get("geographic_origin", [""] * len(x))
        fps = meta.get("file_path", [""] * len(x))
        for s, g, p in zip(srcs, geos, fps):
            if str(s) in {"field_collection", "expert_verified"} or "india" in str(g).lower():
                domains.append("indian_field")
            elif "doc" in str(s).lower():
                domains.append("field_like_public")
            else:
                domains.append("controlled_public")
            paths.append(str(p))

    if not all_logits:
        return np.empty((0, 0)), np.empty((0, 0)), np.empty((0,)), [], [], 0.0
    ms_per_img = round((total_infer_s / max(1, total_samples)) * 1000.0, 3)
    return (
        np.concatenate(all_logits, axis=0),
        np.concatenate(all_feats, axis=0),
        np.concatenate(all_labels, axis=0),
        domains,
        paths,
        ms_per_img,
    )


def _run_epoch(
    model: nn.Module,
    loader: DataLoader,
    optimizer: torch.optim.Optimizer,
    criterion: nn.Module,
    device: torch.device,
    use_amp: bool,
    scaler: Optional[torch.amp.GradScaler],
    grad_accum_steps: int = 1,
) -> float:
    model.train()
    total_loss = 0.0
    total_items = 0
    optimizer.zero_grad(set_to_none=True)

    amp_ctx = torch.amp.autocast("cuda") if use_amp else nullcontext()
    for step, (x, y, _meta) in enumerate(loader, start=1):
        x = x.to(device)
        y = y.to(device)
        with amp_ctx:
            logits = model(x)
            loss = criterion(logits, y) / max(1, grad_accum_steps)

        if scaler is not None and use_amp:
            scaler.scale(loss).backward()
            if step % max(1, grad_accum_steps) == 0 or step == len(loader):
                scaler.unscale_(optimizer)
                nn.utils.clip_grad_norm_(model.parameters(), 2.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad(set_to_none=True)
        else:
            loss.backward()
            if step % max(1, grad_accum_steps) == 0 or step == len(loader):
                nn.utils.clip_grad_norm_(model.parameters(), 2.0)
                optimizer.step()
                optimizer.zero_grad(set_to_none=True)

        total_loss += float(loss.item()) * max(1, grad_accum_steps) * len(x)
        total_items += len(x)
    return total_loss / max(1, total_items)


def _save_resume_checkpoint(
    ckpt_path: Path,
    model: nn.Module,
    optimizer: torch.optim.Optimizer,
    epoch_counter: int,
    phase: str,
    best_score: float,
    best_state: Optional[Dict[str, torch.Tensor]],
    no_improve: int,
    history: List[Dict[str, Any]],
    backbone_name: str,
    class_names: List[str],
) -> None:
    tmp = ckpt_path.with_suffix(".pt.tmp")
    torch.save(
        {
            "epoch_counter": epoch_counter,
            "phase": phase,
            "backbone_name": backbone_name,
            "class_names": class_names,
            "model_state": model.state_dict(),
            "optimizer_state": optimizer.state_dict(),
            "best_score": best_score,
            "best_state": best_state,
            "no_improve": no_improve,
            "history": history,
        },
        tmp,
    )
    tmp.replace(ckpt_path)


def train_and_evaluate_classifier(
    experiment_name: str,
    model_version: str,
    split_records: Dict[str, List[Dict[str, Any]]],
    class_names: List[str],
    label_fn,
    output_dir: Path,
    backbone_name: str = "efficientnet_b0",
    dataset_version: str = "1.0.0",
    config: Optional[Dict[str, Any]] = None,
    supported_crops: Optional[List[str]] = None,
    is_crop_stage: bool = False,
    resume_from: Optional[Path] = None,
) -> Dict[str, Any]:
    """Train 2-phase classifier on grouped splits with pre-flight validation & checkpoint resume."""
    cfg = config or {}
    t_cfg = cfg.get("training", {})
    p_cfg = cfg.get("preprocessing", {})
    cal_cfg = cfg.get("calibration_ood", {})
    min_per_cls = int(cfg.get("models", {}).get("min_samples_per_class_to_train", 2))

    validate_training_inputs(
        split_records, class_names, label_fn, min_samples_per_class=min(min_per_cls, len(split_records.get("train", [])) // max(1, len(class_names)))
    )

    train_rows = split_records.get("train", [])
    val_rows = split_records.get("validation", [])
    test_rows = split_records.get("test", [])
    ext_rows = split_records.get("external_test", [])

    seed = int(cfg.get("project", {}).get("seed", 42))
    set_reproducible_seed(seed)
    device, batch_size, use_amp = resolve_device_and_batch_size(t_cfg)

    class_to_idx = {name: i for i, name in enumerate(class_names)}
    idx_to_class = {i: name for name, i in class_to_idx.items()}

    train_tfms, train_tfms_meta = build_transforms(p_cfg, is_train=True)
    eval_tfms, eval_tfms_meta = build_transforms(p_cfg, is_train=False)

    train_ds = AgriMateImageDataset(train_rows, class_to_idx, label_fn, transform=train_tfms)
    val_ds = AgriMateImageDataset(val_rows, class_to_idx, label_fn, transform=eval_tfms)
    test_ds = AgriMateImageDataset(test_rows, class_to_idx, label_fn, transform=eval_tfms) if test_rows else None
    ext_ds = AgriMateImageDataset(ext_rows, class_to_idx, label_fn, transform=eval_tfms) if ext_rows else None

    imbalance = compute_class_imbalance_report(train_ds.targets, idx_to_class)
    use_sampler = bool(t_cfg.get("use_weighted_sampler", True)) and len(train_ds) > 0
    sampler = make_balanced_sampler(train_ds.targets) if use_sampler else None
    eff_bs = min(batch_size, max(1, len(train_ds)))
    req_workers = max(0, int(t_cfg.get("num_workers", 0)))
    pin_mem = device.type == "cuda"

    def _make_loader(ds: AgriMateImageDataset, bs: int, loader_sampler=None, shuffle: bool = False, persistent: bool = True) -> DataLoader:
        eff_workers = req_workers if (req_workers > 0 and len(ds) >= 32) else 0
        kw: Dict[str, Any] = {
            "batch_size": bs,
            "sampler": loader_sampler,
            "shuffle": shuffle if loader_sampler is None else False,
            "num_workers": eff_workers,
            "pin_memory": pin_mem,
        }
        if eff_workers > 0 and persistent:
            kw["persistent_workers"] = True
        return DataLoader(ds, **kw)

    train_loader = _make_loader(train_ds, eff_bs, loader_sampler=sampler, shuffle=(sampler is None), persistent=True)
    val_loader = _make_loader(val_ds, min(eff_bs, len(val_ds)), shuffle=False, persistent=True)

    pretrained = bool(t_cfg.get("pretrained_default", True))
    offline_mode = bool(t_cfg.get("offline_mode", False))
    model = build_backbone_classifier(
        backbone_name,
        num_classes=len(class_names),
        pretrained=pretrained,
        offline_mode=offline_mode,
    ).to(device)
    criterion = nn.CrossEntropyLoss(label_smoothing=0.05)

    head_epochs = int(t_cfg.get("head_epochs", 2))
    fine_epochs = int(t_cfg.get("finetune_epochs", 6))
    head_lr = float(t_cfg.get("head_lr", 1e-3))
    fine_lr = float(t_cfg.get("finetune_lr", 2e-4))
    wd = float(t_cfg.get("weight_decay", 1e-4))
    patience = int(t_cfg.get("early_stopping_patience", 4))
    grad_accum = int(t_cfg.get("grad_accum_steps", 1))
    save_ckpts = bool(t_cfg.get("checkpoint_every_epoch", True))
    scaler = torch.amp.GradScaler("cuda") if use_amp else None

    output_dir.mkdir(parents=True, exist_ok=True)
    best_weights_path = output_dir / "model.pt"
    latest_ckpt_path = output_dir / "checkpoint_latest.pt"

    epoch_counter = 0
    best_score = -1.0
    best_state = None
    no_improve = 0
    history: List[Dict[str, Any]] = []
    resumed_from_checkpoint = False
    resume_opt_state = None

    if resume_from and Path(resume_from).exists():
        ckpt = torch.load(resume_from, map_location=device, weights_only=True)
        if ckpt.get("backbone_name") == backbone_name and ckpt.get("class_names") == class_names:
            model.load_state_dict(ckpt["model_state"])
            epoch_counter = int(ckpt.get("epoch_counter", 0))
            best_score = float(ckpt.get("best_score", -1.0))
            best_state = ckpt.get("best_state")
            no_improve = int(ckpt.get("no_improve", 0))
            history = list(ckpt.get("history", []))
            resume_opt_state = ckpt.get("optimizer_state")
            resumed_from_checkpoint = True

    t_start = time.perf_counter()

    def evaluate_val_loss_f1() -> Tuple[float, float]:
        logits_v, _, y_v, _, _, _ = extract_predictions(model, val_loader, device)
        with torch.no_grad():
            loss_v = float(criterion(torch.tensor(logits_v, dtype=torch.float32), torch.tensor(y_v, dtype=torch.long)).item())
        f1_v = float(f1_score(y_v, np.argmax(logits_v, axis=1), average="macro", zero_division=0))
        return loss_v, f1_v

    # Phase 1: Head warmup with frozen backbone
    model.freeze_backbone()
    opt_head = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=head_lr, weight_decay=wd)
    while epoch_counter < head_epochs:
        epoch_counter += 1
        tr_loss = _run_epoch(model, train_loader, opt_head, criterion, device, use_amp, scaler, grad_accum)
        va_loss, va_f1 = evaluate_val_loss_f1()
        history.append({"epoch": epoch_counter, "phase": "head", "train_loss": round(tr_loss, 4), "val_loss": round(va_loss, 4), "val_macro_f1": round(va_f1, 4)})
        print(f"[{experiment_name}] epoch {epoch_counter}/{head_epochs + fine_epochs} (head) train_loss={tr_loss:.4f} val_loss={va_loss:.4f} val_macro_f1={va_f1:.4f}", flush=True)
        if va_f1 >= best_score:
            best_score = va_f1
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        if save_ckpts:
            _save_resume_checkpoint(latest_ckpt_path, model, opt_head, epoch_counter, "head", best_score, best_state, no_improve, history, backbone_name, class_names)

    # Phase 2: Selective tail unfreeze + cosine LR + early stopping
    model.unfreeze_tail(tail_fraction=0.35)
    opt_fine = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=fine_lr, weight_decay=wd)
    if resumed_from_checkpoint and resume_opt_state and epoch_counter >= head_epochs:
        try:
            opt_fine.load_state_dict(resume_opt_state)
        except Exception:
            pass
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt_fine, T_max=max(1, fine_epochs))
    total_target_epochs = head_epochs + fine_epochs
    while epoch_counter < total_target_epochs:
        epoch_counter += 1
        tr_loss = _run_epoch(model, train_loader, opt_fine, criterion, device, use_amp, scaler, grad_accum)
        sched.step()
        va_loss, va_f1 = evaluate_val_loss_f1()
        history.append({"epoch": epoch_counter, "phase": "finetune", "train_loss": round(tr_loss, 4), "val_loss": round(va_loss, 4), "val_macro_f1": round(va_f1, 4)})
        print(f"[{experiment_name}] epoch {epoch_counter}/{total_target_epochs} (finetune) train_loss={tr_loss:.4f} val_loss={va_loss:.4f} val_macro_f1={va_f1:.4f}", flush=True)
        if va_f1 > best_score:
            best_score = va_f1
            best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            no_improve = 0
        else:
            no_improve += 1
            if no_improve >= patience:
                if save_ckpts:
                    _save_resume_checkpoint(latest_ckpt_path, model, opt_fine, epoch_counter, "finetune_early_stopped", best_score, best_state, no_improve, history, backbone_name, class_names)
                break
        if save_ckpts:
            _save_resume_checkpoint(latest_ckpt_path, model, opt_fine, epoch_counter, "finetune", best_score, best_state, no_improve, history, backbone_name, class_names)

    if best_state is not None:
        model.load_state_dict(best_state)
    torch.save(
        {
            "state_dict": model.state_dict(),
            "backbone_name": backbone_name,
            "initialization_mode": model.initialization_mode,
            "class_names": class_names,
            "image_size": int(p_cfg.get("image_size", 224)),
        },
        best_weights_path,
    )
    train_seconds = round(time.perf_counter() - t_start, 3)

    # Calibrate ONLY on held-out validation logits
    val_logits, val_feats, val_y, val_domains, val_paths, val_lat_ms = extract_predictions(model, val_loader, device)
    calibrator, cal_metrics = OODCalibrator.fit(val_logits, val_feats, val_y, idx_to_class, cfg=cal_cfg)
    calibrator.save(output_dir / "calibrator_ood.json")

    eval_dir = output_dir / "evaluation"
    val_report = evaluate_multiclass_predictions(
        val_logits, val_feats, val_y, idx_to_class, eval_dir, split_label="validation",
        calibrator=calibrator, domain_tags=val_domains, sample_paths=val_paths, history=history,
    )

    # Shut down persistent training/validation workers cleanly before opening test/external loaders (prevents WinError 1455)
    del train_loader, val_loader

    test_report: Optional[Dict[str, Any]] = None
    test_lat_ms: Optional[float] = None
    if test_ds is not None and len(test_ds) > 0:
        test_loader = _make_loader(test_ds, min(eff_bs, len(test_ds)), shuffle=False, persistent=False)
        tl, tf, ty, tdom, tp, test_lat_ms = extract_predictions(model, test_loader, device)
        test_report = evaluate_multiclass_predictions(
            tl, tf, ty, idx_to_class, eval_dir, split_label="test",
            calibrator=calibrator, domain_tags=tdom, sample_paths=tp, history=history,
        )
        del test_loader

    ext_report: Optional[Dict[str, Any]] = None
    if ext_ds is not None and len(ext_ds) > 0:
        ext_loader = _make_loader(ext_ds, min(eff_bs, len(ext_ds)), shuffle=False, persistent=False)
        el, ef, ey, edom, ep, _ = extract_predictions(model, ext_loader, device)
        ext_report = evaluate_multiclass_predictions(
            el, ef, ey, idx_to_class, eval_dir, split_label="external_indian_field",
            calibrator=calibrator, domain_tags=edom, sample_paths=ep, history=history,
        )
        del ext_loader

    with open(output_dir / "class_names.json", "w", encoding="utf-8") as f:
        json.dump({str(i): name for i, name in idx_to_class.items()}, f, indent=2)
    with open(output_dir / "preprocessing.json", "w", encoding="utf-8") as f:
        json.dump({"train": train_tfms_meta, "eval": eval_tfms_meta}, f, indent=2)
    with open(output_dir / "training_config.json", "w", encoding="utf-8") as f:
        json.dump({"seed": seed, "backbone": backbone_name, "pretrained_requested": pretrained, "offline_mode": offline_mode, "training": t_cfg}, f, indent=2)

    limitations = [
        f"Evaluated on {len(val_rows)} validation / {len(test_rows)} test / {len(ext_rows)} external field samples.",
    ]
    if len(ext_rows) == 0:
        limitations.append("No independent Indian field samples in external_test.csv.")
    if not cal_metrics.get("ood_validated"):
        limitations.append("OOD thresholds have not been evaluated on a separate OOD / non-target challenge split.")

    model_stats = model.model_stats(best_weights_path)
    summary = {
        "experiment_name": experiment_name,
        "model_version": model_version,
        "backbone_name": backbone_name,
        "initialization_mode": model.initialization_mode,
        "resumed_from_checkpoint": resumed_from_checkpoint,
        "dataset_version": dataset_version,
        "is_crop_stage": is_crop_stage,
        "supported_crops": supported_crops or class_names,
        "supported_classes": class_names,
        "device_used": str(device),
        "training_seconds": train_seconds,
        "inference_latency_ms_per_image": test_lat_ms if test_lat_ms is not None else val_lat_ms,
        "class_imbalance": imbalance,
        "calibration_metrics": cal_metrics,
        "model_stats": model_stats,
        "evaluation_report_path": str((eval_dir / "test_evaluation.json") if test_report else (eval_dir / "validation_evaluation.json")),
        "validation_metrics": {k: val_report[k] for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1", "macro_false_negative_rate", "ece", "brier_score")},
        "test_metrics": {k: test_report[k] for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1", "macro_false_negative_rate", "ece", "brier_score", "weak_classes", "domain_breakdown", "class_support_counts")} if test_report else None,
        "external_field_metrics": {k: ext_report[k] for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1", "macro_false_negative_rate", "ece", "brier_score", "weak_classes", "domain_breakdown")} if ext_report else None,
        "known_limitations": limitations,
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "artifact_dir": str(output_dir),
        "weights_path": str(best_weights_path),
        "latest_checkpoint_path": str(latest_ckpt_path) if save_ckpts else None,
    }
    with open(output_dir / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    return summary


def train_multilabel_classifier(
    experiment_name: str,
    train_records: List[Dict[str, Any]],
    val_records: List[Dict[str, Any]],
    class_names: List[str],
    label_fn,
    output_dir: Path,
    backbone_name: str = "tiny_cnn",
    epochs: int = 3,
    img_size: int = 128,
) -> Dict[str, Any]:
    """Experimental multi-label BCEWithLogits trainer when images carry verified co-occurring labels."""
    class_to_idx = {name: i for i, name in enumerate(class_names)}
    train_tfms, _ = build_transforms({"image_size": img_size}, is_train=True)
    eval_tfms, _ = build_transforms({"image_size": img_size}, is_train=False)

    tr_ds = AgriMateImageDataset(train_records, class_to_idx, label_fn, transform=train_tfms, multilabel=True)
    va_ds = AgriMateImageDataset(val_records, class_to_idx, label_fn, transform=eval_tfms, multilabel=True)

    tr_loader = DataLoader(tr_ds, batch_size=min(8, max(1, len(tr_ds))), shuffle=True, num_workers=0)
    va_loader = DataLoader(va_ds, batch_size=min(8, max(1, len(va_ds))), shuffle=False, num_workers=0)

    model = build_backbone_classifier(backbone_name, num_classes=len(class_names), pretrained=False)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3)
    loss_fn = nn.BCEWithLogitsLoss()

    for _ in range(max(1, epochs)):
        model.train()
        for x, y, _ in tr_loader:
            opt.zero_grad()
            loss = loss_fn(model(x), y)
            loss.backward()
            opt.step()

    model.eval()
    logits_list, targets_list = [], []
    with torch.no_grad():
        for x, y, _ in va_loader:
            logits_list.append(model(x).numpy())
            targets_list.append(y.numpy())

    logits_np = np.concatenate(logits_list, axis=0)
    targets_np = np.concatenate(targets_list, axis=0)
    metrics = evaluate_multilabel_predictions(logits_np, targets_np, class_names)
    output_dir.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "backbone_name": backbone_name, "class_names": class_names, "multilabel": True, "image_size": img_size}, output_dir / "multilabel_model.pt")
    return {"experiment_name": experiment_name, "multilabel_evaluation": metrics, "weights_path": str(output_dir / "multilabel_model.pt")}
