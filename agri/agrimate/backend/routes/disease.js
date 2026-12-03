import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { requireObjectId } from '../middleware/validate.js';
import { requireDbConnected, isDbConnected } from '../middleware/dbGuard.js';
import DiseaseAnalysis from '../models/DiseaseAnalysis.js';
import PredictionTrace from '../models/PredictionTrace.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { analyzeDiseaseImage, extractImageInput } from '../utils/diseaseMl.js';
import { enqueueInferenceJob, getInferenceJob, getQueueStatus } from '../utils/inferenceQueue.js';
import { hashImageBuffer } from '../utils/modelRegistry.js';
import { evaluateSeasonalDiseaseRisk } from '../utils/seasonalDiseaseEngine.js';
import { fetchLiveWeather } from '../utils/weatherService.js';
import { recordAudit } from '../utils/audit.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

async function persistDiseaseRecord({ req, user, diseaseData }) {
  const record = await DiseaseAnalysis.create({
    user: req.user.id,
    model: diseaseData.model,
    architecture: diseaseData.architecture,
    analysisType: diseaseData.analysisType,
    isRealAI: diseaseData.isRealAI,
    calibrated: diseaseData.calibrated,
    crop: diseaseData.crop || req.body?.cropType || '',
    cropType: req.body?.cropType || diseaseData.crop || '',
    disease: diseaseData.disease,
    rawClass: diseaseData.rawClass || '',
    confidence: diseaseData.confidence,
    predictionStatus: diseaseData.predictionStatus || 'Needs Verification',
    statusMessage: diseaseData.statusMessage || '',
    recommendation: diseaseData.recommendation || '',
    severity: diseaseData.severity || 'Severity unavailable',
    severityStatus: diseaseData.severityStatus || 'requires_expert_assessment',
    affectedAreaPct: diseaseData.affectedAreaPct ?? null,
    localizationStatus: diseaseData.localizationStatus || 'Localization unavailable',
    expertReviewRequired: Boolean(diseaseData.expertReviewRequired ?? true),
    requestId: diseaseData.requestId || diseaseData.traceability?.predictionId || '',
    modelVersion: diseaseData.modelVersion || '',
    datasetVersion: diseaseData.datasetVersion || '',
    isHealthy: diseaseData.isHealthy,
    lowConfidence: diseaseData.lowConfidence,
    affectedArea: diseaseData.affectedArea,
    causes: diseaseData.causes,
    visualSymptoms: diseaseData.visualSymptoms || [],
    similarDiseases: diseaseData.similarDiseases || [],
    limitations: diseaseData.limitations || '',
    references: diseaseData.references || [],
    treatments: diseaseData.treatments,
    preventive: diseaseData.preventive,
    gradcamAvailable: Boolean(diseaseData.gradcamAvailable),
    quality: diseaseData.quality || null,
    freshness: diseaseData.freshness || null,
    top3: diseaseData.top3 || [],
    location: {
      state: user?.location?.state || '',
      district: user?.location?.district || '',
    },
  });

  if (!diseaseData.isHealthy && ['High', 'Critical'].includes(diseaseData.severity)) {
    const firstTreatment = diseaseData.treatments?.[0]?.name || 'recommended treatment';
    await Notification.create({
      user: req.user.id,
      type: 'disease',
      severity: 'high',
      title: `⚠️ ${diseaseData.severity} Risk: ${diseaseData.disease.split('(')[0].trim()}`,
      message: `${diseaseData.affectedArea} of your field affected. Verify and consider ${firstTreatment}.`,
      icon: '🌿',
      actionUrl: '/app/disease',
      actionLabel: 'View Treatment',
      refModel: 'DiseaseAnalysis',
      refId: record._id,
    });
  }

  if (diseaseData.traceability?.predictionId && !diseaseData.deduplicated) {
    try {
      await PredictionTrace.create({
        user: req.user.id,
        predictionId: diseaseData.traceability.predictionId,
        requestId: diseaseData.requestId || diseaseData.traceability.predictionId,
        crop: diseaseData.crop || req.body?.cropType || diseaseData.disease.split('—')[0].trim(),
        disease: diseaseData.disease,
        modelVersion: diseaseData.traceability.modelVersion,
        datasetVersion: diseaseData.traceability.datasetVersion,
        predictionDate: new Date(diseaseData.traceability.predictionDate),
        imageHash: diseaseData.traceability.imageHash || '',
        imageQuality: diseaseData.traceability.imageQuality,
        verificationStatus: diseaseData.traceability.verificationStatus,
        expertReviewRequired: Boolean(diseaseData.expertReviewRequired ?? true),
        confidence: diseaseData.confidence || 0,
        usedRealAI: Boolean(diseaseData.usedRealAI),
      });
    } catch { /* non-blocking trace write */ }
  }

  return record;
}

