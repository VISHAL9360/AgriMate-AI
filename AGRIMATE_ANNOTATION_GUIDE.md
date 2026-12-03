# AgriMate Plant Pathology & Pest Annotation Guide

> **Core Principle:** Folder names from public scrapes and model pseudo-labels are **unverified hypotheses**, never confirmed ground truth. Only human plant-pathology/KVK/agronomy review produces `expert_verified` or `adjudicated` labels.

---

## 1. Taxonomy Separation Rules

Never collapse distinct biological causes into a single generic label:

| `condition_category` | Examples | Required Visual / Field Evidence |
|---|---|---|
| `fungal_disease` | Paddy Blast, Early Blight, Anthracnose | Lesion rings, spindle spots, rust pustules, sclerotia, powdery mycelia |
| `bacterial_disease` | Paddy BLB, Tomato Bacterial Spot, Citrus Canker | Water-soaked lesions, yellow halos, marginal blight, morning ooze test |
| `oomycete_disease` | Tomato/Potato Late Blight, Grape Downy Mildew | Underside white downy sporulation, rapidly expanding water-soaked blotches |
| `viral_disease` | Tomato Leaf Curl, Bhindi YVMV, Cassava Mosaic | Mosaic mottling, vein clearing, puckering/upward curl, vector presence |
| `nematode_disease` | Root-knot nematode yellowing | Must have root gall inspection — **cannot** confirm from leaf photo alone |
| `phytoplasma_disease` | Brinjal Little Leaf, Sesame Phyllody | Witches'-broom stunting, floral phyllody transformation |
| `pest_damage` | Fall Armyworm, Pink Bollworm, Thrips, Aphids | Chewed whorls + frass, bore holes, feeding scars, visible insects/mites |
| `nutrient_deficiency` | Nitrogen chlorosis, Paddy Zinc `Khaira`, Iron chlorosis | Symmetric older-vs-younger leaf chlorosis + Soil Health Card / pH check |
| `abiotic_stress` | Drought rolling, Waterlogging, Heat sunscald | Uniform field-patch pattern, moisture extremes, absence of pathogen spread |
| `healthy` | Healthy Leaf / Canopy | Vigorous normal morphology without lesions or nutrient gradients |
| `unknown` | Unclear, multi-infection, non-leaf stem wilt without cut | **Mandatory fallback** whenever leaf image alone cannot disambiguate |

---

## 2. Handling Diagnostic Limitations ("Leaf-Only Limits")

Annotators MUST check the `diagnostic_limitations` field in `AGRIMATE_DISEASE_REGISTRY.json`:
- **Wilt diseases** (*Ralstonia* Bacterial Wilt, Cotton/Pigeonpea Fusarium Wilt): If only a single detached leaf is uploaded without whole-plant stunting or stem-cut vascular/ooze photo, annotate as `unknown` (`requires_additional_observations`) with comment requesting stem-cut evidence.
- **Root/Panicle/Boll conditions** (False Smut, Pink Bollworm, Root-Knot Nematode): Do not guess from an upper healthy-looking leaf; reject or mark `unknown`.

---

## 3. Recommended Open-Source Annotation Tools & Export Layout

- **Primary UI:** **CVAT** (or **Label Studio**) self-hosted locally or via Docker.
- **Classification Tags:** Stored via `AGRIMATE_DATA/annotations/classification/expert_annotations.jsonl` (`ExpertAnnotationRecord`).
- **Detection Bounding Boxes:** Export **CVAT XML 1.1** into `AGRIMATE_DATA/annotations/bounding_boxes/` and parse with `dataset_pipeline.annotation.import_cvat_xml(...)`.
- **Segmentation Masks:** PNG indexed/instance masks under `AGRIMATE_DATA/annotations/segmentation_masks/` for lesion area calculation.
- **Severity Bins:** Stored under `AGRIMATE_DATA/annotations/severity_labels/` using standardized leaf-area-affected bins: `0% (healthy)`, `1–10% (mild)`, `11–25% (moderate)`, `26–50% (severe)`, `>50% (critical)`.

---

## 4. Multi-Annotator Double Review & Adjudication Workflow

1. **Stage 1 (Independent Labeling):** Field images are labeled independently by two trained annotators (`annotator_id` tracked on every record).
2. **Stage 2 (Automated Conflict Check):** `dataset_pipeline/annotation.py` runs `resolve_image_annotations()`.
   - If Annotator A and Annotator B disagree on `(label, condition_type)`, the image is automatically flagged **`needs_adjudication`** and its `condition` is held as `null` (`unknown`) so conflicting labels never poison training!
3. **Stage 3 (Senior Agronomist / KVK Adjudication):** A senior plant pathologist reviews conflicting cases with supporting `evidence_reference` (field notes / microscopic / ooze test result) and submits an `approved` review record. Status advances to **`adjudicated`**, preserving full immutable `history[]`.
4. **Stage 4 (Pseudo-Label Firewall):** `is_pseudo_annotator()` blocks any automated model output (`pseudo*`, `auto_model*`, `model_predicted*`) from writing confirmed expert labels.
