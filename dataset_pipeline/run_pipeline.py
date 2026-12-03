"""End-to-end AgriMate dataset engineering pipeline runner."""
import argparse
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    from .annotation import apply_annotations_to_metadata
    from .metadata_mapper import scan_and_map_images, write_metadata_jsonl
    from .registry_builder import (
        build_and_write_registries,
        ensure_directory_tree,
        load_config,
        resolve_paths,
    )
    from .reporting import (
        build_coverage_matrix,
        build_quality_and_provenance_reports,
        write_markdown_deliverables,
    )
    from .source_registry import inspect_local_sources
    from .splitter import split_dataset
    from .versioning import detect_runtime_capabilities, write_version_manifest
except ImportError:  # pragma: no cover
    from annotation import apply_annotations_to_metadata
    from metadata_mapper import scan_and_map_images, write_metadata_jsonl
    from registry_builder import (
        build_and_write_registries,
        ensure_directory_tree,
        load_config,
        resolve_paths,
    )
    from reporting import (
        build_coverage_matrix,
        build_quality_and_provenance_reports,
        write_markdown_deliverables,
    )
    from source_registry import inspect_local_sources
    from splitter import split_dataset
    from versioning import detect_runtime_capabilities, write_version_manifest


logger = logging.getLogger("agrimate.dataset_pipeline")


def run_pipeline(
    config_path: Path,
    skip_download: bool = True,
    dry_run: bool = False,
    explicit_urls: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """Run all AgriMate dataset engineering steps idempotently and return verified summary."""
    config = load_config(config_path)
    paths = resolve_paths(config, config_path)
    min_free_gb = float(config.get("storage", {}).get("min_free_gb_for_download", 2.0))
    runtime_caps = detect_runtime_capabilities(paths["data_root"], min_free_gb=min_free_gb)
    logger.info(
        "Runtime: Python %s | CUDA GPU: %s | Free disk: %s GB",
        runtime_caps["python_version"],
        runtime_caps["cuda_gpu_available"],
        runtime_caps["disk"]["free_gb"],
    )

    if dry_run:
        return {
            "dry_run": True,
            "config_path": str(config_path),
            "data_root": str(paths["data_root"]),
            "runtime_capabilities": runtime_caps,
        }

    ensure_directory_tree(paths)
    registries = build_and_write_registries(paths)
    all_conditions = (
        registries["diseases"] + registries["pests"] + registries["nutrients_stress"]
    )
    cond_lookup: Dict[str, Dict[str, Any]] = {}
    for c in all_conditions:
        cond_lookup[c["condition_id"].lower()] = c
        cond_lookup[c["condition_name"].lower()] = c

    source_audit = inspect_local_sources(
        paths=paths,
        public_inventory=registries["public_datasets"],
        config=config,
        skip_download=skip_download,
        explicit_urls=explicit_urls,
    )

    records, duplicate_rows = scan_and_map_images(
        paths=paths,
        config=config,
        crops=registries["crops"],
        conditions=all_conditions,
    )

    records, annotation_stats = apply_annotations_to_metadata(
        metadata_records=records,
        annotations_dir=paths["annotations_root"],
        cond_by_name_or_id=cond_lookup,
    )

    write_metadata_jsonl(records, paths["metadata_root"] / "images_metadata.jsonl")

    near_dup_thresh = int(config.get("quality", {}).get("near_duplicate_hamming_threshold", 6))
    split_summary = split_dataset(
        records=records,
        splits_dir=paths["splits_root"],
        splitting_cfg=config.get("splitting", {}),
        near_dup_threshold=near_dup_thresh,
    )

    quality_report, provenance_report, class_dist = build_quality_and_provenance_reports(
        paths=paths,
        records=records,
        duplicate_rows=duplicate_rows,
        split_summary=split_summary,
    )

    coverage_rows = build_coverage_matrix(
        paths=paths,
        crops=registries["crops"],
        conditions=all_conditions,
        records=records,
    )

    manifest = write_version_manifest(
        paths=paths,
        config=config,
        records=records,
        split_summary=split_summary,
        quality_report=quality_report,
        runtime_caps=runtime_caps,
    )

    write_markdown_deliverables(
        paths=paths,
        public_inventory=registries["public_datasets"],
        source_audit=source_audit,
        quality_report=quality_report,
        provenance_report=provenance_report,
        split_summary=split_summary,
        coverage_rows=coverage_rows,
    )

    return {
        "dry_run": False,
        "dataset_version": manifest["dataset_version"],
        "registry_counts": {
            "crops": len(registries["crops"]),
            "diseases": len(registries["diseases"]),
            "pests": len(registries["pests"]),
            "nutrients_stress": len(registries["nutrients_stress"]),
            "public_datasets_cataloged": len(registries["public_datasets"]),
        },
        "images_scanned": len(records),
        "annotation_stats": annotation_stats,
        "quality_counts": quality_report["quality_counts"],
        "split_counts": split_summary["split_counts"],
        "leakage_passed": split_summary["leakage_check"]["passed"],
        "coverage_rows": len(coverage_rows),
        "disk_free_gb": runtime_caps["disk"]["free_gb"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run the AgriMate Indian Agricultural Dataset & Taxonomy Engineering Pipeline."
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path(__file__).resolve().parent / "config.yaml",
        help="Path to pipeline YAML configuration.",
    )
    parser.add_argument(
        "--download",
        action="store_true",
        help="Attempt explicit URL downloads if disk free space threshold is met (off by default).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect config, paths, hardware, and free disk space without writing outputs.",
    )
    parser.add_argument("--verbose", action="store_true", help="Enable INFO logging.")
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    summary = run_pipeline(
        config_path=args.config.resolve(),
        skip_download=not args.download,
        dry_run=args.dry_run,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
