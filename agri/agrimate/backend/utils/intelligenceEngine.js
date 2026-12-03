import { analyzeDiseaseImage } from './diseaseMl.js';
import { fetchLiveWeather } from './weatherService.js';
import { evaluateSeasonalDiseaseRisk } from './seasonalDiseaseEngine.js';
import { generateAgriReply } from './aiResponder.js';
import { validateRecommendationPolicy } from './policyGuard.js';
import { buildFreshness } from './freshness.js';
import { getActiveRegistryMetadata } from './modelRegistry.js';

function normalizeVerificationStatus(diseaseResult) {
  if (!diseaseResult) return 'Not Provided';
  if (diseaseResult.predictionStatus === 'Confirmed') return 'Verified (High Confidence)';
  if (diseaseResult.predictionStatus === 'Needs Verification') return 'Required';
  if (diseaseResult.predictionStatus === 'Uncertain') return 'Required (Uncertain)';
  return 'Required (Simulated)';
}

function resolveRiskAndStatus({ disease, weather, cropIntel }) {
  const envRisk = cropIntel?.overallEnvironmentalRisk || 'Low';
  const hasImage = Boolean(disease);
  const contradictions = [];

  if (hasImage && disease.isHealthy && envRisk === 'High') {
    contradictions.push('Leaf sample appears healthy, yet current weather strongly favors disease development.');
  }
  if (hasImage && !disease.isHealthy && envRisk === 'Low') {
    contradictions.push('Visual lesion detected even though seasonal weather risk is currently low.');
  }
  if (weather?.unavailable) {
    contradictions.push('Live weather providers unreachable; environmental risk omits live weather telemetry.');
  }

  let level = 'Moderate';
  let reason = 'Standard preventive crop monitoring advised.';

  if (hasImage && !disease.isHealthy && envRisk === 'High') {
    level = 'Elevated';
    reason = 'Suspected disease detection aligns with weather conditions that favor disease development.';
  } else if (hasImage && !disease.isHealthy) {
    level = disease.severity === 'High' ? 'Elevated' : 'Moderate';
    reason = `Leaf image indicates ${disease.name}; confirm symptoms before treatment.`;
  } else if (envRisk === 'High') {
    level = 'Elevated';
    reason = 'Environmental conditions (temperature/humidity/rainfall) may favor disease development.';
  } else if (envRisk === 'Low' && (!hasImage || disease.isHealthy)) {
    level = 'Low';
    reason = 'No active disease detected and current seasonal weather risk is low.';
  }

  let recommendationStatus = 'Routine monitoring';
  if (hasImage && (disease.verification?.startsWith('Required') || disease.lowConfidence)) {
    recommendationStatus = 'Expert verification recommended';
  } else if (level === 'Elevated') {
    recommendationStatus = 'Active scouting & KVK verification recommended';
  }

  return {
    riskAssessment: {
      level,
      reason,
      contradictionsDetected: contradictions,
    },
    recommendationStatus,
  };
}

/**
 * Unified Agricultural Intelligence Engine
 * Coordinates Disease ML, Weather Provider Abstraction, Seasonal Crop Engine,
 * Freshness Checks, RAG/LLM Guidance, and Safety Policy Guardrails.
 */
