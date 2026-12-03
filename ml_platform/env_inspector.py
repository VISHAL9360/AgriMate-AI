"""Hardware, Python ML dependency, and Document 1 dataset readiness inspector."""
import csv
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import shutil
from typing import Any, Dict, List

import torch
import yaml


DEFAULT_CROP_ALIASES = {
    "paddy": "Rice / Paddy",
    "rice": "Rice / Paddy",
    "rice_paddy": "Rice / Paddy",
    "rice / paddy": "Rice / Paddy",
    "tomato": "Tomato",
    "chilli": "Chilli",
    "chili": "Chilli",
    "mirchi": "Chilli",
}


def canonical_crop_name(raw_crop: str, aliases: Dict[str, str] | None = None) -> str:
    """Resolve regional aliases (e.g. Paddy/Rice -> Rice / Paddy) using config + registry."""
    cleaned = (raw_crop or "").strip()
    low = cleaned.lower()
    lookup = {**DEFAULT_CROP_ALIASES, **({k.lower(): v for k, v in aliases.items()} if aliases else {})}
    return lookup.get(low, cleaned)


def canonical_crop_slug(raw_crop: str, aliases: Dict[str, str] | None = None) -> str:
    """Produce uniform filesystem-safe model directory key across trainer, router, and API."""
    canon = canonical_crop_name(raw_crop, aliases=aliases)
    return "_".join(part for part in canon.lower().replace("/", " ").replace("-", " ").split() if part)


def load_ml_config(config_path: Path | None = None) -> Dict[str, Any]:
    path = config_path or (Path(__file__).resolve().parent / "config.yaml")
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def resolve_ml_paths(config: Dict[str, Any], config_path: Path | None = None) -> Dict[str, Path]:
    base = (config_path or (Path(__file__).resolve().parent / "config.yaml")).parent
    resolved = {k: (base / v).resolve() for k, v in config.get("paths", {}).items()}
    resolved["repo_root"] = base.parent.resolve()
    return resolved


def detect_hardware_resources(probe_dir: Path | None = None) -> Dict[str, Any]:
    """Detect CUDA GPU/VRAM, CPU cores, system RAM, and free disk capacity cleanly."""
    target = probe_dir or Path(__file__).resolve().parent
    while not target.exists() and target != target.parent:
        target = target.parent
    disk = shutil.disk_usage(target)

    ram_gb = None
    try:
        import psutil  # type: ignore

        ram_gb = round(psutil.virtual_memory().total / (1024**3), 2)
    except Exception:
        if platform.system().lower() == "windows":
            try:
                import ctypes

                class MEMORYSTATUSEX(ctypes.Structure):
                    _fields_ = [
                        ("dwLength", ctypes.c_ulong),
                        ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong),
                        ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong),
                        ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong),
                        ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
                    ]

                stat = MEMORYSTATUSEX()
                stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
                ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))
                ram_gb = round(stat.ullTotalPhys / (1024**3), 2)
            except Exception:
                ram_gb = None

    cuda_ok = torch.cuda.is_available()
    gpus: List[Dict[str, Any]] = []
    if cuda_ok:
        for idx in range(torch.cuda.device_count()):
            props = torch.cuda.get_device_properties(idx)
            gpus.append(
                {
                    "index": idx,
                    "name": props.name,
                    "vram_gb": round(props.total_memory / (1024**3), 2),
                }
            )

    return {
        "os": f"{platform.system()} {platform.release()}",
        "python_version": platform.python_version(),
        "cpu_logical_cores": os.cpu_count() or 1,
        "ram_gb": ram_gb,
        "cuda_available": cuda_ok,
        "gpus": gpus,
        "recommended_device": "cuda" if cuda_ok else "cpu",
        "disk_free_gb": round(disk.free / (1024**3), 2),
        "disk_total_gb": round(disk.total / (1024**3), 2),
    }


def inspect_installed_libraries() -> Dict[str, str | None]:
    """Return exact versions of ML/serving dependencies or None if absent."""
    tracked = (
        "torch",
        "torchvision",
        "ultralytics",
        "scikit-learn",
        "xgboost",
        "lightgbm",
        "fastapi",
        "uvicorn",
        "pydantic",
        "scipy",
        "matplotlib",
        "seaborn",
        "tensorflow",
        "mlflow",
        "onnx",
        "onnxruntime",
        "albumentations",
        "timm",
        "slowapi",
    )
    installed = {
        d.metadata["Name"].lower(): d.version
        for d in importlib.metadata.distributions()
        if d.metadata and d.metadata.get("Name")
    }
    return {pkg: installed.get(pkg.lower()) for pkg in tracked}


