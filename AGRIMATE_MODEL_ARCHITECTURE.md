# AgriMate Modular Multi-Task Agricultural ML Architecture

---

## 1. End-to-End Inference & Intelligence Flow

```text
                       FARMER IMAGE
                            |
                            v
               1. INPUT & IMAGE VALIDATION
        (Bytes, MIME, Size<=10MB, EXIF orientation)
                            |
                            v
               2. IMAGE QUALITY MODEL / GATE
     (Acceptable | Needs better photograph |
      Unsupported image | Insufficient visual evidence)
         | (Rejected / Unsafe -> Stop; No diagnosis)
         v (Acceptable)
               3. CROP IDENTIFICATION MODEL
       + Temperature Calibration + OOD Rejection
     (Supported crop? -> Else "Unsupported crop")
                            |
                            v
               4. MODEL ROUTER (Arch C Default)
         Selects validated crop-specific classifier
                            |
             +--------------+--------------+
             |                             |
             v                             v
    5a. SINGLE-LABEL HEAD         5b. MULTI-LABEL HEAD
  (Healthy | Disease | Pest |      (Optional when multi-
   Nutrient | Abiotic | Unknown)    condition labels exist)
             |                             |
             +--------------+--------------+
                            |
                            v
              6. OOD & UNCERTAINTY CALIBRATOR
     (Temp Scaling + Energy + Embedding Distance ->
      Supported prediction | Low-confidence prediction |
      Unknown condition | Expert verification required)
                            |
                            v
     7. OPTIONAL LOCALIZATION & INDEPENDENT SEVERITY
   (YOLO boxes/masks if trained; Severity ONLY from masks
    or verified severity head -> NEVER from confidence!)
                            |
                            v
        8. FASTAPI ML SERVICE (/predict/complete)
             |                         |
             v                         v
   Express Backend /          Separate Seasonal Risk Engine
   Spring Boot Adapter        (/predict/risk — Weather + Calendar)
             |                         |
             +------------+------------+
                          |
                          v
         UNIFIED AGRICULTURAL INTELLIGENCE + POLICY GUARD
     (LLM translates/explains verified facts; cannot alter labels)
```

---

## 2. Three Compared Architectures (`ml_platform/architectures.py`)

The platform implements and benchmarks all three patterns under identical grouped splits and evaluation protocols:

| Dimension | Architecture A: Global Classifier | Architecture B: Independent Crop Models | Architecture C: Hierarchical Router (Default) |
|---|---|---|---|
| **Mechanism** | Single `(crop, condition)` softmax classifier across all classes | Separate classifier trained and called directly when `crop_hint` is known | Stage 1 Crop ID + OOD gate -> Model Router -> Stage 2 Crop-Specific Classifier (+ optional Localization/Severity) |
| **Pros** | Shared low-level features, 1 artifact | Optimal intra-crop sensitivity, independent updates per crop, clean class isolation | Balances unknown-crop rejection with specialized intra-crop disease discrimination and independent per-crop versioning |
| **Risks / Cons** | Cross-crop look-alike confusion, class-imbalance dominance, full retrain to add a crop | Requires user-supplied crop or separate router; multiple weights in RAM | Latency of 2 forward passes (~2x single backbone) unless crop weights are cached |
| **When Chosen** | Small homogeneous multi-crop pilot | Farmer already selected verified crop in app (`crop_hint`) and confidence routing is bypassed intentionally | General farmer smartphone upload where crop may be noisy, ambiguous, or out-of-distribution |

Selection is driven strictly by quantitative comparison metrics (`macro_f1`, per-class `recall`, `false_negative_rate`, `ece`, `unknown_rejection_auroc`, `latency_ms`, `artifact_size_mb`, `memory_mb`).

---

## 3. Package Structure (`ml_platform/`)

| Module | Responsibility |
|---|---|
| `env_inspector.py` | Detects hardware (CPU/CUDA GPU/VRAM/RAM/disk), installed libraries, and Document 1 manifest/split readiness |
| `data_loader.py` | Leakage-guarded PyTorch `Dataset` & `WeightedRandomSampler` strictly consuming Document 1 `splits/*.csv` |
| `quality_gate.py` | Pre-inference validation & structured farmer feedback (`Acceptable`, `Needs better photograph`, `Unsupported image`, `Insufficient visual evidence`) |
| `backbones.py` | PyTorch/torchvision factory (`mobilenet_v3_small`, `mobilenet_v3_large`, `efficientnet_b0`, `efficientnet_b2`, `resnet50`, `convnext_tiny`, `vit_b_16`) |
| `architectures.py` | Architecture A (`GlobalClassifier`), Architecture B (`IndependentCropRegistry`), Architecture C (`HierarchicalModelRouter`), and unified comparator |
| `calibration_ood.py` | Temperature scaling optimizer, ECE, Brier score, reliability diagrams, and OOD unknown-rejection (MSP + margin + Energy + Cosine embedding distance) |
| `trainer.py` | Two-phase transfer learning (head warmup -> selective unfreeze), AMP/CPU fallback, early stopping, gradient accumulation, local/MLflow experiment logging |
| `evaluator.py` | Macro/weighted F1, per-class precision/recall/FNR CSV, confusion matrix plots, Top-3, OvR AUROC, multi-label metrics, domain breakdown (controlled vs Indian field) |
| `localization_severity.py` | Ultralytics YOLO box/mask adapter & independent segmentation-mask/head severity (`Healthy`, `Mild`, `Moderate`, `Severe`, never confidence-derived) |
| `seasonal_risk.py` | Regional calendar + weather rules + LogReg / RandomForest / XGBoost / LightGBM tabular comparison pipeline |
| `optimizer.py` | TorchScript trace export, dynamic INT8 CPU quantization, optional ONNX/ONNX Runtime benchmark, latency & recall delta checks |
| `versioning_ml.py` | Model bundle registry (`AGRIMATE_MODELS/`), non-regression promotion gate, rollback, optional MLflow sync |
| `monitoring.py` | Telemetry ring log, prediction/OOD/latency drift checks, expert-gated correction queue (no unverified auto-retrain) |
| `api/app.py` | FastAPI production microservice + rate limits + `X-API-Key` security + Pydantic contracts |

---

## 4. Truth Hierarchy

No downstream module may upgrade a crop or condition beyond what has actually been proven locally:
1. `In Registry` (taxonomy exists in Document 1)
2. `Data Collected` (images exist in `AGRIMATE_DATA/splits/*.csv`)
3. `Model Trained` (weights saved & logged cleanly)
4. `Independently Evaluated` (held-out grouped `test.csv` metrics verified)
5. `Field Validated` (Indian field `external_test.csv` verified across target states & lighting)
