# AgriMate Model Evaluation Report

> **Report Date:** 2026-12-02 | **Dataset Version:** `1.0.0` | **Local Dataset Count (`AGRIMATE_DATA/splits/`):** `0` images

---

## 1. Honest Current Evaluation Status

> [!WARNING]
> **No Indian crop or disease classifier has real-world training or evaluation metrics in this repository yet.**
> Inspecting [AGRIMATE_DATASET_MANIFEST.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATASET_MANIFEST.json) and [AGRIMATE_DATASET_COVERAGE.csv](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATASET_COVERAGE.csv) confirms `0` training images, `0` validation images, `0` test images, and `0` external Indian field images on disk.

| Artifact / Model | Claim Status | Measured Accuracy / Macro F1 | Why |
|---|---|---|---|
| Legacy Keras `best_model.keras` (18 produce classes) | Untested locally | **Not evaluated locally** | `tensorflow` not installed in Python 3.13 & `archive (5)\dataset_clean_final` dataset absent |
| PyTorch Crop Identification Model (`crop_classifier`) | Pipeline Ready (`0` weights) | **Not trained** | `AGRIMATE_DATA/splits/train.csv` has `0` rows |
| Stage 1 Crop Disease Models (Rice, Tomato, Chilli) | Pipeline Ready (`0` weights) | **Not trained** | `0` images ingested locally |
| Architecture A vs B vs C Comparison (`architectures.py`) | Benchmarked in `pytest` on isolated synthetic fixtures | Verified code execution only (synthetic fixture) | Real benchmark table populates automatically once real dataset splits exist |
| Seasonal Risk Tabular Models (`seasonal_risk.py`) | Code Verified (LogReg/RF/XGBoost/LightGBM) | Verified on synthetic grouped table only | Multi-year historical Indian disease outbreak logs are not present in repo |

---

## 2. Metrics Produced Automatically Per Trained Model ([evaluator.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/evaluator.py))

When `ml_platform/run_training.py --train-available` runs on populated grouped splits, each model bundle emits:
- `validation_evaluation.json` & `test_evaluation.json`: Accuracy, Macro F1, Weighted F1, Macro Recall, Macro False-Negative Rate, Top-3 Accuracy, OvR AUROC, Expected Calibration Error (ECE), Brier Score, Risk-Coverage curves, OOD Rejection Rate, and weakest classes (`recall < 0.70` or `f1 < 0.70`).
- `*_per_class_metrics.csv`: Per-class support, precision, recall, F1, and FNR so rare diseases cannot hide behind overall accuracy.
- Visual plots (`matplotlib` PNG): confusion matrix heatmap, calibration reliability diagram, and train/validation loss + Macro F1 curves.
- `misclassified_examples`: Top error cases saved for agronomist error analysis.
