import { buildFreshness } from './freshness.js';
import { recordProviderSuccess, recordProviderFailure } from './dataIngestion.js';
import {
  getActiveRegistryMetadata,
  hashImageBuffer,
  findRecentDuplicatePrediction,
  recordTraceability,
} from './modelRegistry.js';
import { validateRecommendationPolicy } from './policyGuard.js';

const DEFAULT_ML_URL = 'http://127.0.0.1:8000';
const DEFAULT_ML_HTTP_TIMEOUT_MS = Math.max(5000, Number(process.env.ML_HTTP_TIMEOUT_MS || process.env.ML_JOB_TIMEOUT_MS || 20000));

export function resolveMlBaseUrl(mlUrl = '') {
  const raw = String(mlUrl || process.env.ML_SERVICE_URL || DEFAULT_ML_URL).trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(raw)) return raw;
  return raw.includes(':') || !raw.includes('.') ? `http://${raw}` : `https://${raw}`;
}

export const TF_MODEL_META = {
  model: 'AgriMate-Hierarchical-ML (PyTorch / FastAPI)',
  architecture: 'QualityGate -> CropID + OOD -> Hierarchical Disease Router',
  analysisType: 'Deep Learning — AgriMate FastAPI ML Service',
  framework: 'PyTorch / FastAPI',
  inputSize: '224x224',
  isRealAI: true,
};

export const MOCK_MODEL_META = {
  model: 'Offline-Demo-Fallback (Simulation Only)',
  architecture: 'Static Fallback (ML Service Unreachable)',
  analysisType: 'Simulated Fallback — Offline Demonstration Only',
  framework: 'Static fallback',
  inputSize: '224x224',
  isRealAI: false,
};

export const SOIL_MOCK_META = {
  model: 'Soil-Analyzer-v1 (Simulation)',
  architecture: 'Rule-based fallback (No Soil CNN deployed)',
  analysisType: 'Simulated Soil Analysis',
  framework: 'Static rule-based',
  isRealAI: false,
};

const DEFAULT_LIMITATIONS =
  'Trained on an 18-class produce/crop subset (Apple, Banana, Bellpepper, Carrot, Cassava, Cherry); accuracy drops on unseen crops, mixed infections, or heavy glare/shadow.';

