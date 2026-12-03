"""CLI entrypoint for hardware inspection, Document 1 dataset check, staged training & benchmarking."""
import argparse
import json
from pathlib import Path
import sys
from typing import Any, Dict

try:
    from .architectures import benchmark_three_architectures
    from .data_loader import load_split_records
    from .env_inspector import (
        detect_hardware_resources,
        inspect_document1_readiness,
        inspect_installed_libraries,
        inspect_priority_crop_readiness,
        load_ml_config,
        resolve_ml_paths,
    )
    from .localization_severity import check_localization_training_readiness
    from .versioning_ml import log_experiment_run, promote_model_candidate
except ImportError:  # pragma: no cover
    repo_parent = str(Path(__file__).resolve().parents[1])
    if repo_parent not in sys.path:
        sys.path.insert(0, repo_parent)
    from ml_platform.architectures import benchmark_three_architectures
    from ml_platform.data_loader import load_split_records
    from ml_platform.env_inspector import (
        detect_hardware_resources,
        inspect_document1_readiness,
        inspect_installed_libraries,
        inspect_priority_crop_readiness,
        load_ml_config,
        resolve_ml_paths,
    )
    from ml_platform.localization_severity import check_localization_training_readiness
    from ml_platform.versioning_ml import log_experiment_run, promote_model_candidate


def main() -> int:
    parser = argparse.ArgumentParser(description="AgriMate ML Platform Inspector & Staged Trainer")
    parser.add_argument("--config", type=Path, default=Path(__file__).resolve().parent / "config.yaml")
    parser.add_argument("--inspect-only", action="store_true", help="Inspect hardware, libraries, and Document 1 splits without training.")
    parser.add_argument("--train-available", action="store_true", help="Run staged training ONLY if Document 1 splits have usable verified data.")
    parser.add_argument("--backbone", default="efficientnet_b0", help="Backbone architecture to run.")
    args = parser.parse_args()

    cfg = load_ml_config(args.config)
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

    if args.inspect_only or not args.train_available:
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
    comp = benchmark_three_architectures(split_records, paths["models_root"], backbone_name=args.backbone, config=cfg)
    log_experiment_run(paths["experiments_dir"], {"experiment_name": "staged_cli_run", "comparison": comp})
    report["architecture_comparison"] = comp
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
