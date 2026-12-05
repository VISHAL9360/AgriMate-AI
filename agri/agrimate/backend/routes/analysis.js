import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { isDbConnected, requireDbConnected } from '../middleware/dbGuard.js';
import User from '../models/User.js';
import { analyzeDiseaseImage, analyzeSoilImage, SOIL_MOCK_META } from '../utils/diseaseMl.js';
import { buildFreshness } from '../utils/freshness.js';
import { persistDiseaseRecord } from '../utils/persistDisease.js';
import { recordAudit } from '../utils/audit.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const SOIL_REPORTS = [
  {
    healthScore: 74, nitrogen: 65, phosphorus: 42, potassium: 78,
    pH: 6.8, organicMatter: 2.1, texture: 'Loamy Sand',
    classification: 'Moderately Fertile',
    suitableCrops: ['Wheat', 'Mustard', 'Gram', 'Sunflower'],
    nutrients: [
      { name: 'Nitrogen (N)',   value: 65, status: 'Medium',   color: '#4ADE80', msg: 'Apply Urea @ 45 kg/acre before sowing' },
      { name: 'Phosphorus (P)', value: 42, status: 'Low',      color: '#C4A35A', msg: 'Apply DAP @ 2 bags/acre as basal dose' },
      { name: 'Potassium (K)',  value: 78, status: 'Good',     color: '#60A5FA', msg: 'Current levels sufficient' },
      { name: 'Zinc (Zn)',      value: 28, status: 'Very Low', color: '#F87171', msg: 'Apply Zinc Sulphate @ 10 kg/acre' },
    ],
    recommendations: [
      'Apply 5 tons/acre Farm Yard Manure to improve organic carbon',
      'Green manuring with Dhaincha before next Kharif crop',
      'Soil pH 6.8 is optimal — no liming required',
      'Apply micronutrients (Zinc, Boron) as soil test recommends',
    ],
  },
  {
    healthScore: 82, nitrogen: 72, phosphorus: 58, potassium: 81,
    pH: 7.1, organicMatter: 2.8, texture: 'Clay Loam',
    classification: 'Fertile',
    suitableCrops: ['Rice', 'Cotton', 'Sugarcane', 'Maize'],
    nutrients: [
      { name: 'Nitrogen (N)',   value: 72, status: 'Good',   color: '#4ADE80', msg: 'Adequate for Kharif crops' },
      { name: 'Phosphorus (P)', value: 58, status: 'Medium', color: '#C4A35A', msg: 'Apply DAP @ 1 bag/acre' },
      { name: 'Potassium (K)',  value: 81, status: 'Good',   color: '#60A5FA', msg: 'Excellent potassium reserves' },
      { name: 'Zinc (Zn)',      value: 45, status: 'Medium', color: '#C4A35A', msg: 'Monitor zinc levels next season' },
    ],
    recommendations: [
      'Soil health is good — maintain organic matter with crop residue',
      'Consider legume rotation to fix nitrogen naturally',
      'pH 7.1 slightly alkaline — suitable for most crops',
    ],
  },
];

function pickVariant(items, seed = 0) {
  return items[Math.abs(seed) % items.length];
}

