import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { requireDbConnected, isDbConnected, getRecentIncidents } from '../middleware/dbGuard.js';
import { requireObjectId } from '../middleware/validate.js';
import FarmerContext from '../models/FarmerContext.js';
import RecommendationRecord from '../models/RecommendationRecord.js';
import PredictionTrace from '../models/PredictionTrace.js';
import User from '../models/User.js';
import { runUnifiedIntelligence } from '../utils/intelligenceEngine.js';
import { callSeasonalRiskService, callYieldPredictService } from '../utils/diseaseMl.js';
import { fetchLiveWeather } from '../utils/weatherService.js';
import { getActiveRegistryMetadata, getRecentTraces } from '../utils/modelRegistry.js';
import { getProviderHealthSnapshot } from '../utils/dataIngestion.js';
import { recordAudit } from '../utils/audit.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

/* ─── GET /api/intelligence/context ──────────────────── */
router.get('/context', requireAuth, requireDbConnected, async (req, res) => {
  const ctx = await FarmerContext.findOne({ user: req.user.id }).lean();
  if (!ctx) {
    const user = await User.findById(req.user.id).select('farm location').lean();
    return res.json({
      crop: user?.farm?.crops?.[0] || 'Paddy',
      variety: '',
      sowingDate: null,
      growthStage: 'Tillering',
      irrigationMethod: 'Canal / Flood',
      soilType: user?.farm?.soilType || 'Loamy',
      areaAcres: user?.farm?.area || 12,
      location: user?.location || { state: 'Tamil Nadu', district: 'Thanjavur', village: '' },
    });
  }
  res.json(ctx);
});

/* ─── PUT /api/intelligence/context ──────────────────── */
router.put('/context', requireAuth, requireDbConnected, async (req, res) => {
  const { crop, variety, sowingDate, growthStage, irrigationMethod, soilType, areaAcres, location } = req.body;
  const update = { user: req.user.id };
  if (crop !== undefined) update.crop = String(crop).trim() || 'Paddy';
  if (variety !== undefined) update.variety = String(variety).trim();
  if (sowingDate !== undefined) update.sowingDate = sowingDate ? new Date(sowingDate) : null;
  if (growthStage !== undefined) update.growthStage = growthStage;
  if (irrigationMethod !== undefined) update.irrigationMethod = String(irrigationMethod).trim();
  if (soilType !== undefined) update.soilType = String(soilType).trim();
  if (areaAcres !== undefined) update.areaAcres = Number(areaAcres) || 12;
  if (location && typeof location === 'object') update.location = location;

  const ctx = await FarmerContext.findOneAndUpdate(
    { user: req.user.id },
    { $set: update },
    { upsert: true, new: true, runValidators: true }
  );
  await recordAudit(req, { action: 'intelligence.context_update', resource: 'FarmerContext' });
  res.json(ctx);
});

