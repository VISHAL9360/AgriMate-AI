import mongoose from 'mongoose';

const treatmentSchema = new mongoose.Schema({
  name:   { type: String, required: true },
  dosage: { type: String, default: '' },
  method: { type: String, default: '' },
  type:   { type: String, enum: ['Chemical', 'Biological', 'Organic', 'General'], default: 'Chemical' },
}, { _id: false });

const topPredictionSchema = new mongoose.Schema({
  class:      { type: String, required: true },
  rawClass:   { type: String, default: '' },
  confidence: { type: Number, min: 0, max: 100, default: 0 },
}, { _id: false });

const diseaseAnalysisSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

  /* CNN model metadata */
  model:        { type: String, default: 'CNN-AgriMate-TF (MobileNetV2)' },
  architecture: { type: String, default: 'MobileNetV2' },
  analysisType: { type: String, default: 'Convolutional Neural Network' },
  isRealAI:     { type: Boolean, default: false },
  calibrated:   { type: Boolean, default: false },

  /* Image */
  imageUrl:     { type: String, default: '' },
  cropType:     { type: String, default: '' },

  /* Result */
  crop:               { type: String, default: '' },
  disease:            { type: String, required: true },
  rawClass:           { type: String, default: '' },
  confidence:         { type: Number, min: 0, max: 100 },
  predictionStatus:   { type: String, enum: ['Confirmed', 'Needs Verification', 'Uncertain', 'Simulated', 'Unsupported crop', 'Unknown condition'], default: 'Needs Verification' },
  statusMessage:      { type: String, default: '' },
  recommendation:     { type: String, default: '' },
  severity:           { type: String, enum: ['None', 'Healthy', 'Low', 'Mild', 'Medium', 'Moderate', 'High', 'Severe', 'Critical', 'Severity unavailable', 'Requires expert assessment'], default: 'Severity unavailable' },
  severityStatus:     { type: String, default: 'Severity unavailable' },
  affectedAreaPct:    { type: Number, default: null },
  localizationStatus: { type: String, default: 'Localization unavailable' },
  expertReviewRequired: { type: Boolean, default: true },
  requestId:          { type: String, default: '' },
  modelVersion:       { type: String, default: '' },
  datasetVersion:     { type: String, default: '' },
  isHealthy:        { type: Boolean, default: false },
  lowConfidence:    { type: Boolean, default: false },
  affectedArea:     { type: String, default: '' },
  causes:           [{ type: String }],
  visualSymptoms:   [{ type: String }],
  similarDiseases:  [{ type: String }],
  limitations:      { type: String, default: '' },
  references:       [{ type: String }],
  treatments:       [treatmentSchema],
  preventive:       [{ type: String }],
  gradcamAvailable: { type: Boolean, default: false },
  quality:          { type: mongoose.Schema.Types.Mixed, default: null },
  freshness:        { type: mongoose.Schema.Types.Mixed, default: null },
  top3:             [topPredictionSchema],

  /* Location context */
  location: {
    state:    { type: String, default: '' },
    district: { type: String, default: '' },
  },

  status:    { type: String, enum: ['pending', 'treated', 'resolved'], default: 'pending' },
  notes:     { type: String, default: '' },
}, { timestamps: true });

diseaseAnalysisSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('DiseaseAnalysis', diseaseAnalysisSchema);
