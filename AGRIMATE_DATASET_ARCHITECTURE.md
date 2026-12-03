# AgriMate Dataset Engineering Architecture

## 1. Design Principles

1. **Field Reliability Over Benchmark Inflation:** Models must generalize to ordinary mobile-phone photos taken in natural Indian field conditions (variable sun/cloud lighting, soil/weed backgrounds, multi-leaf clutter, motion blur, mixed symptoms), rather than lab-backdrop single leaves.
2. **Strict Taxonomy Separation:** Plant-health labels are separated into distinct biological and management categories:
   - `fungal_disease`, `bacterial_disease`, `viral_disease`, `oomycete_disease`, `nematode_disease`, `phytoplasma_disease`
   - `pest_damage`
   - `nutrient_deficiency`
   - `abiotic_stress`
   - `healthy`
   - `unknown` / `insufficient_for_diagnosis`
3. **Zero Fabricated Ground Truth:** Folder names are never treated as verified truth. Unknown fields stay `null`; foreign datasets are tagged with true geographic origin (`foreign` vs `indian_field`) and never presented as Indian field data.
4. **Leakage-Free Grouped Splitting:** Splits are grouped by `group_id` (derived from `plant_id`, `farm_id`, `session_id`, `location`, `collection_date`, `source_dataset`, and perceptual near-duplicate clusters) so near-identical photos never span `train`, `validation`, `test`, and `external_test`.
5. **Disk-Space Awareness:** Pre-download checks enforce minimum free storage headroom (important on the current `~4.6 GB` free disk).

---

## 2. Directory Layout (`AGRIMATE_DATA/`)

```text
AGRIMATE_DATA/
+-- raw/
|   +-- public/              # Public benchmark archives/extracts (tagged with origin & license)
|   +-- indian_field/        # Farmer-captured Indian field images + consent records
|   +-- expert_verified/     # KVK / SAU / pathologist-verified reference samples
+-- processed/
|   +-- crop_classification/
|   +-- disease_classification/
|   +-- detection/
|   +-- segmentation/
|   +-- severity/
|   +-- unknown_conditions/
+-- metadata/
|   +-- crop_registry.json
|   +-- disease_registry.json
|   +-- pest_registry.json
|   +-- deficiency_registry.json
|   +-- regional_calendar_registry.json
|   +-- public_datasets_inventory.json
|   +-- authoritative_sources.json
|   +-- label_mapping.json
|   +-- dataset_manifest.json
|   +-- images_metadata.jsonl
|   +-- source_registry_audit.json
+-- annotations/
|   +-- classification/
|   |   +-- expert_annotations.jsonl
|   +-- bounding_boxes/
|   +-- segmentation_masks/
|   +-- severity_labels/
+-- splits/
|   +-- train.csv
|   +-- validation.csv
|   +-- test.csv
|   +-- external_test.csv
+-- reports/
|   +-- dataset_quality_report.json
|   +-- class_distribution.csv
|   +-- duplicate_report.csv
|   +-- provenance_report.json
|   +-- dataset_coverage.csv
+-- versions/
    +-- v1.0.0_manifest.json
```

---

## 3. Pipeline Architecture (`dataset_pipeline/`)

```mermaid
flowchart TD
    A["config.yaml + Source Registry\n(License & Disk Check)"] --> B["Ingestion & Archive Extraction\n(source_registry.py)"]
    B --> C["EXIF Orientation + Quality Engine\n(quality.py: Corrupt, Resolution, Blur, Exposure,\nSHA-256 Exact & dHash Near-Duplicates)"]
    C --> D["Explicit Label Mapping + Metadata Builder\n(metadata_mapper.py + schemas.py Pydantic v2)"]
    D --> E["Expert Annotation & Adjudication\n(annotation.py: CVAT Import, Disagreement Queue)"]
    E --> F["Leakage-Free Grouped Splitter\n(splitter.py: Group + Perceptual Cluster Isolation)"]
    F --> G["Coverage, Quality & Provenance Reporting\n(reporting.py + versioning.py)"]
```

---

## 4. Machine-Readable Metadata & Traceability Rules

- **Image Record Schema (`ImageMetadataRecord`)**: Enforces standardized crop IDs, scientific names, `condition_type`, `plant_part`, Indian `state`/`district`, `season`, `growth_stage`, lighting, `image_quality`, `verification_status`, `source_type`, `license`, `consent_status`, and `dataset_version`.
- **Quality Categories**:
  - `Acceptable`: Passes corruption, resolution, blur, and exposure gates; eligible for training/evaluation.
  - `Needs review`: Borderline blur, shadow/glare, or extreme aspect ratio — **preserved separately** for real-world robustness stress-testing rather than discarded.
  - `Unusable`: Corrupted/unreadable bytes, zero-byte files, unsupported MIME/formats, or severely tiny (`<64px`) images.
- **Expert Disagreement Policy**: Multi-annotator conflicts are explicitly flagged `needs_adjudication` and excluded from confirmed ground-truth training splits until adjudicated.