/* ─── POST /api/intelligence/analyze ─────────────────── */
router.post('/analyze', requireAuth, upload.single('image'), async (req, res) => {
  let user = null;
  let savedCtx = null;

  if (isDbConnected()) {
    [user, savedCtx] = await Promise.all([
      User.findById(req.user.id).select('farm location preferredLang').lean(),
      FarmerContext.findOne({ user: req.user.id }).lean(),
    ]);
  }

  const farmerContext = {
    ...(savedCtx || {}),
    crop: req.body?.crop || savedCtx?.crop || user?.farm?.crops?.[0] || 'Paddy',
    growthStage: req.body?.growthStage || savedCtx?.growthStage || 'Tillering',
    sowingDate: req.body?.sowingDate || savedCtx?.sowingDate || '',
    soilType: req.body?.soilType || savedCtx?.soilType || user?.farm?.soilType || 'Loamy',
    location: {
      state: req.body?.state || savedCtx?.location?.state || user?.location?.state || 'Tamil Nadu',
      district: req.body?.district || savedCtx?.location?.district || user?.location?.district || 'Thanjavur',
      village: req.body?.village || savedCtx?.location?.village || user?.location?.village || '',
    },
  };

  const result = await runUnifiedIntelligence({
    user: user || { id: req.user.id },
    farmerContext,
    req,
    queryText: req.body?.query || '',
    lang: req.body?.lang || user?.preferredLang || 'en',
  });

  if (result.rejected || result.unavailable) {
    return res.status(result.status || (result.rejected ? 422 : 503)).json({
      error: result.error,
      status: result.rejected ? 'Image Rejected' : 'Service unavailable',
      requestId: result.requestId || '',
      quality: result.quality || null,
      recommendation: result.recommendation,
      modelVersion: result.modelVersion || 'unavailable',
      datasetVersion: result.datasetVersion || '1.0.0',
    });
  }

  let recommendationId = null;
  if (isDbConnected()) {
    try {
      const recDoc = await RecommendationRecord.create({
        user: req.user.id,
        predictionId: result.traceability?.predictionId || '',
        crop: result.crop,
        location: result.location,
        growthStage: result.growthStage,
        farmerContext,
        diseaseEvidence: result.disease,
        weatherEvidence: result.weather,
        cropEvidence: result.cropIntelligence,
        riskAssessment: result.riskAssessment,
        ragGuidance: result.ragGuidance,
        recommendationStatus: result.recommendationStatus,
        modelVersion: result.traceability?.modelVersion || '',
        datasetVersion: result.traceability?.datasetVersion || '',
        policyValidation: result.policyValidation,
      });
      recommendationId = recDoc._id;

      if (result.traceability?.predictionId && !result.disease?.deduplicated) {
        await PredictionTrace.create({
          user: req.user.id,
          predictionId: result.traceability.predictionId,
          crop: result.crop,
          disease: result.disease?.name || 'None',
          modelVersion: result.traceability.modelVersion,
          datasetVersion: result.traceability.datasetVersion,
          predictionDate: new Date(result.traceability.predictionDate),
          imageHash: result.traceability.imageHash || '',
          imageQuality: result.traceability.imageQuality,
          verificationStatus: result.traceability.verificationStatus,
          confidence: result.disease?.confidencePct || 0,
          usedRealAI: Boolean(result.traceability.usedRealAI),
        });
      }
    } catch { /* non-blocking persistence */ }
  }

  await recordAudit(req, {
    action: 'intelligence.analyze',
    resource: 'RecommendationRecord',
    meta: { crop: result.crop, riskLevel: result.riskAssessment?.level, recommendationId },
  });

  res.json({
    ...result,
    recommendationId,
  });
});

