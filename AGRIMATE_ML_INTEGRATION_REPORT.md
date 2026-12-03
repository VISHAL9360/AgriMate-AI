# AgriMate ML Platform & Express Integration Report

> **Integration Date:** 2026-12-02 | **Authoritative Active Path:** `Express Backend (diseaseMl.js) -> FastAPI (/predict/complete) -> HierarchicalModelRouter -> Standardized JSON`

---

## 1. Unified Request & Response Architecture

- **Authoritative Active Registry ([modelRegistry.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/modelRegistry.js)):** Reads `AGRIMATE_MODELS/registry.json` + [AGRIMATE_DATASET_MANIFEST.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATA/metadata/dataset_manifest.json) as single source of truth (`sourceOfTruth: "agrimate-ml-platform"`). Legacy 18-class Keras artifacts (`agri/agrimate/backend/ml_model/best_model.keras`) remain untouched on disk and strictly isolated under `legacyKerasModel` (`deprecatedForIndianCrops: true`).
- **Standardized FastAPI Contract ([schemas.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/api/schemas.py)):** Every diagnosis route (`/predict/crop`, `/predict/disease`, `/predict/complete`, `/predict/severity`, `/predict`) returns consistent keys: `request_id`, `status`, `prediction_status`, `crop`, `crop_confidence`, `condition_type`, `predicted_condition`, `confidence`, `top3`, `evidence_tier`, `image_quality`, `quality_details`, `severity`, `severity_status`, `affected_area_pct`, `localization_status`, `expert_review_required`, `supported_class_status`, `model_version`, `dataset_version`, `latency_ms`, `limitations`, `error`.
- **Express Failure Integrity ([diseaseMl.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/diseaseMl.js), [routes/disease.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/routes/disease.js), [routes/analysis.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/routes/analysis.js), [routes/intelligence.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/routes/intelligence.js)):**
  - `503 Model unavailable`, `504 Timeout`, `401/403 Auth failure`, `429 Rate limited`, `502 Malformed payload` NEVER fall through to mock disease fallback and NEVER create fake `DiseaseAnalysis` database records.
  - `422 Quality rejected` returns structured farmer instructions immediately.
  - Offline demo simulation runs ONLY when unreachable AND `ALLOW_OFFLINE_DEMO_FALLBACK=true` outside production (`usedRealAI: false`, `predictionStatus: "Simulated"`, `severity: "Severity unavailable"`).
  - Duplicate cache (`dedupeCache`) keys cleanly on `${userId}:${imageHash}:${cropHint}` and **excludes** rejected/unavailable/transient error responses.
- **Bounded In-Memory Queue ([inferenceQueue.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/inferenceQueue.js)):** Enforces `MAX_CONCURRENT`, `MAX_PENDING` (`429` on overflow), `dedupeKey` active job deduplication, `ML_JOB_TIMEOUT_MS` per job, `getQueueStatus()`, ownership checks, and `30 min` TTL cleanup (documented non-persistent across restarts).

---

## 2. Live Cross-Process Verification

Executed real Node.js `v24.4.1` `diseaseMl.js` HTTP calls against a live `uvicorn` FastAPI ASGI server (`127.0.0.1:<ephemeral_port>`) backed by an isolated synthetic PyTorch `HierarchicalModelRouter` fixture ([test_express_fastapi_integration.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/tests/test_express_fastapi_integration.py)):
1. **Valid `Paddy` upload:** Resolved `"Paddy"` -> `"Rice / Paddy"`, returned HTTP `200`, `usedRealAI: true`, `X-Request-Id` roundtrip (`E2E-REQ-01`), honest severity (`Healthy` / `Severity unavailable`).
2. **Blurry upload:** Returned `rejected: true, status: 422` without bypassing quality checks.
3. **Unsupported crop (`Pineapple`):** Returned `unavailable: true, modelUnavailable: true, status: 503` without mock simulation.
4. **Invalid `X-API-Key`:** Returned `unavailable: true, status: 401`.
