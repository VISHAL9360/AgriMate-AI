import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  action:    { type: String, required: true, index: true },
  resource:  { type: String, default: '' },
  status:    { type: String, enum: ['success', 'failure', 'blocked'], default: 'success' },
  ip:        { type: String, default: '' },
  userAgent: { type: String, default: '' },
  meta:      { type: mongoose.Schema.Types.Mixed, default: {} },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) },
}, { timestamps: true });

auditLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
