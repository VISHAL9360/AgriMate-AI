# AgriMate FastAPI ML Service API Reference

> **Service:** `ml_platform.api.app:app` | **Default Base URL:** `http://127.0.0.1:8000`
> **Security:** Optional `X-API-Key` header (`ML_API_KEY` env var), `slowapi` rate limiting (`60/minute`), max image upload `10.0 MB`.

---

## Endpoints

| Method & Path | Description | Auth | Key Status Codes |
|---|---|---|---|
| `GET /health` | Readiness, device (`cpu`/`cuda`), loaded models & telemetry drift summary | Public | `200` |
| `GET /models` | List active crop classifier, crop-specific models & registry metadata | `X-API-Key` (if configured) | `200`, `401` |
| `GET /models/{crop}` | Training metadata, supported classes & known limitations for a crop | `X-API-Key` | `200`, `404` |
| `POST /predict/crop` | Stage 1 Quality Gate + Crop Identification + OOD Unsupported Crop detection | `X-API-Key` | `200`, `400`, `422`, `503` |
| `POST /predict/disease` | Crop-routed disease/pest/nutrient classification + calibration + OOD status | `X-API-Key` | `200`, `400`, `422`, `503` |
| `POST /predict/complete` | Full pipeline: Quality + Crop ID + Router + Disease + Condition Type + Severity check | `X-API-Key` | `200`, `400`, `422`, `503` |
| `POST /predict/severity` | Independent lesion severity estimation (`Severity unavailable` unless mask/head exists) | `X-API-Key` | `200`, `400`, `422` |
| `POST /predict/risk` | Weather + Indian regional calendar seasonal disease risk (`Low`/`Moderate`/`High`/`Insufficient data`) | `X-API-Key` | `200`, `422` |
| `GET /predictions/{request_id}` | Audit trace lookup by `AGR-REQ-*` identifier | `X-API-Key` | `200`, `404` |
| `POST /predict` | Compatibility alias forwarding cleanly to `_run_complete_diagnosis` | `X-API-Key` | `200`, `400`, `422`, `503` |

---

## Illustrative Schema Examples (Not Observed Real-World Performance)

### `POST /predict/complete` — Quality Rejected (`422`)
```json
{
  "request_id": "AGR-REQ-3F8A19C021",
  "status": "rejected",
  "prediction_status": "Needs better photograph",
  "image_quality": "Needs better photograph",
  "quality_details": {
    "suitable": false,
    "quality_status": "Needs better photograph",
    "issues": ["Excessive motion blur detected (laplacian=8.4)."],
    "instructions": ["Keep the leaf in focus and hold the phone steady."]
  },
  "expert_review_required": true,
  "supported_class_status": "rejected_quality_gate",
  "error": "Excessive motion blur detected (laplacian=8.4)."
}
```

### `POST /predict/complete` — Models Not Yet Trained (`503`)
```json
{
  "request_id": "AGR-REQ-7C1200AB94",
  "status": "model_unavailable",
  "prediction_status": "Model unavailable",
  "image_quality": "Acceptable",
  "severity": null,
  "severity_status": "Severity unavailable",
  "expert_review_required": true,
  "model_version": "unavailable",
  "dataset_version": "1.0.0",
  "supported_class_status": "unsupported_or_untrained",
  "error": "No validated crop identification weights are loaded in AGRIMATE_MODELS/crop_classifier/."
}
```

### `POST /predict/risk` (`200`)
```json
{
  "request_id": "AGR-REQ-9D11E0A210",
  "status": "completed",
  "crop": "Rice",
  "disease": "Rice Blast (Magnaporthe oryzae)",
  "location": "Thanjavur, Tamil Nadu",
  "prediction_period": "Month 10 (Tamil Nadu Samba)",
  "risk_category": "High",
  "risk_score": 0.85,
  "contributing_factors": [
    "Temperature 27.0°C within favorable [20.0–30.0°C] window.",
    "Relative humidity 88.0% >= 78.0% threshold.",
    "Active Indian calendar window (Tamil Nadu Samba, month 10)."
  ],
  "model_version": "agronomic-calendar-rules-v1.0",
  "data_limitations": [
    "Derived from verified ICAR/TNAU agro-meteorological rules; no multi-year Indian historical field incidence dataset exists locally.",
    "High environmental risk indicates favorable disease weather, NOT confirmed field infection."
  ]
}
```
