import mongoose from 'mongoose';

const recommendationRecordSchema = new mongoose.Schema({
  user:                 { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  predictionId:         { type: String, default: '', index: true },
  crop:                 { type: String, required: true },
  location:             { type: String, default: '' },
  growthStage:          { type: String, default: '' },
  farmerContext:        { type: mongoose.Schema.Types.Mixed, default: {} },
  diseaseEvidence:      { type: mongoose.Schema.Types.Mixed, default: null },
  weatherEvidence:      { type: mongoose.Schema.Types.Mixed, default: null },
  cropEvidence:         { type: mongoose.Schema.Types.Mixed, default: null },
  riskAssessment:       { type: mongoose.Schema.Types.Mixed, default: {} },
  ragGuidance:          { type: mongoose.Schema.Types.Mixed, default: {} },
  recommendationStatus: { type: String, default: 'Expert verification recommended' },
  modelVersion:         { type: String, default: '' },
  datasetVersion:       { type: String, default: '' },
  policyValidation:     { type: mongoose.Schema.Types.Mixed, default: {} },
  feedback: {
    helpful:     { type: Boolean, default: null },
    actualOutcome: { type: String, default: '' },
    notes:       { type: String, default: '' },
    submittedAt: { type: Date, default: null },
  },
}, { timestamps: true });

recommendationRecordSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('RecommendationRecord', recommendationRecordSchema);
