import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LEGACY_ML_DIR = path.join(__dirname, '..', 'ml_model');
const D_DRIVE_MODELS_DIR = 'D:\\AGRIMATE_MODELS';
const D_DRIVE_MANIFEST_PATH = 'D:\\AGRIMATE_DATA\\metadata\\dataset_manifest.json';
const ACTIVE_MODELS_DIR = path.join(REPO_ROOT, 'AGRIMATE_MODELS');
const DATASET_MANIFEST_PATH = path.join(REPO_ROOT, 'AGRIMATE_DATA', 'metadata', 'dataset_manifest.json');

function resolveDefaultModelsDir() {
  if (process.env.AGRIMATE_MODELS_DIR) return process.env.AGRIMATE_MODELS_DIR;
  if (fs.existsSync(path.join(D_DRIVE_MODELS_DIR, 'registry.json'))) return D_DRIVE_MODELS_DIR;
  return ACTIVE_MODELS_DIR;
}

function resolveDefaultManifestPath() {
  if (process.env.AGRIMATE_MANIFEST_PATH) return process.env.AGRIMATE_MANIFEST_PATH;
  if (fs.existsSync(D_DRIVE_MANIFEST_PATH)) return D_DRIVE_MANIFEST_PATH;
  return DATASET_MANIFEST_PATH;
}

function safeReadJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function safeFileStat(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return { exists: true, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
  } catch {
    return { exists: false, sizeBytes: 0, modifiedAt: null };
  }
}

/**
 * Legacy 18-class Keras artifact status (archived read-only; NOT merged into PyTorch platform metadata).
 */
export function getLegacyKerasMetadata() {
  const bestMeta = safeFileStat(path.join(LEGACY_ML_DIR, 'best_model.keras'));
  const names = safeReadJson(path.join(LEGACY_ML_DIR, 'class_names.json')) || {};
  return {
    legacyRole: 'archived-legacy-keras-mobilenetv2',
    deprecatedForIndianCrops: true,
    architecture: 'MobileNetV2 (Keras 18-class produce subset)',
    classesCount: Object.keys(names).length || 18,
    artifactPresent: bestMeta.exists,
    artifactSizeBytes: bestMeta.sizeBytes,
    artifactUpdatedAt: bestMeta.modifiedAt,
    note: 'Legacy 6-crop produce model kept read-only; active AgriMate inference uses PyTorch FastAPI ml_platform.',
  };
}

/**
 * Authoritative active source of truth: reads AGRIMATE_MODELS/registry.json & AGRIMATE_DATA manifest.
 */
export function getActiveRegistryMetadata({ modelsDir, manifestPath } = {}) {
  const effectiveModelsDir = modelsDir || resolveDefaultModelsDir();
  const effectiveManifestPath = manifestPath || resolveDefaultManifestPath();
  const reg = safeReadJson(path.join(effectiveModelsDir, 'registry.json')) || { active: {} };
  const manifest = safeReadJson(effectiveManifestPath);
  const activeSlots = reg.active || {};
  const slotKeys = Object.keys(activeSlots);

  const cropSlot = activeSlots.crop_classifier;
  const soilSlot = activeSlots.soil_classifier;
  const tabDir = path.join(effectiveModelsDir, 'tabular');
  let tabularModels = [];
  try {
    if (fs.existsSync(tabDir)) {
      tabularModels = fs
        .readdirSync(tabDir)
        .filter(f => f.endsWith('.joblib'))
        .map(f => f.replace(/\.joblib$/, ''))
        .sort();
    }
  } catch {
    tabularModels = [];
  }
  const supportedCrops = [];
  for (const [k, slot] of Object.entries(activeSlots)) {
    if (k.startsWith('disease_') && slot?.supported_crops) {
      supportedCrops.push(...slot.supported_crops);
    }
  }

  const totalModels = slotKeys.length + tabularModels.length;
  return {
    sourceOfTruth: 'agrimate-ml-platform',
    modelVersion:
      process.env.ML_MODEL_VERSION ||
      cropSlot?.model_version ||
      (totalModels ? `agrimate-hierarchical-${totalModels}models` : 'agrimate-hierarchical-untrained'),
    datasetVersion: process.env.ML_DATASET_VERSION || manifest?.dataset_version || '1.0.0',
    architecture: 'Hierarchical Crop Router (PyTorch / FastAPI)',
    trainedModelsCount: totalModels,
    visionModelsCount: slotKeys.length,
    tabularModels,
    activeSlots: slotKeys,
    soilClassifierActive: Boolean(soilSlot),
    supportedCrops: Array.from(new Set(supportedCrops)),
    classesCount: cropSlot?.supported_classes?.length || 0,
    totalImagesInManifest: manifest?.counts?.total_images ?? 0,
    legacyKerasModel: getLegacyKerasMetadata(),
  };
}

export function createPredictionId() {
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `PRED-${Date.now()}-${token}`;
}

const traceStore = [];
const dedupeCache = new Map();
const DEDUPE_TTL_MS = 10 * 60 * 1000;

export function hashImageBuffer(buffer) {
  if (!buffer?.length) return '';
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function findRecentDuplicatePrediction({ userId = 'anon', imageHash, cropHint = '' }) {
  if (!imageHash) return null;
  const cropKey = String(cropHint || '').trim().toLowerCase();
  const key = `${userId}:${imageHash}:${cropKey}`;
  const entry = dedupeCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    dedupeCache.delete(key);
    return null;
  }
  return entry;
}

export function recordTraceability({ userId = 'anon', imageHash = '', crop = 'Unknown', cropHint = '', result }) {
  const reg = getActiveRegistryMetadata();
  const predictionId = result?.requestId || result?.predictionId || createPredictionId();
  const modelVersion = result?.modelVersion || (result?.usedRealAI ? reg.modelVersion : 'simulation-fallback-v1');
  const datasetVersion = result?.datasetVersion || reg.datasetVersion;
  const trace = {
    predictionId,
    requestId: predictionId,
    userId: String(userId),
    crop: result?.crop || crop,
    disease: result?.disease || 'Unknown',
    modelVersion,
    datasetVersion,
    predictionDate: new Date().toISOString(),
    imageHash,
    imageQuality: result?.rejected
      ? 'Rejected'
      : result?.quality?.quality_status || (result?.quality?.suitable === false ? 'Overridden' : 'Accepted'),
    verificationStatus: result?.predictionStatus === 'Confirmed'
      ? 'Verified'
      : result?.predictionStatus || 'Pending',
    confidence: result?.confidence ?? 0,
    usedRealAI: Boolean(result?.usedRealAI),
  };

  traceStore.unshift(trace);
  if (traceStore.length > 200) traceStore.pop();

  // Only cache valid AI inferences; never cache transient 4xx/5xx/offline/unavailable outcomes
  if (imageHash && result?.usedRealAI && !result?.rejected && !result?.unavailable) {
    const cropKey = String(cropHint || '').trim().toLowerCase();
    dedupeCache.set(`${userId}:${imageHash}:${cropKey}`, {
      trace,
      result,
      expiresAt: Date.now() + DEDUPE_TTL_MS,
    });
  }
  return trace;
}

export function getRecentTraces(userId, limit = 20) {
  return traceStore
    .filter(t => !userId || t.userId === String(userId))
    .slice(0, limit);
}

export function clearTraceCaches() {
  traceStore.length = 0;
  dedupeCache.clear();
}
