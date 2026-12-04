"""Three-architecture comparison (Global vs Independent vs Hierarchical) and unified ModelRouter."""
from pathlib import Path
import threading
import time
import tracemalloc
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image
import torch

try:
    from .backbones import build_backbone_classifier
    from .calibration_ood import OODCalibrator
    from .data_loader import build_transforms
    from .env_inspector import canonical_crop_name, canonical_crop_slug
    from .quality_gate import assess_field_image_quality
    from .trainer import train_and_evaluate_classifier
except ImportError:  # pragma: no cover
    from backbones import build_backbone_classifier
    from calibration_ood import OODCalibrator
    from data_loader import build_transforms
    from env_inspector import canonical_crop_name, canonical_crop_slug
    from quality_gate import assess_field_image_quality
    from trainer import train_and_evaluate_classifier


def _load_bundle_model(bundle_dir: Path, device: torch.device) -> Tuple[torch.nn.Module, Dict[int, str], OODCalibrator, int]:
    ckpt = torch.load(bundle_dir / "model.pt", map_location=device, weights_only=True)
    if not isinstance(ckpt, dict) or "class_names" not in ckpt or "state_dict" not in ckpt or "backbone_name" not in ckpt:
        raise ValueError(f"Malformed checkpoint dictionary in {bundle_dir / 'model.pt'}")
    class_names = ckpt["class_names"]
    if not isinstance(class_names, list) or len(class_names) < 2:
        raise ValueError(f"Invalid class_names in {bundle_dir / 'model.pt'}")
    backbone_name = ckpt["backbone_name"]
    img_size = int(ckpt.get("image_size", 224))
    model = build_backbone_classifier(backbone_name, num_classes=len(class_names), pretrained=False, offline_mode=True)
    model.load_state_dict(ckpt["state_dict"])
    model.to(device).eval()
    idx_to_class = {i: name for i, name in enumerate(class_names)}
    cal = OODCalibrator.load(bundle_dir / "calibrator_ood.json")
    return model, idx_to_class, cal, img_size


