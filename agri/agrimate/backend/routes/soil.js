import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { isDbConnected, requireDbConnected } from '../middleware/dbGuard.js';
import { requireObjectId } from '../middleware/validate.js';
import SoilAnalysis from '../models/SoilAnalysis.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { analyzeSoilImage, callFertilizerRecommendService, SOIL_MOCK_META } from '../utils/diseaseMl.js';
import { buildFreshness } from '../utils/freshness.js';
import { recordAudit } from '../utils/audit.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const SOIL_VARIANTS = [
  {
    healthScore: 74, nitrogen: 65, phosphorus: 42, potassium: 78,
    pH: 6.8, organicMatter: 2.1, texture: 'Loamy Sand', classification: 'Moderately Fertile',
    suitableCrops: ['Wheat', 'Mustard', 'Gram', 'Sunflower'],
    nutrients: [
      { name: 'Nitrogen (N)',   value: 65, status: 'Medium',   color: '#4ADE80', msg: 'Apply Urea @ 45 kg/acre before sowing' },
      { name: 'Phosphorus (P)', value: 42, status: 'Low',      color: '#C4A35A', msg: 'Apply DAP @ 2 bags/acre as basal dose' },
      { name: 'Potassium (K)',  value: 78, status: 'Good',     color: '#60A5FA', msg: 'Current levels sufficient' },
      { name: 'Zinc (Zn)',      value: 28, status: 'Very Low', color: '#F87171', msg: 'Apply Zinc Sulphate @ 10 kg/acre' },
    ],
    recommendations: [
      'Apply 5 tons/acre Farm Yard Manure to improve organic carbon',
      'Green manuring with Dhaincha before next Kharif',
      'pH 6.8 is optimal — no liming required',
      'Apply Zinc Sulphate 10 kg/acre immediately',
    ],
  },
  {
    healthScore: 82, nitrogen: 72, phosphorus: 58, potassium: 81,
    pH: 7.1, organicMatter: 2.8, texture: 'Clay Loam', classification: 'Fertile',
    suitableCrops: ['Rice', 'Cotton', 'Sugarcane', 'Maize'],
    nutrients: [
      { name: 'Nitrogen (N)',   value: 72, status: 'Good',   color: '#4ADE80', msg: 'Adequate for Kharif crops' },
      { name: 'Phosphorus (P)', value: 58, status: 'Medium', color: '#C4A35A', msg: 'Apply DAP @ 1 bag/acre' },
      { name: 'Potassium (K)',  value: 81, status: 'Good',   color: '#60A5FA', msg: 'Excellent potassium reserves' },
      { name: 'Zinc (Zn)',      value: 45, status: 'Medium', color: '#C4A35A', msg: 'Monitor zinc next season' },
    ],
    recommendations: [
      'Maintain organic matter with crop residue',
      'Consider legume rotation to fix nitrogen naturally',
      'pH 7.1 slightly alkaline — suitable for most crops',
    ],
  },
];

/* POST /api/soil/analyze */
router.post('/analyze', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file && !req.body?.image) return res.status(400).json({ error: 'Image or report is required' });

  const user = isDbConnected() ? await User.findById(req.user.id) : null;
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

  let payloadData;
  let freshness;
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
    const variant = SOIL_VARIANTS[Math.abs(seed) % SOIL_VARIANTS.length];
    payloadData = { ...SOIL_MOCK_META, ...variant, usedRealAI: false };
    freshness = buildFreshness({
      dataType: 'soil_test',
      source: 'AgriMate Simulated Soil Report',
      location: loc,
      qualityStatus: 'stale',
      validationStatus: 'unverified',
    });
  } else {
    payloadData = analyzed;
    freshness = analyzed.freshness;
  }

  if (!isDbConnected()) {
    await recordAudit(req, { action: 'soil.analyze', resource: 'SoilAnalysis', meta: { usedRealAI: Boolean(payloadData.isRealAI), persisted: false } });
    return res.status(200).json({
      ...payloadData,
      freshness,
      persisted: false,
      analyzedAt: new Date().toISOString(),
    });
  }

  const record = await SoilAnalysis.create({
    user: req.user.id,
    model: payloadData.model,
    architecture: payloadData.architecture,
    analysisType: payloadData.analysisType,
    texture: payloadData.texture || 'Soil Sample',
    classification: payloadData.classification || 'Visually Classified Soil',
    suitableCrops: payloadData.suitableCrops || [],
    recommendations: payloadData.recommendations || [],
    healthScore: payloadData.healthScore ?? 0,
    nitrogen: payloadData.nitrogen ?? 0,
    phosphorus: payloadData.phosphorus ?? 0,
    potassium: payloadData.potassium ?? 0,
    pH: payloadData.pH ?? 7,
    organicMatter: payloadData.organicMatter ?? 0,
    nutrients: payloadData.nutrients || [],
    location: {
      state:     user?.location?.state    || '',
      district:  user?.location?.district || '',
      fieldName: req.body?.fieldName || 'Main Field',
    },
    season: req.body?.season || '',
    notes:  req.body?.notes  || '',
  });

  if (payloadData.healthScore && payloadData.healthScore < 60 && payloadData.recommendations?.length) {
    await Notification.create({
      user: req.user.id,
      type: 'soil', severity: 'medium',
      title: `🌱 Soil Health Alert — Score ${payloadData.healthScore}/100`,
      message: `Your soil needs attention. ${payloadData.recommendations[0]}`,
      icon: '🧪',
      actionUrl: '/app/soil',
      actionLabel: 'View Report',
      refModel: 'SoilAnalysis',
      refId: record._id,
    });
  }

  await recordAudit(req, { action: 'soil.analyze', resource: 'SoilAnalysis', meta: { recordId: record._id, usedRealAI: Boolean(payloadData.isRealAI) } });

  res.status(201).json({
    ...record.toObject(),
    ...payloadData,
    freshness,
  });
});