/* ─── GET /api/intelligence/recommendations ──────────── */
router.get('/recommendations', requireAuth, requireDbConnected, async (req, res) => {
  const records = await RecommendationRecord.find({ user: req.user.id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  res.json({ records });
});

/* ─── POST /api/intelligence/recommendations/:id/feedback */
router.post('/recommendations/:id/feedback', requireAuth, requireDbConnected, requireObjectId('id'), async (req, res) => {
  const { helpful, actualOutcome = '', notes = '' } = req.body;
  const record = await RecommendationRecord.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    {
      $set: {
        feedback: {
          helpful: helpful === undefined ? null : Boolean(helpful),
          actualOutcome: String(actualOutcome).slice(0, 300),
          notes: String(notes).slice(0, 1000),
          submittedAt: new Date(),
        },
      },
    },
    { new: true }
  );
  if (!record) return res.status(404).json({ error: 'Recommendation record not found' });
  await recordAudit(req, { action: 'intelligence.feedback', resource: 'RecommendationRecord', meta: { id: req.params.id } });
  res.json(record);
});

/* ─── GET /api/intelligence/registry ─────────────────── */
router.get('/registry', requireAuth, (_req, res) => {
  res.json(getActiveRegistryMetadata());
});

/* ─── GET /api/intelligence/traces ───────────────────── */
router.get('/traces', requireAuth, async (req, res) => {
  if (isDbConnected()) {
    const traces = await PredictionTrace.find({ user: req.user.id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    if (traces.length) return res.json({ traces, source: 'mongodb' });
  }
  res.json({ traces: getRecentTraces(req.user.id, 20), source: 'memory' });
});

/* ─── GET /api/intelligence/health/providers ─────────── */
router.get('/health/providers', requireAuth, (_req, res) => {
  res.json({
    databaseConnected: isDbConnected(),
    providers: getProviderHealthSnapshot(),
    recentIncidents: getRecentIncidents(10),
    checkedAt: new Date().toISOString(),
  });
});

/* ─── POST /api/intelligence/seasonal-risk ───────────── */
router.post('/seasonal-risk', requireAuth, async (req, res) => {
  const { crop = 'Rice', state = 'Tamil Nadu', district, month, season, growthStage, temperature, humidity, rainfall, disease } = req.body || {};
  let effTemp = temperature !== undefined && temperature !== '' ? Number(temperature) : null;
  let effHum = humidity !== undefined && humidity !== '' ? Number(humidity) : null;
  let effRain = rainfall !== undefined && rainfall !== '' ? Number(rainfall) : null;
  let weatherSource = req.body?.weatherSource || 'custom-input';
  let weatherObservedAt = req.body?.weatherObservedAt || null;

  if (effTemp === null || effHum === null || effRain === null) {
    const weather = await fetchLiveWeather({ state, district });
    if (!weather.unavailable && weather.current) {
      if (effTemp === null) effTemp = weather.current.temp;
      if (effHum === null) effHum = weather.current.humidity;
      if (effRain === null) effRain = weather.forecast7?.[0]?.precipitation ?? weather.current.precipitation ?? 0;
      weatherSource = weather.provider;
      weatherObservedAt = weather.observedAt || new Date().toISOString();
    } else {
      weatherSource = 'no-live-weather';
    }
  }

  const mlRes = await callSeasonalRiskService({
    crop,
    state,
    district,
    month: month !== undefined ? Number(month) : undefined,
    season,
    growth_stage: growthStage,
    temperature: effTemp,
    humidity: effHum,
    rainfall: effRain,
    disease,
    weather_source: weatherSource,
    weather_observed_at: weatherObservedAt,
  });

  if (!mlRes.ok) {
    return res.status(mlRes.status || 503).json({
      error: mlRes.error || 'Seasonal risk service is unavailable.',
      usedRealAI: false,
      isRealAI: false,
    });
  }

  await recordAudit(req, {
    action: 'intelligence.seasonal_risk',
    resource: 'SeasonalRisk',
    meta: { crop, state, riskCategory: mlRes.data.risk_category },
  });

  res.json({
    ...mlRes.data,
    usedRealAI: false,
    isRealAI: false,
    predictionMode: mlRes.data.prediction_mode || 'rule_based_environmental_suitability',
  });
});

/* ─── POST /api/intelligence/yield-risk ──────────────── */
router.post('/yield-risk', requireAuth, async (req, res) => {
  const { crop, season = 'Kharif', state = 'Tamil Nadu', cropYear, crop_year, area = 1.0, production, annualRainfall, annual_rainfall, fertilizer, pesticide } = req.body || {};
  if (!crop) {
    return res.status(400).json({ error: 'crop is required' });
  }

  const payload = {
    crop: String(crop),
    season: String(season),
    state: String(state),
    crop_year: Number(cropYear ?? crop_year ?? new Date().getFullYear()),
    area: Number(area),
  };
  if (production !== undefined && production !== null && production !== '') payload.production = Number(production);
  if (annualRainfall !== undefined || annual_rainfall !== undefined) {
    const rVal = annualRainfall ?? annual_rainfall;
    if (rVal !== null && rVal !== '') payload.annual_rainfall = Number(rVal);
  }
  if (fertilizer !== undefined && fertilizer !== null && fertilizer !== '') payload.fertilizer = Number(fertilizer);
  if (pesticide !== undefined && pesticide !== null && pesticide !== '') payload.pesticide = Number(pesticide);

  const mlRes = await callYieldPredictService(payload);
  if (!mlRes.ok) {
    return res.status(mlRes.status || 503).json({
      error: mlRes.error || 'Yield risk ML service is unavailable.',
      usedRealAI: false,
      isRealAI: false,
    });
  }

  await recordAudit(req, {
    action: 'intelligence.yield_risk',
    resource: 'YieldRisk',
    meta: { crop: payload.crop, state: payload.state, predictedYield: mlRes.data.predicted_yield, usedRealAI: true },
  });

  res.json({
    ...mlRes.data,
    usedRealAI: true,
    isRealAI: true,
  });
});

export default router;