export const DISEASE_INFO = {
  'Apple__black_rot': {
    causes: ['Fungal infection (Botryosphaeria obtusa)', 'Warm humid weather'],
    visualSymptoms: ['Purple-to-brown frog-eye leaf spots', 'Firm dark rotting lesions with concentric rings on fruit'],
    similarDiseases: ['Apple Scab (velvety olive-green spots vs frog-eye rings)', 'Bitter Rot'],
    treatments: [{ name: 'Captan 50% WP', dosage: '2g/L', method: 'Foliar spray every 10 days', type: 'Chemical' }],
    preventive: ['Remove mummified fruits', 'Prune dead and infected branches'],
    references: ['ICAR-CITH Apple Orchard Protection Guide'],
  },
  'Apple__Healthy': {
    causes: [],
    visualSymptoms: ['Uniform green leaf lamina without necrotic spots or powdery coating'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Maintain balanced nutrition', 'Regular canopy monitoring'],
    references: ['ICAR-CITH Horticulture Advisory'],
  },
  'Apple__Rotten': {
    causes: ['Post-harvest fungal decay', 'Physical bruising or storage moisture'],
    visualSymptoms: ['Soft sunken brown decay on fruit skin', 'Watery or spongy necrotic flesh'],
    similarDiseases: ['Apple Black Rot', 'Blue Mold'],
    treatments: [{ name: 'Thiabendazole', dosage: 'Per approved post-harvest label', method: 'Post-harvest dip', type: 'Chemical' }],
    preventive: ['Handle fruit carefully during harvest', 'Store in cool dry ventilated crates'],
    references: ['NHB Post-Harvest Apple Handling Standards'],
  },
  'Apple__rust': {
    causes: ['Cedar-apple rust (Gymnosporangium juniperi-virginianae)', 'Wet spring weather'],
    visualSymptoms: ['Bright orange-yellow spots on upper leaf surface', 'Cup-like spore structures underneath'],
    similarDiseases: ['Apple Scab (olive-brown lesions vs bright orange rust spots)'],
    treatments: [{ name: 'Myclobutanil', dosage: '1ml/L', method: 'Spray at pink bud stage', type: 'Chemical' }],
    preventive: ['Remove nearby juniper alternate hosts', 'Plant rust-tolerant varieties'],
    references: ['ICAR-CITH Temperate Fruit Pathology'],
  },
  'Apple__scab': {
    causes: ['Venturia inaequalis fungus', 'Cool wet spring weather'],
    visualSymptoms: ['Olive-green to dark velvety spots on leaves and fruit', 'Leaf puckering or premature drop'],
    similarDiseases: ['Apple Black Rot', 'Sooty Blotch'],
    treatments: [{ name: 'Mancozeb 75% WP', dosage: '2g/L', method: 'Spray at bud break', type: 'Chemical' }],
    preventive: ['Rake and destroy fallen leaves', 'Use scab-resistant cultivars'],
    references: ['ICAR-CITH Apple Scab Management'],
  },
  'Banana__Healthy': {
    causes: [],
    visualSymptoms: ['Clean uniform peel/leaf tissue without black anthracnose lesions'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Regular soil testing', 'Proper drainage and irrigation'],
    references: ['ICAR-NRCB Trichy Banana Advisory'],
  },
  'Banana__Rotten': {
    causes: ['Anthracnose / crown rot', 'Over-ripening or mechanical injury'],
    visualSymptoms: ['Sunken dark brown-to-black patches', 'Softened peel tissue'],
    similarDiseases: ['Banana Freckle', 'Chilling injury'],
    treatments: [{ name: 'Propiconazole 25% EC', dosage: '0.1% solution', method: 'Pre-harvest foliar spray per label', type: 'Chemical' }],
    preventive: ['Use disease-free tissue-culture suckers', 'Practice crop rotation and gentle handling'],
    references: ['ICAR-NRCB Banana Post-Harvest & Disease Manual'],
  },
  'Bellpepper__Healthy': {
    causes: [],
    visualSymptoms: ['Glossy firm pericarp / green leaves without soft rot or lesions'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Adequate plant spacing', 'Balanced fertilization'],
    references: ['ICAR-IIHR Capsicum Cultivation Guide'],
  },
  'Bellpepper__Rotten': {
    causes: ['Phytophthora blight', 'Bacterial soft rot'],
    visualSymptoms: ['Water-soaked soft lesions spreading rapidly', 'Foul odor or white mold growth in humid air'],
    similarDiseases: ['Anthracnose fruit rot', 'Sunscald'],
    treatments: [{ name: 'Copper Oxychloride 50% WP', dosage: '3g/L', method: 'Foliar + soil drench', type: 'Chemical' }],
    preventive: ['Improve raised-bed drainage', 'Avoid overhead irrigation'],
    references: ['ICAR-IIHR Pepper Protection Advisory'],
  },
  'Carrot__Healthy': {
    causes: [],
    visualSymptoms: ['Smooth uniform root surface / vibrant green foliage without rot'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Crop rotation', 'Well-drained loose sandy-loam soil'],
    references: ['ICAR Vegetable Production Guide'],
  },
  'Carrot__Rotten': {
    causes: ['Cavity spot', 'Root rot (Pythium / Sclerotinia spp.)'],
    visualSymptoms: ['Soft dark watery lesions on taproot', 'White cottony mycelial growth in storage'],
    similarDiseases: ['Bacterial soft rot', 'Black rot'],
    treatments: [{ name: 'Thiram', dosage: '3g/kg seed', method: 'Seed treatment before sowing', type: 'Chemical' }],
    preventive: ['Avoid waterlogging', 'Maintain soil pH 6–7'],
    references: ['ICAR-IIVR Root Crop Disease Notes'],
  },
  'Cassava__bacterial_blight': {
    causes: ['Xanthomonas axonopodis pv. manihotis', 'Infected stem cuttings'],
    visualSymptoms: ['Angular water-soaked leaf spots', 'Wilting, stem gum exudation, and tip dieback'],
    similarDiseases: ['Cassava Brown Streak Disease', 'Drought leaf drop'],
    treatments: [{ name: 'Copper Oxychloride 50% WP', dosage: '3g/L', method: 'Spray every 10 days', type: 'Chemical' }],
    preventive: ['Use disease-free cuttings', 'Avoid overhead irrigation'],
    references: ['ICAR-CTCRI Cassava Protection Guide'],
  },
  'Cassava__brown_streak_disease': {
    causes: ['Cassava brown streak virus (CBSV)', 'Whitefly vector transmission'],
    visualSymptoms: ['Feathery chlorosis along secondary leaf veins', 'Brown necrotic streaks on stems/roots'],
    similarDiseases: ['Cassava Mosaic Disease (leaf distortion vs vein chlorosis)'],
    treatments: [{ name: 'Imidacloprid 17.8% SL', dosage: '0.5ml/L', method: 'Vector control spray per label', type: 'Chemical' }],
    preventive: ['Use virus-tested clean cuttings', 'Monitor and control whitefly vectors'],
    references: ['ICAR-CTCRI / TNAU Tapioca Viral Advisory'],
  },
  'Cassava__green_mottle': {
    causes: ['Cassava green mottle virus (CsGMV)', 'Infected planting material'],
    visualSymptoms: ['Faint chlorotic mottling on young leaves', 'Mild leaf margin puckering'],
    similarDiseases: ['Cassava Mosaic Disease', 'Nutrient chlorosis'],
    treatments: [{ name: 'Dimethoate', dosage: '2ml/L', method: 'Vector control spray per label', type: 'Chemical' }],
    preventive: ['Remove and destroy infected plants', 'Use clean planting material'],
    references: ['ICAR-CTCRI Cassava Virology Reference'],
  },
  'Cassava__healthy': {
    causes: [],
    visualSymptoms: ['Uniform green palmate leaves with no chlorotic mosaic or angular spots'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Regular field scouting', 'Balanced NPK nutrition'],
    references: ['TNAU Agritech Portal — Tapioca'],
  },
  'Cassava__mosaic_disease': {
    causes: ['African/Indian cassava mosaic begomovirus', 'Bemisia tabaci whitefly'],
    visualSymptoms: ['Yellow-green mosaic patches across leaf blade', 'Distorted twisted narrow leaf lobes'],
    similarDiseases: ['Cassava Green Mottle', 'Zinc/Iron deficiency'],
    treatments: [{ name: 'Thiamethoxam 25% WG', dosage: '0.5g/L', method: 'Vector control drench or foliar spray', type: 'Chemical' }],
    preventive: ['Plant mosaic-resistant varieties', 'Rogue infected plants early'],
    references: ['ICAR-CTCRI & TNAU Cassava Mosaic Management'],
  },
  'Cherry__healthy': {
    causes: [],
    visualSymptoms: ['Smooth green foliage without white powdery fungal coating'],
    similarDiseases: [],
    treatments: [],
    preventive: ['Proper orchard pruning', 'Balanced fertilization'],
    references: ['ICAR-CITH Stone Fruit Advisory'],
  },
  'Cherry__powdery_mildew': {
    causes: ['Podosphaera clandestina fungus', 'Low humidity with warm days and cool nights'],
    visualSymptoms: ['White powdery felt-like patches on leaf undersides/tops', 'Upward leaf curling on young shoots'],
    similarDiseases: ['Cherry leaf spot', 'Aphid leaf curl'],
    treatments: [{ name: 'Sulfur 80% WP', dosage: '2g/L', method: 'Dust or foliar spray', type: 'Chemical' }],
    preventive: ['Improve canopy air circulation', 'Avoid excess nitrogen'],
    references: ['ICAR-CITH Cherry Disease Guide'],
  },
};

export const MOCK_DISEASES = [
  {
    disease: 'Wheat Leaf Rust (Puccinia triticina)',
    confidence: 96.8,
    severity: 'High',
    affectedArea: '30–40%',
    causes: ['Humid weather conditions', 'Dense plant spacing', 'Susceptible variety'],
    visualSymptoms: ['Scattered round orange-brown uredinial pustules on upper leaf blade'],
    similarDiseases: ['Yellow Rust (linear stripes vs scattered pustules)', 'Stem Rust'],
    treatments: [
      { name: 'Propiconazole 25% EC', dosage: '0.1% solution', method: 'Foliar spray immediately', type: 'Chemical' },
      { name: 'Tebuconazole 25.9% EC', dosage: '0.1% solution', method: 'Alternate spray after 10 days', type: 'Chemical' },
      { name: 'Pseudomonas fluorescens', dosage: '10g/liter', method: 'For mild early stages', type: 'Biological' },
    ],
    preventive: [
      'Use resistant varieties (HD-2967, PBW-550) next season',
      'Avoid excessive nitrogen application',
      'Ensure proper spacing for air circulation',
      'Monitor fields weekly during humid weather',
    ],
    references: ['ICAR-IIWBR Rust Advisory (Simulated Fallback)'],
  },
  {
    disease: 'Yellow Rust (Puccinia striiformis)',
    confidence: 94.2,
    severity: 'Medium',
    affectedArea: '15–25%',
    causes: ['Cool and humid weather', 'Dense canopy', 'Late sowing'],
    visualSymptoms: ['Yellow-orange spore pustules arranged in narrow longitudinal stripes'],
    similarDiseases: ['Wheat Leaf Rust', 'Septoria leaf blotch'],
    treatments: [
      { name: 'Tebuconazole 25.9% EC', dosage: '0.1% solution', method: 'Foliar spray', type: 'Chemical' },
      { name: 'Mancozeb 75% WP', dosage: '2g/liter', method: 'Preventive spray every 10 days', type: 'Chemical' },
    ],
    preventive: ['Monitor field weekly', 'Avoid late sowing', 'Use yellow-rust resistant varieties'],
    references: ['ICAR-IIWBR Rust Advisory (Simulated Fallback)'],
  },
  {
    disease: 'Powdery Mildew (Erysiphe graminis)',
    confidence: 91.5,
    severity: 'Low',
    affectedArea: '10–15%',
    causes: ['Dry hot weather with high humidity nights', 'Excess nitrogen'],
    visualSymptoms: ['White-to-gray powdery fungal patches on leaf surface'],
    similarDiseases: ['Downy mildew', 'Early leaf spot'],
    treatments: [
      { name: 'Sulfur 80% WP', dosage: '2g/liter', method: 'Dust or spray on leaves', type: 'Chemical' },
      { name: 'Karathane (Dinocap)', dosage: '1ml/liter', method: 'Foliar spray', type: 'Chemical' },
    ],
    preventive: ['Avoid excess nitrogen', 'Improve air circulation', 'Use tolerant varieties'],
    references: ['ICAR Crop Protection Reference (Simulated Fallback)'],
  },
];

export function formatClassLabel(label = '') {
  return String(label).replace(/__/g, ' — ').replace(/_/g, ' ').trim();
}

export function extractImageInput(req) {
  if (req.file?.buffer) {
    return {
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'image/jpeg',
      filename: req.file.originalname || 'image.jpg',
    };
  }

  const raw = req.body?.image;
  if (typeof raw !== 'string' || !raw.trim()) return null;

  const dataUrlMatch = raw.trim().match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    const [, mimeType, b64] = dataUrlMatch;
    const ext = mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
    return {
      buffer: Buffer.from(b64, 'base64'),
      mimeType,
      filename: `image.${ext}`,
    };
  }

  return null;
}

export async function callTFService(
  imageInput,
  { cropHint = '', requestId = '', mlUrl = '', apiKey = '', timeoutMs = DEFAULT_ML_HTTP_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {},
) {
  if (!imageInput?.buffer?.length) return { ok: false, offline: true };
  const baseUrl = resolveMlBaseUrl(mlUrl);
  const endpoint = `${baseUrl}/predict/complete`;
  const effectiveKey = apiKey || process.env.ML_API_KEY || '';
  const t0 = Date.now();

  try {
    const formData = new FormData();
    const blob = new Blob([imageInput.buffer], { type: imageInput.mimeType || 'image/jpeg' });
    formData.append('image', blob, imageInput.filename || 'image.jpg');
    if (cropHint) formData.append('crop', String(cropHint));

    const headers = {};
    if (effectiveKey) headers['X-API-Key'] = effectiveKey;
    if (requestId) headers['X-Request-Id'] = requestId;

    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      body: formData,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const data = await resp.json().catch(() => null);
    if (resp.status === 422) {
      recordProviderSuccess('AgriMate-ML', 'ml', Date.now() - t0);
      return { ok: false, rejected: true, status: 422, detail: data || {} };
    }
    if (resp.status === 400 || resp.status === 413) {
      return { ok: false, badInput: true, status: resp.status, detail: data || {} };
    }
    if (resp.status === 401 || resp.status === 403) {
      recordProviderFailure('AgriMate-ML', 'ml', `Auth error (${resp.status})`);
      return { ok: false, authError: true, status: resp.status, detail: data || {} };
    }
    if (resp.status === 429) {
      recordProviderFailure('AgriMate-ML', 'ml', 'Rate limited (429)');
      return { ok: false, rateLimited: true, status: 429, detail: data || {} };
    }
    if (resp.status === 503) {
      recordProviderFailure('AgriMate-ML', 'ml', 'Model unavailable (503)');
      return { ok: false, modelUnavailable: true, status: 503, detail: data || {} };
    }
    if (resp.status === 504) {
      recordProviderFailure('AgriMate-ML', 'ml', 'ML timeout (504)');
      return { ok: false, timeout: true, status: 504, detail: data || {} };
    }
    if (!resp.ok) {
      recordProviderFailure('AgriMate-ML', 'ml', `HTTP ${resp.status}`);
      return { ok: false, badResponse: true, status: resp.status, detail: data || {} };
    }
    if (!data || typeof data !== 'object' || (!('predicted_condition' in data) && !('prediction' in data))) {
      recordProviderFailure('AgriMate-ML', 'ml', 'Malformed ML payload');
      return { ok: false, invalidResponse: true, status: 502, detail: { error: 'Malformed response from ML service.' } };
    }
    recordProviderSuccess('AgriMate-ML', 'ml', Date.now() - t0);
    return { ok: true, data };
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    recordProviderFailure('AgriMate-ML', 'ml', err?.message || 'Unreachable');
    if (isTimeout) {
      return { ok: false, timeout: true, status: 504, error: `ML inference timed out after ${timeoutMs}ms` };
    }
    return { ok: false, offline: true, error: err?.message || 'ML service unreachable' };
  }
}

export function mapTFResult(data, { location = '' } = {}) {
  const rawLabel = data?.predicted_condition ?? data?.prediction ?? '';
  const hasConfidence = data?.confidence !== null && data?.confidence !== undefined;
  const rawNum = hasConfidence ? Number(data.confidence) : 0;
  const confidence = Number.isFinite(rawNum)
    ? Math.round((rawNum <= 1.0 && rawNum >= 0 ? rawNum * 100 : rawNum) * 10) / 10
    : 0;
  const isHealthy = Boolean(data?.is_healthy) || rawLabel.toLowerCase().includes('healthy');
  const fastApiStatus = data?.prediction_status || data?.status;
  const predictionStatus =
    fastApiStatus === 'Supported prediction' || fastApiStatus === 'Confirmed'
      ? 'Confirmed'
      : fastApiStatus === 'Unsupported crop'
        ? 'Unsupported crop'
        : fastApiStatus === 'Unknown condition'
          ? 'Unknown condition'
          : fastApiStatus === 'Low-confidence prediction' || fastApiStatus === 'Needs Verification'
            ? 'Needs Verification'
            : confidence >= 80
              ? 'Confirmed'
              : confidence >= 55
                ? 'Needs Verification'
                : 'Uncertain';
  const lowConfidence = Boolean(data?.low_confidence) || predictionStatus !== 'Confirmed';

  const info = DISEASE_INFO[rawLabel] || {
    causes: isHealthy ? [] : ['Possible fungal, bacterial, viral, pest, or nutrient stress'],
    visualSymptoms: ['Visual anomaly detected; confirm field symptoms across upper and lower leaves'],
    similarDiseases: ['Multiple foliar conditions can share spotting, blight, or yellowing'],
    treatments: [],
    preventive: ['Monitor field regularly', 'Consult local KVK / agronomist before chemical spraying'],
    references: ['ICAR / Local KVK Crop Protection Desk'],
  };

  let severity = 'Severity unavailable';
  let severityStatus = data?.severity_status || 'requires_expert_assessment';
  let affectedArea = 'Requires expert assessment';
  let affectedAreaPct = null;

  if (isHealthy) {
    severity = 'Healthy';
    severityStatus = 'healthy_baseline';
    affectedArea = '0%';
    affectedAreaPct = 0;
  } else if (data?.severity_status === 'validated_segmentation_estimate' && data?.severity) {
    severity = data.severity;
    affectedAreaPct = data?.affected_area_pct ?? null;
    affectedArea = affectedAreaPct !== null ? `${affectedAreaPct}%` : 'Validated estimate';
  }

  const treatments = isHealthy || ['Unsupported crop', 'Unknown condition'].includes(predictionStatus)
    ? []
    : info.treatments.length
      ? info.treatments
      : [{ name: 'Consult local agronomist', dosage: '-', method: 'Field / KVK verification recommended', type: 'Organic' }];

  const cropPrefix = data?.crop && !rawLabel.toLowerCase().includes(String(data.crop).toLowerCase())
    ? `${data.crop} — `
    : '';
  const displayDisease = rawLabel ? `${cropPrefix}${formatClassLabel(rawLabel)}` : 'Unknown condition';

  return {
    requestId: data?.request_id || '',
    disease: displayDisease,
    crop: data?.crop || null,
    cropConfidence: data?.crop_confidence ?? null,
    conditionType: data?.condition_type || null,
    rawClass: rawLabel,
    confidence,
    calibrated: Boolean(data?.calibrated ?? (data?.prediction_status !== undefined)),
    predictionStatus,
    evidenceTier: data?.evidence_tier || null,
    expertReviewRequired: data?.expert_review_required ?? lowConfidence,
    statusMessage: data?.status_message || (predictionStatus === 'Confirmed'
      ? 'Strong visual match; verify field context before chemical intervention.'
      : 'Low confidence, unsupported crop, or overlapping visual symptoms — expert verification needed.'),
    recommendation: data?.recommendation || (predictionStatus === 'Confirmed'
      ? 'Follow integrated management guidance and monitor progression.'
      : 'Capture another photo in natural daylight or verify with your nearest KVK.'),
    severity,
    severityStatus,
    localizationStatus: data?.localization_status || 'Localization unavailable',
    affectedArea,
    affectedAreaPct,
    isHealthy,
    lowConfidence,
    causes: info.causes,
    visualSymptoms: info.visualSymptoms || [],
    similarDiseases: info.similarDiseases || [],
    limitations: Array.isArray(data?.limitations) ? data.limitations.join(' ') : (info.limitations || DEFAULT_LIMITATIONS),
    references: info.references || [],
    treatments,
    preventive: info.preventive,
    quality: data?.quality_details || data?.quality || null,
    gradcamOverlay: data?.gradcam_overlay || null,
    gradcamAvailable: Boolean(data?.gradcam_available && data?.gradcam_overlay),
    top3: Array.isArray(data?.top3)
      ? data.top3.map(item => ({
          class: formatClassLabel(item.class || item.label || ''),
          rawClass: item.class || item.label || '',
          confidence: item.confidence <= 1.0 ? Math.round(item.confidence * 1000) / 10 : item.confidence,
        }))
      : [],
    isRealAI: true,
    freshness: buildFreshness({
      dataType: 'disease_advisory',
      source: `AgriMate ML (${data?.model_version || 'hierarchical-router'})`,
      location,
    }),
  };
}

export function pickMockDisease(seed = Date.now(), { location = '' } = {}) {
  const item = MOCK_DISEASES[Math.abs(seed) % MOCK_DISEASES.length];
  return {
    ...item,
    severity: 'Severity unavailable',
    severityStatus: 'offline_simulation',
    affectedArea: 'Unavailable (offline simulation)',
    rawClass: '',
    calibrated: false,
    predictionStatus: 'Simulated',
    statusMessage: 'ML inference service is offline or model weights not loaded; showing offline demonstration fallback.',
    recommendation: 'Start FastAPI ML service (uvicorn ml_platform.api.app:app --port 8000) once trained weights exist.',
    isHealthy: false,
    lowConfidence: false,
    limitations: `${DEFAULT_LIMITATIONS} Currently displaying offline simulation.`,
    quality: null,
    gradcamOverlay: null,
    gradcamAvailable: false,
    top3: [],
    isRealAI: false,
    freshness: buildFreshness({
      dataType: 'disease_advisory',
      source: 'Simulation Fallback (Offline ML)',
      location,
      qualityStatus: 'stale',
      validationStatus: 'unverified',
    }),
  };
}

export async function analyzeDiseaseImage(
  req,
  { location = '', fetchImpl = globalThis.fetch, mlUrl = '', apiKey = '', timeoutMs = DEFAULT_ML_HTTP_TIMEOUT_MS, forceReanalyze: forceOpt = false } = {},
) {
  const forceReanalyze = Boolean(forceOpt) || String(req.query?.force || req.body?.forceReanalyze || '').toLowerCase() === 'true';
  const userId = req.user?.id || 'anon';
  const cropHint = req.body?.cropType || req.body?.crop || '';
  const imageInput = extractImageInput(req);
  const imageHash = imageInput?.buffer ? hashImageBuffer(imageInput.buffer) : '';
  const registry = getActiveRegistryMetadata();
  const incomingReqId = req.headers?.['x-request-id'] || '';

  if (imageHash && !forceReanalyze) {
    const dup = findRecentDuplicatePrediction({ userId, imageHash, cropHint });
    if (dup) {
      return {
        ...dup.result,
        duplicateDetected: true,
        deduplicated: true,
        traceability: dup.trace,
      };
    }
  }

  let finalResult;
  if (imageInput) {
    const mlCall = await callTFService(imageInput, { cropHint, requestId: incomingReqId, mlUrl, apiKey, timeoutMs, fetchImpl });
    if (mlCall.rejected) {
      const rej = {
        rejected: true,
        status: 422,
        requestId: mlCall.detail?.request_id || incomingReqId,
        error: mlCall.detail?.error || 'Image failed quality verification',
        quality: mlCall.detail?.quality_details || mlCall.detail?.quality || null,
        recommendation:
          mlCall.detail?.quality_details?.instructions?.[0] ||
          mlCall.detail?.recommendation ||
          'Upload a clear, well-lit close-up of a plant leaf.',
      };
      recordTraceability({ userId, imageHash, crop: cropHint, result: rej });
      return rej;
    }
    if (mlCall.badInput) {
      return {
        rejected: true,
        status: mlCall.status || 400,
        requestId: mlCall.detail?.request_id || incomingReqId,
        error: mlCall.detail?.error || mlCall.detail?.detail || 'Invalid or oversized image payload',
        quality: mlCall.detail?.quality_details || null,
        recommendation: 'Upload a valid JPG, PNG, or WebP image file under 10 MB.',
      };
    }
    if (mlCall.modelUnavailable || mlCall.timeout || mlCall.rateLimited || mlCall.authError || mlCall.invalidResponse || mlCall.badResponse) {
      const unavail = {
        unavailable: true,
        modelUnavailable: Boolean(mlCall.modelUnavailable),
        timeout: Boolean(mlCall.timeout),
        status: mlCall.status || 503,
        requestId: mlCall.detail?.request_id || incomingReqId,
        predictionStatus: mlCall.modelUnavailable ? 'Model unavailable' : mlCall.timeout ? 'Inference timeout' : 'Service unavailable',
        error: mlCall.detail?.error || mlCall.detail?.detail || mlCall.error || 'ML service did not produce a valid prediction.',
        modelVersion: mlCall.detail?.model_version || 'unavailable',
        datasetVersion: mlCall.detail?.dataset_version || registry.datasetVersion,
        expertReviewRequired: true,
        usedRealAI: false,
        isRealAI: false,
      };
      recordTraceability({ userId, imageHash, crop: cropHint, result: unavail });
      return unavail;
    }
    if (mlCall.ok && (mlCall.data?.predicted_condition || mlCall.data?.prediction)) {
      const isLegacyKeras = String(mlCall.data?.model_version || '').startsWith('legacy-keras');
      const modelMeta = isLegacyKeras
        ? {
            model: 'AgriMate-MobileNetV2-18c (Keras / PyTorch-CUDA)',
            architecture: 'QualityGate -> MobileNetV2-18c + Entropy/Margin Uncertainty',
            analysisType: 'Deep Learning — MobileNetV2 18-Class Classifier (FastAPI GPU)',
            framework: 'Keras 3 / PyTorch CUDA',
            inputSize: '224x224',
            isRealAI: true,
          }
        : TF_MODEL_META;
      finalResult = {
        ...mapTFResult(mlCall.data, { location }),
        ...modelMeta,
        modelVersion: mlCall.data?.model_version || registry.modelVersion,
        datasetVersion: mlCall.data?.dataset_version || registry.datasetVersion,
        usedRealAI: true,
      };
    }
  }

  if (!finalResult) {
    const allowOfflineDemo = process.env.ALLOW_OFFLINE_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production';
    if (!allowOfflineDemo) {
      return {
        unavailable: true,
        serviceUnavailable: true,
        status: 503,
        requestId: incomingReqId,
        predictionStatus: 'ML service offline',
        error: 'AgriMate FastAPI ML service is unreachable; diagnosis withheld rather than simulating results.',
        modelVersion: 'unavailable',
        datasetVersion: registry.datasetVersion,
        expertReviewRequired: true,
        usedRealAI: false,
        isRealAI: false,
      };
    }
    const seed = req.file?.size || req.body?.image?.length || Date.now();
    finalResult = {
      ...pickMockDisease(seed, { location }),
      ...MOCK_MODEL_META,
      requestId: incomingReqId,
      modelVersion: 'simulation-fallback-v1',
      datasetVersion: 'static-fallback-v1',
      expertReviewRequired: true,
      usedRealAI: false,
    };
  }

  /* Enforce recommendation safety policy (blocks unsafe chemical advice on Uncertain predictions) */
  const policy = validateRecommendationPolicy({
    treatments: finalResult.treatments,
    verificationStatus: finalResult.predictionStatus,
  });
  if (!policy.allowed) {
    finalResult.treatments = policy.safeTreatments;
    finalResult.policyBlocked = true;
    finalResult.policyViolations = policy.violations;
  } else {
    finalResult.policyBlocked = false;
  }

  const trace = recordTraceability({
    userId,
    imageHash,
    crop: cropHint || finalResult.disease.split('—')[0].trim(),
    cropHint,
    result: finalResult,
  });

  return {
    ...finalResult,
    predictionId: trace.predictionId,
    traceability: trace,
    duplicateDetected: false,
    deduplicated: false,
  };
}

const SOIL_CLASS_GUIDANCE = {
  alluvial: {
    texture: 'Alluvial Loam',
    classification: 'Fertile Alluvial Soil',
    suitableCrops: ['Rice', 'Wheat', 'Sugarcane', 'Maize', 'Banana'],
    recommendations: [
      'Maintain balanced N-P-K top-dressing based on crop stage',
      'Incorporate crop residue or compost to preserve soil organic carbon',
      'Verify exact NPK ppm & Zn via district Soil Health Card lab test',
    ],
  },
  black: {
    texture: 'Black Cotton Clay (Vertisol)',
    classification: 'High Moisture-Retentive Soil',
    suitableCrops: ['Cotton', 'Soybean', 'Sorghum', 'Wheat', 'Gram'],
    recommendations: [
      'Ensure surface drainage ridges during heavy monsoon to prevent waterlogging',
      'Apply phosphorus in split/band placement for better availability in clay soils',
      'Confirm soil pH and micronutrient Zn/Fe via Soil Health Card lab test',
    ],
  },
  clay: {
    texture: 'Clayey Soil',
    classification: 'Heavy Moisture-Retentive Soil',
    suitableCrops: ['Rice', 'Sugarcane', 'Wheat', 'Gram'],
    recommendations: [
      'Add Farm Yard Manure (FYM) or green manure to improve soil tilth and aeration',
      'Avoid tillage when overly wet to prevent compaction',
      'Confirm exact NPK & pH via Soil Health Card lab test',
    ],
  },
  red: {
    texture: 'Red Loamy / Sandy Clay',
    classification: 'Well-Drained Red Soil',
    suitableCrops: ['Groundnut', 'Maize', 'Chilli', 'Millets', 'Cotton'],
    recommendations: [
      'Apply organic compost/FYM to boost water retention and cation exchange capacity',
      'Check pH and supplement Ca/Mg/Zn if slightly acidic',
      'Confirm exact NPK levels via Soil Health Card lab test',
    ],
  },
  laterite: {
    texture: 'Laterite Soil',
    classification: 'Iron/Aluminium-Rich Acidic Soil',
    suitableCrops: ['Coconut', 'Banana', 'Cashew', 'Tapioca'],
    recommendations: [
      'Test soil pH and apply agricultural lime if pH < 5.5',
      'Enrich with organic matter and split potassium applications',
      'Confirm exact NPK levels via Soil Health Card lab test',
    ],
  },
  sandy: {
    texture: 'Sandy / Arid Soil',
    classification: 'Light Rapid-Draining Soil',
    suitableCrops: ['Groundnut', 'Bajra', 'Mustard', 'Watermelon'],
    recommendations: [
      'Use frequent light irrigation (drip/sprinkler) and split nitrogen doses',
      'Incorporate vermicompost or FYM to reduce nutrient leaching',
      'Confirm exact NPK levels via Soil Health Card lab test',
    ],
  },
  arid: {
    texture: 'Arid / Desert Sandy Loam',
    classification: 'Low-Moisture Arid Soil',
    suitableCrops: ['Bajra', 'Mustard', 'Guar', 'Cumin', 'Groundnut'],
    recommendations: [
      'Adopt drip irrigation and mulching to minimize evaporation loss',
      'Apply FYM/compost to improve water-holding capacity and organic carbon',
      'Confirm salinity/EC, pH, and NPK via Soil Health Card lab test',
    ],
  },
  mountain: {
    texture: 'Mountain / Forest Loam',
    classification: 'Highland Organic-Rich Soil',
    suitableCrops: ['Apple', 'Potato', 'Maize', 'Cherry', 'Peas'],
    recommendations: [
      'Practice contour bunding/terracing to control hillside soil erosion',
      'Check soil acidity and apply lime if pH drops below 5.5',
      'Confirm boron, zinc, and NPK levels via Soil Health Card lab test',
    ],
  },
  yellow: {
    texture: 'Red-Yellow Loamy Soil',
    classification: 'Iron-Oxide Hydrated Soil',
    suitableCrops: ['Rice', 'Maize', 'Groundnut', 'Pulses'],
    recommendations: [
      'Supplement phosphorus and zinc with organic compost for better root vigor',
      'Maintain bunding during Kharif rains to avoid nutrient runoff',
      'Confirm exact pH and NPK levels via Soil Health Card lab test',
    ],
  },
};

function _matchSoilGuidance(label = '') {
  const low = String(label).toLowerCase();
  for (const [k, info] of Object.entries(SOIL_CLASS_GUIDANCE)) {
    if (low.includes(k)) return info;
  }
  return {
    texture: formatClassLabel(label) || 'Soil Sample',
    classification: 'Visually Classified Soil',
    suitableCrops: [],
    recommendations: ['Confirm physical texture, pH, and NPK nutrients with a Soil Health Card lab test before bulk fertilizer purchase.'],
  };
}

export async function analyzeSoilImage(
  req,
  { location = '', fetchImpl = globalThis.fetch, mlUrl = '', apiKey = '', timeoutMs = DEFAULT_ML_HTTP_TIMEOUT_MS } = {},
) {
  const imageInput = extractImageInput(req);
  if (!imageInput?.buffer?.length) {
    return {
      rejected: true,
      status: 400,
      error: 'Soil image is required',
      recommendation: 'Upload a clear daylight photograph of bare field soil.',
    };
  }

  const baseUrl = resolveMlBaseUrl(mlUrl);
  const endpoint = `${baseUrl}/predict/soil`;
  const effectiveKey = apiKey || process.env.ML_API_KEY || '';
  const incomingReqId = req.headers?.['x-request-id'] || '';

  try {
    const formData = new FormData();
    const blob = new Blob([imageInput.buffer], { type: imageInput.mimeType || 'image/jpeg' });
    formData.append('image', blob, imageInput.filename || 'soil.jpg');

    const headers = {};
    if (effectiveKey) headers['X-API-Key'] = effectiveKey;
    if (incomingReqId) headers['X-Request-Id'] = incomingReqId;

    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      body: formData,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await resp.json().catch(() => null);

    if (resp.status === 422 || resp.status === 400 || resp.status === 413) {
      return {
        rejected: true,
        status: resp.status,
        requestId: data?.request_id || incomingReqId,
        error: data?.error || data?.detail || 'Soil image failed quality verification',
        quality: data?.quality_details || null,
        recommendation: data?.quality_details?.instructions?.[0] || 'Upload a sharp, well-lit bare soil photograph.',
      };
    }
    if (!resp.ok || !data || typeof data !== 'object' || !('predicted_condition' in data)) {
      return {
        unavailable: true,
        status: resp.status || 503,
        requestId: data?.request_id || incomingReqId,
        error: data?.error || data?.detail || 'Soil ML service unavailable.',
        isRealAI: false,
        usedRealAI: false,
      };
    }

    const rawLabel = String(data.predicted_condition || 'unknown_or_non_soil');
    const oodRejected = rawLabel === 'unknown_or_non_soil' || data.supported_class_status === 'unsupported';
    const rawConf = Number(data.confidence ?? 0);
    const confidence = Number.isFinite(rawConf)
      ? Math.round((rawConf <= 1.0 && rawConf >= 0 ? rawConf * 100 : rawConf) * 10) / 10
      : 0;
    const guidance = oodRejected
      ? {
          texture: 'Unverified / Non-Soil Image',
          classification: 'Low Confidence or Non-Soil Input',
          suitableCrops: [],
          recommendations: ['Retake a close-up photo of bare soil in natural daylight without leaves or sky blocking the frame.'],
        }
      : _matchSoilGuidance(rawLabel);

    return {
      requestId: data.request_id || incomingReqId,
      model: 'AgriMate-Soil-CNN (PyTorch / FastAPI)',
      architecture: 'Soil CNN + OODCalibrator',
      analysisType: 'Deep Learning — AgriMate Soil CNN',
      framework: 'PyTorch / FastAPI',
      inputSize: '224x224',
      isRealAI: true,
      usedRealAI: true,
      modelVersion: data.model_version || 'soil-classifier-v1',
      datasetVersion: data.dataset_version || '1.0.0',
      predictionStatus: data.prediction_status || (oodRejected ? 'Unknown condition' : 'Supported prediction'),
      oodRejected,
      expertReviewRequired: Boolean(data.expert_review_required ?? oodRejected),
      rawClass: rawLabel,
      texture: guidance.texture,
      classification: guidance.classification,
      confidence,
      top3: Array.isArray(data.top3)
        ? data.top3.map(item => ({
            class: formatClassLabel(item.label || item.class || ''),
            confidence: item.confidence <= 1.0 ? Math.round(item.confidence * 1000) / 10 : item.confidence,
          }))
        : [],
      suitableCrops: guidance.suitableCrops,
      recommendations: guidance.recommendations,
      limitations: Array.isArray(data.limitations) ? data.limitations : [],
      quality: data.quality_details || null,
      freshness: buildFreshness({
        dataType: 'soil_test',
        source: `AgriMate Soil CNN (${data.model_version || 'soil-classifier-v1'})`,
        location,
        qualityStatus: 'valid',
        validationStatus: oodRejected ? 'unverified' : 'verified',
      }),
    };
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      unavailable: true,
      timeout: isTimeout,
      status: isTimeout ? 504 : 503,
      requestId: incomingReqId,
      error: err?.message || 'Soil ML service unreachable',
      isRealAI: false,
      usedRealAI: false,
    };
  }
}

async function postMlJson(
  endpointPath,
  payload,
  { validateData, unavailableMessage, unreachableMessage, fetchImpl = globalThis.fetch, mlUrl = '', apiKey = '', timeoutMs = 8000 } = {},
) {
  const baseUrl = resolveMlBaseUrl(mlUrl);
  const endpoint = `${baseUrl}${endpointPath}`;
  const effectiveKey = apiKey || process.env.ML_API_KEY || '';
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (effectiveKey) headers['X-API-Key'] = effectiveKey;
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || (validateData && !validateData(data))) {
      return { ok: false, status: resp.status, error: data?.error || data?.detail || unavailableMessage };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, status: 503, error: err?.message || unreachableMessage };
  }
}

export async function callCropRecommendService(payload, options = {}) {
  return postMlJson('/predict/crop-recommend', payload, {
    ...options,
    validateData: d => Boolean(d?.recommended_crop),
    unavailableMessage: 'Crop recommender unavailable',
    unreachableMessage: 'Crop recommender unreachable',
  });
}

export async function callFertilizerRecommendService(payload, options = {}) {
  return postMlJson('/predict/fertilizer', payload, {
    ...options,
    validateData: d => Boolean(d?.recommended_fertilizer),
    unavailableMessage: 'Fertilizer recommender unavailable',
    unreachableMessage: 'Fertilizer recommender unreachable',
  });
}

export async function callSeasonalRiskService(payload, options = {}) {
  return postMlJson('/predict/risk', payload, {
    ...options,
    validateData: d => Boolean(d?.risk_category),
    unavailableMessage: 'Seasonal risk service unavailable',
    unreachableMessage: 'Seasonal risk service unreachable',
  });
}

export async function callYieldPredictService(payload, options = {}) {
  return postMlJson('/predict/yield', payload, {
    ...options,
    validateData: d => d?.predicted_yield !== undefined && d?.predicted_yield !== null,
    unavailableMessage: 'Yield risk model unavailable',
    unreachableMessage: 'Yield risk service unreachable',
  });
}
