"""Empirical Architecture A (Global) vs Architecture C (Hierarchical) benchmark on identical splits."""
import argparse
import json
from pathlib import Path
import sys
import time
import tracemalloc
from typing import Any, Dict, List

import numpy as np
from PIL import Image
from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support
import torch

try:
    from .architectures import HierarchicalModelRouter
    from .calibration_ood import compute_ece_and_brier, softmax_np
    from .data_loader import load_split_records
    from .env_inspector import load_ml_config, resolve_ml_paths
    from .run_training import _filter_splits_by_min_count
    from .trainer import train_and_evaluate_classifier
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from ml_platform.architectures import HierarchicalModelRouter
    from ml_platform.calibration_ood import compute_ece_and_brier, softmax_np
    from ml_platform.data_loader import load_split_records
    from ml_platform.env_inspector import load_ml_config, resolve_ml_paths
    from ml_platform.run_training import _filter_splits_by_min_count
    from ml_platform.trainer import train_and_evaluate_classifier


def _global_label_fn(row: Dict[str, Any], class_to_idx: Dict[str, int]) -> int:
    return class_to_idx[f"{row['crop']}__{row['condition']}"]


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total = sum(p.stat().st_size for p in path.rglob("*.pt") if p.is_file())
    return round(total / (1024 * 1024), 3)


