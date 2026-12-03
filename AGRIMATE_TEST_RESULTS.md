# AgriMate Verification & Test Results Report

> **Last Verified Run Date:** 2026-12-02 | **Note:** All ML model & integration tests use **isolated synthetic fixtures** in temporary test directories (`tmp_path`) purely to verify software correctness, security, and failure handling — **NOT** real Indian agricultural model accuracy.

---

## 1. Automated Software Test Matrix

| Suite | Scope Verified | Command | Result |
|---|---|---|---|
| **Backend JS Syntax Check** | `diseaseMl.js`, `inferenceQueue.js`, `modelRegistry.js`, `intelligenceEngine.js`, `routes/disease.js`, `routes/analysis.js`, `routes/intelligence.js`, `server.js` | `node --check <files>` | **Passed (`exit 0`)** |
| **Express Backend Unit Tests (`node:test`)** | Reachable `200` normalization, confidence!=severity guard, `503` model unavailable (no fake diagnosis), `504` timeout, `502` malformed JSON, offline fallback modes, `422` rejection, crop-scoped dedupe cache, legacy Keras isolation, bounded queue (overflow, dedupe, ownership, timeout, DB error) | `node --test agri/agrimate/backend/tests/backend.test.mjs` | **6 passed, 0 failed** (`~410 ms`) |
| **Document 1 Dataset Pipeline Tests (`pytest`)** | 89-crop / condition schemas, disk headroom check, zip-slip block, EXIF transpose, corrupt/blur/dHash dedupe, explicit `label_mapping.json`, CVAT XML + disagreement adjudication, zero-leakage grouped splits, honest 0-image readiness | `python -m pytest -v dataset_pipeline/tests/test_pipeline.py` | **7 passed, 0 failed** |
| **ML Platform & FastAPI Security Tests (`pytest`)** | `PretrainedWeightsUnavailableError` offline check (no silent random fallback), pre-training empty/corrupt/bad-label/starved-class checks, epoch checkpoint save & resume, multi-arch comparison + per-class calibration + OOD check, TorchScript/INT8 export, bundle validation + multi-metric promotion gate + rollback, rotating monitoring logs, prod fail-closed `ML_API_KEY`, removal of public quality bypass + `/internal/predict/complete` key, `413` bounded streaming, `429` rate limit, `504` timeout, corrupt model `503`, stale weather / invalid temp bounds, live `DataUnavailable` Priority Crops audit | `python -m pytest -v ml_platform/tests/test_ml_platform.py` | **8 passed, 0 failed** |
| **Live Express <-> FastAPI Cross-Process E2E (`pytest` + `node`)** | Real Node.js ESM `diseaseMl.js` over live localhost HTTP multipart -> `uvicorn` FastAPI -> `HierarchicalModelRouter` (`Paddy` `200`, blur `422`, unsupported crop `503`, bad `X-API-Key` `401`) | `python -m pytest -v ml_platform/tests/test_express_fastapi_integration.py` | **1 passed, 0 failed** |

**Combined Latest Totals:** **`6/6` Node.js tests passed** + **`16/16` Python tests passed** (`0` failures, `0` skipped).

---

## 2. Live CLI & Repository Boundary Checks

- `python ml_platform/run_training.py --train-available`: Exited `0`; inspected `AGRIMATE_DATA/splits/` (`0` images), verified `4.58 GB` free disk & CPU-only host, and cleanly blocked fake training (`"status": "blocked_no_verified_dataset"`).
- **Protected Directories Unmodified:** `agri/agrimate/src/` (frontend), `AGRIMATE_DATA/` datasets, `dataset_pipeline/`, and legacy `.keras` artifacts (`best_model.keras`, `plant_disease_model.keras`) were kept intact.

---

## 3. What Could NOT Be Tested Locally

- **Full Mongoose/MongoDB Express HTTP server end-to-end startup:** `agri/agrimate/backend/node_modules` and an active MongoDB Atlas/local server are not present on this host; Express route handlers (`routes/disease.js`, `routes/analysis.js`, `routes/intelligence.js`) were verified via `node --check` syntax validation plus isolated unit/integration tests on `diseaseMl.js`, `inferenceQueue.js`, and `modelRegistry.js`.
- **Real Indian Agricultural Dataset Accuracy & Field Validation:** Blocked until genuine public and Indian field datasets (`Rice / Paddy`, `Tomato`, `Chilli`, etc.) are provisioned onto sufficient storage (`AGRIMATE_DATA/`).
