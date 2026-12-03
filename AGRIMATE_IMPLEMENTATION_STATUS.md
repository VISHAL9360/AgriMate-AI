# AgriMate Implementation Status Matrix (Master Prompt 03 Final Truth State)

> **Last Updated:** 2026-12-02

Status classes below distinguish software engineering readiness from real-world agricultural data/model validation.

| Capability / Component | Verification Classification | Evidence / Honest Notes |
|---|---|---|
| **Document 01 Crop, Disease, Pest & Stress Registries (`dataset_pipeline/`)** | **Implemented, Unit-tested** | `89` crops, `73` diseases, `7` pests, `8` stress/healthy/unknown entries; `7/7` pipeline tests pass |
| **Grouped Leakage-Free Split & Quality Engine (`dataset_pipeline/`)** | **Implemented, Unit-tested** | SHA-256 + 64-bit dHash clustering, CSV split isolation (`0` real images currently on disk) |
| **Two-Phase PyTorch Trainer, Checkpoint Resume & Pretrained Guard (`trainer.py`, `backbones.py`)** | **Implemented, Unit-tested** | `pretrained_default: true`, explicit `PretrainedWeightsUnavailableError` offline check, `validate_training_inputs`, per-epoch `checkpoint_latest.pt` + `resume_from` tested on synthetic fixtures |
| **Architecture A / B / C Comparison & `HierarchicalModelRouter` (`architectures.py`)** | **Implemented, Unit-tested, Integration-tested** | Canonical `"Paddy"`/`"Rice"` alias routing + Global vs Independent vs Hierarchical comparison tested end-to-end on synthetic fixtures |
| **Confidence Calibration & OOD Unknown Rejection (`calibration_ood.py`)** | **Implemented, Unit-tested** *(Requires real OOD evaluation)* | Temperature scaling, ECE/Brier, per-class calibration, energy + cosine distance tested synthetically; real OOD thresholds unvalidated (`ood_validated: false`) until challenge split exists |
| **Security-Hardened FastAPI ML Service (`ml_platform/api/app.py`)** | **Implemented, Unit-tested, Integration-tested** | Fail-closed prod `ML_API_KEY`, bounded 64 KB chunked upload (`413`), magic bytes + `MAX_IMAGE_PIXELS`, public quality-bypass removed, `/internal/predict/complete` key-protected, off-loop `ThreadPoolExecutor` + `504` timeout, `429` rate limit |
| **Express Backend Integration (`diseaseMl.js`, `modelRegistry.js`, `inferenceQueue.js`, routes)** | **Implemented, Unit-tested, Integration-tested** | Live Node-to-FastAPI HTTP test passes (`200`, `422`, `503`, `401`); legacy Keras isolated cleanly; bounded queue (`MAX_PENDING`, dedupe, timeout, ownership) tested via `node --test` (`6/6`) |
| **Full Express Server + MongoDB Persistence End-to-End Runtime** | **Implemented *(Untested with live MongoDB locally)*** | Code checked (`node --check`), schemas updated (`DiseaseAnalysis.js`, `PredictionTrace.js`); `node_modules` & live MongoDB absent on host |
| **Disease Severity & Lesion Localization (`localization_severity.py`)** | **Requires expert annotation / Not trained** | Never inferred from classifier confidence; returns `"Severity unavailable"` and `"Localization unavailable"` cleanly; mask & YOLO adapters unit-tested |
| **Seasonal Disease-Risk Engine (`seasonal_risk.py`)** | **Implemented, Unit-tested** *(Rule-based; outbreak ML requires historical data)* | Physical weather bounds + stale observation age detection (`weather_stale`); LogReg/RF/XGBoost/LightGBM CV comparator verified on synthetic table |
| **MLOps Registry Promotion Gate, Checksums, Rollback & Bounded Logs** | **Implemented, Unit-tested** | Real artifact sanity load + SHA-256 + multi-metric gate + rollback + `5 MB` log rotation tested |
| **Production Indian Crop & Disease Models (`Rice / Paddy`, `Tomato`, `Chilli`, etc.)** | **Requires real agricultural data, Requires expert annotation, Requires external field validation** | `AGRIMATE_DATA/splits/` currently has `0` images (`C:` free space `4.58 GB`, CPU-only); **`0` real agricultural models trained or claimed** |
