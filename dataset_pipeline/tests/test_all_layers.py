"""Tests for all 5 AgriMate dataset & ML execution layers (masks, YOLO boxes, tabular ML, presets)."""
import csv
import io
import json
from pathlib import Path
import zipfile

import numpy as np
from PIL import Image
import yaml

from dataset_pipeline.execute_all_layers import execute_all_layers
from dataset_pipeline.layer2_severity_detection import (
    export_detection_boxes_to_yolo,
    process_segmentation_masks,
)
from dataset_pipeline.layer_presets import merge_recommended_label_mappings
from ml_platform.train_tabular_models import run_all_tabular_trainers


def _save_png(path: Path, arr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr).save(path, format="PNG")


def test_layer2_segmentation_masks_and_csv_detection_boxes(tmp_path: Path) -> None:
    masks_root = tmp_path / "raw" / "public" / "severity_and_masks" / "demo"
    # 0% affected, ~8% mild/early, ~45% severe
    clean = np.zeros((100, 100), dtype=np.uint8)
    early = np.zeros((100, 100), dtype=np.uint8)
    early[:20, :40] = 255  # 8%
    adv = np.zeros((100, 100), dtype=np.uint8)
    adv[:60, :75] = 255  # 45%

    _save_png(masks_root / "masks" / "img_0_mask.png", clean)
    _save_png(masks_root / "masks" / "img_1_mask.png", early)
    _save_png(masks_root / "masks" / "img_2_mask.png", adv)

    sev_out = tmp_path / "annotations" / "severity_labels" / "segmentation_severity.jsonl"
    sev_res = process_segmentation_masks(masks_root, sev_out)
    assert sev_res["masks_processed"] == 3
    assert sev_res["stage_counts"]["Healthy (0%)"] == 1
    assert sev_res["stage_counts"]["Stage 1 - Early / Mild (<=10%)"] == 1
    assert sev_res["stage_counts"]["Stage 3 - Advanced / Severe (30-60%)"] == 1

    # Bounding boxes CSV -> YOLO export
    raw_det = tmp_path / "raw" / "public" / "det_demo"
    raw_det.mkdir(parents=True, exist_ok=True)
    rgb = np.full((128, 128, 3), (40, 140, 50), dtype=np.uint8)
    for i in range(10):
        _save_png(raw_det / f"leaf_{i}.png", rgb)
    csv_path = raw_det / "train_labels.csv"
    with open(csv_path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["filename", "width", "height", "class", "xmin", "ymin", "xmax", "ymax"])
        for i in range(10):
            w.writerow([f"leaf_{i}.png", 128, 128, "Tomato Early blight leaf", 16, 16, 80, 96])

    yolo_dir = tmp_path / "annotations" / "bounding_boxes" / "yolo"
    data_yaml = tmp_path / "processed" / "detection" / "data.yaml"
    det_res = export_detection_boxes_to_yolo([raw_det], yolo_dir, data_yaml)
    assert det_res["files_written"] == 10
    assert det_res["boxes_exported"] == 10
    assert det_res["localization_readiness"]["ready_for_training"] is True
    assert data_yaml.exists()