class HierarchicalModelRouter:
    """Architecture C: QualityGate -> CropID + OOD -> SupportedCrop -> CropSpecificClassifier + Calibration."""

    def __init__(
        self,
        models_root: Path,
        quality_cfg: Optional[Dict[str, Any]] = None,
        crop_aliases: Optional[Dict[str, str]] = None,
        device: Optional[torch.device] = None,
    ):
        self.models_root = models_root
        self.quality_cfg = quality_cfg or {}
        self.crop_aliases = crop_aliases or {}
        self.device = device or torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self._cache: Dict[str, Tuple[torch.nn.Module, Dict[int, str], OODCalibrator, int]] = {}
        self._cache_errors: Dict[str, str] = {}
        self._lock = threading.Lock()

    def _get_bundle(self, key: str, bundle_dir: Path) -> Tuple[Optional[Tuple[torch.nn.Module, Dict[int, str], OODCalibrator, int]], Optional[str]]:
        with self._lock:
            if key in self._cache:
                return self._cache[key], None
            if not (bundle_dir / "model.pt").exists() or not (bundle_dir / "calibrator_ood.json").exists():
                return None, None
            try:
                loaded = _load_bundle_model(bundle_dir, self.device)
                self._cache[key] = loaded
                self._cache_errors.pop(key, None)
                return loaded, None
            except Exception as exc:
                err_msg = f"Corrupt or unloadable model artifact '{key}': {type(exc).__name__}: {exc}"
                self._cache_errors[key] = err_msg
                return None, err_msg

    def list_available_crop_models(self) -> Dict[str, Any]:
        crop_dir = self.models_root / "crop_classifier"
        disease_root = self.models_root / "disease_classifiers"
        crops = []
        if disease_root.exists():
            for d in sorted(disease_root.iterdir()):
                if d.is_dir() and (d / "model.pt").exists():
                    crops.append(d.name)
        soil_dir = self.models_root / "soil_classifier"
        pest_dir = self.models_root / "pest_classifier"
        tab_dir = self.models_root / "tabular"
        return {
            "crop_classifier_loaded": (crop_dir / "model.pt").exists(),
            "crop_specific_models": crops,
            "soil_classifier_loaded": (soil_dir / "model.pt").exists(),
            "pest_classifier_loaded": (pest_dir / "model.pt").exists(),
            "tabular_models": sorted(p.stem for p in tab_dir.glob("*.joblib")) if tab_dir.exists() else [],
        }

    @torch.no_grad()
    def _predict_bundle(self, bundle_key: str, bundle_dir: Path, rgb_img: Image.Image, is_crop_stage: bool) -> Dict[str, Any]:
        bundle, load_error = self._get_bundle(bundle_key, bundle_dir)
        if bundle is None:
            return {"available": False, "load_error": load_error}
        model, idx_to_class, cal, img_size = bundle
        tfm, _ = build_transforms({"image_size": img_size}, is_train=False)
        tensor = tfm(rgb_img).unsqueeze(0).to(self.device)
        logits, feats = model.forward_with_features(tensor)
        assess = cal.assess_prediction(logits[0].cpu().numpy(), embedding=feats[0].cpu().numpy(), is_crop_stage=is_crop_stage)
        probs = assess["probs"]
        order = np.argsort(probs)[::-1]
        top3 = [{"label": idx_to_class[int(i)], "confidence": round(float(probs[int(i)]), 4)} for i in order[:3]]
        return {
            "available": True,
            "label": idx_to_class[assess["top_idx"]],
            "confidence": assess["top_prob"],
            "status_label": assess["status_label"],
            "evidence_tier": assess["evidence_tier"],
            "ood_rejected": assess["ood_rejected"],
            "expert_verification_required": assess["expert_verification_required"],
            "energy_score": assess["energy_score"],
            "cosine_similarity": assess["cosine_similarity"],
            "top3": top3,
        }

    def predict(
        self,
        rgb_img: Image.Image,
        crop_hint: Optional[str] = None,
        skip_quality: bool = False,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        if not skip_quality:
            q = assess_field_image_quality(rgb_img, self.quality_cfg)
            if not q["suitable"]:
                return {
                    "status": "quality_rejected",
                    "prediction_status": q["quality_status"],
                    "quality": q,
                    "crop": None,
                    "predicted_condition": None,
                    "confidence": None,
                    "expert_review_required": True,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }
        else:
            q = {"suitable": True, "quality_status": "Acceptable", "issues": [], "instructions": []}

        # Stage 1: Crop Identification Model (unless verified crop_hint explicitly forces Arch B)
        resolved_crop = crop_hint.strip() if crop_hint and crop_hint.strip() else None
        crop_stage = None
        if not resolved_crop:
            crop_stage = self._predict_bundle("crop_classifier", self.models_root / "crop_classifier", rgb_img, is_crop_stage=True)
            if not crop_stage["available"]:
                return {
                    "status": "model_unavailable",
                    "prediction_status": "Model unavailable",
                    "quality": q,
                    "crop": None,
                    "predicted_condition": None,
                    "confidence": None,
                    "expert_review_required": True,
                    "message": crop_stage.get("load_error") or "No validated crop identification weights are loaded in AGRIMATE_MODELS/crop_classifier/.",
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }
            if crop_stage["ood_rejected"]:
                return {
                    "status": "completed",
                    "prediction_status": "Unsupported crop",
                    "quality": q,
                    "crop": "unknown",
                    "crop_confidence": crop_stage["confidence"],
                    "predicted_condition": "unknown_or_unsupported",
                    "confidence": crop_stage["confidence"],
                    "ood_rejected": True,
                    "expert_review_required": True,
                    "message": "Uploaded plant does not match any supported AgriMate crop reliably.",
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }
            resolved_crop = crop_stage["label"]

        # Stage 2: Route to crop-specific disease model using canonical alias mapping
        resolved_crop = canonical_crop_name(resolved_crop, aliases=self.crop_aliases)
        slug = canonical_crop_slug(resolved_crop, aliases=self.crop_aliases)
        disease_dir = self.models_root / "disease_classifiers" / slug
        dis_stage = self._predict_bundle(f"disease:{slug}", disease_dir, rgb_img, is_crop_stage=False)
        if not dis_stage["available"]:
            return {
                "status": "model_unavailable",
                "prediction_status": "Unsupported crop",
                "quality": q,
                "crop": resolved_crop,
                "crop_confidence": crop_stage["confidence"] if crop_stage else None,
                "predicted_condition": None,
                "confidence": None,
                "expert_review_required": True,
                "message": f"No validated disease model is trained for crop '{resolved_crop}'.",
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        return {
            "status": "completed",
            "prediction_status": dis_stage["status_label"],
            "evidence_tier": dis_stage["evidence_tier"],
            "quality": q,
            "crop": resolved_crop,
            "crop_confidence": crop_stage["confidence"] if crop_stage else None,
            "predicted_condition": "unknown" if dis_stage["ood_rejected"] else dis_stage["label"],
            "confidence": dis_stage["confidence"],
            "ood_rejected": dis_stage["ood_rejected"],
            "expert_review_required": dis_stage["expert_verification_required"],
            "top3": dis_stage["top3"],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }


def benchmark_three_architectures(
    split_records: Dict[str, List[Dict[str, Any]]],
    work_dir: Path,
    backbone_name: str = "tiny_cnn",
    config: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Empirically compare Architecture A (Global), B (Independent Crop), and C (Hierarchical) on identical splits."""
    crops = sorted({r["crop"] for r in split_records.get("train", []) if r.get("crop")})
    global_classes = sorted({f"{r['crop']}__{r['condition']}" for r in split_records.get("train", []) if r.get("crop") and r.get("condition")})

    # Architecture A: Global multi-crop-condition model
    tracemalloc.start()
    arch_a = train_and_evaluate_classifier(
        experiment_name="arch_a_global",
        model_version="arch-a-v1",
        split_records=split_records,
        class_names=global_classes,
        label_fn=lambda r, m: m[f"{r['crop']}__{r['condition']}"],
        output_dir=work_dir / "arch_a_global",
        backbone_name=backbone_name,
        config=config,
    )
    _, peak_a = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    # Architecture C Stage 1: Crop ID classifier
    arch_c_crop = train_and_evaluate_classifier(
        experiment_name="arch_c_crop_id",
        model_version="arch-c-crop-v1",
        split_records=split_records,
        class_names=crops,
        label_fn=lambda r, m: m[r["crop"]],
        output_dir=work_dir / "hierarchical" / "crop_classifier",
        backbone_name=backbone_name,
        config=config,
        supported_crops=crops,
        is_crop_stage=True,
    )

    # Architecture B / C Stage 2: Independent crop-specific disease classifiers
    per_crop_results: Dict[str, Any] = {}
    total_size_mb = float(arch_c_crop["model_stats"]["estimated_fp32_size_mb"])
    for crop in crops:
        crop_splits = {
            sp: [r for r in rows if r.get("crop") == crop]
            for sp, rows in split_records.items()
        }
        conds = sorted({r["condition"] for r in crop_splits.get("train", []) if r.get("condition")})
        if len(conds) < 2 or len(crop_splits.get("train", [])) < 2 or len(crop_splits.get("validation", [])) < 1:
            continue
        slug = canonical_crop_slug(crop, aliases=(config or {}).get("models", {}).get("crop_aliases"))
        res = train_and_evaluate_classifier(
            experiment_name=f"crop_{slug}",
            model_version=f"{slug}-disease-v1",
            split_records=crop_splits,
            class_names=conds,
            label_fn=lambda r, m: m[r["condition"]],
            output_dir=work_dir / "hierarchical" / "disease_classifiers" / slug,
            backbone_name=backbone_name,
            config=config,
            supported_crops=[crop],
        )
        per_crop_results[crop] = res
        total_size_mb += float(res["model_stats"]["estimated_fp32_size_mb"])

    # Measure Hierarchical latency on first test sample if present
    router = HierarchicalModelRouter(work_dir / "hierarchical")
    test_rows = split_records.get("test", [])
    hier_latencies: List[float] = []
    hier_correct = 0
    for row in test_rows[:20]:
        img_p = Path(row.get("resolved_path") or row["file_path"])
        if not img_p.exists():
            continue
        with Image.open(img_p) as im:
            pred = router.predict(im.convert("RGB"), skip_quality=True)
        if pred.get("latency_ms") is not None:
            hier_latencies.append(float(pred["latency_ms"]))
        if pred.get("crop") == row.get("crop") and pred.get("predicted_condition") == row.get("condition"):
            hier_correct += 1

    ind_f1s = [v["test_metrics"]["macro_f1"] for v in per_crop_results.values() if v.get("test_metrics")]
    comparison = {
        "architecture_a_global": {
            "macro_f1": arch_a["test_metrics"]["macro_f1"] if arch_a.get("test_metrics") else arch_a["validation_metrics"]["macro_f1"],
            "ece": arch_a["test_metrics"]["ece"] if arch_a.get("test_metrics") else arch_a["validation_metrics"]["ece"],
            "size_mb": arch_a["model_stats"]["estimated_fp32_size_mb"],
            "peak_trace_mb": round(peak_a / (1024 * 1024), 2),
            "deployment_complexity": "Low (1 artifact)",
        },
        "architecture_b_independent": {
            "crop_models_count": len(per_crop_results),
            "mean_macro_f1": round(float(np.mean(ind_f1s)), 4) if ind_f1s else None,
            "deployment_complexity": "Medium (requires external crop selector)",
        },
        "architecture_c_hierarchical": {
            "crop_id_macro_f1": arch_c_crop["test_metrics"]["macro_f1"] if arch_c_crop.get("test_metrics") else arch_c_crop["validation_metrics"]["macro_f1"],
            "disease_mean_macro_f1": round(float(np.mean(ind_f1s)), 4) if ind_f1s else None,
            "end_to_end_accuracy": round(hier_correct / max(1, len(hier_latencies)), 4) if hier_latencies else None,
            "mean_latency_ms": round(float(np.mean(hier_latencies)), 2) if hier_latencies else None,
            "total_bundle_size_mb": round(total_size_mb, 3),
            "deployment_complexity": "Medium (Crop ID + Modular Crop Router)",
        },
    }
    return comparison
