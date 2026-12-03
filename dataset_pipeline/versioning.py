"""Dataset versioning, checksums, runtime environment detection, and manifest generation."""
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import platform
import shutil
import subprocess
from typing import Any, Dict, List

try:
    from .quality import compute_sha256
    from .source_registry import check_disk_space
except ImportError:  # pragma: no cover
    from quality import compute_sha256
    from source_registry import check_disk_space


def detect_runtime_capabilities(data_root: Path, min_free_gb: float = 2.0) -> Dict[str, Any]:
    """Inspect Python, ML framework, GPU, DVC, and storage availability safely."""
    caps: Dict[str, Any] = {
        "python_version": platform.python_version(),
        "os": f"{platform.system()} {platform.release()}",
        "disk": check_disk_space(data_root, min_free_gb=min_free_gb),
        "dvc_installed": shutil.which("dvc") is not None,
        "cuda_gpu_available": False,
        "gpu_devices": [],
        "libraries": {},
    }
    for pkg in ("numpy", "pandas", "PIL", "cv2", "pydantic", "sklearn", "yaml", "requests", "torch", "tensorflow", "albumentations", "imagehash"):
        caps["libraries"][pkg] = importlib.util.find_spec(pkg) is not None

    if caps["libraries"].get("torch"):
        try:
            import torch  # noqa: WPS433

            caps["cuda_gpu_available"] = bool(torch.cuda.is_available())
            if torch.cuda.is_available():
                caps["gpu_devices"] = [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())]
        except Exception:
            pass
    return caps


def _get_git_head(repo_root: Path) -> str | None:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if res.returncode == 0:
            return res.stdout.strip() or None
    except Exception:
        pass
    return None


def write_version_manifest(
    paths: Dict[str, Path],
    config: Dict[str, Any],
    records: List[Dict[str, Any]],
    split_summary: Dict[str, Any],
    quality_report: Dict[str, Any],
    runtime_caps: Dict[str, Any],
) -> Dict[str, Any]:
    """Generate versioned dataset manifests and checksums inside AGRIMATE_DATA and repo root."""
    version = str(config.get("dataset_version", "1.0.0"))
    repo_root = paths["repo_root"]

    tracked_files: Dict[str, str] = {}
    candidates = [
        paths["metadata_root"] / "crop_registry.json",
        paths["metadata_root"] / "disease_registry.json",
        paths["metadata_root"] / "pest_registry.json",
        paths["metadata_root"] / "deficiency_registry.json",
        paths["metadata_root"] / "images_metadata.jsonl",
        paths["splits_root"] / "train.csv",
        paths["splits_root"] / "validation.csv",
        paths["splits_root"] / "test.csv",
        paths["splits_root"] / "external_test.csv",
    ]
    for fp in candidates:
        if fp.exists():
            rel = fp.relative_to(repo_root).as_posix() if fp.is_relative_to(repo_root) else str(fp)
            tracked_files[rel] = compute_sha256(fp)

    verified_count = sum(1 for r in records if r.get("verification_status") in {"expert_verified", "adjudicated"})
    indian_field_count = sum(
        1
        for r in records
        if r.get("source_type") in {"field_collection", "expert_verified"}
        or (isinstance(r.get("geographic_origin"), str) and "india" in r["geographic_origin"].lower())
    )

    manifest = {
        "schema_version": "1.0.0",
        "dataset_version": version,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "git_commit": _get_git_head(repo_root),
        "runtime_capabilities": runtime_caps,
        "counts": {
            "total_images": len(records),
            "verified_expert_images": verified_count,
            "indian_field_images": indian_field_count,
            "usable_images": split_summary.get("usable_count", 0),
            "excluded_unusable_images": split_summary.get("excluded_unusable_count", 0),
            "splits": split_summary.get("split_counts", {}),
        },
        "quality_summary": {
            "acceptable": quality_report.get("quality_counts", {}).get("Acceptable", 0),
            "needs_review": quality_report.get("quality_counts", {}).get("Needs review", 0),
            "unusable": quality_report.get("quality_counts", {}).get("Unusable", 0),
            "duplicate_pairs": quality_report.get("duplicate_pairs_count", 0),
        },
        "leakage_check": split_summary.get("leakage_check", {}),
        "dvc_integration": {
            "dvc_cli_available": runtime_caps.get("dvc_installed", False),
            "status": "ready_when_images_added" if runtime_caps.get("dvc_installed") else "dvc_not_installed_json_manifest_active",
            "recommended_commands": ["dvc init", "dvc add AGRIMATE_DATA"],
        },
        "file_sha256_checksums": tracked_files,
    }

    targets = [
        paths["versions_root"] / f"v{version}_manifest.json",
        paths["metadata_root"] / "dataset_manifest.json",
        repo_root / "AGRIMATE_DATASET_MANIFEST.json",
    ]
    for target in targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
    return manifest
