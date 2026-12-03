# AgriMate Field Validation & Robustness Report

> **Current Field Validation Status:** **`0` real Indian farmer field images validated locally (`external_test.csv` = 0 rows).**

---

## 1. Domain Stratification Framework (`evaluator.py`)

AgriMate explicitly separates evaluation cohorts so controlled lab metrics are **never** misreported as Indian field readiness:

| Domain Cohort (`domain_breakdown`) | Source Types | Intended Question Answered | Observed Local Count |
|---|---|---|---|
| `controlled_public` | PlantVillage / lab clean backgrounds | Baseline visual separation under clean lighting | `0` |
| `field_like_public` | PlantDoc / non-Indian field datasets | Cluttered background robustness (non-Indian geography) | `0` |
| `indian_field` | `AGRIMATE_DATA/raw/indian_field` & `expert_verified` (`external_test.csv`) | Real Indian smartphone generalization (lighting, soil, local cultivars) | `0` |
| `unseen_region` | States/districts held out completely from training folds | Cross-state domain transfer across agro-climatic zones | `0` |

---

## 2. Field Robustness Stress Conditions Targeted

Before marking any disease classifier `Field Validated`, the evaluation suite checks performance across:
1. Natural morning sunlight vs overcast cloudy illumination vs leaf shade
2. Multi-leaf canopy clutter and bare red/black soil backgrounds
3. Motion blur tolerance (`quality_gate.py` accepts `blur_score >= 22.0`, flags lower blur as `Needs better photograph`)
4. Multiple Indian crop varieties and growth stages (`tillering`, `flowering`, `fruiting`)
5. Out-of-distribution robustness on non-plant photos, unsupported crops, and look-alike deficiencies (e.g., Paddy Brown Spot vs Zinc `Khaira`).

---

## 3. Current Truth Ceiling

Until real Indian field images collected under [AGRIMATE_DATA_COLLECTION_GUIDE.md](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_DATA_COLLECTION_GUIDE.md) populate `AGRIMATE_DATA/splits/external_test.csv`, **no AgriMate model may claim Indian field accuracy or production clinical reliability**.
