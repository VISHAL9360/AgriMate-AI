const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

export function sanitizeValue(val) {
  if (Array.isArray(val)) return val.map(sanitizeValue);
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (DANGEROUS_KEYS.has(k) || k.startsWith('$') || k.includes('.')) continue;
      clean[k] = sanitizeValue(v);
    }
    return clean;
  }
  return val;
}

export function sanitizeBody(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (DANGEROUS_KEYS.has(k) || k.startsWith('$') || k.includes('.')) {
        delete req.query[k];
      } else if (typeof v === 'object') {
        req.query[k] = sanitizeValue(v);
      }
    }
  }
  next();
}

export function requireObjectId(paramName = 'id') {
  return (req, res, next) => {
    const val = req.params?.[paramName];
    if (!OBJECT_ID_RE.test(String(val || ''))) {
      return res.status(400).json({ error: `Invalid ${paramName} parameter` });
    }
    next();
  };
}
