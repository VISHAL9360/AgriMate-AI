"""CLI entrypoint for hardware inspection, Document 1 dataset check, staged training, promotion & benchmarking."""
import argparse
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional

try:
    from .architectures import benchmark_three_architectures
    from .data_loader import load_split_records
    from .env_inspector import (
        canonical_crop_name,
        canonical_crop_slug,
        detect_hardware_resources,
        inspect_document1_readiness,
        inspect_installed_libraries,
        inspect_priority_crop_readiness,
        load_ml_config,
        resolve_ml_paths,
    )
    from .localization_severity import check_localization_training_readiness
    from .trainer import train_and_evaluate_classifier
    from .versioning_ml import log_experiment_run, promote_model_candidate, validate_candidate_bundle
except ImportError:  # pragma: no cover
    repo_parent = str(Path(__file__).resolve().parents[1])
    if repo_parent not in sys.path:
        sys.path.insert(0, repo_parent)
    from ml_platform.architectures import benchmark_three_architectures
    from ml_platform.data_loader import load_split_records
    from ml_platform.env_inspector import (
        canonical_crop_name,
        canonical_crop_slug,
        detect_hardware_resources,
        inspect_document1_readiness,
        inspect_installed_libraries,
        inspect_priority_crop_readiness,
        load_ml_config,
        resolve_ml_paths,
    )
    from ml_platform.localization_severity import check_localization_training_readiness
    from ml_platform.trainer import train_and_evaluate_classifier
    from ml_platform.versioning_ml import log_experiment_run, promote_model_candidate, validate_candidate_bundle


def _crop_label_fn(row: Dict[str, Any], class_to_idx: Dict[str, int]) -> int:
    return class_to_idx[row["crop"]]


def _condition_label_fn(row: Dict[str, Any], class_to_idx: Dict[str, int]) -> int:
    return class_to_idx[row["condition"]]


def _is_completed_bundle(out_dir: Path) -> Optional[Dict[str, Any]]:
    meta_path = out_dir / "metadata.json"
    cal_path = out_dir / "calibrator_ood.json"
    if not (meta_path.exists() and cal_path.exists() and (out_dir / "model.pt").exists()):
        return None
    try:
        summary = json.loads(meta_path.read_text(encoding="utf-8"))
        chk = validate_candidate_bundle(summary)
        if chk.get("valid"):
            return summary
    except Exception:
        return None
    return None


def _filter_splits_by_min_count(
    split_records: Dict[str, List[Dict[str, Any]]],
    key_field: str,
    min_train_per_class: int,
) -> tuple[Dict[str, List[Dict[str, Any]]], List[str]]:
    train_counts: Dict[str, int] = {}
    val_counts: Dict[str, int] = {}
    for row in split_records.get("train", []):
        val = (row.get(key_field) or "").strip()
        if val:
            train_counts[val] = train_counts.get(val, 0) + 1
    for row in split_records.get("validation", []):
        val = (row.get(key_field) or "").strip()
        if val:
            val_counts[val] = val_counts.get(val, 0) + 1

    valid_classes = sorted(
        k for k, cnt in train_counts.items() if cnt >= min_train_per_class and val_counts.get(k, 0) >= 1
    )
    allowed = set(valid_classes)
    filtered = {
        sp: [r for r in rows if (r.get(key_field) or "").strip() in allowed]
        for sp, rows in split_records.items()
    }
    return filtered, valid_classes