/* ─── GET/POST /api/disease/seasonal-risk ────────────── */
async function handleSeasonalRisk(req, res) {
  const user = isDbConnected() ? await User.findById(req.user.id).select('location farm').lean() : null;
  const src = req.method === 'GET' ? req.query : req.body;

  const crop = src?.crop || user?.farm?.crops?.[0] || 'Rice';
  const state = src?.state || user?.location?.state || user?.farm?.state || 'Tamil Nadu';
  const district = src?.district || user?.location?.district || '';
  const month = src?.month ? Number(src.month) : new Date().getMonth() + 1;
  const sowingDate = src?.sowingDate || '';
  const growthStage = src?.growthStage || '';

  let temperature = src?.temperature !== undefined && src?.temperature !== '' ? Number(src.temperature) : null;
  let humidity = src?.humidity !== undefined && src?.humidity !== '' ? Number(src.humidity) : null;
  let rainfall = src?.rainfall !== undefined && src?.rainfall !== '' ? Number(src.rainfall) : null;
  let weatherSource = 'custom-input';

  if (temperature === null || humidity === null || rainfall === null) {
    const weather = await fetchLiveWeather({ state, district });
    if (!weather.unavailable && weather.current) {
      if (temperature === null) temperature = weather.current.temp;
      if (humidity === null) humidity = weather.current.humidity;
      if (rainfall === null) rainfall = weather.forecast7?.[0]?.precipitation ?? weather.current.precipitation ?? 0;
      weatherSource = weather.provider;
    } else {
      weatherSource = 'no-live-weather';
    }
  }

  const report = evaluateSeasonalDiseaseRisk({
    crop,
    state,
    district,
    month,
    sowingDate,
    growthStage,
    temperature,
    humidity,
    rainfall,
    weatherSource,
  });

  res.json(report);
}

router.get('/seasonal-risk', requireAuth, handleSeasonalRisk);
router.post('/seasonal-risk', requireAuth, handleSeasonalRisk);

/* ─── POST /api/disease/analyze ──────────────────────── */
router.post('/analyze', requireAuth, requireDbConnected, upload.single('image'), async (req, res) => {
  if (!req.file && !req.body?.image) return res.status(400).json({ error: 'Image is required' });

  const user = await User.findById(req.user.id);
  const loc = [user?.location?.district, user?.location?.state].filter(Boolean).join(', ');
  const diseaseData = await analyzeDiseaseImage(req, { location: loc });

  if (diseaseData.rejected) {
    await recordAudit(req, {
      action: 'disease.analyze_rejected',
      resource: 'DiseaseAnalysis',
      status: 'blocked',
      meta: { reason: diseaseData.error },
    });
    return res.status(diseaseData.status || 422).json({
      error: diseaseData.error,
      status: 'Image Rejected',
      requestId: diseaseData.requestId || '',
      quality: diseaseData.quality,
      recommendation: diseaseData.recommendation,
    });
  }

  if (diseaseData.unavailable) {
    await recordAudit(req, {
      action: 'disease.analyze_unavailable',
      resource: 'DiseaseAnalysis',
      status: 'unavailable',
      meta: { statusCode: diseaseData.status, reason: diseaseData.error },
    });
    return res.status(diseaseData.status || 503).json({
      error: diseaseData.error,
      status: diseaseData.predictionStatus || 'Service unavailable',
      requestId: diseaseData.requestId || '',
      modelVersion: diseaseData.modelVersion,
      datasetVersion: diseaseData.datasetVersion,
      expertReviewRequired: true,
      usedRealAI: false,
    });
  }

  const record = await persistDiseaseRecord({ req, user, diseaseData });
  await recordAudit(req, {
    action: 'disease.analyze',
    resource: 'DiseaseAnalysis',
    meta: { recordId: record._id, disease: record.disease, predictionStatus: record.predictionStatus },
  });

  res.status(201).json({
    ...record.toObject(),
    gradcamOverlay: diseaseData.gradcamOverlay || null,
    usedRealAI: diseaseData.usedRealAI,
    analyzedAt: record.createdAt,
  });
});

