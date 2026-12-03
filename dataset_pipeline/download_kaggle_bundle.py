"""Batch Kaggle dataset resolver & downloader for AgriMate on D:\\AGRIMATE_DATA."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Optional

try:
    from .registry_builder import ensure_directory_tree, load_config, resolve_paths
    from .source_registry import check_disk_space, safe_extract_archive
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from dataset_pipeline.registry_builder import ensure_directory_tree, load_config, resolve_paths
    from dataset_pipeline.source_registry import check_disk_space, safe_extract_archive


DEFAULT_CATALOG = Path(__file__).resolve().parent / "kaggle_catalog.json"
DEFAULT_CONFIG = Path(__file__).resolve().parent / "config.d_drive.yaml"

EXTRA_D_DRIVE_SUBDIRS = [
    "raw/public/pests",
    "raw/public/nutrient_deficiency",
    "raw/public/severity_and_masks",
    "raw/public/soil_images",
    "tabular_and_other/crop_soil_npk",
    "tabular_and_other/fertilizer",
    "tabular_and_other/weather_yield_risk",
    "tabular_and_other/mandi_market_prices",
    "tabular_and_other/qa_multilingual_text",
]


def ensure_extended_data_tree(paths: Dict[str, Path]) -> List[str]:
    """Ensure standard image folders plus severity, pest, nutrient, and tabular directories exist."""
    ensure_directory_tree(paths)
    data_root = paths["data_root"]
    created: List[str] = []
    for rel in EXTRA_D_DRIVE_SUBDIRS:
        target = data_root / rel
        target.mkdir(parents=True, exist_ok=True)
        created.append(str(target))
    drop_dir = paths.get("drop_zip_dir") or (data_root / "drop_zip_here")
    drop_dir.mkdir(parents=True, exist_ok=True)
    created.append(str(drop_dir))
    return created


def _resolve_kaggle_cmd() -> Optional[List[str]]:
    """Locate Kaggle CLI either on PATH, Python Scripts dirs, or via python -m kaggle.cli."""
    on_path = shutil.which("kaggle")
    if on_path:
        return [on_path]
    user_scripts = (
        Path.home()
        / "AppData"
        / "Roaming"
        / "Python"
        / f"Python{sys.version_info.major}{sys.version_info.minor}"
        / "Scripts"
        / "kaggle.exe"
    )
    sys_scripts = Path(sys.executable).resolve().parent / "Scripts" / "kaggle.exe"
    for candidate in (user_scripts, sys_scripts, Path(sys.executable).resolve().parent / "kaggle.exe"):
        if candidate.exists():
            return [str(candidate)]
    try:
        import importlib.util

        if importlib.util.find_spec("kaggle") is not None:
            return [sys.executable, "-m", "kaggle.cli"]
    except Exception:
        pass
    return None


def check_kaggle_auth() -> Dict[str, Any]:
    """Verify Kaggle CLI binary and user API credentials without inventing or bypassing auth."""
    kaggle_cmd = _resolve_kaggle_cmd()
    kaggle_dir = Path.home() / ".kaggle"
    kaggle_json = kaggle_dir / "kaggle.json"
    access_token = kaggle_dir / "access_token"
    credentials_json = kaggle_dir / "credentials.json"
    env_ok = bool(os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY")) or bool(
        os.environ.get("KAGGLE_API_TOKEN")
    )
    creds_ok = kaggle_json.exists() or access_token.exists() or credentials_json.exists() or env_ok
    return {
        "kaggle_cli_found": bool(kaggle_cmd),
        "kaggle_cli_path": " ".join(kaggle_cmd) if kaggle_cmd else None,
        "kaggle_cli_cmd": kaggle_cmd,
        "kaggle_json_path": str(kaggle_json),
        "access_token_path": str(access_token),
        "credentials_json_path": str(credentials_json),
        "credentials_configured": creds_ok,
        "ready": bool(kaggle_cmd and creds_ok),
    }


def _select_entries(catalog: Dict[str, Any], tier: str, ids: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    items = list(catalog.get("datasets", []))
    if ids:
        wanted = {x.strip().lower() for x in ids}
        return [d for d in items if d["id"].lower() in wanted]
    if tier == "all":
        return items
    return [d for d in items if d.get("tier") == tier]


def _extract_archives_in_dir(dest_dir: Path, delete_archives: bool = False) -> List[str]:
    extracted_zips: List[str] = []
    for arch in sorted(dest_dir.glob("*.zip")):
        safe_extract_archive(arch, dest_dir)
        extracted_zips.append(str(arch))
        if delete_archives:
            arch.unlink(missing_ok=True)
    return extracted_zips


def _search_live_kaggle_slug(kaggle_cmd: List[str], query: str) -> Optional[str]:
    """Query Kaggle live API for top dataset slug matching a search query (never hardcode unverified slugs)."""
    proc = subprocess.run(
        [*kaggle_cmd, "datasets", "list", "-s", query, "--sort-by", "votes", "--csv"],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0:
        return None
    lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
    if len(lines) < 2:
        return None
    # CSV header starts with ref,...
    ref = lines[1].split(",", 1)[0].strip().strip('"')
    return ref if "/" in ref else None


def download_bundle(
    config_path: Path = DEFAULT_CONFIG,
    catalog_path: Path = DEFAULT_CATALOG,
    tier: str = "priority",
    ids: Optional[List[str]] = None,
    dry_run: bool = False,
    min_free_gb: float = 5.0,
    keep_zips: bool = False,
) -> Dict[str, Any]:
    """Download and safely extract selected Kaggle datasets into D:\\AGRIMATE_DATA."""
    cfg = load_config(config_path)
    paths = resolve_paths(cfg, config_path)
    dirs_created = ensure_extended_data_tree(paths)

    with open(catalog_path, encoding="utf-8") as f:
        catalog = json.load(f)

    # Mirror catalog cleanly into metadata dir for traceability
    meta_catalog_path = paths["metadata_root"] / "kaggle_catalog.json"
    meta_catalog_path.parent.mkdir(parents=True, exist_ok=True)
    with open(meta_catalog_path, "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2)

    selected = _select_entries(catalog, tier=tier, ids=ids)
    disk = check_disk_space(paths["data_root"], min_free_gb=min_free_gb)
    auth = check_kaggle_auth()

    if dry_run:
        return {
            "status": "dry_run",
            "data_root": str(paths["data_root"]),
            "disk": disk,
            "kaggle_auth": auth,
            "selected_count": len(selected),
            "selected_datasets": [
                {
                    "id": d["id"],
                    "title": d["title"],
                    "tier": d["tier"],
                    "category": d["category"],
                    "format": d["format"],
                    "kaggle_type": d["kaggle_type"],
                    "kaggle_ref": d.get("kaggle_ref"),
                    "search_query": d.get("search_query"),
                    "target_dir": str((paths["data_root"] / d["target_subdir"]).resolve()),
                }
                for d in selected
            ],
            "extended_dirs_ready": len(dirs_created),
        }

    if not auth["ready"]:
        return {
            "status": "auth_required",
            "data_root": str(paths["data_root"]),
            "disk": disk,
            "kaggle_auth": auth,
            "how_to_enable": [
                "1. Option A (Easiest): Run 'C:\\Users\\Admin\\AppData\\Roaming\\Python\\Python313\\Scripts\\kaggle.exe auth login' (or python -m kaggle.cli auth login) in your browser.",
                f"2. Option B: Create New Token on https://www.kaggle.com/settings/api and save kaggle.json / access_token under {Path.home() / '.kaggle'}",
                f"3. Re-run: python dataset_pipeline/download_kaggle_bundle.py --tier {tier}",
            ],
            "catalog_saved_to": str(meta_catalog_path),
        }

    if not disk["ok"]:
        return {"status": "blocked_low_disk_space", "disk": disk}

    kaggle_cmd = auth["kaggle_cli_cmd"]
    results: List[Dict[str, Any]] = []
    for entry in selected:
        cur_disk = check_disk_space(paths["data_root"], min_free_gb=min_free_gb)
        if not cur_disk["ok"]:
            results.append({"id": entry["id"], "status": "stopped_low_disk_space", "disk": cur_disk})
            break

        dest_dir = (paths["data_root"] / entry["target_subdir"]).resolve()
        dest_dir.mkdir(parents=True, exist_ok=True)
        k_type = entry.get("kaggle_type", "dataset")
        k_ref = entry.get("kaggle_ref")

        if k_type == "dataset" and not k_ref and entry.get("search_query"):
            k_ref = _search_live_kaggle_slug(kaggle_cmd, entry["search_query"])

        if not k_ref:
            results.append(
                {
                    "id": entry["id"],
                    "status": "needs_manual_search",
                    "search_query": entry.get("search_query"),
                    "target_dir": str(dest_dir),
                }
            )
            continue

        cmd = (
            [*kaggle_cmd, "competitions", "download", "-c", k_ref, "-p", str(dest_dir)]
            if k_type == "competition"
            else [*kaggle_cmd, "datasets", "download", "-d", k_ref, "-p", str(dest_dir)]
        )
        print(f"[download_kaggle_bundle] Downloading {entry['id']} ({k_ref}) -> {dest_dir} ...", file=sys.stderr, flush=True)
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0:
            results.append(
                {
                    "id": entry["id"],
                    "kaggle_ref": k_ref,
                    "status": "download_failed",
                    "stderr": (proc.stderr or proc.stdout).strip()[:400],
                }
            )
            continue

        extracted = _extract_archives_in_dir(dest_dir, delete_archives=not keep_zips)
        results.append(
            {
                "id": entry["id"],
                "kaggle_ref": k_ref,
                "status": "downloaded_and_extracted",
                "target_dir": str(dest_dir),
                "archives_extracted": extracted,
            }
        )

    return {
        "status": "completed",
        "data_root": str(paths["data_root"]),
        "disk": check_disk_space(paths["data_root"], min_free_gb=min_free_gb),
        "results": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="AgriMate Kaggle multi-modal dataset downloader for D:\\AGRIMATE_DATA.")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    parser.add_argument("--catalog", type=Path, default=DEFAULT_CATALOG)
    parser.add_argument(
        "--tier",
        choices=["priority", "images", "severity", "tabular", "expansion", "goat_tabular", "goat_vision", "all"],
        default="priority",
        help="Which dataset tier to target.",
    )
    parser.add_argument("--ids", nargs="*", default=None, help="Specific dataset IDs from kaggle_catalog.json.")
    parser.add_argument("--dry-run", action="store_true", help="Inspect catalog, target D:\\ folders, disk, and Kaggle auth without downloading.")
    parser.add_argument("--min-free-gb", type=float, default=5.0, help="Stop downloading if free disk drops below this GB threshold.")
    parser.add_argument("--keep-zips", action="store_true", help="Keep original .zip archives after extraction (off by default to save D:\\ space).")
    args = parser.parse_args()

    out = download_bundle(
        config_path=args.config.resolve(),
        catalog_path=args.catalog.resolve(),
        tier=args.tier,
        ids=args.ids,
        dry_run=args.dry_run,
        min_free_gb=args.min_free_gb,
        keep_zips=args.keep_zips,
    )
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
