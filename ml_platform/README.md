# AgriMate ML Platform (`ml_platform`)

Modular agricultural vision, OOD calibration, detection/severity, environmental risk, optimization, and FastAPI inference stack built on top of `AGRIMATE_DATA/`.

## Quick Commands

```powershell
# Inspect GPU/CPU, installed libraries, and Document 1 dataset readiness
python ml_platform/run_training.py --inspect-only

# Run staged training ONLY if verified Document 1 splits exist
python ml_platform/run_training.py --train-available --backbone efficientnet_b0

# Start FastAPI inference server
uvicorn ml_platform.api.app:app --host 127.0.0.1 --port 8000

# Run full automated test suites
python -m pytest -v dataset_pipeline/tests/test_pipeline.py ml_platform/tests/test_ml_platform.py
```
