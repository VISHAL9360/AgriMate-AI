import DiseaseAnalysis from '../models/DiseaseAnalysis.js';
import PredictionTrace from '../models/PredictionTrace.js';
import Notification from '../models/Notification.js';

/**
 * Persist a verified disease prediction to DiseaseAnalysis, PredictionTrace,
 * and (when high/critical severity is confirmed) Notification collections.
 */
export async function persistDiseaseRecord({ req, user, diseaseData }) {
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

  const ops = [];
  if (!diseaseData.isHealthy && ['High', 'Critical'].includes(diseaseData.severity)) {
    const firstTreatment = diseaseData.treatments?.[0]?.name || 'recommended treatment';
    ops.push(
      Notification.create({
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
      })
    );
  }

  if (diseaseData.traceability?.predictionId && !diseaseData.deduplicated) {
    ops.push(
      PredictionTrace.create({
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
      }).catch(err => {
        if (err?.code !== 11000) {
          console.warn('PredictionTrace write warning:', err?.message || err);
        }
      })
    );
  }

  if (ops.length) {
    await Promise.all(ops);
  }

  return record;
}