/* POST /api/soil/fertilizer */
router.post('/fertilizer', requireAuth, async (req, res) => {
  const {
    temperature,
    humidity,
    moisture,
    soilType,
    soil_type,
    cropType,
    crop_type,
    nitrogen,
    potassium,
    phosphorus,
  } = req.body || {};

  const requiredNums = [temperature, humidity, moisture, nitrogen, potassium, phosphorus];
  if (requiredNums.some(v => v === undefined || v === null || v === '' || !Number.isFinite(Number(v)))) {
    return res.status(400).json({ error: 'Numeric temperature, humidity, moisture, nitrogen, potassium, and phosphorus are required' });
  }

  const mlRes = await callFertilizerRecommendService({
    temperature: Number(temperature),
    humidity: Number(humidity),
    moisture: Number(moisture),
    soil_type: soilType || soil_type || 'Loamy',
    crop_type: cropType || crop_type || 'Paddy',
    nitrogen: Number(nitrogen),
    potassium: Number(potassium),
    phosphorus: Number(phosphorus),
    top_k: 3,
  });

  if (!mlRes.ok) {
    return res.status(mlRes.status || 503).json({
      error: mlRes.error || 'Fertilizer recommender ML service is unavailable.',
      usedRealAI: false,
      isRealAI: false,
    });
  }

  await recordAudit(req, {
    action: 'soil.fertilizer_recommend',
    resource: 'SoilFertilizer',
    meta: { fertilizer: mlRes.data.recommended_fertilizer, usedRealAI: true },
  });

  res.json({
    ...mlRes.data,
    usedRealAI: true,
    isRealAI: true,
  });
});

/* GET /api/soil/history */
router.get('/history', requireAuth, requireDbConnected, async (req, res) => {
  const { limit = 10, page = 1 } = req.query;
  const skip = (Number(page) - 1) * Number(limit);
  const [records, total] = await Promise.all([
    SoilAnalysis.find({ user: req.user.id }).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
    SoilAnalysis.countDocuments({ user: req.user.id }),
  ]);
  res.json({ records, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
});

/* GET /api/soil/latest */
router.get('/latest', requireAuth, requireDbConnected, async (req, res) => {
  const record = await SoilAnalysis.findOne({ user: req.user.id }).sort({ createdAt: -1 });
  if (!record) return res.status(404).json({ error: 'No soil analysis found' });
  res.json(record);
});

/* GET /api/soil/:id */
router.get('/:id', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const record = await SoilAnalysis.findOne({ _id: req.params.id, user: req.user.id });
  if (!record) return res.status(404).json({ error: 'Record not found' });
  res.json(record);
});

/* DELETE /api/soil/:id */
router.delete('/:id', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const deleted = await SoilAnalysis.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!deleted) return res.status(404).json({ error: 'Record not found' });
  await recordAudit(req, { action: 'soil.delete', resource: 'SoilAnalysis', meta: { recordId: req.params.id } });
  res.json({ success: true });
});

export default router;
