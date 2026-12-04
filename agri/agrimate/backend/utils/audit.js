import AuditLog from '../models/AuditLog.js';
import { isDbConnected } from '../middleware/dbGuard.js';

export async function recordAudit(req, { userId = null, action, resource = '', status = 'success', meta = {} }) {
  if (!isDbConnected()) return;
  try {
    await AuditLog.create({
      user: userId || req?.user?.id || null,
      action,
      resource,
      status,
      ip: req?.ip || req?.socket?.remoteAddress || '',
      userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 200),
      meta,
    });
  } catch {
    /* Non-blocking so telemetry issues never break user workflows */
  }
}
