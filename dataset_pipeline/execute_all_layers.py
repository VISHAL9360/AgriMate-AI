"""Execute all 5 AgriMate dataset & ML layers cleanly on D:\\AGRIMATE_DATA and D:\\AGRIMATE_MODELS."""
import argparse
import json
from pathlib import Path
import sys
from typing import Any, Dict

try:
    from .download_kaggle_bundle import check_kaggle_auth, ensure_extended_data_tree
    from .import_kaggle_zip import import_archives
    from .layer2_severity_detection import export_detection_boxes_to_yolo, process_segmentation_masks
    from .layer_presets import merge_recommended_label_mappings
    from .registry_builder import load_config, resolve_paths
    from .run_pipeline import run_pipeline
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from dataset_pipeline.download_kaggle_bundle import check_kaggle_auth, ensure_extended_data_tree
    from dataset_pipeline.import_kaggle_zip import import_archives
    from dataset_pipeline.layer2_severity_detection import export_detection_boxes_to_yolo, process_segmentation_masks
    from dataset_pipeline.layer_presets import merge_recommended_label_mappings
    from dataset_pipeline.registry_builder import load_config, resolve_paths
    from dataset_pipeline.run_pipeline import run_pipeline

from ml_platform.data_loader import load_split_records
from ml_platform.env_inspector import (
    inspect_document1_readiness,
    inspect_priority_crop_readiness,
    load_ml_config,
    resolve_ml_paths,
)
from ml_platform.train_tabular_models import run_all_tabular_trainers


def execute_all_layers(
    dataset_config: Path,
    ml_config: Path,
    extract_drop_zips: bool = True,
    train_vision_if_ready: bool = False,
) -> Dict[str, Any]:
    """Execute Layers 1-5 end-to-end without fabricating missing datasets or metrics."""
    ds_cfg = load_config(dataset_config)
    ds_paths = resolve_paths(ds_cfg, dataset_config)
    ensure_extended_data_tree(ds_paths)

    ml_cfg = load_ml_config(ml_config)
    ml_paths = resolve_ml_paths(ml_cfg, ml_config)

    report: Dict[str, Any] = {
        "data_root": str(ds_paths["data_root"]),
        "models_root": str(ml_paths["models_root"]),
        "kaggle_auth": check_kaggle_auth(),
    }

    # Layer 1 pre-step: extract any single archives in drop_zip_here (if present) + merge curated label mappings
    if extract_drop_zips:
        report["drop_zip_import"] = import_archives(config_path=dataset_config, run_dataset_pipeline=False)
    report["label_mapping_update"] = merge_recommended_label_mappings(
        ds_paths["label_mapping_file"],
        overwrite_existing=True,
    )

    # Layer 1, 3, 5: scan raw_public / raw_indian_field / raw_expert_verified -> quality gate -> dHash -> splits
    report["layer_1_3_5_dataset_pipeline"] = run_pipeline(
        config_path=dataset_config,
        skip_download=True,
        dry_run=False,
    )

    # Layer 2: segmentation masks -> % severity AND VOC/CSV boxes -> YOLO labels
    masks_root = ds_paths["raw_public"] / "severity_and_masks"
    sev_jsonl = ds_paths["annotations_root"] / "severity_labels" / "segmentation_severity.jsonl"
    yolo_dir = ds_paths["annotations_root"] / "bounding_boxes" / "yolo"
    det_yaml = ds_paths["processed_root"] / "detection" / "data.yaml"
    report["layer_2_severity_masks"] = process_segmentation_masks(masks_root, sev_jsonl)
    report["layer_2_detection_yolo"] = export_detection_boxes_to_yolo(
        [ds_paths["raw_public"], ds_paths["raw_indian_field"], ds_paths["raw_expert_verified"]],
        yolo_dir,
        det_yaml,
    )

    # Layer 4: tabular CSV trainers (Crop NPK, Fertilizer, Weather/Yield Risk, Mandi paths)
    tabular_root = ds_paths.get("tabular_root") or (ds_paths["data_root"] / "tabular_and_other")
    report["layer_4_tabular_ml"] = run_all_tabular_trainers(tabular_root, ml_paths["models_root"])

    # Readiness check + optional Stage-1 training
    doc1_ready = inspect_document1_readiness(ml_paths)
    prio_ready = inspect_priority_crop_readiness(ml_paths, ml_cfg)
    report["ml_readiness"] = {
        "document1": doc1_ready,
        "priority_crops": prio_ready,
    }

    if train_vision_if_ready and doc1_ready["training_ready"]:
        from ml_platform.architectures import benchmark_three_architectures
        from ml_platform.versioning_ml import log_experiment_run

        split_records = load_split_records(ml_paths["splits_dir"], repo_root=ml_paths["repo_root"])
        comp = benchmark_three_architectures(
            split_records,
            ml_paths["models_root"],
            backbone_name=ml_cfg.get("models", {}).get("disease_backbone", "efficientnet_b0"),
            config=ml_cfg,
        )
        log_experiment_run(ml_paths["experiments_dir"], {"experiment_name": "all_layers_vision_run", "comparison": comp})
        report["vision_training"] = comp
    else:
        report["vision_training"] = {
            "status": "skipped_or_blocked" if not doc1_ready["training_ready"] else "skipped_by_flag",
            "training_ready": doc1_ready["training_ready"],
            "usable_images": doc1_ready["total_usable_images"],
            "trainable_crops": doc1_ready["trainable_crops"],
        }

    out_report = ds_paths["reports_root"] / "ALL_LAYERS_EXECUTION_REPORT.json"
    out_report.parent.mkdir(parents=True, exist_ok=True)
    with open(out_report, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    report["report_path"] = str(out_report)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Execute all 5 AgriMate dataset & ML layers.")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config.d_drive.yaml")
    parser.add_argument(
        "--ml-config",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "ml_platform" / "config.d_drive.yaml",
    )
    parser.add_argument("--skip-zip-extract", action="store_true")
    parser.add_argument("--train-vision", action="store_true", help="Run PyTorch vision training if splits meet threshold.")
    args = parser.parse_args()

    out = execute_all_layers(
        dataset_config=args.config.resolve(),
        ml_config=args.ml_config.resolve(),
        extract_drop_zips=not args.skip_zip_extract,
        train_vision_if_ready=args.train_vision,
    )
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