def test_layer4_tabular_trainers_and_all_layers_orchestrator(tmp_path: Path) -> None:
    tabular_root = tmp_path / "AGRIMATE_DATA" / "tabular_and_other"
    (tabular_root / "crop_soil_npk").mkdir(parents=True, exist_ok=True)
    (tabular_root / "fertilizer").mkdir(parents=True, exist_ok=True)
    (tabular_root / "weather_yield_risk").mkdir(parents=True, exist_ok=True)

    # Synthetic NPK crop CSV (>=20 rows, 2+ classes)
    with open(tabular_root / "crop_soil_npk" / "crops.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["N", "P", "K", "temperature", "humidity", "ph", "rainfall", "label"])
        for i in range(24):
            lbl = "rice" if i % 2 == 0 else "tomato"
            n_val = 90 + (i % 5) if lbl == "rice" else 40 + (i % 5)
            w.writerow([n_val, 42, 43, 24.0 + (i % 4), 80.0, 6.5, 200.0 if lbl == "rice" else 70.0, lbl])

    with open(tabular_root / "fertilizer" / "fert.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Temparature", "Humidity", "Moisture", "Soil Type", "Crop Type", "Nitrogen", "Potassium", "Phosphorous", "Fertilizer Name"])
        for i in range(20):
            fert = "Urea" if i % 2 == 0 else "DAP"
            w.writerow([28, 70, 45, "Loamy" if i % 2 == 0 else "Clayey", "Paddy", 40 if fert == "Urea" else 15, 20, 35 if fert == "DAP" else 10, fert])

    models_root = tmp_path / "AGRIMATE_MODELS"
    tab_res = run_all_tabular_trainers(tabular_root, models_root)
    assert tab_res["crop_soil_npk"]["status"] == "trained"
    assert Path(tab_res["crop_soil_npk"]["artifact_path"]).exists()
    assert tab_res["fertilizer"]["status"] == "trained"
    assert Path(tab_res["fertilizer"]["artifact_path"]).exists()

    # Check end-to-end all-layers orchestrator cleanly
    data_root = tmp_path / "AGRIMATE_DATA"
    cfg_dir = tmp_path / "dataset_pipeline"
    ml_dir = tmp_path / "ml_platform"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    ml_dir.mkdir(parents=True, exist_ok=True)

    ds_cfg_path = cfg_dir / "config.yaml"
    ds_cfg_path.write_text(
        yaml.safe_dump(
            {
                "dataset_version": "1.0.0",
                "paths": {
                    "data_root": str(data_root),
                    "raw_public": str(data_root / "raw" / "public"),
                    "raw_indian_field": str(data_root / "raw" / "indian_field"),
                    "raw_expert_verified": str(data_root / "raw" / "expert_verified"),
                    "drop_zip_dir": str(data_root / "drop_zip_here"),
                    "tabular_root": str(tabular_root),
                    "processed_root": str(data_root / "processed"),
                    "metadata_root": str(data_root / "metadata"),
                    "annotations_root": str(data_root / "annotations"),
                    "splits_root": str(data_root / "splits"),
                    "reports_root": str(data_root / "reports"),
                    "versions_root": str(data_root / "versions"),
                    "label_mapping_file": str(data_root / "metadata" / "label_mapping.json"),
                    "legacy_train_dataset": str(data_root / "raw" / "_unused"),
                },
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
        ),
        encoding="utf-8",
    )
    ml_cfg_path = ml_dir / "config.yaml"
    ml_cfg_path.write_text(
        yaml.safe_dump(
            {
                "project": {"name": "agrimate", "version": "1.0.0", "seed": 42},
                "paths": {
                    "data_root": str(data_root),
                    "dataset_manifest": str(data_root / "metadata" / "dataset_manifest.json"),
                    "splits_dir": str(data_root / "splits"),
                    "crop_registry": str(data_root / "metadata" / "crop_registry.json"),
                    "disease_registry": str(data_root / "metadata" / "disease_registry.json"),
                    "pest_registry": str(data_root / "metadata" / "pest_registry.json"),
                    "deficiency_registry": str(data_root / "metadata" / "deficiency_registry.json"),
                    "regional_calendar": str(data_root / "metadata" / "regional_calendar_registry.json"),
                    "models_root": str(models_root),
                    "experiments_dir": str(models_root / "experiments"),
                    "reports_dir": str(models_root / "reports"),
                },
                "models": {"stage_1_priority_crops": ["Rice / Paddy", "Tomato", "Chilli"], "stage_2_priority_crops": ["Cotton"]},
            }
        ),
        encoding="utf-8",
    )

    out = execute_all_layers(ds_cfg_path, ml_cfg_path, extract_drop_zips=False, train_vision_if_ready=False)
    assert Path(out["report_path"]).exists()
    assert out["layer_4_tabular_ml"]["crop_soil_npk"]["status"] == "trained"
    assert out["label_mapping_update"]["total_mappings"] >= 30