/* ─── GET /api/disease/queue-status ──────────────────── */
router.get('/queue-status', requireAuth, (_req, res) => {
  res.json(getQueueStatus());
});

/* ─── POST /api/disease/analyze-async ────────────────── */
router.post('/analyze-async', requireAuth, requireDbConnected, upload.single('image'), async (req, res) => {
  if (!req.file && !req.body?.image) return res.status(400).json({ error: 'Image is required' });

  const userId = req.user.id;
  const user = await User.findById(userId);
  const loc = [user?.location?.district, user?.location?.state].filter(Boolean).join(', ');
  const imageInput = extractImageInput(req);
  const imageHash = imageInput?.buffer ? hashImageBuffer(imageInput.buffer) : '';
  const snapshotReq = {
    file: imageInput ? { buffer: imageInput.buffer, mimetype: imageInput.mimeType, originalname: imageInput.filename, size: imageInput.buffer.length } : null,
    body: { ...req.body },
    query: { ...req.query },
    headers: { 'x-request-id': req.headers['x-request-id'] || '' },
    user: { id: userId },
  };

  const queued = enqueueInferenceJob({
    userId,
    dedupeKey: imageHash ? `${userId}:${imageHash}` : '',
    worker: async () => {
      const diseaseData = await analyzeDiseaseImage(snapshotReq, { location: loc });
      if (diseaseData.rejected || diseaseData.unavailable) return diseaseData;
      const record = await persistDiseaseRecord({ req: snapshotReq, user, diseaseData });
      return {
        ...record.toObject(),
        gradcamOverlay: diseaseData.gradcamOverlay || null,
        usedRealAI: diseaseData.usedRealAI,
        analyzedAt: record.createdAt,
      };
    },
  });

  if (queued.queueFull) {
    return res.status(429).json(queued);
  }
  res.status(202).json(queued);
});

/* ─── GET /api/disease/jobs/:jobId ───────────────────── */
router.get('/jobs/:jobId', requireAuth, (req, res) => {
  const lookup = getInferenceJob(req.params.jobId, req.user.id);
  if (!lookup.found) return res.status(404).json({ error: 'Job not found' });
  if (lookup.forbidden) return res.status(403).json({ error: 'Forbidden' });
  res.json(lookup.job);
});

/* ─── GET /api/disease/history ───────────────────────── */
router.get('/history', requireAuth, requireDbConnected, async (req, res) => {
  const { limit = 10, page = 1 } = req.query;
  const skip = (Number(page) - 1) * Number(limit);
  const [records, total] = await Promise.all([
    DiseaseAnalysis.find({ user: req.user.id }).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
    DiseaseAnalysis.countDocuments({ user: req.user.id }),
  ]);
  res.json({ records, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
});

/* ─── GET /api/disease/:id ───────────────────────────── */
router.get('/:id', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const record = await DiseaseAnalysis.findOne({ _id: req.params.id, user: req.user.id });
  if (!record) return res.status(404).json({ error: 'Record not found' });
  res.json(record);
});

/* ─── PATCH /api/disease/:id/status ─────────────────── */
router.patch('/:id/status', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const { status, notes } = req.body;
  const record = await DiseaseAnalysis.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { $set: { status, notes } },
    { new: true }
  );
  if (!record) return res.status(404).json({ error: 'Record not found' });
  res.json(record);
});

/* ─── DELETE /api/disease/:id ────────────────────────── */
router.delete('/:id', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const deleted = await DiseaseAnalysis.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!deleted) return res.status(404).json({ error: 'Record not found' });
  await recordAudit(req, { action: 'disease.delete', resource: 'DiseaseAnalysis', meta: { recordId: req.params.id } });
  res.json({ success: true });
});

export default router;