def inspect_document1_readiness(paths: Dict[str, Path]) -> Dict[str, Any]:
    """Read Document 1 split CSVs & manifests to establish strictly honest sample counts per crop."""
    splits_dir = paths["splits_dir"]
    split_counts: Dict[str, int] = {}
    crop_class_counts: Dict[str, Dict[str, int]] = {}
    verified_counts: Dict[str, int] = {"expert_verified": 0, "adjudicated": 0, "unverified": 0}

    for sp in ("train", "validation", "test", "external_test"):
        csv_path = splits_dir / f"{sp}.csv"
        if not csv_path.exists():
            split_counts[sp] = 0
            continue
        with open(csv_path, encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        split_counts[sp] = len(rows)
        for row in rows:
            crop = (row.get("crop") or "Unknown").strip()
            cond = (row.get("condition") or "Unknown").strip()
            bucket = crop_class_counts.setdefault(crop, {})
            bucket[cond] = bucket.get(cond, 0) + 1
            vs = (row.get("verification_status") or "unverified").strip()
            verified_counts[vs] = verified_counts.get(vs, 0) + 1

    total_usable = sum(split_counts.values())
    trainable_crops = [
        crop
        for crop, conds in crop_class_counts.items()
        if len(conds) >= 2 and sum(conds.values()) >= 20
    ]

    return {
        "split_counts": split_counts,
        "total_usable_images": total_usable,
        "trainable_crops": sorted(trainable_crops),
        "crop_condition_counts": crop_class_counts,
        "verification_status_counts": verified_counts,
        "dataset_manifest_exists": paths["dataset_manifest"].exists(),
        "training_ready": total_usable >= 20 and len(trainable_crops) >= 1,
    }


def inspect_priority_crop_readiness(
    paths: Dict[str, Path],
    config: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    """Audit Stage 1 (Rice / Paddy, Tomato, Chilli) & Stage 2 readiness directly from Document 1 coverage CSV."""
    cfg = config or {}
    models_cfg = cfg.get("models", {})
    stage_1 = list(models_cfg.get("stage_1_priority_crops", ["Rice / Paddy", "Tomato", "Chilli"]))
    stage_2 = list(models_cfg.get("stage_2_priority_crops", ["Cotton", "Groundnut", "Maize", "Banana", "Sugarcane", "Brinjal", "Potato"]))
    min_crop_imgs = int(models_cfg.get("min_total_samples_per_crop_to_train", 20))

    coverage_csv = paths["repo_root"] / "AGRIMATE_DATASET_COVERAGE.csv"
    stage_summary: Dict[str, Any] = {"stage_1_priority": {}, "stage_2_expansion": {}, "extensible_registry_crops": 0}

    crop_reg = paths.get("crop_registry")
    if crop_reg and crop_reg.exists():
        reg_doc = json.loads(crop_reg.read_text(encoding="utf-8"))
        stage_summary["extensible_registry_crops"] = int(reg_doc.get("total_crops", len(reg_doc.get("crops", []))))

    by_crop: Dict[str, List[Dict[str, str]]] = {}
    if coverage_csv.exists():
        with open(coverage_csv, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                by_crop.setdefault(row["crop"], []).append(row)

    doc1_splits = inspect_document1_readiness(paths)

    def _summarize_crop(crop_name: str) -> Dict[str, Any]:
        cov_rows = by_crop.get(crop_name, [])
        avail_cov = sum(int(r.get("available_image_count") or 0) for r in cov_rows)
        verified_cov = sum(int(r.get("verified_image_count") or 0) for r in cov_rows)
        split_dist = doc1_splits["crop_condition_counts"].get(crop_name, {})
        total_split_imgs = sum(split_dist.values())
        ready = total_split_imgs >= min_crop_imgs and len(split_dist) >= 2
        return {
            "crop": crop_name,
            "slug": canonical_crop_slug(crop_name),
            "registered_conditions_in_taxonomy": len(cov_rows),
            "available_images_in_coverage": avail_cov,
            "verified_images_in_coverage": verified_cov,
            "images_in_splits": total_split_imgs,
            "trainable_now": ready,
            "blocking_reason": None if ready else f"Needs >= {min_crop_imgs} usable grouped images across >=2 classes (found {total_split_imgs}).",
        }

    for c in stage_1:
        stage_summary["stage_1_priority"][c] = _summarize_crop(c)
    for c in stage_2:
        stage_summary["stage_2_expansion"][c] = _summarize_crop(c)
    return stage_summary
