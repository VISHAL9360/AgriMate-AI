import mongoose from 'mongoose';

const predictionTraceSchema = new mongoose.Schema({
  predictionId:         { type: String, required: true, unique: true, index: true },
  requestId:            { type: String, default: '', index: true },
  user:                 { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  crop:                 { type: String, default: '' },
  disease:              { type: String, required: true },
  modelVersion:         { type: String, required: true },
  datasetVersion:       { type: String, required: true },
  predictionDate:       { type: Date, default: Date.now },
  imageHash:            { type: String, default: '', index: true },
  imageQuality:         { type: String, enum: ['Accepted', 'Acceptable', 'Needs better photograph', 'Unsupported image', 'Insufficient visual evidence', 'Rejected', 'Overridden'], default: 'Accepted' },
  verificationStatus:   { type: String, default: 'Pending' },
  expertReviewRequired: { type: Boolean, default: true },
  confidence:           { type: Number, default: 0 },
  usedRealAI:           { type: Boolean, default: false },
}, { timestamps: true });

predictionTraceSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model('PredictionTrace', predictionTraceSchema);
