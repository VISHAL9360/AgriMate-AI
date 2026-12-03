"""Dataset source registration, license validation, disk checks, and safe extraction."""
from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import tarfile
from typing import Any, Dict, List, Optional
import zipfile

try:
    import requests
except ImportError:  # pragma: no cover
    requests = None


PERMISSIVE_LICENSES = ("cc0", "cc by 4.0", "cc-by-4.0", "mit", "apache-2.0", "public domain")
RESTRICTED_OR_REVIEW_KEYWORDS = (
    "non-commercial",
    "academic",
    "competition",
    "ieee",
    "verify",
    "unknown",
    "proprietary",
)


def check_disk_space(target_dir: Path, min_free_gb: float = 2.0) -> Dict[str, Any]:
    """Return available disk space details and whether threshold is met."""
    probe = target_dir if target_dir.exists() else target_dir.parent
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    usage = shutil.disk_usage(probe)
    free_gb = round(usage.free / (1024**3), 2)
    total_gb = round(usage.total / (1024**3), 2)
    ok = free_gb >= min_free_gb
    reason = None if ok else (
        f"Free disk space ({free_gb} GB) is below required minimum ({min_free_gb} GB) for automated downloads."
    )
    return {
        "path_checked": str(probe),
        "free_gb": free_gb,
        "total_gb": total_gb,
        "required_min_free_gb": float(min_free_gb),
        "ok": ok,
        "reason": reason,
    }


def validate_source_license(license_str: Optional[str]) -> Dict[str, Any]:
    """Evaluate license string without assuming commercial redistributability."""
    raw = (license_str or "").strip()
    lower = raw.lower()
    if not raw:
        return {"license": None, "status": "needs_review", "commercial_safe": False, "note": "Missing license."}
    if any(k in lower for k in RESTRICTED_OR_REVIEW_KEYWORDS):
        return {
            "license": raw,
            "status": "needs_review",
            "commercial_safe": False,
            "note": "Check redistribution/commercial terms before deploying weights commercially.",
        }
    if any(k in lower for k in PERMISSIVE_LICENSES):
        return {
            "license": raw,
            "status": "verified_open",
            "commercial_safe": True,
            "note": "Open license; preserve upstream attribution requirements.",
        }
    return {
        "license": raw,
        "status": "needs_review",
        "commercial_safe": False,
        "note": "Unrecognized license string; manual legal verification required.",
    }


def safe_extract_archive(archive_path: Path, dest_dir: Path) -> List[Path]:
    """Extract .zip or .tar* archives while blocking path-traversal (zip-slip)."""
    dest_root = dest_dir.resolve()
    dest_root.mkdir(parents=True, exist_ok=True)
    extracted: List[Path] = []
    suffixes = "".join(archive_path.suffixes).lower()

    if suffixes.endswith(".zip"):
        with zipfile.ZipFile(archive_path, "r") as zf:
            for member in zf.infolist():
                target = (dest_root / member.filename).resolve()
                if not target.is_relative_to(dest_root):
                    raise ValueError(f"Unsafe zip member path blocked: {member.filename}")
                zf.extract(member, dest_root)
                if not member.is_dir():
                    extracted.append(target)
        return extracted

    if suffixes.endswith((".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz")):
        with tarfile.open(archive_path, "r:*") as tf:
            for member in tf.getmembers():
                target = (dest_root / member.name).resolve()
                if not target.is_relative_to(dest_root):
                    raise ValueError(f"Unsafe tar member path blocked: {member.name}")
            tf.extractall(dest_root, filter="data")
            for member in tf.getmembers():
                if member.isfile():
                    extracted.append((dest_root / member.name).resolve())
        return extracted

    raise ValueError(f"Unsupported archive format: {archive_path.name}")


