# AgriMate Public Datasets Inventory

> **Generated:** 2026-12-03 16:33 UTC
> **Disk Check (`data_root`):** 141.34 GB free of 200.0 GB

Each dataset below has been audited for Indian agricultural relevance, license clarity, duplicate risk, and external validation suitability. None are claimed to be present locally unless verified in `AGRIMATE_DATA/raw/public/`.

| Dataset | Origin | Indian Field Data? | License | Reported Scale | Duplicate Risk | Local Status | External Validation Suitability |
|---|---|---|---|---|---|---|---|
| **PlantVillage Dataset** (Hughes & Salathé (2015) / Mohanty et al. (2016), GitHub & Kaggle/Mendeley mirrors) | USA / Controlled laboratory conditions (NOT Indian field data) | No | CC BY-NC-SA 4.0 / CC0 (varies by mirror — verify specific mirror before commercial use) | 54,306 (38 classes) | High | downloaded | Unsuitable as Indian field validation; only useful as controlled baseline |
| **PlantDoc Dataset** (Singh et al., IIT Gandhinagar (CoDS-COMAD 2020)) | Web-scraped global/in-the-wild field photographs (mixed global origin; NOT exclusively Indian) | No | CC BY 4.0 | 2,598 base images (9,216 cropped leaf bounding boxes) | Medium | not_downloaded | Moderate (in-the-wild benchmark, not India-specific) |
| **Paddy Doctor Dataset (Full & Kaggle Competition)** (Petchiammal et al., Manonmaniam Sundaranar University (IEEE DataPort / Kaggle)) | Indian field data — Tirunelveli district, Tamil Nadu, India | Yes | IEEE DataPort / Kaggle Competition Rules (Apache 2.0 for code; verify competition data redistribution terms) | 16,225 full (13 classes) / 10,407 Kaggle train (10 classes) | Medium | downloaded | Strong for Tamil Nadu paddy; external validation in other states still needed |
| **Cassava Leaf Disease Classification Dataset** (Makerere University / NaCRRI Uganda (Kaggle)) | Uganda field data (NOT Indian field data) | No | Kaggle Competition / Research & Non-Commercial Use | 21,367 labeled images | Low | not_downloaded | African field benchmark (not Indian field validation) |
| **15 Crop and 45 Disease and Healthy Leaf Plant Disease Dataset (FC45DHLPD)** (MNIT Jaipur & Bikaner Technical University (Mendeley Data)) | India (Rajasthan / Indian multi-crop compilation — verify per-folder provenance on ingestion) | Yes | CC BY 4.0 | Multi-thousand curated dataset across 15 crops & 45 classes (inspect downloaded archive for exact raw count) | Medium | not_downloaded | Inspect provenance before designating as external test |
| **Multi-Crop Disease Dataset (Tamil Nadu Field Collection)** (Prem Kumar E. (Mendeley Data)) | Tamil Nadu agricultural fields, India | Yes | CC BY 4.0 | 23,000+ images (incl. YOLO bounding-box annotations) | High | not_downloaded | Suitable if raw un-augmented field splits are isolated by farm/session |
| **Legacy Train Directory (archive (5)/dataset_clean_final)** (Referenced by legacy train.py (not included in repository)) | Unknown / Mixed public origin | No | Unknown (archive absent) | Unknown locally (trained model weights show 18 classes across Apple, Banana, Bellpepper, Carrot, Cassava, Cherry) | Medium | not_downloaded | Unavailable |

## Key Limitations Per Dataset

### PlantVillage Dataset
- **Download Location:** `https://github.com/spMohanty/PlantVillage-Dataset`
- **Training Suitability:** Baseline pretraining / laboratory baseline only (must combine with field datasets)
- Severe domain shift against cluttered Indian field backgrounds
- Missing major Indian crops (Rice, Cotton, Chilli, Groundnut, Sugarcane, Pulses)
- Near-duplicate leaves from same specimen require grouped splitting

### PlantDoc Dataset
- **Download Location:** `https://github.com/pratikkayal/PlantDoc-Dataset`
- **Training Suitability:** Suitable for field-domain fine-tuning and object-detection leaf localization
- Small per-class counts (~40-150 base images per class)
- Web-scraped origin lacks sowing date, growth stage, and Indian state metadata

### Paddy Doctor Dataset (Full & Kaggle Competition)
- **Download Location:** `https://www.kaggle.com/competitions/paddy-disease-classification (DOI: 10.21227/hz4v-af08)`
- **Training Suitability:** High suitability for Indian Rice / Paddy baseline & field training
- Single-district concentration (Tirunelveli, Tamil Nadu) — needs expansion to Cauvery Delta, Andhra, Punjab, West Bengal
- Mixes pest categories (Hispa, Dead Heart) with microbial diseases — must remap condition_type cleanly

### Cassava Leaf Disease Classification Dataset
- **Download Location:** `https://www.kaggle.com/c/cassava-leaf-disease-classification`
- **Training Suitability:** Useful for Cassava Mosaic & CBB pretraining; verify against Indian cassava varieties before claiming Indian field accuracy
- Ugandan varieties and CBSD presence differ from Indian Tamil Nadu/Kerala cassava conditions
- Severe class imbalance

### 15 Crop and 45 Disease and Healthy Leaf Plant Disease Dataset (FC45DHLPD)
- **Download Location:** `https://data.mendeley.com/ (DOI: 10.17632/ph9g2cfxwm.1)`
- **Training Suitability:** High candidate for Cotton, Groundnut, Sugarcane, Chilli, Banana after deduplication
- Check for mixed public-mirror images inside compiled folders to prevent cross-dataset leakage

### Multi-Crop Disease Dataset (Tamil Nadu Field Collection)
- **Download Location:** `https://data.mendeley.com/ (DOI: 10.17632/6243z8r6t6.1)`
- **Training Suitability:** Strong for Tamil Nadu Banana, Chilli, Groundnut detection & classification using raw originals only
- Enhanced/augmented versions must never be split randomly across train/test

### Legacy Train Directory (archive (5)/dataset_clean_final)
- **Download Location:** `Local path absent (`archive (5)/dataset_clean_final`)`
- **Training Suitability:** Unavailable locally
- Archive absent from repository; cannot inspect raw images, duplicates, or provenance
