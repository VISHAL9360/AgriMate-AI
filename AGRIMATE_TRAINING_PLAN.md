# AgriMate 90-Day Staged Training & Deployment Plan

> **Hardware Reality Guard:** Current environment runs **CPU (`12th Gen Intel i5-1235U`, `15.69 GB RAM`, no CUDA GPU, `4.63 GB` free disk on `C:`)** with **`0` local agricultural images**. Heavy multi-crop fine-tuning requires dataset provisioning + external storage or cloud GPU, whereas lightweight validation, calibration, tabular risk modeling, API serving, and smoke benchmarks run natively on this host.

---

## 1. Resource-Aware Training Strategy

1. **Sequential Execution:** Never train multiple crop models concurrently on CPU or <8 GB VRAM; iterate sequentially via `ml_platform/config.yaml`.
2. **Backbone Selection Discipline:** Start with lightweight field-deployable backbones (`mobilenet_v3_large`, `efficientnet_b0`) and compare against `convnext_tiny` / `efficientnet_b2` / `resnet50` / `vit_b_16` on identical grouped splits rather than assuming larger models generalize better on small Indian field datasets.
3. **Two-Phase Fine-Tuning:**
   - **Phase 1 (Head Warmup):** Freeze backbone layers, optimize classifier head with AdamW + cosine warmup.
   - **Phase 2 (Selective Unfreeze):** Unfreeze final backbone stages with `0.1x` head learning rate, label smoothing/class weights for rare diseases, gradient clipping, and early stopping on **validation Macro F1 / loss**.
4. **Strict Leakage Discipline:** Consume only Document 1 `AGRIMATE_DATA/splits/{train,validation,test,external_test}.csv`; assert zero shared `sha256`, `duplicate_cluster_id`, `plant_id`, `farm_id`, and `session_id` before epoch 1.
5. **Non-Regression Promotion:** Candidate artifacts remain `staged` unless independent grouped test Macro F1 AND minimum-class recall meet or exceed the active production model.

---

## 2. Three-Stage Crop Expansion Roadmap

| Stage | Target Scope | Required Verified Data Before Claiming Support |
|---|---|---|
| **Stage 1 (Priority Core)** | **Rice / Paddy**, **Tomato**, **Chilli** (crop ID + disease classifiers) | Grouped public/field splits (`>= 50` verified samples/class across multiple sessions) + Indian `external_test.csv` evaluation |
| **Stage 2 (Major Indian Crops)** | **Cotton**, **Groundnut**, **Maize**, **Banana**, **Sugarcane**, **Brinjal**, **Potato** | Same crop-level + condition-level grouped validation; rare pest/deficiency/abiotic classes separated cleanly |
| **Stage 3 (Broad Taxonomy)** | Remaining crops from the 89-crop [AGRIMATE_CROP_REGISTRY.json](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/AGRIMATE_CROP_REGISTRY.json) | Configuration-driven enrollment ONLY after dataset readiness in `AGRIMATE_DATASET_COVERAGE.csv` leaves `Data unavailable` / `Needs verification` |

---

## 3. 90-Day Implementation Schedule (Deliverables & Gates)

- **Days 1–15 — ML Infrastructure (Implemented Ready):**
  - Repository & Document 1 manifest/hardware inspection, `dataset_loader`, `quality_gate`, `backbones`, `trainer`, and unit/smoke test verification.
- **Days 16–30 — Stage 1 Initial Disease Models (Pending Real Dataset Ingestion):**
  - Acquire verified Rice (e.g., Paddy Doctor + field delta samples), Tomato (PlantDoc + Indian field), and Chilli datasets onto external/freed storage.
  - Benchmark MobileNetV3 vs EfficientNet-B0 vs ConvNeXt-Tiny on Macro F1, FNR, and CPU latency.
- **Days 31–45 — Reliability, Calibration & Unknown Rejection:**
  - Fit validation temperature scaling (`calibration_ood.py`), tune energy + embedding-distance OOD thresholds against unknown/non-plant/unseen-crop challenge sets, add YOLO lesion localization & mask-based severity ONLY where bounding-box/mask annotations exist.
- **Days 46–60 — Crop Expansion & Architecture Comparison:**
  - Train Stage 2 crop classifiers, run empirical comparison of **Architecture A (Global) vs Architecture B (Independent) vs Architecture C (Hierarchical)** on identical held-out Indian evaluation cohorts.
- **Days 61–75 — Agricultural Intelligence & Seasonal Risk Modeling:**
  - Connect regional crop calendars (`Kharif`, `Rabi`, `Zaid`, Tamil Nadu `Kuruvai`/`Samba`/`Thaladi`), live weather, and train/evaluate LogReg vs RandomForest vs XGBoost vs LightGBM on real historical incidence logs when available.
- **Days 76–90 — Serving, Optimization & Production Hardening:**
  - Export TorchScript / INT8 quantized / ONNX weights, verify recall parity (`delta recall` check), deploy FastAPI `/predict/*` service behind Express backend & Spring Boot gateway adapter, enable prediction drift monitoring & human-reviewed retraining queue.

> [!NOTE]
> A crop or condition's presence in this 90-day schedule is an engineering roadmap target, **not** an empirical claim of current model support.
