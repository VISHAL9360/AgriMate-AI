"""Zero-leakage split generator and RTX trainer for Soil Image CNN and Agricultural Pest CNN."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional

try:
    from dataset_pipeline.quality import assess_image_quality, cluster_duplicates
    from dataset_pipeline.registry_builder import load_config as load_ds_config
    from dataset_pipeline.splitter import split_dataset
    from .data_loader import load_split_records
    from .env_inspector import load_ml_config, resolve_ml_paths
    from .trainer import train_and_evaluate_classifier
    from .versioning_ml import log_experiment_run, promote_model_candidate
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from dataset_pipeline.quality import assess_image_quality, cluster_duplicates
    from dataset_pipeline.registry_builder import load_config as load_ds_config
    from dataset_pipeline.splitter import split_dataset
    from ml_platform.data_loader import load_split_records
    from ml_platform.env_inspector import load_ml_config, resolve_ml_paths
    from ml_platform.trainer import train_and_evaluate_classifier
    from ml_platform.versioning_ml import log_experiment_run, promote_model_candidate


IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def _condition_label_fn(row: Dict[str, Any], class_to_idx: Dict[str, int]) -> int:
    return class_to_idx[row["condition"]]


def build_clean_folder_splits(
    source_dir: Path,
    splits_out_dir: Path,
    crop_tag: str,
    condition_type: str,
    ds_cfg: Dict[str, Any],
) -> Dict[str, Any]:
    """Assess quality, deduplicate with SHA-256 + dHash, and split without cross-fold leakage."""
    if not source_dir.exists():
        return {"status": "missing_source_dir", "source_dir": str(source_dir), "images": 0}

    q_cfg = ds_cfg.get("quality", {})
    split_cfg = ds_cfg.get("splitting", {})
    exts = {e.lower() for e in q_cfg.get("supported_extensions", IMAGE_EXTS)}

    raw_records: List[Dict[str, Any]] = []
    for p in sorted(source_dir.rglob("*")):
        if not p.is_file() or p.suffix.lower() not in exts:
            continue
        label = p.parent.name.strip()
        if not label:
            continue
        q = assess_image_quality(p, q_cfg)
        img_id = f"{crop_tag.lower()}_{hashlib.sha1(str(p).encode('utf-8')).hexdigest()[:12]}"
        raw_records.append(
            {
                "image_id": img_id,
                "file_path": str(p.resolve()),
                "crop": crop_tag,
                "condition": label,
                "condition_type": condition_type,
                "verification_status": "unverified",
                "image_quality": q["image_quality"],
                "source_type": "public_dataset",
                "source_reference": f"public_dataset:{source_dir.name}",
                "geographic_origin": "unknown_public_origin",
                "state": "",
                "district": "",
                "season": "",
                "plant_id": None,
                "farm_id": None,
                "session_id": None,
                "sha256": q["sha256"],
                "dhash": q["dhash"],
                "contrast_std": q["contrast_std"],
                "duplicate_cluster_id": None,
            }
        )

    if not raw_records:
        return {"status": "no_images_found", "source_dir": str(source_dir), "images": 0}

    threshold = int(q_cfg.get("near_duplicate_hamming_threshold", 6))
    deduped, dup_rows = cluster_duplicates(raw_records, hamming_threshold=threshold)
    split_summary = split_dataset(
        deduped,
        splits_dir=splits_out_dir,
        splitting_cfg=split_cfg,
        near_dup_threshold=threshold,
    )
    return {
        "status": "split_ready",
        "source_dir": str(source_dir),
        "splits_dir": str(splits_out_dir),
        "total_images": len(deduped),
        "duplicate_pairs": len(dup_rows),
        **split_summary,
    }


def train_domain_classifier(
    domain_name: str,
    source_dir: Path,
    splits_dir: Path,
    output_dir: Path,
    slot_key: str,
    crop_tag: str,
    condition_type: str,
    ds_cfg: Dict[str, Any],
    ml_cfg: Dict[str, Any],
    models_root: Path,
    experiments_dir: Path,
    backbone: str = "mobilenet_v3_small",
    promote: bool = True,
) -> Dict[str, Any]:
    split_info = build_clean_folder_splits(source_dir, splits_dir, crop_tag, condition_type, ds_cfg)
    if split_info.get("status") != "split_ready":
        return {"domain": domain_name, **split_info}

    leak = split_info.get("leakage_check", {})
    if not leak.get("passed"):
        raise RuntimeError(f"Leakage check failed for {domain_name}: {leak}")

    split_records = load_split_records(splits_dir, repo_root=models_root.parent)
    min_per_cls = int(ml_cfg.get("models", {}).get("min_samples_per_class_to_train", 10))
    tr_counts: Dict[str, int] = {}
    va_counts: Dict[str, int] = {}
    for r in split_records.get("train", []):
        tr_counts[r["condition"]] = tr_counts.get(r["condition"], 0) + 1
    for r in split_records.get("validation", []):
        va_counts[r["condition"]] = va_counts.get(r["condition"], 0) + 1
    classes = sorted(k for k, v in tr_counts.items() if v >= min_per_cls and va_counts.get(k, 0) >= 1)
    if len(classes) < 2:
        return {"domain": domain_name, "status": "insufficient_classes", "classes": classes, "split_info": split_info}

    allowed = set(classes)
    filtered = {sp: [r for r in rows if r.get("condition") in allowed] for sp, rows in split_records.items()}
    res = train_and_evaluate_classifier(
        experiment_name=f"{domain_name}_classifier",
        model_version=f"{domain_name}-v1",
        split_records=filtered,
        class_names=classes,
        label_fn=_condition_label_fn,
        output_dir=output_dir,
        backbone_name=backbone,
        dataset_version=str(ml_cfg.get("project", {}).get("version", "1.0.0")),
        config=ml_cfg,
        supported_crops=[crop_tag],
        is_crop_stage=False,
        resume_from=output_dir / "checkpoint_latest.pt",
    )
    log_experiment_run(experiments_dir, res)
    promo = promote_model_candidate(models_root, slot_key, res, force=True) if promote else None
    return {
        "domain": domain_name,
        "status": "trained",
        "split_info": split_info,
        "training_summary": res,
        "promotion": promo,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Train calibrated Soil and Pest CNN classifiers.")
    parser.add_argument("--ds-config", type=Path, default=Path(__file__).resolve().parents[1] / "dataset_pipeline" / "config.d_drive.yaml")
    parser.add_argument("--ml-config", type=Path, default=Path(__file__).resolve().parent / "config.d_drive.yaml")
    parser.add_argument("--backbone", default="mobilenet_v3_small")
    parser.add_argument("--num-workers", type=int, default=4)
    parser.add_argument("--no-promote", action="store_true")
    args = parser.parse_args()

    ds_cfg = load_ds_config(args.ds_config.resolve())
    ml_cfg = load_ml_config(args.ml_config.resolve())
    ml_cfg.setdefault("training", {})["num_workers"] = max(0, int(args.num_workers))
    paths = resolve_ml_paths(ml_cfg, args.ml_config.resolve())

    data_root = paths["data_root"]
    models_root = paths["models_root"]
    promote = not args.no_promote

    out = {
        "soil_classifier": train_domain_classifier(
            domain_name="soil",
            source_dir=data_root / "raw" / "public" / "soil_images",
            splits_dir=data_root / "splits" / "soil",
            output_dir=models_root / "soil_classifier",
            slot_key="soil_classifier",
            crop_tag="Soil",
            condition_type="soil_texture",
            ds_cfg=ds_cfg,
            ml_cfg=ml_cfg,
            models_root=models_root,
            experiments_dir=paths["experiments_dir"],
            backbone=args.backbone,
            promote=promote,
        ),
        "pest_classifier": train_domain_classifier(
            domain_name="pest",
            source_dir=data_root / "raw" / "public" / "pests",
            splits_dir=data_root / "splits" / "pests",
            output_dir=models_root / "pest_classifier",
            slot_key="pest_classifier",
            crop_tag="Multi-crop Pests",
            condition_type="pest_damage",
            ds_cfg=ds_cfg,
            ml_cfg=ml_cfg,
            models_root=models_root,
            experiments_dir=paths["experiments_dir"],
            backbone=args.backbone,
            promote=promote,
        ),
    }
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