def download_explicit_source(
    url: str,
    dest_file: Path,
    min_free_gb: float = 2.0,
    timeout_seconds: int = 30,
) -> Dict[str, Any]:
    """Download an explicit public archive URL only after disk headroom check."""
    disk = check_disk_space(dest_file.parent, min_free_gb=min_free_gb)
    if not disk["ok"]:
        return {"status": "skipped_low_disk", "url": url, "dest_file": str(dest_file), "reason": disk["reason"]}
    if requests is None:
        return {"status": "skipped_no_requests", "url": url, "dest_file": str(dest_file), "reason": "requests not installed."}

    dest_file.parent.mkdir(parents=True, exist_ok=True)
    try:
        with requests.get(url, stream=True, timeout=timeout_seconds) as resp:
            resp.raise_for_status()
            with open(dest_file, "wb") as out:
                for chunk in resp.iter_content(chunk_size=65536):
                    if chunk:
                        out.write(chunk)
        return {"status": "downloaded", "url": url, "dest_file": str(dest_file), "bytes": dest_file.stat().st_size}
    except Exception as exc:
        return {"status": "failed", "url": url, "dest_file": str(dest_file), "reason": str(exc)}


def inspect_local_sources(
    paths: Dict[str, Path],
    public_inventory: List[Dict[str, Any]],
    config: Dict[str, Any],
    skip_download: bool = True,
    explicit_urls: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """Audit raw source directories, legacy path, license terms, and disk headroom."""
    min_free_gb = float(config.get("storage", {}).get("min_free_gb_for_download", 2.0))
    disk = check_disk_space(paths["data_root"], min_free_gb=min_free_gb)
    exts = {e.lower() for e in config.get("quality", {}).get("supported_extensions", [".jpg", ".jpeg", ".png", ".webp", ".bmp"])}

    def _count_files(directory: Path) -> Dict[str, int]:
        if not directory.exists():
            return {"exists": False, "images": 0, "archives": 0}
        imgs = 0
        archives = 0
        for p in directory.rglob("*"):
            if p.is_file():
                s = "".join(p.suffixes).lower()
                if p.suffix.lower() in exts:
                    imgs += 1
                elif s.endswith((".zip", ".tar", ".tar.gz", ".tgz")):
                    archives += 1
        return {"exists": True, "images": imgs, "archives": archives}

    raw_counts = {
        "public": _count_files(paths["raw_public"]),
        "indian_field": _count_files(paths["raw_indian_field"]),
        "expert_verified": _count_files(paths["raw_expert_verified"]),
        "legacy_train_dataset": _count_files(paths["legacy_train_dataset"]),
    }

    download_events: List[Dict[str, Any]] = []
    if explicit_urls and not skip_download:
        for item in explicit_urls:
            target = paths["raw_public"] / item["filename"]
            ev = download_explicit_source(item["url"], target, min_free_gb=min_free_gb)
            download_events.append(ev)

    dataset_audit: List[Dict[str, Any]] = []
    for ds in public_inventory:
        slug = ds["dataset_name"].lower().split("(")[0].strip().replace(" ", "_")
        local_dir_match = any(slug[:10] in p.name.lower() for p in paths["raw_public"].glob("*")) if paths["raw_public"].exists() else False
        lic = validate_source_license(ds.get("license"))
        dataset_audit.append(
            {
                "dataset_name": ds["dataset_name"],
                "source": ds["source"],
                "download_location": ds["download_location"],
                "is_indian_field_data": ds["is_indian_field_data"],
                "license_check": lic,
                "local_status": "downloaded" if local_dir_match else "not_downloaded",
                "action_note": (
                    "Local directory detected in raw/public."
                    if local_dir_match
                    else (
                        "Skipped automated download (low disk space or manual portal auth required)."
                        if (not disk["ok"] or skip_download)
                        else "Requires explicit manual portal download / API credential."
                    )
                ),
            }
        )

    summary = {
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "disk_check": disk,
        "raw_directory_counts": raw_counts,
        "download_events": download_events,
        "public_dataset_audit": dataset_audit,
    }
    out_path = paths["metadata_root"] / "source_registry_audit.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    return summary
