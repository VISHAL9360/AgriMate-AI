# AgriMate AI — Safety-Hardened Multi-Tier Smart Farming & Agricultural Intelligence Platform

<div align="center">

**An AI-Powered Precision Agriculture, Plant Pathology, Weather-Irrigation, and Multilingual Advisory Ecosystem for Indian Farmers**

[![Frontend Live](https://img.shields.io/badge/Frontend-Vercel%20Live-2E6F40?style=for-the-badge&logo=vercel)](https://agri-mate-ai.vercel.app/)
[![Backend API](https://img.shields.io/badge/Backend%20API-Render%20Live-1F5132?style=for-the-badge&logo=render)](https://agrimate-backend-u7v9.onrender.com/api/health)
[![React](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%208-61DAFB?style=flat-square&logo=react)](agri/agrimate/package.json)
[![Node.js](https://img.shields.io/badge/API%20Gateway-Express%205%20%2B%20MongoDB-339933?style=flat-square&logo=node.js)](agri/agrimate/backend/package.json)
[![FastAPI](https://img.shields.io/badge/ML%20Service-FastAPI%20%2B%20PyTorch%20%2F%20Keras%203-009688?style=flat-square&logo=fastapi)](ml_platform/api/app.py)
[![Dataset Pipeline](https://img.shields.io/badge/Data%20Engine-Pydantic%20v2%20%2B%20dHash%20Dedup-4B8BBE?style=flat-square&logo=python)](dataset_pipeline/run_pipeline.py)

</div>

---

## About & Live Deployments

> **GitHub "About" Section Metadata (Ready to Paste into Repository Settings):**
> - **Description:** `AgriMate AI — Full-stack precision farming platform combining hierarchical PyTorch/Keras crop-disease vision, OOD calibration, weather-aware irrigation, ICAR-grounded RAG copilot, and 13-language voice assistance for Indian agriculture.`
> - **Website (Live Frontend):** `https://agri-mate-ai.vercel.app/`
> - **Backend API Endpoint:** `https://agrimate-backend-u7v9.onrender.com`
> - **Topics:** `smart-farming` `precision-agriculture` `plant-disease-detection` `pytorch` `fastapi` `react` `express` `mongodb` `rag` `computer-vision` `out-of-distribution` `multilingual-ai`

| Resource | Link / Entry Point | Notes |
|---|---|---|
| **Live Frontend (Vercel)** | [https://agri-mate-ai.vercel.app/](https://agri-mate-ai.vercel.app/) | React 19 + Vite 8 + Tailwind CSS + Three.js SPA ([`vercel.json`](agri/agrimate/vercel.json)) |
| **Live Backend API (Render)** | [https://agrimate-backend-u7v9.onrender.com](https://agrimate-backend-u7v9.onrender.com) | Express 5 + Mongoose 8 Gateway (Health: [`/api/health`](https://agrimate-backend-u7v9.onrender.com/api/health)) |
| **GitHub Repository** | [https://github.com/VISHAL9360/AgriMate-AI](https://github.com/VISHAL9360/AgriMate-AI) | Source repository (`Team InnovaTex` / Academic & Hackathon Build) |
| **Executive Project Write-Up** | [`WRITEUP.md`](WRITEUP.md) | Structured 12-section project write-up + engineering alignment addendum |

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement](#2-problem-statement)
3. [Existing Solutions & Comparative Gap Analysis](#3-existing-solutions--comparative-gap-analysis)
4. [Proposed Solution & Engineering Innovations](#4-proposed-solution--engineering-innovations)
5. [System Architecture](#5-system-architecture)
6. [Technology Stack](#6-technology-stack)
7. [Features & Functional Modules](#7-features--functional-modules)
8. [Real-World Applications](#8-real-world-applications)
9. [Quantitative Results & Verification Audit](#9-quantitative-results--verification-audit)
10. [Reproducibility & Setup Guide](#10-reproducibility--setup-guide)
11. [IIT Project Report Structure](#11-iit-project-report-structure)
12. [Project Write-Up & Documentation Index](#12-project-write-up--documentation-index)
13. [References](#13-references)

---

## 1. Executive Summary

**AgriMate AI** is an end-to-end, safety-hardened agricultural decision-support platform engineered for smallholder and commercial farmers in India. Rather than bundling a standalone image classifier or an ungrounded chatbot, AgriMate integrates **four decoupled software subsystems**:

1. **Interactive Multilingual Web Client (`agri/agrimate/`)** — Built with React 19, Vite 8, Tailwind CSS, Recharts, Framer Motion, and Three.js/React Three Fiber (`@react-three/fiber`), offering 15 authenticated farm intelligence tools, browser-native Web Speech API voice output/input, 13 UI locales, and interactive 3D botanical/soil/scanner visuals.
2. **Express 5 API Gateway & Intelligence Engine (`agri/agrimate/backend/`)** — Manages JWT authentication, RBAC, sliding-window rate limiting, input sanitization, MongoDB/Mongoose persistence across 12 schemas, bounded async ML job queueing (`inferenceQueue.js`), 3-provider weather failover (Open-Meteo → OpenWeatherMap → MET Norway), Agmarknet/`data.gov.in` market integration, ICAR/TNAU-grounded RAG with Gemini/Groq LLM failover, and strict safety policy enforcement (`policyGuard.js`).
3. **Production-Hardened FastAPI ML Platform (`ml_platform/`)** — Implements a modular PyTorch + Keras 3 (`KERAS_BACKEND=torch`) inference microservice exposing pre-inference quality gates, hierarchical crop-to-disease routing (`HierarchicalModelRouter`), temperature-scaled calibration + Energy/Cosine Out-of-Distribution (OOD) rejection, Grad-CAM visual overlays, decoupled severity estimation, agro-meteorological seasonal risk scoring, and Scikit-learn/XGBoost/LightGBM tabular crop, fertilizer, and yield recommenders.
4. **Leakage-Free Dataset Engineering Pipeline (`dataset_pipeline/`)** — Governs dataset ingestion, disk-space and zip-slip safety checks, EXIF normalization, SHA-256 exact + 64-bit perceptual `dHash` near-duplicate clustering, explicit taxonomy mapping across **89 crops and 88 health conditions**, CVAT XML 1.1 expert annotation adjudication, and zero-leakage Union-Find grouped splitting.

A **compile-ready Spring Boot 3.4 / Java 21 gateway adapter** (`integrations/spring-boot/`) is also provided for enterprise PostgreSQL deployments, while the legacy Flask/TensorFlow server (`predict_service.py`) is retained cleanly isolated for archival compatibility.

---

## 2. Problem Statement

### 2.1 Agronomic & Socio-Economic Challenges
Indian farmers—especially small and marginal landholders—suffer recurring yield losses and income volatility due to fragmented access to actionable intelligence:
- **Delayed Field Diagnostics:** Shortage of timely plant pathology access at village scale leads to late or misidentified crop diseases and indiscriminate pesticide spraying (e.g., mistaking rice Zinc deficiency *Khaira* for fungal Brown Spot, or viral curl for thrips/mite damage).
- **Poor Soil & Nutrient Visibility:** Over-application of urea and under-application of micronutrients (Zinc, Boron) degrade soil organic carbon without Soil Health Card-aligned guidance.
- **Climate-Blind Irrigation:** Fixed-schedule flood irrigation wastes groundwater and leaches nutrients when rainfall arrives within 24–48 hours.
- **Information Asymmetry & Literacy Barriers:** Market rates (APMC mandis vs. MSP), weather alerts, and central welfare schemes (`PM-KISAN`, `PMFBY`, `KCC`, `PMKSY`) are scattered across portals predominantly in English or dense text.

### 2.2 Technical ML Failure Modes in Existing Agri-AI Prototypes
Standard academic plant-disease demos routinely fail when moved from clean benchmarks to smartphone field deployments (documented in [`AGRIMATE_ML_PROJECT_AUDIT.md`](AGRIMATE_ML_PROJECT_AUDIT.md) and [`AGRIMATE_BACKEND_AUDIT.md`](AGRIMATE_BACKEND_AUDIT.md)):
1. **Domain Shift & Geographic Bias:** Models trained solely on laboratory white-backdrop leaves (e.g., PlantVillage) degrade sharply against cluttered Indian soil, weeds, shadow, glare, and multi-leaf canopies.
2. **Closed-World Overconfidence:** Flat softmax classifiers force non-plant photos, blurry captures, or unsupported crops into high-confidence false disease diagnoses.
3. **Conflation of Confidence with Physical Severity:** Naive systems map softmax probability (`>= 85%`) to `"High"` physical infection severity, misleading farmers into unnecessary chemical sprays.
4. **Data Leakage Across Splits:** Random splitting of augmented or burst-captured leaf images leaks near-duplicates across `train`, `validation`, and `test`, inflating reported accuracy.
5. **Silent Failure Fallbacks & Unsafe LLM Hallucinations:** Prototype APIs often return hardcoded mock diagnoses when ML services fail (`503`), or allow generative LLMs to invent restricted pesticides or toxic concentrations.

---

## 3. Existing Solutions & Comparative Gap Analysis

| Solution Category | Examples / Approach | Core Strengths | Critical Gaps Addressed by AgriMate AI |
|---|---|---|---|
| **Traditional Extension & KVK Helplines** | Krishi Vigyan Kendras (KVKs), State Agriculture Officers, Kisan Call Centres | Verified, locally adapted pathology & agronomic expertise | Limited scalability; multi-day turnaround; no automated 24/7 visual triage or real-time weather/mandi integration |
| **Lab-Trained Single-CNN Apps** | Flat MobileNet/ResNet trained on 38-class PlantVillage | High accuracy on clean single-leaf studio backdrops | Severe field domain shift; no Indian field crops (e.g., Chilli, Groundnut, Cotton in baseline); no OOD rejection; no quality gate; random split leakage |
| **Generic LLM Chatbots** | Unconstrained ChatGPT / Gemini prompts | Fluent multilingual conversational text | Hallucinates chemical dosages/banned pesticides; lacks live local weather, Soil Health Card grounding, or vision calibration |
| **Siloed Weather & Mandi Portals** | IMD/weather apps, Agmarknet, static scheme websites | Authoritative raw data feeds | Fragmented UX; lacks crop-stage disease risk linkage, irrigation action mapping, or voice accessibility |
| **AgriMate AI (Proposed)** | **Multi-Tier Express + FastAPI + PyTorch/Keras + Dataset Pipeline** | **End-to-end verified intelligence** | **Pre-inference quality gate (`422`), OOD + temperature calibration, fail-closed `503`, confidence != severity decoupling, grounded RAG + `policyGuard`, grouped zero-leakage splits, 13-language UI + voice** |

---

## 4. Proposed Solution & Engineering Innovations

AgriMate AI solves both the farmer accessibility gap and the ML engineering reliability gap through five core design pillars:

1. **Five-Level Truth Hierarchy ([`AGRIMATE_MODEL_ARCHITECTURE.md`](AGRIMATE_MODEL_ARCHITECTURE.md)):**
   No crop or condition may be claimed as production-ready beyond what has been proven locally:
   `1. In Registry` → `2. Data Collected` → `3. Model Trained` → `4. Independently Evaluated` → `5. Field Validated`.
2. **Hierarchical Visual Triage (`QualityGate` → `CropID + OOD` → `Router` → `Disease Classifier`):**
   - Rejects corrupt, tiny (`<64 px`), extreme-aspect (`>4:1`), over/underexposed, blurry (`Laplacian variance < 22.0`), or non-foliage images (`422`) with corrective photography instructions before inference.
   - Prevents closed-world hallucinations via **Temperature Scaling + Energy Score + Penultimate Cosine Embedding Distance** (`OODCalibrator`), outputting `Supported prediction`, `Low-confidence prediction`, `Unsupported crop`, or `Unknown condition`.
   - Routes verified crops to specialized crop-specific disease classifiers, with explicit Grad-CAM visual heatmaps when available.
3. **Decoupled Severity & Localization Integrity:**
   Severity (`Healthy`, `Mild <=10%`, `Moderate <=30%`, `Severe >30%`) is computed **strictly** from pixel segmentation masks (`localization_severity.py`), returning `"Severity unavailable"` and `"Localization unavailable"` when mask/YOLO models are absent—never inferred from classification confidence.
4. **Safety-First Grounded RAG & Policy Guard (`aiResponder.js` + `policyGuard.js`):**
   - Retrieves top-3 ICAR/TNAU/PMKSY/Agmarknet/MoAFW advisories from [`agriKnowledgeBase.json`](agri/agrimate/backend/data/agriKnowledgeBase.json), prompts Gemini (`gemini-2.5-flash`) with Groq (`llama-3.3-70b-versatile`) and multilingual template failover.
   - `policyGuard.js` deterministically blocks banned/restricted chemicals (`monocrotophos`, `endosulfan`, `ddt`, `methyl parathion`, `phorate`, `aldicarb`, `chlordane`, `heptachlor`), `>20%` chemical concentrations, cure guarantees, and chemical prescriptions when prediction status is `Uncertain`.
5. **Fail-Closed Multi-Service Reliability:**
   Missing weights, inference timeouts (`504`), or rate limits (`429`) propagate honest HTTP status codes and structured traces rather than fabricating diagnoses. Offline demo mode activates **only** when `ALLOW_OFFLINE_DEMO_FALLBACK=true` outside `production`, visibly labeled `Simulated` (`isRealAI: false`).

---

## 5. System Architecture

### 5.1 End-to-End Multi-Tier Platform Architecture

```mermaid
flowchart LR
    Farmer["Farmer / Agronomist (Web & Mobile Browser)"] --> FE["React 19 + Vite 8 + Tailwind + R3F 3D + Web Speech (Vercel)"]
    FE -->|"HTTPS / JWT + Multipart"| BE["Express 5 + Mongoose 8 API Gateway (Render)"]
    SB["Spring Boot 3.4 / Java 21 Adapter (Reference)"] -.->|"X-API-Key"| ML

    subgraph BE_Services["Backend Orchestration & Storage"]
        BE --> Auth["Auth / RBAC / RateLimit / Sanitize"]
        BE --> Queue["Bounded InferenceQueue (FIFO + Dedupe)"]
        BE --> Intel["Unified Intelligence Engine + PolicyGuard"]
        BE --> DB[("MongoDB Atlas / Local (12 Schemas)")]
    end

    BE -->|"X-API-Key + X-Request-Id (HTTP)"| ML["FastAPI ML Service (:8000 / Render)"]

    subgraph ML_Pipeline["ml_platform Inference & Training"]
        ML --> QGate["Quality Gate (EXIF, Blur, Luma, Foliage)"]
        QGate --> Router["HierarchicalModelRouter / Keras 3 Torch"]
        Router --> CalOOD["OODCalibrator + Grad-CAM"]
        ML --> TabML["Tabular ML (.joblib): Crop / Fert / Yield"]
        ML --> Risk["Seasonal Risk Engine (ICAR/TNAU Rules)"]
        ML --> Mon["ProductionMonitor (5MB Rotating JSONL)"]
    end

    subgraph Data_Eng["dataset_pipeline Governance"]
        DP["Registry + Quality + dHash Dedup + CVAT + Union-Find Splitter"] -->|"splits/*.csv + manifest.json"| ML_Pipeline
    end

    Intel --> Weather["Weather Failover: Open-Meteo -> OpenWeather -> MET Norway"]
    Intel --> LLM["LLM Failover: Gemini -> Groq -> RAG KB Templates"]
    BE --> Mandi["Market Feed: Agmarknet (data.gov.in) -> Fallback"]
```

### 5.2 Visual Diagnosis & Intelligence Pipeline (`POST /predict/complete` & `/api/intelligence/analyze`)

```text
FARMER IMAGE UPLOAD (<= 10 MB, JPEG/PNG/WEBP/BMP)
  │
  ▼
[1. Bounded Streaming Reader & Magic Header Guard] ──(>10MB / Invalid)──▶ HTTP 413 / 400
  │
  ▼
[2. Pre-Inference Quality Gate (quality_gate.py)]
  │  Checks: Resolution >= 64/128px, Aspect <= 4:1, Rec.601 Luma [32..238],
  │          Laplacian Blur >= 22.0, Foliage Pigment Ratio >= 0.06
  └──(Blurry / Dark / Non-Plant)────────────────────────────────────────▶ HTTP 422 (Guidance, No Diagnosis)
  │
  ▼ (Acceptable)
[3. Vision Backend Dispatch (Off-Loop ThreadPoolExecutor + Timeout)]
  ├── If AGRIMATE_MODELS/crop_classifier/model.pt exists:
  │     Stage 1: Crop ID Backbone + OODCalibrator ──(OOD)──▶ "Unsupported crop"
  │        │
  │     Stage 2: HierarchicalModelRouter ──▶ disease_classifiers/<slug>/model.pt
  │        │
  │     OOD + Temperature Scaling (Energy + Cosine Similarity + Margin)
  └── Else if AGRIMATE_ENABLE_EXISTING_KERAS=true:
        ExistingKerasDiseaseModel (MobileNetV2 18-class on Keras 3 Torch + Grad-CAM)
  │
  ▼
[4. Independent Localization & Severity Check]
  │  Returns "Localization unavailable" / "Severity unavailable" unless
  │  validated YOLO detector / pixel segmentation masks exist (NEVER from confidence)
  │
  ▼
[5. Express Intelligence Fusion & Policy Guard]
  │  Combines: Disease Evidence + Live Weather + Seasonal Risk + RAG KB + PolicyGuard
  └──▶ Persists DiseaseAnalysis, PredictionTrace, RecommendationRecord, AuditLog (MongoDB)
```

### 5.3 Compared Vision Architectures (`ml_platform/architectures.py`)

AgriMate implements an automated empirical benchmarking harness (`benchmark_arch.py`) evaluating three architectural patterns across identical grouped splits (`macro_f1`, per-class `recall`, `false_negative_rate`, `ece`, `unknown_rejection_auroc`, `latency_ms`, `artifact_size_mb`, `memory_mb`):

| Dimension | Architecture A: Global Classifier | Architecture B: Independent Crop Models | Architecture C: Hierarchical Router (Default) |
|---|---|---|---|
| **Mechanism** | Single joint `(crop, condition)` softmax classifier across all classes | Separate per-crop classifier invoked directly via known `crop_hint` | Stage 1 Crop ID + OOD gate → Model Router → Stage 2 Crop-Specific Classifier |
| **Strengths** | Shared low-level features, single checkpoint artifact | Optimal intra-crop sensitivity; adding a crop needs no global retrain | Rejects unknown crops via OOD gate while keeping specialized intra-crop accuracy |
| **Trade-offs** | Cross-crop confusion; class imbalance dominance; full retrain on expansion | Requires pre-selected `crop_hint`; multiple bundles in memory | ~2× forward pass latency unless `crop_hint` supplied or weights cached |
| **Recommended Role** | Small homogeneous multi-crop baseline | Verified farmer-specified crop workflows | General mobile field uploads with noisy/unverified inputs |

### 5.4 REST API Surface & Persistence Layer

<details>
<summary><strong>Click to expand Complete Express Gateway Routes, FastAPI ML Endpoints, and MongoDB Schemas</strong></summary>

#### Express API Gateway (`agri/agrimate/backend/server.js`, Default Port `:5001`)
- **Health:** `GET /`, `GET /api/health` (`status: ok | degraded`, database connectivity)
- **Authentication (`/api/auth`):** `POST /signup`, `POST /signin`, `GET /me`, `PUT /profile`
- **AI & Persistent Chat (`/api/ai`, `/api/chat`):** `POST /api/ai/chat`, `POST /api/chat/message`, `GET /api/chat/sessions`, `GET /api/chat/session/:sessionId`, `DELETE /api/chat/session/:sessionId`, `DELETE /api/chat/all`
- **Unified Intelligence (`/api/intelligence`):** `GET/PUT /context`, `POST /analyze`, `GET /recommendations`, `POST /recommendations/:id/feedback`, `GET /registry`, `GET /traces`, `GET /health/providers`, `POST /seasonal-risk`, `POST /yield-risk`
- **Disease Diagnosis & Async Queue (`/api/disease`, `/api/analysis`):** `POST /api/analysis/disease`, `POST /api/analysis/soil`, `GET /api/analysis/history`, `GET/POST /api/disease/seasonal-risk`, `POST /api/disease/analyze`, `POST /api/disease/analyze-async`, `GET /api/disease/queue-status`, `GET /api/disease/jobs/:jobId`, `GET /api/disease/history`, `GET/PATCH/DELETE /api/disease/:id`
- **Soil & Nutrients (`/api/soil`):** `POST /analyze`, `POST /fertilizer`, `GET /history`, `GET /latest`, `GET/DELETE /:id`
- **Crops, Seeds & Profit (`/api/crops`, `/api/farm`):** `POST /api/crops/recommend`, `GET /api/crops/history`, `GET/PATCH /api/crops/:id`, `POST /api/farm/seeds`, `POST /api/farm/profit`, `GET /api/farm/dashboard`
- **Weather, Alerts, Market & Notifications (`/api/weather`, `/api/alerts`, `/api/market`, `/api/notifications`):** `GET /api/weather/forecast`, `GET /api/alerts/forecast`, `GET /api/alerts`, `PATCH /api/alerts/:id/{read,dismiss}`, `GET /api/market/prices`, `GET /api/market/prices/:crop`, `POST /api/market/save`, `GET /api/market/history/:crop`, `GET /api/notifications`, `GET /api/notifications/count`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/{read,dismiss}`, `DELETE /api/notifications/clear`, `POST /api/notifications` (admin/agronomist RBAC)

#### FastAPI ML Service (`ml_platform/api/app.py`, Default Port `:8000`)
- **System & Registry:** `GET /health`, `GET /ready`, `GET /model-info`, `GET /models`, `GET /models/{crop}`, `GET /predictions/{request_id}`
- **Vision Endpoints:** `POST /predict/crop`, `POST /predict/disease`, `POST /predict/complete`, `POST /predict` (compat alias), `POST /predict/severity`, `POST /predict/soil`, `POST /internal/predict/complete` (`X-Internal-Test-Key` protected)
- **Environmental & Tabular ML:** `POST /predict/risk`, `POST /predict/crop-recommend`, `POST /predict/fertilizer`, `POST /predict/yield`

#### MongoDB / Mongoose Models (`agri/agrimate/backend/models/` — 12 Collections)
`User`, `DiseaseAnalysis`, `SoilAnalysis`, `CropRecommendation`, `ChatHistory`, `MarketPrice`, `WeatherAlert` (TTL expiry), `Notification` (7-day TTL), `FarmerContext`, `PredictionTrace`, `RecommendationRecord`, `AuditLog` (90-day TTL).

</details>

---

## 6. Technology Stack

| Layer | Technologies & Exact Verified Versions | Source Manifest |
|---|---|---|
| **Frontend UI & 3D** | React `19.2.6`, React Router DOM `7.17.0`, Vite `8.0.12`, Tailwind CSS `3.4.19`, Framer Motion `12.40.0`, GSAP `3.15.0`, Three.js `0.184.0`, `@react-three/fiber` `9.6.1`, `@react-three/drei` `10.7.7`, Recharts `3.8.1`, Headless UI `2.2.10`, Lucide React `1.17.0`, Web Speech API | [`agri/agrimate/package.json`](agri/agrimate/package.json) |
| **API Gateway & Auth** | Node.js (`>=20.0.0`, verified `v24.4.1`), Express `5.1.0`, Mongoose `8.24.0`, `jsonwebtoken` `9.0.2`, `bcryptjs` `3.0.2`, `multer` `1.4.5-lts.2`, `cors` `2.8.5`, `uuid` `14.0.0`, `dotenv` `16.5.0` | [`agri/agrimate/backend/package.json`](agri/agrimate/backend/package.json) |
| **ML Inference & Training** | Python `3.11–3.13`, PyTorch `2.14.1`, Torchvision `0.29.1`, Keras `>=3.8.0` (`KERAS_BACKEND=torch`), Scikit-learn `1.7.1`, XGBoost `3.2.0`, LightGBM `4.6.0`, Ultralytics `8.4.175`, SciPy `1.16.1`, NumPy `2.5.4`, Pandas `2.3.1`, FastAPI `0.162.2`, Uvicorn `0.54.0`, SlowAPI `0.1.10`, Pydantic `2.14.3` | [`ml_platform/requirements.txt`](ml_platform/requirements.txt), [`requirements-render.txt`](ml_platform/requirements-render.txt) |
| **Dataset Engineering** | Pillow `13.0.0` / `10.4.0`, OpenCV `5.0.0.93`, PyYAML `6.0.3`, Kaggle CLI (`>=1.6.0`), Hugging Face Hub (`>=0.26.0`), `datasets` (`>=3.0.0`), CVAT XML 1.1 parser, custom 64-bit `dHash` & SHA-256 deduplication | [`requirements.txt`](requirements.txt), [`dataset_pipeline/`](dataset_pipeline/) |
| **Supported Backbones** | `mobilenet_v3_small`, `mobilenet_v3_large`, `efficientnet_b0`, `efficientnet_b2`, `convnext_tiny`, `resnet50`, `vit_b_16`, `tiny_cnn` (plus legacy Keras `mobilenetv2_1.00_224`) | [`ml_platform/backbones.py`](ml_platform/backbones.py) |
| **External APIs** | Open-Meteo (primary weather), OpenWeatherMap, MET Norway, Google Gemini (`gemini-2.5-flash`), Groq (`llama-3.3-70b-versatile`), Agmarknet (`data.gov.in`) | [`weatherService.js`](agri/agrimate/backend/utils/weatherService.js), [`aiResponder.js`](agri/agrimate/backend/utils/aiResponder.js) |
| **Enterprise & Legacy** | Java `21` / Spring Boot `3.4` (`RestTemplate` + JPA audit entity); Legacy Flask `3.1.1` + TensorFlow (`predict_service.py`, disabled by default) | [`integrations/spring-boot/`](integrations/spring-boot/), [`predict_service.py`](predict_service.py) |
| **Cloud & Deployment** | Vercel (Frontend SPA), Render (Node Free tier + Python Standard tier with CPU PyTorch wheels), MongoDB Atlas | [`render.yaml`](render.yaml), [`vercel.json`](agri/agrimate/vercel.json) |

---

## 7. Features & Functional Modules

### 7.1 Authenticated Precision Farming Workspace (`/app/*` — 15 Modules)
1. **Farm Command Dashboard (`/app/dashboard`):** Live weather card + `WeatherDiorama3D`, rain alerts, market top-3 movers (`CropIllustration3D`), inline leaf scan (`DiseaseScanner3D`), inline AI Q&A (`AgriBot3D`), profit & NPK Recharts visualizations, and analysis history.
2. **Crop Disease Detection (`/app/disease`):** Drag-and-drop & live rear/front camera modal, interactive Three.js 3D leaf scanner (`DiseaseScanner3D`), Grad-CAM heatmap overlay toggle, Top-3 class probabilities, uncertainty tiering (`Confirmed`, `Needs Verification`, `Uncertain`), causes/visual symptoms/differential diagnoses/treatments/references, `AIPanel` ("Explain More" & "What Should I Do Next?"), and auto-TTS.
3. **Soil Analysis & Nutrient Profiling (`/app/soil`):** Soil image/report upload and camera capture, `SoilStrata3D` horizon visualization, health score / N / P / K gauges, pH spectrum slider, nutrient bars, fertilizer guidance, Farmer Mode large-text toggle, and `/predict/soil` CNN integration (with explicit demo simulation notice if `ALLOW_OFFLINE_DEMO_FALLBACK=true` in dev).
4. **AI Copilot & Voice Assistant (`/app/copilot`, `/app/assistant`):** Conversational agronomy assistant powered by RAG (`agriKnowledgeBase.json`) + Gemini/Groq failover + `policyGuard.js` safety checks, typing animation, feedback voting, and browser Web Speech recognition & TTS.
5. **Weather & Smart Irrigation (`/app/weather`):** 7-day forecast from Open-Meteo/OpenWeather/MET Norway with 30-min cache, soil moisture & UV telemetry, rain-threshold irrigation planner (`Skip`, `Light irrigation`, `Irrigate as scheduled`), and explicit stale/unavailable surfacing.
6. **Seasonal Pest & Disease Radar (`/app/pests`):** Evaluates crop, Indian state, growth stage, and sowing date against live weather and ICAR/TNAU seasonal windows (`Kharif`, `Rabi`, `Zaid`, `Kuruvai`, `Samba`, `Thaladi`).
7. **Market Intelligence (`/app/market`):** Live Agmarknet (`data.gov.in`) modal prices or simulated baseline across 7 staple crops, MSP comparison badges, 30-day Recharts trends, AI sell/hold advisories, and searchable APMC mandis.
8. **Smart Seed Recommendation & Profit Prediction (`/app/seeds`, `/app/profit`):** Soil/season/state crop & variety matching (plus backend `/api/crops/recommend` wired to FastAPI tabular NPK+climate ML when numeric soil inputs are supplied), and farm ROI / cost-breakdown / monthly cashflow scenario modeling.
9. **Government Schemes, Farm Calendar, Community, Notifications & Profile (`/app/schemes`, `/app/calendar`, `/app/community`, `/app/notifications`, `/app/profile`):** Interactive Indian scheme matcher (`PM-KISAN`, `PMFBY`, `KCC`, `Soil Health Card`, `PMKSY`, `NFSM`) with official `.gov.in` links, local-persisted calendar task scheduler, peer/expert community feed, alert center, and farmer profile management.
10. **Multilingual UI & Voice Bar (`LangContext.jsx`, `VoiceBar.jsx`):** 13 languages across UI labels and Web Speech TTS locale codes (`en-IN`, `hi-IN`, `ta-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `pa-IN`, `or-IN`, `as-IN`, `ur-IN`). *(Note: Backend offline templates provide localized responses in 6 languages—English, Hindi, Tamil, Telugu, Kannada, Malayalam—and fall back to English for others; STT defaults to `en-IN` unless using LLM prompt language routing.)*

### 7.2 Public Landing & Showcase Pages
`/` (`Landing`), `/auth` (`Auth`), `/about` (`About`), `/services` (`Services`), `/blog` (`Blog`), and `/shop` (`Shop`).

---

## 8. Real-World Applications

- **Smallholder Smartphone Triage:** Enables farmers to screen suspicious foliar lesions and receive plain-language, policy-checked advice in regional Indian languages before visiting input dealers.
- **KVK & Agronomist Decision Support:** Surfaces Top-3 differential diagnoses, Grad-CAM visual attribution, uncertainty flags (`expert_review_required`), and CVAT XML 1.1 multi-annotator adjudication queues (`needs_adjudication`) for District Krishi Vigyan Kendras.
- **Water & Fertilizer Optimization:** Prevents wasteful irrigation ahead of forecasted rainfall events and pairs NPK/climate ML recommendations with Soil Health Card practices.
- **FPO & Cooperative Market Timing:** Helps Farmer Producer Organizations compare prevailing mandi rates against official MSP and store/sell timing guidance.
- **Reproducible Agricultural ML Research:** Provides researchers an open, leakage-audited benchmark harness comparing Global, Independent, and Hierarchical architectures alongside OOD rejection and INT8 quantization parity.

---

## 9. Quantitative Results & Verification Audit

> [!IMPORTANT]
> **Academic & Scientific Integrity Statement:** Following strict evaluation governance ([`AGRIMATE_MODEL_EVALUATION_REPORT.md`](AGRIMATE_MODEL_EVALUATION_REPORT.md), [`AGRIMATE_FIELD_VALIDATION_REPORT.md`](AGRIMATE_FIELD_VALIDATION_REPORT.md)), AgriMate separates **verified software/pipeline metrics** from **unexecuted real-world model claims**. Multi-GB raw image archives (`AGRIMATE_DATA/`) and newly trained PyTorch checkpoints (`AGRIMATE_MODELS/`) reside outside this git repository snapshot; therefore, **zero Indian field accuracy numbers are fabricated or claimed below.**

### 9.1 Automated Software & Cross-Process Test Verification

- **Last Documented Full Run ([`AGRIMATE_TEST_RESULTS.md`](AGRIMATE_TEST_RESULTS.md), `2026-12-02`):** **`22 / 22` tests passed** (`6/6` Node.js `node:test` + `16/16` Python `pytest`, `0` failures, `0` skipped), plus `node --check` passing across 8 backend modules and CLI verification that `run_training.py --train-available` blocks fake training (`"status": "blocked_no_verified_dataset"`) when `splits/` is empty.
- **Current Test Definitions Present in Repository (Inspected Directly):** **`30` automated test cases** across 6 test files:

| Test Suite | File | Test Count in Code | Scope Verified |
|---|---|---|---|
| **Express Gateway & Adapters (`node:test`)** | [`backend.test.mjs`](agri/agrimate/backend/tests/backend.test.mjs) | `9` | FastAPI response normalization, confidence != severity guard, `503`/`504`/`502`/`422` failure integrity, crop-scoped dedupe cache, legacy Keras isolation, bounded `inferenceQueue`, Soil/Crop/Fertilizer/Yield/Risk adapters, Express router auth/validation, Render URL normalization |
| **Dataset Pipeline (`pytest`)** | [`test_pipeline.py`](dataset_pipeline/tests/test_pipeline.py), [`test_import_kaggle_zip.py`](dataset_pipeline/tests/test_import_kaggle_zip.py), [`test_all_layers.py`](dataset_pipeline/tests/test_all_layers.py) | `11` (`7 + 2 + 2`) | Registry schema validation, disk/license/zip-slip guards, EXIF/blur/`dHash` clustering, CVAT XML 1.1 & pseudo-label firewall, zero-leakage grouped splits, Kaggle zip discovery, YOLO box export, Layer 4 tabular orchestration |
| **ML Platform & Security (`pytest`)** | [`test_ml_platform.py`](ml_platform/tests/test_ml_platform.py) | `9` | Offline `PretrainedWeightsUnavailableError`, pre-training corrupt/starved checks, epoch checkpoint resume, Quality Gate, synthetic A/B/C comparison, calibration/OOD, TorchScript/INT8 export, promotion/rollback gates, `5 MB` log rotation, prod fail-closed `ML_API_KEY`, `413`/`429`/`504`, Soil/Tabular endpoints |
| **Live Express ↔ FastAPI E2E (`pytest` + `node`)** | [`test_express_fastapi_integration.py`](ml_platform/tests/test_express_fastapi_integration.py) | `1` | Live Node `diseaseMl.js` HTTP multipart → live `uvicorn` FastAPI (`production` mode, `X-API-Key`) → `HierarchicalModelRouter` (`Paddy` `200`, blur `422`, `Pineapple` `503`, bad key `401`) |

### 9.2 Dataset Pipeline Execution Metrics (`2026-12-03` Run)

Observed from [`AGRIMATE_DATASET_MANIFEST.json`](AGRIMATE_DATASET_MANIFEST.json), [`AGRIMATE_DATA_QUALITY_REPORT.md`](AGRIMATE_DATA_QUALITY_REPORT.md), and [`AGRIMATE_DATASET_SPLIT_REPORT.md`](AGRIMATE_DATASET_SPLIT_REPORT.md) (executed on Windows 11, Python `3.13.7`, `D:\AGRIMATE_DATA`, `141.34 GB` free of `200.0 GB`):

| Pipeline Metric | Measured Value | Details |
|---|---|---|
| **Total Agricultural Images Scanned** | **`85,006`** | Public baseline compilations (PlantVillage + Paddy Doctor ingested externally) |
| **Acceptable Quality Images** | **`81,023`** (`95.31%`) | Passed resolution, brightness, contrast, Laplacian blur, and format checks |
| **Needs Review (Preserved for Robustness)** | **`3,188`** (`3.75%`) | Borderline blur, lighting, or aspect ratio retained separately |
| **Unusable (Excluded)** | **`795`** (`0.94%`) | Corrupt/unreadable or below hard resolution limits |
| **Total Usable Pool (`Acceptable + Needs review`)** | **`84,211`** | Grouped into **`58,443` atomic Union-Find clusters** |
| **Exact Duplicates Detected (SHA-256)** | **`3,732` pairs** | Isolated into identical atomic split groups |
| **Near-Duplicates Detected (64-bit `dHash`, Hamming <= 6)** | **`20,386` pairs** | Merged prior to splitting (`24,118` total duplicate pairs) |
| **Grouped Splits (`train / validation / test / external_test`)** | **`58,947` / `12,632` / `12,632` / `0`** | `~70% / 15% / 15%` split; `external_test: 0` (awaiting field collection) |
| **Post-Split Leakage Verification** | **`0` violations (`passed: true`)** | Zero shared `sha256`, `duplicate_cluster_id`, `plant_id`, `farm_id`, `session_id`, or `dHash <= 6` neighbors across splits |

### 9.3 Taxonomic Registry & Coverage Scale

| Registry Artifact | Count | Breakdown |
|---|---|---|
| **Crops ([`AGRIMATE_CROP_REGISTRY.json`](AGRIMATE_CROP_REGISTRY.json))** | **`89` crops** | `10` Tier-1, `22` Tier-2, `57` Tier-3 across 7 groups (`24` vegetables, `15` fruits, `15` plantation/spice, `12` cereals/millets, `10` oilseeds, `9` pulses/legumes, `4` commercial/fibre) |
| **Diseases ([`AGRIMATE_DISEASE_REGISTRY.json`](AGRIMATE_DISEASE_REGISTRY.json))** | **`73` diseases** | `45` fungal, `11` bacterial, `10` viral, `5` oomycete, `2` phytoplasma (`45` explicitly flag leaf-only diagnostic limits) |
| **Pests ([`AGRIMATE_PEST_REGISTRY.json`](AGRIMATE_PEST_REGISTRY.json))** | **`7` pests** | Paddy Hispa & Yellow Stem Borer, Chilli Thrips & Yellow Mite, Cotton Pink Bollworm, Maize Fall Armyworm, Brinjal Fruit & Shoot Borer |
| **Nutrient, Stress & Controls ([`AGRIMATE_NUTRIENT_STRESS_REGISTRY.json`](AGRIMATE_NUTRIENT_STRESS_REGISTRY.json))** | **`8` entries** | `4` nutrient deficiencies (N, Zn *Khaira*, K, Fe), `2` abiotic stresses (waterlogging, drought), `1` healthy, `1` unknown |
| **Condition Coverage Matrix ([`AGRIMATE_DATASET_COVERAGE.csv`](AGRIMATE_DATASET_COVERAGE.csv))** | **`88` conditions** | `29` conditions mapped (`35,128` raw public-labeled images, `Needs verification` status); `59` conditions marked `Data unavailable`; `0` expert-verified Indian field images |
| **Catalogued External Data Sources** | **`42` Kaggle + `6` Hugging Face** | Defined in [`dataset_pipeline/kaggle_catalog.json`](dataset_pipeline/kaggle_catalog.json) and [`download_hf_bundle.py`](dataset_pipeline/download_hf_bundle.py) |

### 9.4 Included Model Artifacts & Evaluation Pipeline Status

| Model / Component | Status in Repository | Details |
|---|---|---|
| **Included Legacy Keras Model** ([`agri/agrimate/backend/ml_model/`](agri/agrimate/backend/ml_model/)) | **Artifact Committed (`25.9 MB`)** | `best_model.keras` & `plant_disease_model.keras` (`25,897,603` bytes each), MobileNetV2 (`224x224`, Keras `3.14.1`), **18 classes across 6 produce types** (Apple 5, Banana 2, Bellpepper 2, Carrot 2, Cassava 5, Cherry 2). Serves fallback inference on Render (`KERAS_BACKEND=torch`); **not evaluated locally** due to missing `archive (5)/dataset_clean_final`. |
| **PyTorch Hierarchical Vision Models (`ml_platform`)** | **Pipeline Ready & Tested (Weights External)** | `run_training.py` + `evaluator.py` automatically output Accuracy, Macro/Weighted F1, Macro FNR, Top-3 Accuracy, OvR AUROC, 10-bin ECE, Brier Score, Risk-Coverage curves, per-class CSVs, confusion matrices, and reliability plots once `AGRIMATE_DATA/splits/` and `AGRIMATE_MODELS/` are populated on target GPU/storage. |
| **Tabular Crop, Fertilizer & Yield Models (`train_tabular_models.py`)** | **Pipeline Ready & Tested (Weights External)** | Benchmarks Logistic Regression, Random Forest, XGBoost, and LightGBM via 5-fold Stratified CV on CSVs; exports best Macro-F1 / R² `.joblib` pipelines to `models_root/tabular/`. |
| **Indian Field Validation (`external_test.csv`)** | **Pending Field Collection (`0` rows)** | Governed by [`AGRIMATE_DATA_COLLECTION_GUIDE.md`](AGRIMATE_DATA_COLLECTION_GUIDE.md) and [`AGRIMATE_ANNOTATION_GUIDE.md`](AGRIMATE_ANNOTATION_GUIDE.md). |

---

## 10. Reproducibility & Setup Guide

### 10.1 Prerequisites
- **Node.js:** `>= 20.0.0` (verified on `v24.4.1`) and `npm`
- **Python:** `3.11 – 3.13` (verified on `3.13.3` / `3.13.7`)
- **Database:** MongoDB Atlas URI or local MongoDB (`mongodb://127.0.0.1:27017/agrimate`)
- **Optional:** CUDA-capable GPU (for multi-crop vision training; CPU inference works out of the box)

### 10.2 Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/VISHAL9360/AgriMate-AI.git
   cd AgriMate-AI
   ```

2. **Create and activate the Python ML environment (`.venv_ml`):**
   ```powershell
   # Windows PowerShell
   python -m venv .venv_ml
   .\.venv_ml\Scripts\Activate.ps1
   pip install --upgrade pip
   pip install -r ml_platform/requirements.txt
   pip install -r ml_platform/requirements-dev.txt
   # Optional for Keras 3 PyTorch adapter (used by Render & local best_model.keras fallback):
   pip install keras h5py
   ```
   *(On Linux/macOS, activate via `source .venv_ml/bin/activate` and export `KERAS_BACKEND=torch`.)*

3. **Install Express Backend & React Frontend dependencies:**
   ```bash
   cd agri/agrimate/backend
   npm install
   cd ..
   npm install
   cd ../..
   ```

4. **Configure Environment Variables (Zero Secrets in Git):**
   - Copy [`agri/agrimate/backend/.env.example`](agri/agrimate/backend/.env.example) to `agri/agrimate/backend/.env` and set:
     ```env
     PORT=5001
     NODE_ENV=development
     JWT_SECRET=<your-long-random-secret>
     CORS_ORIGIN=http://localhost:5174
     MONGODB_URI=mongodb://127.0.0.1:27017/agrimate
     ML_SERVICE_URL=http://127.0.0.1:8000
     ML_API_KEY=<shared-secret-with-fastapi>
     KERAS_BACKEND=torch
     AGRIMATE_ENABLE_EXISTING_KERAS=true
     ALLOW_OFFLINE_DEMO_FALLBACK=false
     # Optional external APIs:
     GEMINI_API_KEY=
     GROQ_API_KEY=
     OPENWEATHER_API_KEY=
     DATA_GOV_API_KEY=
     ```
   - Configure [`ml_platform/.env.example`](ml_platform/.env.example) values for FastAPI (`AGRIMATE_ENV=development` or `production`, `ML_API_KEY` matching backend).

### 10.3 Running the Integrated Stack

- **Windows One-Click Launcher:**
  ```powershell
  # Starts FastAPI (:8000), Express (:5001), and Vite (:5174) with readiness polling:
  .\start_agrimate.ps1 -OpenBrowser
  # Or double-click run_all.bat

  # Stop all services cleanly:
  .\stop_agrimate.ps1
  ```

- **Cross-Platform Manual Startup (3 Terminals):**
  ```bash
  # Terminal 1: FastAPI ML Service (:8000)
  KERAS_BACKEND=torch uvicorn ml_platform.api.app:app --host 127.0.0.1 --port 8000 --workers 1

  # Terminal 2: Express Backend (:5001)
  cd agri/agrimate/backend && npm start

  # Terminal 3: Vite Frontend (:5174)
  cd agri/agrimate && npm run dev
  ```
  - Frontend URL: `http://localhost:5174` (Vite automatically proxies `/api` to `http://localhost:5001`)
  - Express Health: `http://localhost:5001/api/health`
  - FastAPI Readiness: `http://127.0.0.1:8000/ready`

### 10.4 Reproducing Dataset Pipeline, Training & Benchmarks

```bash
# 1. Dry-run hardware, disk space & manifest check
python dataset_pipeline/run_pipeline.py --dry-run --verbose

# 2. Run idempotent dataset pipeline (registries, QC, dHash dedup, splits, manifests, reports)
python dataset_pipeline/run_pipeline.py --verbose

# 3. Inspect hardware & Document 1 split readiness
python ml_platform/run_training.py --inspect-only

# 4. Train hierarchical crop + disease classifiers (only runs if verified splits exist)
python ml_platform/run_training.py --train-available --backbone efficientnet_b0 --promote

# 5. Train tabular crop/fertilizer/yield models from CSVs
python ml_platform/train_tabular_models.py --ml-config ml_platform/config.yaml

# 6. Benchmark Architecture A (Global) vs Architecture C (Hierarchical) on identical splits
python ml_platform/benchmark_arch.py --ml-config ml_platform/config.yaml --backbone mobilenet_v3_small
```

### 10.5 Running Automated Verification Tests

```bash
# Express & ML adapter unit tests (node:test)
cd agri/agrimate/backend && npm test

# Dataset pipeline, ML platform security, and live Node <-> FastAPI integration tests
cd ../../..
python -m pytest -v dataset_pipeline/tests/ ml_platform/tests/
```

### 10.6 Cloud Deployment Reference
- **Backend + ML Service (Render):** Defined declaratively in [`render.yaml`](render.yaml) (`agrimate-backend` Node service + `agrimate-ml` Python `standard` plan service running CPU PyTorch + Keras 3 `torch` backend with fail-closed `ML_API_KEY`).
- **Frontend (Vercel):** Configured via [`agri/agrimate/vercel.json`](agri/agrimate/vercel.json) with SPA rewrites and `VITE_API_URL=https://agrimate-backend-u7v9.onrender.com/api`.

---

## 11. IIT Project Report Structure

For academic submission, thesis formatting, or viva evaluation, the repository maps cleanly to the following standard IIT B.Tech / M.Tech / Capstone report structure:

```text
1. Abstract & Executive Overview
2. Chapter 1: Introduction & Problem Formulation
   ├── 1.1 Indian Agronomic Context & Stakeholder Pain Points
   ├── 1.2 ML Reliability Challenges in Field Agriculture (Domain Shift, Leakage, OOD)
   └── 1.3 Objectives & Scope of AgriMate AI
3. Chapter 2: Literature Survey & Existing Solutions Analysis
   ├── 2.1 Plant Pathology Vision Benchmarks (PlantVillage, PlantDoc, Paddy Doctor)
   ├── 2.2 Limitations of Flat CNNs, Ungrounded LLMs, and Siloed Portals
   └── 2.3 Comparative Gap Matrix
4. Chapter 3: System Architecture & Multi-Service Design
   ├── 3.1 Presentation Layer (React 19, R3F Three.js, Web Speech)
   ├── 3.2 API Gateway & Unified Intelligence Engine (Express 5, MongoDB, Queueing)
   ├── 3.3 ML Inference Microservice (FastAPI, Bounded Concurrency, Auth & Rate Limiting)
   └── 3.4 Enterprise Reference Adapter (Spring Boot 3.4 / Java 21)
5. Chapter 4: Dataset Engineering & Leakage-Free Governance
   ├── 4.1 Taxonomy Registry Design (89 Crops, 73 Diseases, 7 Pests, 8 Stress/Controls)
   ├── 4.2 Quality Gates, EXIF Hygiene & SHA-256 / 64-bit dHash Clustering
   ├── 4.3 Expert Adjudication Workflow & Pseudo-Label Firewall
   └── 4.4 Union-Find Grouped Splitting & External Indian Field Isolation
6. Chapter 5: Machine Learning Modeling, Calibration & Safety
   ├── 5.1 Pretrained Backbones & Two-Phase Transfer Learning
   ├── 5.2 Comparative Architectures: Global (A) vs Independent (B) vs Hierarchical (C)
   ├── 5.3 Temperature Scaling, ECE/Brier & Energy/Cosine OOD Unknown Rejection
   ├── 5.4 Decoupled Lesion Severity, Seasonal Risk & Tabular Recommenders
   └── 5.5 Grounded RAG + Policy Guardrails for Agricultural Advisory Safety
7. Chapter 6: Implementation & Reproducibility
   ├── 6.1 Environment Configuration, Startup Orchestration & Cloud Topology
   └── 6.2 MLOps Model Versioning, Promotion Gates & Rotating Telemetry
8. Chapter 7: Quantitative Results, Verification & Critical Audit
   ├── 7.1 Automated Software & Cross-Process Integration Test Matrix
   ├── 7.2 Dataset Pipeline Deduplication & Split Leakage Verification Results
   └── 7.3 Honest Evaluation Boundaries & Field Validation Readiness
9. Chapter 8: Applications, Limitations & Future Scope
   ├── 8.1 Target Deployments (Farmers, KVKs, FPOs, Researchers)
   ├── 8.2 Current Technical & Data Limitations
   └── 8.3 Future Roadmap (IoT Telemetry, Drone/Satellite Imagery, Multi-State Field Trials)
10. References & Appendices (API Contracts, Schema Definitions, Audit Reports)
```

---

## 12. Project Write-Up & Documentation Index

- **Additional Project Write-Up:** See [`WRITEUP.md`](WRITEUP.md) for the standalone project write-up covering the 12-part overview, problem statement, proposed solution, feature summary, workflow, expected impact, and innovation highlights alongside an engineering alignment note.

<details>
<summary><strong>Click to expand Full Repository Directory & Engineering Audit Documentation Index</strong></summary>

```text
AgriMate-AI-main/
├── README.md                              # Primary technical & academic documentation (this file)
├── WRITEUP.md                             # Standalone 12-section project write-up + engineering addendum
├── render.yaml                            # Render multi-service IaC (Node backend + Python FastAPI ML)
├── requirements.txt                       # Root Python ML/data dependencies
├── start_agrimate.ps1 / stop_agrimate.ps1 # Windows full-stack lifecycle orchestration scripts
├── run_all.bat                            # One-click Windows launcher
├── train.py / predict_service.py          # Legacy TensorFlow/Keras MobileNetV2 training & Flask :5050 server
├── agri/agrimate/                         # Frontend (React 19 + Vite 8 + Tailwind + R3F 3D + 13-lang i18n)
│   ├── vercel.json                        # Vercel SPA routing config
│   ├── src/pages/                         # 21 routes (Landing, Auth, Dashboard, DiseaseDetection, SoilAnalysis, etc.)
│   └── backend/                           # Express 5 + Mongoose 8 API Gateway
│       ├── server.js                      # Security headers, CORS, rate limiters, route mounting
│       ├── routes/                        # 13 REST route modules
│       ├── models/                        # 12 Mongoose schemas
│       ├── utils/                         # diseaseMl, inferenceQueue, intelligenceEngine, aiResponder, policyGuard, weatherService
│       ├── ml_model/                      # Committed 18-class Keras MobileNetV2 weights & class_names.json
│       └── tests/backend.test.mjs         # 9 Node.js unit & router integration tests
├── ml_platform/                           # Modular PyTorch + FastAPI ML inference & training platform
│   ├── api/app.py & schemas.py            # Production FastAPI endpoints & Pydantic v2 contracts
│   ├── architectures.py & backbones.py    # Global / Independent / Hierarchical Router + 8 vision backbones
│   ├── calibration_ood.py & quality_gate.py # Temperature scaling, ECE, Energy/Cosine OOD, image quality gate
│   ├── trainer.py & run_training.py       # 2-phase transfer learning, checkpoint resume, CLI
│   ├── localization_severity.py & seasonal_risk.py # YOLO/mask severity + ICAR/TNAU seasonal risk
│   ├── train_tabular_models.py & soil_pest_trainer.py # Tabular NPK/Fertilizer/Yield & Soil/Pest trainers
│   ├── optimizer.py, monitoring.py, versioning_ml.py  # TorchScript/INT8, 5MB log rotation, promotion/rollback
│   └── tests/                             # 10 pytest unit & cross-process Node <-> FastAPI integration tests
├── dataset_pipeline/                      # Leakage-free Indian agricultural dataset engineering pipeline
│   ├── run_pipeline.py & execute_all_layers.py # Pipeline CLI & 5-layer orchestrator
│   ├── quality.py & splitter.py           # EXIF hygiene, SHA-256 + 64-bit dHash, Union-Find grouped splitting
│   ├── annotation.py & layer2_severity_detection.py # CVAT XML 1.1, adjudication, YOLO/mask prep
│   ├── kaggle_catalog.json & download_*   # 42 Kaggle + 6 Hugging Face dataset ingestion tools
│   └── tests/                             # 11 pytest pipeline verification tests
├── integrations/spring-boot/              # Reference Spring Boot 3.4 / Java 21 gateway client & JPA entity
└── AGRIMATE_*.md / *.json / *.csv         # 20+ engineering audits, dataset registries & validation reports
```

**Key Audit & Technical Reports in Repository Root:**
- [`AGRIMATE_PROJECT_AUDIT.md`](AGRIMATE_PROJECT_AUDIT.md) & [`AGRIMATE_IMPLEMENTATION_STATUS.md`](AGRIMATE_IMPLEMENTATION_STATUS.md) — Component-by-component engineering truth matrix
- [`AGRIMATE_MODEL_ARCHITECTURE.md`](AGRIMATE_MODEL_ARCHITECTURE.md) & [`AGRIMATE_MODEL_EVALUATION_REPORT.md`](AGRIMATE_MODEL_EVALUATION_REPORT.md) — ML inference architecture & evaluation status
- [`AGRIMATE_DATASET_ARCHITECTURE.md`](AGRIMATE_DATASET_ARCHITECTURE.md), [`AGRIMATE_DATASET_SPLIT_REPORT.md`](AGRIMATE_DATASET_SPLIT_REPORT.md) & [`AGRIMATE_DATA_QUALITY_REPORT.md`](AGRIMATE_DATA_QUALITY_REPORT.md) — Dataset governance, deduplication & split verification
- [`AGRIMATE_BACKEND_AUDIT.md`](AGRIMATE_BACKEND_AUDIT.md), [`AGRIMATE_API_SECURITY_REPORT.md`](AGRIMATE_API_SECURITY_REPORT.md) & [`AGRIMATE_ML_INTEGRATION_REPORT.md`](AGRIMATE_ML_INTEGRATION_REPORT.md) — Security hardening & backend integration audit
- [`AGRIMATE_TEST_RESULTS.md`](AGRIMATE_TEST_RESULTS.md), [`AGRIMATE_FIELD_VALIDATION_REPORT.md`](AGRIMATE_FIELD_VALIDATION_REPORT.md) & [`AGRIMATE_MODEL_LIMITATIONS.md`](AGRIMATE_MODEL_LIMITATIONS.md) — Test matrix, domain breakdown & safety boundaries
- [`AGRIMATE_ML_API_DOCUMENTATION.md`](AGRIMATE_ML_API_DOCUMENTATION.md), [`AGRIMATE_DEPLOYMENT_GUIDE.md`](AGRIMATE_DEPLOYMENT_GUIDE.md) & [`AGRIMATE_TRAINING_PLAN.md`](AGRIMATE_TRAINING_PLAN.md) — API contracts, ops deployment & 90-day roadmap
- [`AGRIMATE_ANNOTATION_GUIDE.md`](AGRIMATE_ANNOTATION_GUIDE.md), [`AGRIMATE_DATA_COLLECTION_GUIDE.md`](AGRIMATE_DATA_COLLECTION_GUIDE.md) & [`AGRIMATE_PUBLIC_DATASETS_INVENTORY.md`](AGRIMATE_PUBLIC_DATASETS_INVENTORY.md) — Pathology labeling, smartphone field collection & public dataset audit

</details>

---

## 13. References

### 13.1 Benchmark & Public Agricultural Datasets ([`AGRIMATE_PUBLIC_DATASETS_INVENTORY.md`](AGRIMATE_PUBLIC_DATASETS_INVENTORY.md))
1. **PlantVillage Dataset:** Hughes & Salathé (2015) / Mohanty et al. (2016), GitHub & Kaggle/Mendeley mirrors (`54,306` images, `38` classes, CC BY-NC-SA 4.0 / CC0). ([GitHub](https://github.com/spMohanty/PlantVillage-Dataset))
2. **PlantDoc Dataset:** Singh et al., IIT Gandhinagar (CoDS-COMAD 2020) (`2,598` base images, `9,216` cropped leaf bounding boxes, CC BY 4.0). ([GitHub](https://github.com/pratikkayal/PlantDoc-Dataset))
3. **Paddy Doctor Dataset (Full & Kaggle Competition):** Petchiammal et al., Manonmaniam Sundaranar University (IEEE DataPort / Kaggle, `16,225` full images / `10,407` Kaggle train images, Tirunelveli, Tamil Nadu). DOI: [`10.21227/hz4v-af08`](https://doi.org/10.21227/hz4v-af08) · [Kaggle](https://www.kaggle.com/competitions/paddy-disease-classification)
4. **Cassava Leaf Disease Classification Dataset:** Makerere University / NaCRRI Uganda (`21,367` labeled images). [Kaggle](https://www.kaggle.com/c/cassava-leaf-disease-classification)
5. **15 Crop and 45 Disease and Healthy Leaf Plant Disease Dataset (FC45DHLPD):** MNIT Jaipur & Bikaner Technical University (Mendeley Data, CC BY 4.0). DOI: [`10.17632/ph9g2cfxwm.1`](https://doi.org/10.17632/ph9g2cfxwm.1)
6. **Multi-Crop Disease Dataset (Tamil Nadu Field Collection):** Prem Kumar E. (Mendeley Data, `23,000+` images including YOLO bounding-box annotations, CC BY 4.0). DOI: [`10.17632/6243z8r6t6.1`](https://doi.org/10.17632/6243z8r6t6.1)
7. **Additional Curated Catalog Sources:** `42` verified Kaggle dataset entries in [`dataset_pipeline/kaggle_catalog.json`](dataset_pipeline/kaggle_catalog.json) and `6` Hugging Face datasets in [`dataset_pipeline/download_hf_bundle.py`](dataset_pipeline/download_hf_bundle.py) (including *Tomato-Village*, *Gujarat Rice Leaf*, *Chilli Diseases*, *Groundnut Leaf*, *Maize Leaf*, *BananaLSD*, and *KisanVaani / Kisan Call Centre* Q&A corpora).

### 13.2 Authoritative Agronomic & Indian Government Portals ([`AGRIMATE_CROP_REGISTRY.json`](AGRIMATE_CROP_REGISTRY.json), [`AGRIMATE_DISEASE_REGISTRY.json`](AGRIMATE_DISEASE_REGISTRY.json))
- **ICAR & National Research Institutes:** Indian Council of Agricultural Research ([icar.org.in](https://icar.org.in/)), ICAR-IIRR (Rice), ICAR-IIWBR (Wheat), ICAR-IIMR (Maize/Millets), ICAR-CICR (Cotton), ICAR-IIHR (Horticulture), ICAR-IIVR (Vegetables), ICAR-CPRI (Potato), ICAR-CTCRI (Tuber Crops/Cassava), ICAR-DGR (Groundnut), ICAR-DRMR (Rapeseed-Mustard), ICAR-SBI (Sugarcane), ICAR-NRCB (Banana), ICAR-CITH (Temperate Horticulture), ICAR-NRCP (Pomegranate), ICAR-CPCRI (Plantation Crops), ICRISAT, ICAR-CRIDA, ICAR-NIBSM.
- **Extension & Knowledge Portals:** Tamil Nadu Agricultural University ([agritech.tnau.ac.in](https://agritech.tnau.ac.in/)), CABI PlantwisePlus Knowledge Bank ([plantwiseplusknowledgebank.org](https://plantwiseplusknowledgebank.org/)), Krishi Vigyan Kendra (KVK) & State Agricultural Universities (SAU) Network.
- **Government Schemes & Market Infrastructure:** PM-KISAN ([pmkisan.gov.in](https://pmkisan.gov.in/)), PMFBY ([pmfby.gov.in](https://pmfby.gov.in/)), Soil Health Card Scheme ([soilhealth.dac.gov.in](https://soilhealth.dac.gov.in/)), PMKSY ([pmksy.gov.in](https://pmksy.gov.in/)), Agmarknet / Open Government Data Platform India (`api.data.gov.in`), e-NAM.

### 13.3 Core Software Frameworks, Methodologies & External APIs
- **Deep Learning & Calibration Implementations:** PyTorch & Torchvision (`MobileNetV3`, `EfficientNet`, `ConvNeXt`, `ResNet50`, `ViT-B/16`), Keras 3 (`MobileNetV2`), Ultralytics YOLO, and post-hoc reliability modules implemented in [`ml_platform/calibration_ood.py`](ml_platform/calibration_ood.py) (Temperature Scaling, 10-bin ECE, Multi-class Brier Score, Energy Score, Penultimate Cosine Embedding Distance, Risk-Coverage Curves).
- **Web, Tabular ML & Data Stack:** React 19, Vite 8, Tailwind CSS 3, Three.js / React Three Fiber, Express 5, Mongoose 8, FastAPI, Pydantic v2, Scikit-learn, XGBoost, LightGBM, Open-Meteo API, OpenWeatherMap API, MET Norway Locationforecast 2.0, Google Gemini API, Groq API.

---

<div align="center">

**Developed by Team InnovaTex** · Originally prototyped for *Bharat Academix CodeQuest 2026* and engineered into a full multi-tier research & production platform.

</div>