export async function runUnifiedIntelligence({
  user,
  farmerContext = {},
  req = null,
  queryText = '',
  lang = 'en',
}) {
  const userId = user?._id || user?.id || farmerContext?.user || 'anonymous';
  const crop = farmerContext.crop || user?.farm?.crops?.[0] || 'Paddy';
  const state = farmerContext.location?.state || user?.location?.state || user?.farm?.state || 'Tamil Nadu';
  const district = farmerContext.location?.district || user?.location?.district || '';
  const growthStage = farmerContext.growthStage || 'Tillering';
  const sowingDate = farmerContext.sowingDate || '';
  const locDisplay = [district, state].filter(Boolean).join(', ') || state;

  const hasImage = Boolean(req?.file?.buffer || req?.body?.image);

  // Run independent intelligence modules concurrently
  const [diseaseRaw, weatherRaw] = await Promise.all([
    hasImage ? analyzeDiseaseImage(req, { location: locDisplay }) : Promise.resolve(null),
    fetchLiveWeather({ state, district }),
  ]);

  // Propagate 422/400 rejection OR 503/504 ML unavailable cleanly before synthesizing recommendations
  if (diseaseRaw?.rejected || diseaseRaw?.unavailable) {
    return {
      rejected: Boolean(diseaseRaw.rejected),
      unavailable: Boolean(diseaseRaw.unavailable),
      status: diseaseRaw.status || (diseaseRaw.rejected ? 422 : 503),
      error: diseaseRaw.error,
      requestId: diseaseRaw.requestId || '',
      quality: diseaseRaw.quality || null,
      recommendation: diseaseRaw.recommendation || 'Verify visually or retry when ML service is online.',
      modelVersion: diseaseRaw.modelVersion || 'unavailable',
      datasetVersion: diseaseRaw.datasetVersion || '1.0.0',
    };
  }

  const temp = weatherRaw?.current?.temp ?? null;
  const humidity = weatherRaw?.current?.humidity ?? null;
  const rainfall = weatherRaw?.forecast7?.[0]?.precipitation ?? weatherRaw?.current?.precipitation ?? null;

  const cropIntel = evaluateSeasonalDiseaseRisk({
    crop,
    state,
    district,
    sowingDate,
    growthStage,
    temperature: temp,
    humidity,
    rainfall,
    weatherSource: weatherRaw?.unavailable ? 'unavailable' : weatherRaw?.provider || 'live',
  });

  const diseaseNormalized = diseaseRaw
    ? {
        name: diseaseRaw.disease,
        confidence: Number(((diseaseRaw.confidence || 0) / 100).toFixed(2)),
        confidencePct: diseaseRaw.confidence,
        verification: normalizeVerificationStatus(diseaseRaw),
        predictionStatus: diseaseRaw.predictionStatus,
        isHealthy: Boolean(diseaseRaw.isHealthy),
        lowConfidence: Boolean(diseaseRaw.lowConfidence),
        severity: diseaseRaw.severity,
        treatments: diseaseRaw.treatments || [],
        predictionId: diseaseRaw.predictionId,
        modelVersion: diseaseRaw.modelVersion,
        datasetVersion: diseaseRaw.datasetVersion,
        deduplicated: Boolean(diseaseRaw.deduplicated),
        gradcamAvailable: Boolean(diseaseRaw.gradcamAvailable),
        gradcamOverlay: diseaseRaw.gradcamOverlay || null,
      }
    : null;

  const weatherNormalized = weatherRaw?.unavailable
    ? {
        available: false,
        temp: null,
        humidity: null,
        rainfall: null,
        windspeed: null,
        source: 'none',
        timestamp: null,
        stale: true,
        error: weatherRaw.error,
      }
    : {
        available: true,
        temp: weatherRaw.current?.temp ?? null,
        humidity: weatherRaw.current?.humidity ?? null,
        rainfall,
        windspeed: weatherRaw.current?.windspeed ?? null,
        source: weatherRaw.provider,
        timestamp: weatherRaw.freshness?.collectedAt || new Date().toISOString(),
        stale: Boolean(weatherRaw.stale),
        staleWarning: weatherRaw.staleWarning || null,
      };

  const { riskAssessment, recommendationStatus } = resolveRiskAndStatus({
    disease: diseaseNormalized,
    weather: weatherRaw,
    cropIntel,
  });

  const effectiveQuery = queryText?.trim()
    || `${crop} in ${locDisplay} at ${growthStage} stage`
      + (diseaseNormalized ? `, suspected ${diseaseNormalized.name}` : '')
      + (humidity !== null ? `, humidity ${humidity}%` : '');

  const ragReply = await generateAgriReply({
    message: effectiveQuery,
    user: {
      ...user,
      location: { state, district, village: farmerContext.location?.village || '' },
      farm: {
        state,
        area: farmerContext.areaAcres || user?.farm?.area || 12,
        crops: [crop],
        soilType: farmerContext.soilType || user?.farm?.soilType || 'Loamy',
      },
    },
    lang,
  });

  const policyValidation = validateRecommendationPolicy({
    text: ragReply.text,
    treatments: diseaseNormalized?.treatments || [],
    advisoryType: ragReply.advisoryType,
    verificationStatus: diseaseRaw?.predictionStatus || 'Pending',
  });

  const registry = getActiveRegistryMetadata();

  return {
    farmerId: String(userId),
    crop,
    location: locDisplay,
    growthStage,
    disease: diseaseNormalized,
    weather: weatherNormalized,
    cropIntelligence: {
      overallEnvironmentalRisk: cropIntel.overallEnvironmentalRisk,
      historicallyAssociatedDiseases: cropIntel.historicallyAssociatedDiseases,
      warnings: cropIntel.warnings,
      recommendedMonitoringPeriod: cropIntel.recommendedMonitoringPeriod,
      disclaimer: cropIntel.advisoryDisclaimer,
    },
    riskAssessment,
    ragGuidance: {
      text: policyValidation.allowed ? ragReply.text : policyValidation.safeFallbackText,
      advisoryType: ragReply.advisoryType,
      source: ragReply.source,
      sources: ragReply.sources,
      disclaimer: ragReply.disclaimer,
    },
    recommendationStatus,
    policyValidation,
    traceability: diseaseRaw?.traceability || {
      predictionId: null,
      modelVersion: registry.modelVersion,
      datasetVersion: registry.datasetVersion,
      predictionDate: new Date().toISOString(),
      imageQuality: hasImage ? 'Accepted' : 'Not Provided',
      verificationStatus: 'Pending',
    },
    freshness: {
      weather: weatherRaw?.freshness || null,
      cropIntelligence: cropIntel.freshness,
      rag: ragReply.freshness,
      evaluatedAt: buildFreshness({ dataType: 'disease_advisory', source: 'Unified Agricultural Intelligence Engine', location: locDisplay }).collectedAt,
    },
  };
}
