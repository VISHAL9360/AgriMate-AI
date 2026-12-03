"""Single-archive Kaggle/public dataset importer for AgriMate (default target: D:\\AGRIMATE_DATA)."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys
from typing import Any, Dict, List, Optional
import zipfile

try:
    from .metadata_mapper import load_label_mapping
    from .registry_builder import (
        ensure_directory_tree,
        load_config,
        resolve_paths,
    )
    from .run_pipeline import run_pipeline
    from .source_registry import check_disk_space, safe_extract_archive
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from dataset_pipeline.metadata_mapper import load_label_mapping
    from dataset_pipeline.registry_builder import (
        ensure_directory_tree,
        load_config,
        resolve_paths,
    )
    from dataset_pipeline.run_pipeline import run_pipeline
    from dataset_pipeline.source_registry import check_disk_space, safe_extract_archive


ARCHIVE_SUFFIXES = (".zip", ".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz")


def _slugify(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip()).strip("_").lower()
    return cleaned or "kaggle_dataset"


def _strip_archive_suffix(filename: str) -> str:
    lower = filename.lower()
    for suf in sorted(ARCHIVE_SUFFIXES, key=len, reverse=True):
        if lower.endswith(suf):
            return filename[: -len(suf)]
    return Path(filename).stem


def _find_archives(drop_dir: Path) -> List[Path]:
    if not drop_dir.exists():
        return []
    found: List[Path] = []
    for p in sorted(drop_dir.iterdir()):
        if p.is_file() and p.name.lower().endswith(ARCHIVE_SUFFIXES):
            found.append(p)
    return found


def _summarize_extracted_folders(
    root: Path,
    image_exts: set[str],
    existing_mappings: Dict[str, Any],
) -> Dict[str, Any]:
    counts: Counter[str] = Counter()
    total_images = 0
    for p in root.rglob("*"):
        if p.is_file() and p.suffix.lower() in image_exts:
            counts[p.parent.name] += 1
            total_images += 1
    unmapped = {k: v for k, v in sorted(counts.items()) if k not in existing_mappings and k.lower() not in existing_mappings}
    return {
        "total_images": total_images,
        "folder_counts": dict(sorted(counts.items())),
        "unmapped_folder_count": len(unmapped),
        "unmapped_folders": unmapped,
    }


def import_archives(
    config_path: Path,
    explicit_zip: Optional[Path] = None,
    run_dataset_pipeline: bool = False,
) -> Dict[str, Any]:
    """Safely extract one or more single-file Kaggle archives into raw/public and inspect class folders."""
    config = load_config(config_path)
    paths = resolve_paths(config, config_path)
    ensure_directory_tree(paths)

    drop_dir = paths.get("drop_zip_dir") or (paths["data_root"] / "drop_zip_here")
    drop_dir.mkdir(parents=True, exist_ok=True)

    archives = [explicit_zip.resolve()] if explicit_zip is not None else _find_archives(drop_dir)
    if not archives:
        return {
            "status": "no_archives_found",
            "drop_zip_dir": str(drop_dir),
            "raw_public": str(paths["raw_public"]),
            "instruction": (
                f"Download a single .zip dataset from Kaggle and place it in '{drop_dir}', "
                f"then re-run: python dataset_pipeline/import_kaggle_zip.py --config {config_path}"
            ),
        }

    for arch in archives:
        if not arch.exists() or not arch.is_file():
            raise FileNotFoundError(f"Archive file does not exist: {arch}")
        if arch.suffix.lower() == ".zip" and not zipfile.is_zipfile(arch):
            return {
                "status": "invalid_or_incomplete_archive",
                "archive": str(arch),
                "reason": "Archive appears incomplete or corrupt (.zip header check failed). Re-download before extracting.",
            }

    min_free_gb = float(config.get("storage", {}).get("min_free_gb_for_download", 2.0))
    disk = check_disk_space(paths["raw_public"], min_free_gb=min_free_gb)
    if not disk["ok"]:
        return {
            "status": "blocked_low_disk_space",
            "disk": disk,
        }

    exts = {
        e.lower()
        for e in config.get("quality", {}).get("supported_extensions", [".jpg", ".jpeg", ".png", ".webp", ".bmp"])
    }
    label_doc = load_label_mapping(paths["label_mapping_file"])
    existing_mappings = label_doc.get("mappings", {})

    extracted_reports: List[Dict[str, Any]] = []
    all_unmapped: Dict[str, int] = {}

    for arch in archives:
        target_name = _slugify(_strip_archive_suffix(arch.name))
        dest_dir = paths["raw_public"] / target_name
        extracted_files = safe_extract_archive(arch, dest_dir)
        summary = _summarize_extracted_folders(dest_dir, exts, existing_mappings)
        all_unmapped.update(summary["unmapped_folders"])
        extracted_reports.append(
            {
                "archive": str(arch),
                "extracted_to": str(dest_dir),
                "extracted_file_count": len(extracted_files),
                **summary,
            }
        )

    template_path = paths["metadata_root"] / "discovered_unmapped_folders.json"
    template_payload = {
        "note": (
            "Review these discovered raw folder names and add verified condition_id or crop/condition entries "
            f"to '{paths['label_mapping_file']}' before running training."
        ),
        "discovered_folders": {
            folder: {
                "image_count": count,
                "condition_id": "REPLACE_WITH_CONDITION_ID_OR_REMOVE",
                "crop": "REPLACE_WITH_CROP_NAME",
                "condition_type": "fungal_disease",
                "condition": folder,
            }
            for folder, count in sorted(all_unmapped.items())
        },
    }
    template_path.parent.mkdir(parents=True, exist_ok=True)
    with open(template_path, "w", encoding="utf-8") as f:
        json.dump(template_payload, f, indent=2)

    result: Dict[str, Any] = {
        "status": "extracted",
        "disk": disk,
        "archives": extracted_reports,
        "label_mapping_file": str(paths["label_mapping_file"]),
        "unmapped_folders_report": str(template_path),
    }

    if run_dataset_pipeline:
        result["pipeline_summary"] = run_pipeline(config_path=config_path, skip_download=True, dry_run=False)

    return result


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Safely extract a single-file Kaggle dataset .zip into AgriMate raw/public and summarize class folders."
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path(__file__).resolve().parent / "config.d_drive.yaml",
        help="Path to dataset pipeline YAML config (default: config.d_drive.yaml on D:\\).",
    )
    parser.add_argument(
        "--zip",
        dest="zip_path",
        type=Path,
        default=None,
        help="Optional explicit path to a downloaded .zip/.tar.gz archive (otherwise scans drop_zip_here).",
    )
    parser.add_argument(
        "--run-pipeline",
        action="store_true",
        help="Also run dataset_pipeline after extraction to scan images, check quality, and build splits.",
    )
    args = parser.parse_args()

    out = import_archives(
        config_path=args.config.resolve(),
        explicit_zip=args.zip_path,
        run_dataset_pipeline=args.run_pipeline,
    )
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