router.post('/disease', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file && !req.body?.image) return res.status(400).json({ error: 'Image is required' });

  const user = isDbConnected() ? await User.findById(req.user.id).select('location').lean() : null;
  const loc = [user?.location?.district, user?.location?.state].filter(Boolean).join(', ');
  const analyzed = await analyzeDiseaseImage(req, { location: loc });

  if (analyzed.rejected) {
    await recordAudit(req, {
      action: 'analysis.disease_rejected',
      resource: 'DiseaseAnalysis',
      status: 'blocked',
      meta: { reason: analyzed.error },
    });
    return res.status(analyzed.status || 422).json({
      error: analyzed.error,
      status: 'Image Rejected',
      requestId: analyzed.requestId || '',
      quality: analyzed.quality,
      recommendation: analyzed.recommendation,
    });
  }

  if (analyzed.unavailable) {
    await recordAudit(req, {
      action: 'analysis.disease_unavailable',
      resource: 'DiseaseAnalysis',
      status: 'unavailable',
      meta: { reason: analyzed.error },
    });
    return res.status(analyzed.status || 503).json({
      error: analyzed.error,
      status: analyzed.predictionStatus || 'Service unavailable',
      requestId: analyzed.requestId || '',
      modelVersion: analyzed.modelVersion,
      datasetVersion: analyzed.datasetVersion,
      expertReviewRequired: true,
      usedRealAI: false,
    });
  }

  const result = {
    ...analyzed,
    analyzedAt: new Date().toISOString(),
  };

  let persistedRecordId = null;
  let persisted = false;
  if (isDbConnected()) {
    const savedRecord = await persistDiseaseRecord({ req, user, diseaseData: result });
    persistedRecordId = savedRecord?._id || null;
    persisted = Boolean(persistedRecordId);
    const { gradcamOverlay: _omittedFromHistory, ...historySnapshot } = result;
    await Promise.all([
      User.findByIdAndUpdate(req.user.id, {
        $push: {
          analysisHistory: {
            $each: [{ type: 'disease', result: { ...historySnapshot, analysisId: persistedRecordId }, createdAt: new Date() }],
            $slice: -50,
          },
        },
      }),
      recordAudit(req, {
        action: 'analysis.disease',
        resource: 'DiseaseAnalysis',
        meta: {
          recordId: persistedRecordId,
          disease: result.disease,
          usedRealAI: result.usedRealAI,
          predictionStatus: result.predictionStatus,
          persisted,
        },
      }),
    ]);
  } else {
    await recordAudit(req, {
      action: 'analysis.disease',
      resource: 'DiseaseAnalysis',
      meta: {
        recordId: persistedRecordId,
        disease: result.disease,
        usedRealAI: result.usedRealAI,
        predictionStatus: result.predictionStatus,
        persisted,
      },
    });
  }

  res.json({
    ...result,
    analysisId: persistedRecordId,
    persisted,
  });
});

router.post('/soil', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file && !req.body?.image) return res.status(400).json({ error: 'Soil image or report is required' });
  const user = isDbConnected() ? await User.findById(req.user.id).select('location').lean() : null;
  const loc = [user?.location?.district, user?.location?.state].filter(Boolean).join(', ');

  const analyzed = await analyzeSoilImage(req, { location: loc });
  if (analyzed.rejected) {
    return res.status(analyzed.status || 422).json({
      error: analyzed.error,
      status: 'Image Rejected',
      requestId: analyzed.requestId || '',
      quality: analyzed.quality,
      recommendation: analyzed.recommendation,
    });
  }

  let result;
  if (analyzed.unavailable) {
    const allowOfflineDemo = process.env.ALLOW_OFFLINE_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production';
    if (!allowOfflineDemo) {
      return res.status(analyzed.status || 503).json({
        error: analyzed.error || 'AgriMate Soil ML service is unavailable.',
        status: 'Service unavailable',
        requestId: analyzed.requestId || '',
        expertReviewRequired: true,
        usedRealAI: false,
        isRealAI: false,
        freshness: buildFreshness({
          dataType: 'soil_test',
          source: 'AgriMate Soil ML Unavailable',
          location: loc,
          qualityStatus: 'stale',
          validationStatus: 'unverified',
        }),
      });
    }
    const seed = req.file?.size || req.body?.image?.length || Date.now();
    result = {
      ...pickVariant(SOIL_REPORTS, seed),
      ...SOIL_MOCK_META,
      usedRealAI: false,
      freshness: buildFreshness({
        dataType: 'soil_test',
        source: 'AgriMate Simulated Soil Report',
        location: loc,
        qualityStatus: 'stale',
        validationStatus: 'unverified',
      }),
      analyzedAt: new Date().toISOString(),
    };
  } else {
    result = {
      ...analyzed,
      analyzedAt: new Date().toISOString(),
    };
  }

  if (isDbConnected()) {
    try {
      await User.findByIdAndUpdate(req.user.id, {
        $push: { analysisHistory: { $each: [{ type: 'soil', result, createdAt: new Date() }], $slice: -50 } },
      });
    } catch { /* non-blocking */ }
  }

  await recordAudit(req, { action: 'analysis.soil', resource: 'SoilAnalysis', meta: { usedRealAI: Boolean(result.isRealAI) } });
  res.json(result);
});

/* Get analysis history */
router.get('/history', requireAuth, requireDbConnected, async (req, res) => {
  const user = await User.findById(req.user.id).select('analysisHistory').lean();
  const history = (user?.analysisHistory || []).slice().reverse().slice(0, 20);
  res.json({ history });
});

export default router;