def run_targeted_hierarchical_training(
    split_records: Dict[str, List[Dict[str, Any]]],
    models_root: Path,
    experiments_dir: Path,
    cfg: Dict[str, Any],
    crop_backbone: str,
    disease_backbone: str,
    target_crops: Optional[List[str]] = None,
    train_crop_classifier: bool = True,
    resume: bool = False,
    promote: bool = False,
) -> Dict[str, Any]:
    """Train Stage-1 Crop Classifier + selected crop-specific disease CNNs with optional resume & promotion."""
    models_cfg = cfg.get("models", {})
    aliases = models_cfg.get("crop_aliases", {})
    min_per_cls = int(models_cfg.get("min_samples_per_class_to_train", 10))
    min_crop_total = int(models_cfg.get("min_total_samples_per_crop_to_train", 20))
    ds_ver = str(cfg.get("project", {}).get("version", "1.0.0"))

    summary: Dict[str, Any] = {"crop_classifier": None, "disease_classifiers": {}, "promotions": {}}

    # Stage 1: Crop ID classifier
    if train_crop_classifier:
        crop_splits, crop_classes = _filter_splits_by_min_count(split_records, "crop", min_per_cls)
        if len(crop_classes) >= 2:
            crop_dir = models_root / "crop_classifier"
            existing = _is_completed_bundle(crop_dir) if resume else None
            if existing is not None:
                crop_res = existing
                crop_res["resumed_skipped_completed"] = True
            else:
                ckpt_p = (crop_dir / "checkpoint_latest.pt") if resume else None
                crop_res = train_and_evaluate_classifier(
                    experiment_name="stage1_crop_classifier",
                    model_version="crop-id-v1",
                    split_records=crop_splits,
                    class_names=crop_classes,
                    label_fn=_crop_label_fn,
                    output_dir=crop_dir,
                    backbone_name=crop_backbone,
                    dataset_version=ds_ver,
                    config=cfg,
                    supported_crops=crop_classes,
                    is_crop_stage=True,
                    resume_from=ckpt_p,
                )
                log_experiment_run(experiments_dir, crop_res)
            summary["crop_classifier"] = crop_res
            if promote:
                summary["promotions"]["crop_classifier"] = promote_model_candidate(
                    models_root,
                    "crop_classifier",
                    crop_res,
                    force=True,
                )

    # Stage 2: Selected or all trainable crop-specific disease classifiers
    all_crops = sorted({(r.get("crop") or "").strip() for r in split_records.get("train", []) if (r.get("crop") or "").strip()})
    if target_crops is not None:
        wanted_canon = {canonical_crop_name(c, aliases=aliases) for c in target_crops}
        selected_crops = [c for c in all_crops if canonical_crop_name(c, aliases=aliases) in wanted_canon]
    else:
        selected_crops = all_crops

    for crop in selected_crops:
        if crop.lower() == "unknown":
            continue
        crop_only_splits = {
            sp: [r for r in rows if (r.get("crop") or "").strip() == crop]
            for sp, rows in split_records.items()
        }
        filtered_crop_splits, cond_classes = _filter_splits_by_min_count(crop_only_splits, "condition", min_per_cls)
        total_train_val = len(filtered_crop_splits.get("train", [])) + len(filtered_crop_splits.get("validation", []))
        if len(cond_classes) < 2 or total_train_val < min_crop_total:
            summary["disease_classifiers"][crop] = {
                "status": "skipped_insufficient_classes_or_samples",
                "classes_found": len(cond_classes),
                "train_val_samples": total_train_val,
            }
            continue

        slug = canonical_crop_slug(crop, aliases=aliases)
        dis_dir = models_root / "disease_classifiers" / slug
        existing = _is_completed_bundle(dis_dir) if resume else None
        if existing is not None:
            dis_res = existing
            dis_res["resumed_skipped_completed"] = True
        else:
            ckpt_p = (dis_dir / "checkpoint_latest.pt") if resume else None
            dis_res = train_and_evaluate_classifier(
                experiment_name=f"disease_{slug}",
                model_version=f"{slug}-disease-v1",
                split_records=filtered_crop_splits,
                class_names=cond_classes,
                label_fn=_condition_label_fn,
                output_dir=dis_dir,
                backbone_name=disease_backbone,
                dataset_version=ds_ver,
                config=cfg,
                supported_crops=[crop],
                is_crop_stage=False,
                resume_from=ckpt_p,
            )
            log_experiment_run(experiments_dir, dis_res)
        summary["disease_classifiers"][crop] = dis_res
        if promote:
            summary["promotions"][f"disease_{slug}"] = promote_model_candidate(
                models_root,
                f"disease_{slug}",
                dis_res,
                force=True,
            )

    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="AgriMate ML Platform Inspector & Staged Trainer")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config.yaml")
    parser.add_argument("--inspect-only", action="store_true", help="Inspect hardware, libraries, and Document 1 splits without training.")
    parser.add_argument("--train-available", action="store_true", help="Run staged training ONLY if Document 1 splits have usable verified data.")
    parser.add_argument("--backbone", default=None, help="Backbone architecture override for disease/global models.")
    parser.add_argument("--crop-backbone", default=None, help="Backbone architecture override for Stage-1 crop_classifier.")
    parser.add_argument("--stage1-only", action="store_true", help="Train ONLY crop_classifier + Stage-1 priority crop disease models.")
    parser.add_argument("--hierarchical-only", action="store_true", help="Train crop_classifier + all trainable crop disease models (skip Architecture A).")
    parser.add_argument("--crops", default=None, help="Comma-separated crops to train (e.g. 'Rice / Paddy,Tomato,Chilli'), 'all', or 'none'.")
    parser.add_argument("--skip-crop-classifier", action="store_true", help="Skip Stage-1 crop_classifier training when training disease models.")
    parser.add_argument("--num-workers", type=int, default=None, help="DataLoader worker processes (e.g. 2 or 4 on Windows).")
    parser.add_argument("--batch-size", type=int, default=None, help="Optional batch size override (e.g. 32 on 6GB RTX GPU).")
    parser.add_argument("--resume", action="store_true", help="Resume from checkpoint_latest.pt and skip already-validated bundles.")
    parser.add_argument("--promote", action="store_true", help="Validate and atomically promote trained bundles into registry.json.")
    args = parser.parse_args()

    cfg = load_ml_config(args.config)
    if args.num_workers is not None:
        cfg.setdefault("training", {})["num_workers"] = max(0, int(args.num_workers))
    if args.batch_size is not None and args.batch_size > 0:
        cfg.setdefault("training", {})["batch_size"] = int(args.batch_size)
    paths = resolve_ml_paths(cfg, args.config)
    hw = detect_hardware_resources(paths["models_root"])
    libs = inspect_installed_libraries()
    readiness = inspect_document1_readiness(paths)
    priority_audit = inspect_priority_crop_readiness(paths, cfg)
    loc_ready = check_localization_training_readiness(
        paths["data_root"] / "processed" / "detection" / "data.yaml",
        paths["data_root"] / "annotations" / "bounding_boxes" / "yolo",
    )

    report: Dict[str, Any] = {
        "hardware": hw,
        "installed_libraries": libs,
        "dataset_readiness": readiness,
        "priority_crops_readiness": priority_audit,
        "localization_readiness": loc_ready,
    }
    reports_dir = paths["reports_dir"]
    reports_dir.mkdir(parents=True, exist_ok=True)
    with open(reports_dir / "priority_crops_readiness_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    targeted_mode = bool(args.stage1_only or args.hierarchical_only or args.crops)
    if args.inspect_only or (not args.train_available and not targeted_mode):
        print(json.dumps(report, indent=2))
        return 0

    if not readiness["training_ready"]:
        report["training_execution"] = {
            "status": "blocked_no_verified_dataset",
            "reason": (
                f"Only {readiness['total_usable_images']} images across {len(readiness['trainable_crops'])} trainable crops "
                "exist in AGRIMATE_DATA/splits/. Refusing to fabricate training completion or accuracy."
            ),
        }
        print(json.dumps(report, indent=2))
        return 0

    split_records = load_split_records(paths["splits_dir"], repo_root=paths["repo_root"])
    models_cfg = cfg.get("models", {})
    disease_bb = args.backbone or str(models_cfg.get("disease_backbone", "efficientnet_b0"))
    crop_bb = args.crop_backbone or args.backbone or str(models_cfg.get("crop_backbone", "mobilenet_v3_small"))

    if targeted_mode:
        target_crops: Optional[List[str]] = None
        if args.crops and args.crops.strip().lower() == "none":
            target_crops = []
        elif args.crops and args.crops.strip().lower() != "all":
            target_crops = [c.strip() for c in args.crops.split(",") if c.strip()]
        elif args.stage1_only:
            target_crops = list(models_cfg.get("stage_1_priority_crops", ["Rice / Paddy", "Tomato", "Chilli"]))

        hier_out = run_targeted_hierarchical_training(
            split_records=split_records,
            models_root=paths["models_root"],
            experiments_dir=paths["experiments_dir"],
            cfg=cfg,
            crop_backbone=crop_bb,
            disease_backbone=disease_bb,
            target_crops=target_crops,
            train_crop_classifier=not args.skip_crop_classifier,
            resume=args.resume,
            promote=args.promote,
        )
        report["hierarchical_training"] = hier_out
    else:
        comp = benchmark_three_architectures(split_records, paths["models_root"], backbone_name=disease_bb, config=cfg)
        log_experiment_run(paths["experiments_dir"], {"experiment_name": "staged_cli_run", "comparison": comp})
        report["architecture_comparison"] = comp

    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
