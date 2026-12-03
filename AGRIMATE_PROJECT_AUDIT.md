# AgriMate Project Audit
> **Audit Date:** 2026-12-02 | **Repository Root:** `c:\Users\Admin\OneDrive\Desktop\agri-main\agri-main`

---

## 1. Repository Structure & Existing Components

| Layer | Location | Implementation | Status |
|---|---|---|---|
| **Frontend** | [agri/agrimate/src/](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/src/App.jsx) | React 19, Vite 8, Tailwind CSS 3, Framer Motion, Recharts, Three.js | Present (`node_modules` not installed locally; `npm run build` not run) |
| **Backend API** | [agri/agrimate/backend/](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/server.js) | Node.js ESM, Express 5, Mongoose 8, JWT, Multer, Open-Meteo/OpenWeather, RAG + Gemini/Groq fallback, Unified Intelligence Engine | Present (`node_modules` not installed; `.env` not created; `server_log.txt` shows prior Atlas IP-whitelist error) |
| **ML Inference** | [predict_service.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/predict_service.py) | Flask HTTP service on `127.0.0.1:5050` with pre-inference quality checks, temperature calibration hook, confidence tiers, and Grad-CAM overlay | Present (`tensorflow` not installed in system Python 3.13; requires `tf_env` or TensorFlow install) |
| **ML Training** | [train.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/train.py) | TensorFlow/Keras `MobileNetV2` 2-phase transfer learning + group-manifest support + temperature scaling | Present (`archive (5)\dataset_clean_final` dataset directory is **missing** from repo) |
| **Saved Models** | `agri/agrimate/backend/ml_model/` | `best_model.keras` (25,897,603 B), `plant_disease_model.keras` (25,897,603 B), `class_names.json` (18 classes) | Present (Keras `3.14.1` MobileNetV2; covers 6 produce/crop types only) |

---

## 2. Existing Datasets & Model Artifacts

### Dataset Scan
A recursive scan of the entire repository found **zero agricultural dataset images**:
- The training directory referenced in [train.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/train.py) (`archive (5)\dataset_clean_final`) is **not present** in the repository.
- The only image files in the repository are 3 UI assets:
  - `agri/agrimate/src/assets/dashboard-bg.png` (1,113,642 bytes)
  - `agri/agrimate/src/assets/hero-bg.png` (802,091 bytes)
  - `agri/agrimate/src/assets/hero.png` (13,057 bytes)

### Existing Model Coverage ([class_names.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/ml_model/class_names.json))
The existing Keras model (`mobilenetv2_1.00_224`) covers **18 classes** across 6 produce/crop types:
- **Apple (5):** `Apple__Healthy`, `Apple__Rotten`, `Apple__black_rot`, `Apple__rust`, `Apple__scab`
- **Banana (2):** `Banana__Healthy`, `Banana__Rotten`
- **Bellpepper (2):** `Bellpepper__Healthy`, `Bellpepper__Rotten`
- **Carrot (2):** `Carrot__Healthy`, `Carrot__Rotten`
- **Cassava (5):** `Cassava__bacterial_blight`, `Cassava__brown_streak_disease`, `Cassava__green_mottle`, `Cassava__healthy`, `Cassava__mosaic_disease`
- **Cherry (2):** `Cherry__healthy`, `Cherry__powdery_mildew`

### Critical Gap for Indian Agriculture
The existing model **does not include** major Indian field crops highlighted across AgriMate's UI and advisories (Rice/Paddy, Wheat, Maize, Cotton, Groundnut, Sugarcane, Tomato, Chilli, Brinjal, Potato, Pulses, Oilseeds, Millets, Plantation/Spice crops).

---

## 3. System Hardware, Storage & Python Environment Audit

### Compute & Storage
- **CPU:** 12th Gen Intel(R) Core(TM) i5-1235U (10 cores, 12 logical processors)
- **RAM:** 15.69 GB
- **GPU:** Intel(R) Iris(R) Xe Graphics (integrated, 2048 MB shared adapter RAM; `nvidia-smi: not found` — **no CUDA GPU available**)
- **Storage (`C:`):** 198.33 GB total, **4.67 GB free**

> **Storage Risk Notice:** With only **4.67 GB free** on `C:`, downloading large multi-GB public datasets (such as full PlantVillage ~2+ GB raw/augmented or Kaggle Cassava ~15+ GB TFRecords/images) directly onto `C:` without cleanup or an external drive will exhaust disk space. Dataset ingestion scripts must verify available disk space prior to downloading/extracting any archive.

### Python Environment (`Python 3.13.3`)
- **Installed & Available:** `numpy 2.5.4`, `pandas 2.3.1`, `pillow 10.4.0`, `opencv-python 5.0.0.93`, `pydantic 2.14.3`, `scikit-learn 1.7.1`, `scipy 1.16.1`, `torch 2.14.1` (CPU), `torchvision 0.29.1`, `ultralytics 8.4.175`, `Flask 3.1.1`, `PyYAML 6.0.3`, `requests 2.34.2`, `pytest 9.1.1`.
- **Not Installed in System Python 3.13:** `tensorflow` (referenced in `run_all.bat` via `tf_env`, which is not inside this repo), `albumentations`, `ImageHash`, `dvc`.
- **Engineering Consequence:** The dataset engineering pipeline is built using installed libraries (`Pillow`, `opencv-python`, `numpy`, `pandas`, `pydantic`, `PyYAML`, `scikit-learn`, `requests`) with custom deterministic perceptual hashing (`dHash` via NumPy/Pillow) so the entire pipeline runs cleanly without requiring `ImageHash` or `albumentations`, while gracefully supporting `albumentations` / `dvc` if installed later.

---

## 4. Duplicate, Incomplete, or Legacy Items Noted

1. **Soil Analysis Backend (`routes/analysis.js`, `routes/soil.js`)**: Currently uses deterministic variant selection (`SOIL_REPORTS` / `SOIL_VARIANTS`), not a trained soil CNN or OCR parser for Soil Health Cards.
2. **Previous Missing-Dataset State**: `train.py` relies on an absent local folder (`archive (5)\dataset_clean_final`), and no dataset manifest, split CSVs, duplicate report, or per-image metadata previously existed.
3. **Node Dependencies & Secrets**: `agri/agrimate/node_modules`, `agri/agrimate/backend/node_modules`, and `agri/agrimate/backend/.env` are absent from the repository snapshot.
4. **Top-Level Documentation**: Root `README.md` describes a Python/FastAPI stack, whereas the actual API server is Node.js/Express 5 + Flask ML microservice.
