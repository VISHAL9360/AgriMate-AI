# AgriMate API Security & Input Safety Report (Master Prompt 03)

> **Audit & Hardening Date:** 2026-12-02 | **Scope:** [ml_platform/api/app.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/api/app.py), [ml_platform/quality_gate.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/quality_gate.py), [agri/agrimate/backend/server.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/server.js), [agri/agrimate/backend/utils/diseaseMl.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/utils/diseaseMl.js)

---

## 1. Security Controls Implemented & Verified

| Control | Implementation | Verification Result |
|---|---|---|
| **Fail-Closed Production Auth** | `verify_api_key()` in `app.py` checks `AGRIMATE_ENV=production` / `require_api_key=true`; rejects missing `ML_API_KEY` with HTTP `503` (`health.status="misconfigured_missing_api_key"`) | Unit-tested in `test_fastapi_security_hardening_limits_timeout_and_stale_risk` (`503` without key, `401` on bad key) |
| **Constant-Time Secret Compare** | `hmac.compare_digest` used for both `X-API-Key` and `X-Internal-Test-Key` | Verified via `401` / `403` / `200` tests |
| **Removal of Public Quality Bypass** | Removed public `skip_quality` query bypass from `/predict/crop`, `/predict/disease`, `/predict/complete`, `/predict`; removed bypass forwarding in `diseaseMl.js` | Verified `?skip_quality=true` on `/predict/complete` STILL rejects blurry upload with `422`; bypass isolated behind `/internal/predict/complete` + `X-Internal-Test-Key` |
| **Bounded Streaming Upload** | `_read_bounded_upload()` reads 64 KB chunks up to `max_upload_mb`, aborting early with HTTP `413` before buffering large payloads into RAM | Unit-tested (`413 Payload Too Large` on >10 KB limit) |
| **Magic Header & Decompression Bomb Cap** | `_has_valid_magic_header()` checks JPEG/PNG/WebP/BMP signatures + `Image.MAX_IMAGE_PIXELS = 25_000_000` (`DecompressionBombError` caught -> `400 Unsupported image`) | Unit-tested on invalid/corrupt uploads |
| **Non-Blocking Bounded Inference** | `ThreadPoolExecutor(max_workers)` + `asyncio.Semaphore` + `asyncio.wait_for(..., timeout)` prevents blocking asyncio event loop (`504` on timeout) | Unit-tested (`504` forced timeout test passes) |
| **Rate Limiting & Correlation Tracking** | `slowapi` (`60/minute` default), `X-Request-Id` header propagation (`_resolve_req_id`) & Express CORS allow-list | Unit-tested (`429` returned on 3rd rapid request under `2/minute` config; `X-Request-Id` roundtrips) |
| **Log Sanitization** | `ProductionMonitor.record_prediction` strips raw image bytes/base64 overlays; Express prod handler hides stack traces when `NODE_ENV=production` | Verified by code audit & bounded telemetry rotation test |

---

## 2. Remaining Production Operational Requirements

1. **Secrets Management:** Populate strong random `JWT_SECRET`, `ML_API_KEY`, and `ML_INTERNAL_TEST_KEY` cleanly in environment variables outside source control.
2. **HTTPS / Network Perimeter:** Run FastAPI strictly on loopback / private VPC (`127.0.0.1:8000`) behind the Express/gateway TLS terminator so clients never reach FastAPI directly.
3. **Node Dependencies Not Installed Locally:** Live full-Express-router startup (`express`, `mongoose`) could not run locally because `agri/agrimate/backend/node_modules` and MongoDB credentials are absent on this host.
