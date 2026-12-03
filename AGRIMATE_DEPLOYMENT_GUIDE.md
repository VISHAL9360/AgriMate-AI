# AgriMate ML & Backend Deployment Guide

> **Supported Python:** `3.11 – 3.13` (verified on Python `3.13.3`) | **Node.js:** `v20+ / v24.4.1`

---

## 1. Python ML Environment Installation

```powershell
cd c:\Users\Admin\OneDrive\Desktop\agri-main\agri-main
python -m venv .venv_ml
.\.venv_ml\Scripts\Activate.ps1
pip install -r ml_platform/requirements.txt

# Include test tooling (pytest, httpx):
pip install -r ml_platform/requirements-dev.txt
```
Optional tooling (`mlflow`, `onnx`, `onnxruntime`, `albumentations`, `timm`, legacy `tensorflow`) is documented separately in [requirements-optional.txt](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/requirements-optional.txt).

---

## 2. Environment Configuration (Zero Secrets Committed)

1. **FastAPI ML Service ([ml_platform/.env.example](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/.env.example)):**
   ```powershell
   $env:AGRIMATE_ENV="production"          # Enforces fail-closed ML_API_KEY check
   $env:ML_API_KEY="<strong-random-key>"   # Required when AGRIMATE_ENV=production
   $env:ML_MAX_WORKERS="2"                 # Bounded inference thread pool size
   $env:ML_INFERENCE_TIMEOUT_SEC="15.0"
   # Set ML_INTERNAL_TEST_KEY only in controlled staging environments
   ```
2. **Express Backend ([agri/agrimate/backend/.env.example](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/.env.example)):**
   Copy `.env.example` to `agri/agrimate/backend/.env` and set `PORT=5001`, `NODE_ENV=production`, `JWT_SECRET`, `MONGODB_URI`, `ML_SERVICE_URL=http://127.0.0.1:8000`, `ML_API_KEY=<same secret as FastAPI>`, `ALLOW_OFFLINE_DEMO_FALLBACK=false`.

---

## 3. Startup & Health Verification Commands

```powershell
# 1. Start FastAPI ML Service (loopback / private network only)
uvicorn ml_platform.api.app:app --host 127.0.0.1 --port 8000

# 2. Check ML Health (expects api_key_configured: true in production)
Invoke-RestMethod http://127.0.0.1:8000/health

# 3. Install Express dependencies (if missing) & start Express Backend
cd agri\agrimate\backend
npm install
npm start

# 4. Run Automated Tests
npm test
cd ..\..\..
python -m pytest -v dataset_pipeline/tests/test_pipeline.py ml_platform/tests/test_ml_platform.py ml_platform/tests/test_express_fastapi_integration.py
```

---

## 4. Model Artifacts, Promotion & Rollback

- **Artifact Directory:** `AGRIMATE_MODELS/` (`crop_classifier/`, `disease_classifiers/<slug>/`, `registry.json`, `experiments/`, `monitoring/`).
- **Promotion Gate (`ml_platform/versioning_ml.py`):** Candidate models are verified via real artifact load + forward pass + `class_names.json` check + SHA-256 checksum + evaluation report existence + multi-metric Macro F1 / Recall / ECE gates before updating `registry.json`.
- **Rollback:** `rollback_model_version(models_root, slot_key)` re-validates and restores the last archived artifact cleanly.
- **Monitoring Retention:** `ProductionMonitor` rotates `predictions_log.jsonl` at `5 MB` (`max_log_bytes`) and isolates unverified farmer feedback from expert-verified retraining labels.
