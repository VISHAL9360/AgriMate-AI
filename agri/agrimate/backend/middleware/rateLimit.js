/**
 * Lightweight zero-dependency sliding-window rate limiter.
 * Uses user ID when authenticated, otherwise falls back to client IP.
 */
export function createRateLimiter({ windowMs = 60_000, max = 60, keyPrefix = 'global', message = 'Too many requests, please try again later.' } = {}) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const fresh = timestamps.filter(ts => ts > cutoff);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  }, Math.max(30_000, windowMs));
  cleanup.unref?.();

  return function rateLimiter(req, res, next) {
    const identity = req.user?.id || req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const recent = (hits.get(key) || []).filter(ts => ts > cutoff);
    if (recent.length >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message, retryAfterSec });
    }

    recent.push(now);
    hits.set(key, recent);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - recent.length)));
    next();
  };
}
