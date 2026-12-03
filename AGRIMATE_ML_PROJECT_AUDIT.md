# AgriMate ML Project Audit (Master Prompt 02)

> **Audit Date:** 2026-12-02 | **Repository Root:** `c:\Users\Admin\OneDrive\Desktop\agri-main\agri-main`

---

## 1. Existing ML & Serving Inventory

| Component | Path | Observed Implementation | Observed Status & Limitations |
|---|---|---|---|
| **Legacy Keras Inference** | [predict_service.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/predict_service.py) | Flask `3.1.1` on `127.0.0.1:5050`; MobileNetV2 224x224; EXIF transpose; quality checks; optional `temperature.json`; Grad-CAM | Cannot start on system Python `3.13.3` because `tensorflow` is not installed (`tf_env/` is absent); covers only a single flat 18-class classifier without hierarchical crop routing, OOD energy/embedding checks, localization, severity, or FastAPI endpoints |
| **Legacy Training Script** | [train.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/train.py) | TensorFlow/Keras MobileNetV2 2-phase training + optional `GROUP_MANIFEST_CSV` + scalar temperature fit | Fails immediately without external `DATASET_DIR` (`archive (5)\dataset_clean_final` does not exist); no multi-architecture comparison (Global vs Independent vs Hierarchical), no PyTorch support, no ONNX/quantization, no multi-label/detection/severity pipelines |
| **Saved Keras Models** | `agri/agrimate/backend/ml_model/` | `best_model.keras` (`25,897,603` B), `plant_disease_model.keras` (`25,897,603` B), [class_names.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/ml_model/class_names.json) | 18 classes across 6 produce types (`Apple`, `Banana`, `Bellpepper`, `Carrot`, `Cassava`, `Cherry`). **Missing major Indian crops** (`Rice/Paddy`, `Tomato`, `Chilli`, `Cotton`, `Groundnut`, `Maize`, `Sugarcane`, `Brinjal`, `Potato`). No `temperature.json` or independent evaluation test metrics exist |
| **Backend ML Integration** | [diseaseMl.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/diseaseMl.js) | Node.js ESM client calling ML endpoint (`ML_SERVICE_URL`), MIME/size guard, policy guard, traceability cache | **Bug discovered:** Lines 332–361 currently compute `severity` and `affectedArea` directly from classifier `confidence` (`confidence >= 85 -> 'High'`). Must be fixed so classifier confidence is never conflated with physical lesion severity |
| **Backend Seasonal Engine** | [seasonalDiseaseEngine.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/seasonalDiseaseEngine.js) | Rule-based thermal/humidity/rainfall risk scoring across 8 crops | Deterministic heuristic only; no tabular ML comparison baseline (LogReg / RF / XGBoost / LightGBM) or unified FastAPI `/predict/risk` endpoint |
| **Gateway Stack Reality Check** | [server.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/server.js) | Actual live backend is **Node.js `v24.4.1` (Express 5 + Mongoose 8)**; no Spring Boot service exists in repo (`Java 21.0.7` is installed on host) | FastAPI must integrate directly with the live Express backend **and** provide a compile-ready Spring Boot adapter for Java gateway adoption |

---

## 2. Document 1 Dataset & Manifest State

Inspected outputs from Document 1:
- **Crop Taxonomy ([AGRIMATE_CROP_REGISTRY.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_CROP_REGISTRY.json)):** `89` crops registered across Groups A–G.
- **Condition Registries:** `73` diseases ([AGRIMATE_DISEASE_REGISTRY.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DISEASE_REGISTRY.json)), `7` pests ([AGRIMATE_PEST_REGISTRY.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_PEST_REGISTRY.json)), `8` nutrient/stress/healthy/unknown entries ([AGRIMATE_NUTRIENT_STRESS_REGISTRY.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_NUTRIENT_STRESS_REGISTRY.json)).
- **Dataset Manifest ([AGRIMATE_DATASET_MANIFEST.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATASET_MANIFEST.json)):** `dataset_version: "1.0.0"`, `total_images: 0`, `verified_expert_images: 0`, `indian_field_images: 0`.
- **Splits (`AGRIMATE_DATA/splits/`):** `train.csv`, `validation.csv`, `test.csv`, `external_test.csv` exist with leakage checks verified (`passed: true`), currently containing **`0` image rows**.
- **Coverage ([AGRIMATE_DATASET_COVERAGE.csv](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATASET_COVERAGE.csv)):** `88` condition rows — all marked **`Data unavailable`**.

---

## 3. Compute & Python ML Environment Audit

| Resource / Library | Verified Local State | Impact on Architecture & Training |
|---|---|---|
| **CPU / RAM** | Intel Core i5-1235U (10C/12T), `15.69 GB` RAM | Supports lightweight backbones (`MobileNetV3`, `EfficientNet-B0`, `ConvNeXt-Tiny` fine-tuning on small batches) and smoke tests; large ViT/high-res full multi-crop sweeps require GPU |
| **GPU / CUDA** | Intel Iris Xe (no NVIDIA/CUDA GPU; `torch.cuda.is_available() == False`) | Training runs on CPU fallback with auto-throttled batch sizes (`batch_size <= 8–16` locally; mixed precision enabled automatically when CUDA is present) |
| **Free Storage (`C:`)** | `4.63 GB` free of `198.33 GB` | Insufficient local space to mirror full multi-GB raw archives (`PlantVillage`, `Cassava`); external storage/cleanup required before full-scale dataset download |
| **Installed ML/Serving Stack** | `torch 2.14.1`, `torchvision 0.29.1`, `ultralytics 8.4.175`, `scikit-learn 1.7.1`, `xgboost 3.2.0`, `lightgbm 4.6.0`, `fastapi 0.162.2`, `uvicorn 0.54.0`, `matplotlib 3.10.3`, `seaborn 0.13.2`, `slowapi 0.1.10`, `httpx 0.28.1` | Full PyTorch + FastAPI + Ultralytics + GBDT seasonal risk + TorchScript/INT8 optimization platform runs natively without missing dependencies |
| **Absent Optional Libraries** | `tensorflow`, `mlflow`, `onnx`, `onnxruntime`, `timm`, `albumentations` | Local MLflow-compatible JSON/CSV experiment store, `torchvision.transforms.v2` preprocessing, and TorchScript/INT8 quantization run natively; optional adapters activate automatically when those packages are installed |

---

## 4. Honest Readiness Verdict

Because **0 verified agricultural images** are present on disk in Document 1 manifests, **no crop or disease classifier is eligible to be claimed as trained or validated on real Indian field data** in this run. Every training, validation, test, calibration, OOD rejection, localization, severity, seasonal risk, and FastAPI serving module must be implemented and verified end-to-end via automated unit/integration smoke tests on isolated fixtures, cleanly ready for real data ingestion once `AGRIMATE_DATA/splits/*.csv` are populated.