def run_architecture_benchmark(
    ml_config_path: Path,
    backbone_name: str = "mobilenet_v3_small",
    num_workers: int = 4,
    max_eval_samples: int = 1000,
) -> Dict[str, Any]:
    cfg = load_ml_config(ml_config_path)
    cfg.setdefault("training", {})["num_workers"] = max(0, int(num_workers))
    paths = resolve_ml_paths(cfg, ml_config_path)
    models_root = paths["models_root"]

    split_records = load_split_records(paths["splits_dir"], repo_root=paths["repo_root"])
    min_per_cls = int(cfg.get("models", {}).get("min_samples_per_class_to_train", 10))

    # Build global labels and filter classes meeting minimum threshold
    tagged = {}
    for sp, rows in split_records.items():
        tagged[sp] = [
            {**r, "_global_cls": f"{r['crop']}__{r['condition']}"}
            for r in rows
            if r.get("crop") and r.get("condition") and r["crop"].lower() != "unknown"
        ]
    filtered_global, global_classes = _filter_splits_by_min_count(tagged, "_global_cls", min_per_cls)

    arch_a_dir = models_root / "experiments" / "arch_a_global"
    arch_a_summary = train_and_evaluate_classifier(
        experiment_name="arch_a_global_benchmark",
        model_version="arch-a-global-v1",
        split_records=filtered_global,
        class_names=global_classes,
        label_fn=_global_label_fn,
        output_dir=arch_a_dir,
        backbone_name=backbone_name,
        dataset_version=str(cfg.get("project", {}).get("version", "1.0.0")),
        config=cfg,
        supported_crops=sorted({c.split("__", 1)[0] for c in global_classes}),
        resume_from=arch_a_dir / "checkpoint_latest.pt",
    )

    # Evaluate Architecture C (HierarchicalModelRouter) on identical held-out test rows for covered multi-class crops
    router = HierarchicalModelRouter(
        models_root=models_root,
        quality_cfg=cfg.get("quality_gate", {}),
        crop_aliases=cfg.get("models", {}).get("crop_aliases", {}),
    )
    active_slugs = set(router.list_available_crop_models().get("crop_specific_models", []))
    covered_test_rows = [
        r for r in filtered_global.get("test", [])
        if r.get("crop") and (
            not active_slugs
            or (
                str(r.get("crop")).strip().lower().replace(" / ", "_").replace(" ", "_") in active_slugs
                or any(
                    cfg.get("models", {}).get("crop_aliases", {}).get(k) == r.get("crop") and k in active_slugs
                    for k in cfg.get("models", {}).get("crop_aliases", {})
                )
            )
        )
    ]
    if not covered_test_rows:
        covered_test_rows = list(filtered_global.get("test", []))

    # Stratified per-class sample so every disease class is fairly represented up to max_eval_samples
    by_cls: Dict[str, List[Dict[str, Any]]] = {}
    for r in covered_test_rows:
        by_cls.setdefault(f"{r['crop']}__{r['condition']}", []).append(r)
    test_rows: List[Dict[str, Any]] = []
    if max_eval_samples and len(covered_test_rows) > max_eval_samples:
        per_cls_cap = max(5, max_eval_samples // max(1, len(by_cls)))
        for cls_rows in sorted(by_cls.values(), key=lambda rows: rows[0]["condition"]):
            test_rows.extend(cls_rows[:per_cls_cap])
        test_rows = test_rows[:max_eval_samples]
    else:
        test_rows = covered_test_rows

    class_to_idx = {c: i for i, c in enumerate(global_classes)}
    y_true: List[int] = []
    y_pred: List[int] = []
    y_pred_a: List[int] = []
    confs: List[float] = []
    latencies: List[float] = []
    latencies_a: List[float] = []
    ood_rejected_on_id = 0

    tracemalloc.start()
    for row in test_rows:
        fp = Path(row.get("resolved_path") or row["file_path"])
        if not fp.exists():
            continue
        with Image.open(fp) as im:
            rgb = im.convert("RGB")
        pred = router.predict(rgb, skip_quality=True)
        if pred.get("latency_ms") is not None:
            latencies.append(float(pred["latency_ms"]))
        if pred.get("ood_rejected") or pred.get("prediction_status") == "Unsupported crop":
            ood_rejected_on_id += 1
        true_lbl = f"{row['crop']}__{row['condition']}"
        pred_lbl = f"{pred.get('crop')}__{pred.get('predicted_condition')}"
        y_true.append(class_to_idx[true_lbl])
        y_pred.append(class_to_idx.get(pred_lbl, -1))
        confs.append(float(pred.get("confidence") or 0.0))
    _, peak_c_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    arch_a_router = HierarchicalModelRouter(models_root=models_root)
    tracemalloc.start()
    for row in test_rows:
        fp = Path(row.get("resolved_path") or row["file_path"])
        if not fp.exists():
            continue
        with Image.open(fp) as im:
            rgb = im.convert("RGB")
        t0_a = time.perf_counter()
        pred_a = arch_a_router._predict_bundle("arch_a_global", arch_a_dir, rgb, is_crop_stage=False)
        latencies_a.append((time.perf_counter() - t0_a) * 1000.0)
        y_pred_a.append(class_to_idx.get(pred_a.get("label"), -1))
    _, peak_a_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    y_true_arr = np.asarray(y_true, dtype=int)
    y_pred_arr = np.asarray(y_pred, dtype=int)
    y_pred_a_arr = np.asarray(y_pred_a, dtype=int)
    present_labels = sorted(set(y_true_arr.tolist()))
    valid_mask = y_pred_arr >= 0
    acc_c = float(np.mean(y_true_arr == y_pred_arr)) if len(y_true_arr) else 0.0
    mf1_c = (
        float(
            f1_score(
                y_true_arr,
                np.where(valid_mask, y_pred_arr, -1),
                labels=present_labels,
                average="macro",
                zero_division=0,
            )
        )
        if present_labels
        else 0.0
    )
    _, r_cls, _, sup_cls = precision_recall_fscore_support(
        y_true_arr, np.where(valid_mask, y_pred_arr, -1), labels=present_labels, zero_division=0
    )
    fnr_vals = [1.0 - float(r_cls[i]) for i in range(len(present_labels)) if sup_cls[i] > 0]
    mfnr_c = float(np.mean(fnr_vals)) if fnr_vals else 0.0

    valid_a_mask = y_pred_a_arr >= 0
    acc_a_sub = float(np.mean(y_true_arr == y_pred_a_arr)) if len(y_true_arr) else 0.0
    mf1_a_sub = (
        float(
            f1_score(
                y_true_arr,
                np.where(valid_a_mask, y_pred_a_arr, -1),
                labels=present_labels,
                average="macro",
                zero_division=0,
            )
        )
        if present_labels
        else 0.0
    )

    # OOD rejection probe using synthetic blue-sky non-plant images
    ood_rej = 0
    ood_rej_a = 0
    ood_total = 10
    rng = np.random.default_rng(99)
    for _ in range(ood_total):
        arr = rng.integers(0, 40, size=(224, 224, 3), dtype=np.uint8)
        arr[..., 2] = np.clip(arr[..., 2] + 190, 0, 255)
        img_ood = Image.fromarray(arr, mode="RGB")
        pred_ood = router.predict(img_ood, skip_quality=True)
        if pred_ood.get("ood_rejected") or pred_ood.get("prediction_status") in {"Unsupported crop", "Unknown condition"}:
            ood_rej += 1
        pred_ood_a = router._predict_bundle("arch_a_global", arch_a_dir, img_ood, is_crop_stage=False)
        if pred_ood_a.get("ood_rejected") or pred_ood_a.get("status_label") in {"Unsupported crop", "Unknown condition"}:
            ood_rej_a += 1

    # Total footprint of Arch C (crop_classifier + all disease_classifiers)
    c_footprint_mb = round(
        _dir_size_mb(models_root / "crop_classifier") + _dir_size_mb(models_root / "disease_classifiers"),
        3,
    )
    a_tm = arch_a_summary.get("test_metrics") or arch_a_summary["validation_metrics"]

    report = {
        "benchmark_samples_evaluated": len(y_true),
        "global_classes_count": len(global_classes),
        "architecture_a_global": {
            "backbone": backbone_name,
            "accuracy_full_test": a_tm.get("accuracy"),
            "macro_f1_full_test": a_tm.get("macro_f1"),
            "accuracy_on_eval_subset": round(acc_a_sub, 4),
            "macro_f1_on_eval_subset": round(mf1_a_sub, 4),
            "synthetic_ood_rejection_accuracy": round(ood_rej_a / ood_total, 4),
            "macro_false_negative_rate": a_tm.get("macro_false_negative_rate"),
            "ece": a_tm.get("ece"),
            "brier_score": a_tm.get("brier_score"),
            "disk_footprint_mb": arch_a_summary["model_stats"]["estimated_fp32_size_mb"],
            "ram_peak_mb": round(peak_a_bytes / (1024 * 1024), 2),
            "batch_latency_ms_per_image": arch_a_summary.get("inference_latency_ms_per_image"),
            "single_image_mean_latency_ms": round(float(np.mean(latencies_a)), 2) if latencies_a else None,
        },
        "architecture_c_hierarchical": {
            "crop_models_active": router.list_available_crop_models()["crop_specific_models"],
            "accuracy_on_eval_subset": round(acc_c, 4),
            "macro_f1_on_eval_subset": round(mf1_c, 4),
            "macro_false_negative_rate": round(mfnr_c, 4),
            "id_ood_false_rejection_rate": round(ood_rejected_on_id / max(1, len(y_true)), 4),
            "synthetic_ood_rejection_accuracy": round(ood_rej / ood_total, 4),
            "disk_footprint_mb": c_footprint_mb,
            "ram_peak_mb": round(peak_c_bytes / (1024 * 1024), 2),
            "single_image_mean_latency_ms": round(float(np.mean(latencies)), 2) if latencies else None,
        },
    }
    out_path = paths["reports_dir"] / "architecture_benchmark_report.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark Architecture A vs Architecture C.")
    parser.add_argument("--ml-config", type=Path, default=Path(__file__).resolve().parent / "config.d_drive.yaml")
    parser.add_argument("--backbone", default="mobilenet_v3_small")
    parser.add_argument("--num-workers", type=int, default=4)
    parser.add_argument("--max-eval-samples", type=int, default=1500)
    args = parser.parse_args()
    out = run_architecture_benchmark(args.ml_config.resolve(), args.backbone, args.num_workers, args.max_eval_samples)
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
