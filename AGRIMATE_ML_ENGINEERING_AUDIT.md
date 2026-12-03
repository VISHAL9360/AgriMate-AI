# AgriMate ML Engineering Baseline Audit (Master Prompt 03 — Phase 1)

> **Audit Date:** 2026-12-02 | **Scope:** `ml_platform/`, `train.py`, `predict_service.py`, `AGRIMATE_MODELS/`, dependencies

---

## 1. Existing ML Assets & Responsibilities

- **Legacy TensorFlow Artifact (`agri/agrimate/backend/ml_model/`):** `best_model.keras` (`25,897,603` B), `plant_disease_model.keras`, `class_names.json` (18 produce classes only; `tensorflow` absent in Python 3.13.3). Kept untouched for legacy archival compatibility, decoupled cleanly from the active PyTorch hierarchical platform.
- **Modular PyTorch Platform (`ml_platform/`):** Already provides clean skeletons for backbones, quality gate, data loader, 3-architecture comparator, calibration/OOD, localization/severity, seasonal risk, optimizer, versioning, monitoring, and FastAPI app.

---

## 2. Specific Technical Weaknesses Identified in Baseline Audit

| Module | Issue Found | Remediation Planned |
|---|---|---|
| [ml_platform/config.yaml](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/config.yaml) & [backbones.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/backbones.py) | `pretrained_default: false` by default; `build_backbone_classifier()` silently catches weight-loading errors and substitutes random weights even when `pretrained=True` was requested. | Default `pretrained_default: true` for production backbones; explicit `offline_mode`; detect local cached weights cleanly; raise explicit error instead of silent random fallback; record exact `initialization_mode`. |
| [ml_platform/trainer.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/trainer.py) | Missing comprehensive pre-training checks (`validate_training_inputs`: missing files, corrupt unreadable images, invalid/unknown labels, missing classes, <min samples); lacks per-epoch checkpointing & `resume_from` recovery after interruption. | Add strict pre-training validator, save per-epoch `checkpoint_latest.pt` (model, optimizer, scheduler, best score, epoch, history), support `resume_from`, log initialization & latency cleanly. |
| [ml_platform/calibration_ood.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/calibration_ood.py) | Lacks per-class calibration diagnostics (per-class ECE & support), OOD threshold version metadata, and explicit `ood_validated` evaluation flag against unseen OOD sets. | Add per-class ECE diagnostics, `evaluate_ood_rejection()` ROC/AUROC on OOD challenge splits, versioned thresholds, and explicit `ood_validated: false` when unverified. |
| [ml_platform/localization_severity.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/localization_severity.py) | Has severity mask calculation and YOLO box readiness check, but lacks unified `predict_localization()` contract returning explicit `"Localization unavailable"` when detection weights are absent and strict mask shape/binary domain checks. | Add `predict_localization()` returning `"Localization unavailable"` unless trained YOLO model & validation mAP exist, plus strict mask shape/type validation. |
| [ml_platform/seasonal_risk.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/seasonal_risk.py) | Lacks strict physical range validation for temperature/humidity/rainfall/month and stale weather timestamp age checks (`weather_observed_at`). | Reject invalid weather ranges cleanly, detect stale weather observations (`max_weather_age_hours`), stamp `weather_source` & `prediction_mode: "rule_based_environmental_suitability"`. |
| [ml_platform/versioning_ml.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/versioning_ml.py) | Promotion gate checks only `macro_f1` alone without loading weights, verifying SHA-256 checksum, checking `class_names.json`, validating evaluation report existence, or multi-metric minimum recall/ECE gates. | Implement strict candidate bundle validator + SHA-256 checksum generation/verification + multi-metric promotion gate (artifact loads + metadata + class mapping + report + `macro_f1` + `macro_recall` + `ece`). |
| [ml_platform/monitoring.py](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/ml_platform/monitoring.py) | Append-only JSONL grows unbounded on disk; misses explicit `error_rate`, `model_unavailable_rate`, `low_confidence_rate`, `model_version` distribution, and expert correction counts. | Add bounded rotating log retention (`max_log_bytes`), track all required monitoring metrics cleanly, keep unverified farmer feedback strictly separate from `expert_verified` labels. |
| Reproducible Dependencies | No pinned `requirements.txt` / `.env.example` exists for `ml_platform`. | Add `ml_platform/requirements.txt`, `ml_platform/.env.example`, and update `agri/agrimate/backend/.env.example`. |

---

## 3. Phase 2, 4, 5, 7 & 8 Remediation Status (Completed)

All technical items audited in Section 2 have been resolved and unit-tested:
- **Pretrained & Offline Safety (`backbones.py`, `config.yaml`):** `pretrained_default: true`; explicit `PretrainedWeightsUnavailableError` raised when pretrained weights are unavailable offline (no silent random substitution); exact `initialization_mode` logged.
- **Pre-Training Validation & Resume (`trainer.py`):** Added `validate_training_inputs()`, atomic per-epoch `checkpoint_latest.pt`, `resume_from` recovery, `macro_precision`, `class_support_counts`, and per-image test latency tracking.
- **Calibration, Localization & Seasonal Risk (`calibration_ood.py`, `localization_severity.py`, `seasonal_risk.py`):** Added per-class calibration diagnostics, explicit `ood_validated` check, `"Localization unavailable"` & validated mask checks, physical weather range bounds, and `weather_observed_at` staleness detection.
- **MLOps, Monitoring & Dependencies (`versioning_ml.py`, `monitoring.py`, `requirements*.txt`):** Added full artifact forward-pass validation + SHA-256 verification + multi-metric non-regression promotion & rollback, `5 MB` rotating log retention, and exact pinned `ml_platform/requirements.txt` / `requirements-dev.txt` / `.env.example`.
