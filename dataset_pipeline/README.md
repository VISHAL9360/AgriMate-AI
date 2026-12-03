# AgriMate Dataset Pipeline (`dataset_pipeline`)

Modular, idempotent Python pipeline for building and governing Indian agricultural computer-vision datasets.

## Modules

- `config.yaml` — Directory paths, image quality thresholds, near-duplicate Hamming threshold, disk-space safety limit, and split ratios.
- `schemas.py` — Pydantic v2 schemas for crops, plant-health conditions, per-image metadata (`ImageMetadataRecord`), expert annotations (`ExpertAnnotationRecord`), public dataset inventory, and coverage rows.
- `registry_data_crops.py` & `registry_data_conditions.py` — Verified taxonomy definitions across Indian field crops, horticultural crops, diseases, pests, nutrient deficiencies, abiotic stresses, healthy baseline, and unknown classes.
- `registry_builder.py` — Validates taxonomies via Pydantic and builds `AGRIMATE_DATA/metadata/*_registry.json` + root `AGRIMATE_*_REGISTRY.json`.
- `source_registry.py` — Disk free-space guard (`shutil.disk_usage`), license validation, safe zip/tar extraction (zip-slip protection), and local raw folder inspection.
- `quality.py` — EXIF orientation normalization, corrupt image detection, resolution/aspect/blur/brightness checks, SHA-256 hashing, 64-bit `dHash`, and Union-Find near-duplicate clustering.
- `metadata_mapper.py` — Explicit `label_mapping.json` translation (never blindly trusting raw folder names), sidecar metadata merge, and `images_metadata.jsonl` serialization.
- `annotation.py` — Versioned human expert annotation tracking, CVAT XML 1.1 import, multi-annotator disagreement flagging (`needs_adjudication`), and strict rejection of pseudo-labels.
- `splitter.py` — Grouped splitting (`duplicate_cluster_id`, `sha256`, `plant_id`, `farm_id`, `session_id`, `field_visit`), Indian external test isolation (`external_test.csv`), and post-split cross-leakage checks.
- `versioning.py` & `reporting.py` — Version manifests with SHA-256 file fingerprints, quality/provenance/duplicate/coverage CSV & Markdown reports.
- `run_pipeline.py` — End-to-end CLI runner.

## Quick Commands

```powershell
# Dry-run hardware, Python environment, and disk check
python dataset_pipeline/run_pipeline.py --dry-run --verbose

# Full idempotent pipeline run (registries, scan, QC, annotations, splits, manifests, reports)
python dataset_pipeline/run_pipeline.py --verbose

# Run automated unit and integration tests
pytest -v dataset_pipeline/tests/test_pipeline.py
```
