"""Tests for single-file Kaggle archive extraction & D-drive config resolution."""
import io
import json
from pathlib import Path
import zipfile

from PIL import Image
import yaml

from dataset_pipeline.import_kaggle_zip import import_archives


def _make_sample_png_bytes(color=(30, 140, 50)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (224, 224), color=color)
    # Add texture variation so contrast/blur checks stay realistic
    for x in range(40, 180, 10):
        for y in range(40, 180, 10):
            img.putpixel((x, y), (200, 180, 40))
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_import_kaggle_zip_extracts_discovers_classes_and_runs_pipeline(tmp_path: Path) -> None:
    cfg_dir = tmp_path / "dataset_pipeline"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    data_root = tmp_path / "AGRIMATE_DATA"
    drop_dir = data_root / "drop_zip_here"
    drop_dir.mkdir(parents=True, exist_ok=True)

    zip_path = drop_dir / "Top-Indian-Crop-Dataset.zip"
    png_bytes = _make_sample_png_bytes()
    with zipfile.ZipFile(zip_path, "w") as zf:
        zf.writestr("dataset/Rice___Leaf_Blast/img1.png", png_bytes)
        zf.writestr("dataset/Rice___Healthy/img2.png", png_bytes)

    cfg = {
        "dataset_version": "1.0.0",
        "project_name": "Test Import",
        "paths": {
            "data_root": str(data_root),
            "raw_public": str(data_root / "raw" / "public"),
            "raw_indian_field": str(data_root / "raw" / "indian_field"),
            "raw_expert_verified": str(data_root / "raw" / "expert_verified"),
            "drop_zip_dir": str(drop_dir),
            "processed_root": str(data_root / "processed"),
            "metadata_root": str(data_root / "metadata"),
            "annotations_root": str(data_root / "annotations"),
            "splits_root": str(data_root / "splits"),
            "reports_root": str(data_root / "reports"),
            "versions_root": str(data_root / "versions"),
            "label_mapping_file": str(data_root / "metadata" / "label_mapping.json"),
            "legacy_train_dataset": str(data_root / "raw" / "_unused"),
        },
        "storage": {"min_free_gb_for_download": 0.01},
        "quality": {
            "supported_extensions": [".jpg", ".jpeg", ".png", ".webp", ".bmp"],
            "min_resolution_px": 64,
            "hard_min_resolution_px": 32,
            "max_aspect_ratio": 4.0,
            "min_blur_variance": 1.0,
            "review_blur_variance": 5.0,
            "min_brightness": 10.0,
            "max_brightness": 245.0,
            "min_contrast_std": 2.0,
            "near_duplicate_hamming_threshold": 4,
        },
        "splitting": {"train_ratio": 0.7, "validation_ratio": 0.15, "test_ratio": 0.15, "random_seed": 42},
    }
    cfg_path = cfg_dir / "config.yaml"
    cfg_path.write_text(yaml.safe_dump(cfg), encoding="utf-8")

    out = import_archives(config_path=cfg_path, run_dataset_pipeline=True)
    assert out["status"] == "extracted"
    assert len(out["archives"]) == 1
    arch_info = out["archives"][0]
    assert arch_info["total_images"] == 2
    assert arch_info["folder_counts"] == {"Rice___Healthy": 1, "Rice___Leaf_Blast": 1}
    assert arch_info["unmapped_folder_count"] == 2

    discovered_path = Path(out["unmapped_folders_report"])
    assert discovered_path.exists()
    discovered = json.loads(discovered_path.read_text(encoding="utf-8"))
    assert "Rice___Leaf_Blast" in discovered["discovered_folders"]
    assert out["pipeline_summary"]["images_scanned"] == 2


def test_kaggle_bundle_catalog_and_dry_run(tmp_path: Path, monkeypatch) -> None:
    import dataset_pipeline.download_kaggle_bundle as dkb
    from dataset_pipeline.download_kaggle_bundle import download_bundle

    cfg_dir = tmp_path / "dataset_pipeline"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    data_root = tmp_path / "AGRIMATE_DATA"
    cfg = {
        "dataset_version": "1.0.0",
        "project_name": "Test Bundle",
        "paths": {
            "data_root": str(data_root),
            "raw_public": str(data_root / "raw" / "public"),
            "raw_indian_field": str(data_root / "raw" / "indian_field"),
            "raw_expert_verified": str(data_root / "raw" / "expert_verified"),
            "drop_zip_dir": str(data_root / "drop_zip_here"),
            "tabular_root": str(data_root / "tabular_and_other"),
            "processed_root": str(data_root / "processed"),
            "metadata_root": str(data_root / "metadata"),
            "annotations_root": str(data_root / "annotations"),
            "splits_root": str(data_root / "splits"),
            "reports_root": str(data_root / "reports"),
            "versions_root": str(data_root / "versions"),
            "label_mapping_file": str(data_root / "metadata" / "label_mapping.json"),
        },
    }
    cfg_path = cfg_dir / "config.yaml"
    cfg_path.write_text(yaml.safe_dump(cfg), encoding="utf-8")

    dry = download_bundle(config_path=cfg_path, tier="all", dry_run=True, min_free_gb=0.01)
    assert dry["status"] == "dry_run"
    assert dry["selected_count"] >= 20
    assert (data_root / "tabular_and_other" / "mandi_market_prices").exists()
    assert (data_root / "raw" / "public" / "severity_and_masks").exists()
    assert (data_root / "metadata" / "kaggle_catalog.json").exists()

    # Never hit live network inside unit tests: verify auth & disk guards deterministically
    monkeypatch.setattr(dkb, "check_kaggle_auth", lambda: {"ready": False, "kaggle_json_path": "mock"})
    no_auth = download_bundle(config_path=cfg_path, tier="priority", dry_run=False, min_free_gb=0.01)
    assert no_auth["status"] == "auth_required"

    monkeypatch.setattr(dkb, "check_kaggle_auth", lambda: {"ready": True, "kaggle_cli_cmd": ["kaggle"]})
    monkeypatch.setattr(dkb, "check_disk_space", lambda *_a, **_kw: {"ok": False, "free_gb": 1.0})
    low_disk = download_bundle(config_path=cfg_path, tier="priority", dry_run=False, min_free_gb=5.0)
    assert low_disk["status"] == "blocked_low_disk_space"

