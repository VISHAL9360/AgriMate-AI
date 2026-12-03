import crypto from 'node:crypto';

const recentIncidents = [];
let dbChecker = () => false;

export function registerDbChecker(fn) {
  if (typeof fn === 'function') dbChecker = fn;
}

export function logSystemIncident(err, req = null, code = 'SYSTEM_ERROR') {
  const incidentId = `INC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const incident = {
    incidentId,
    code,
    message: err?.message || String(err || 'Unknown failure'),
    path: req?.originalUrl || req?.url || '',
    method: req?.method || '',
    userId: req?.user?.id || null,
    ts: new Date().toISOString(),
  };
  recentIncidents.unshift(incident);
  if (recentIncidents.length > 100) recentIncidents.pop();
  console.error(`[${incidentId}] ${code}:`, incident.message);
  return incident;
}

export function getRecentIncidents(limit = 20) {
  return recentIncidents.slice(0, limit);
}

export function isDbConnected() {
  return Boolean(dbChecker());
}

/**
 * Middleware for DB-dependent routes: fails fast with controlled 503 + incidentId
 * when MongoDB is disconnected rather than hanging for serverSelectionTimeoutMS.
 */
export function requireDbConnected(req, res, next) {
  if (!isDbConnected()) {
    const incident = logSystemIncident(new Error('MongoDB connection unavailable'), req, 'DB_UNAVAILABLE');
    return res.status(503).json({
      error: 'Database temporarily unavailable. Please try again shortly.',
      code: 'DB_UNAVAILABLE',
      incidentId: incident.incidentId,
    });
  }
  next();
}
