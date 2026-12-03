import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isDbConnected } from '../middleware/dbGuard.js';
import User from '../models/User.js';
import { fetchLiveWeather } from '../utils/weatherService.js';

const router = Router();

router.get('/forecast', requireAuth, async (req, res) => {
  const user = isDbConnected() ? await User.findById(req.user.id).select('location farm notifications').lean() : null;
  const state = user?.location?.state || user?.farm?.state || 'Punjab';
  const district = user?.location?.district || '';
  const threshold = user?.notifications?.rainThreshold || 60;
  const forceRefresh = req.query?.refresh === 'true';

  const weather = await fetchLiveWeather({ state, district, threshold, forceRefresh });
  const rainAlerts = (weather.forecast7 || [])
    .filter(f => f.rainPct >= threshold)
    .map(f => ({
      day: f.day,
      date: f.date,
      rainPct: f.rainPct,
      message: `Rain expected on ${f.day} (${f.date}) — ${f.rainPct}% chance. Skip irrigation to save water and cost.`,
    }));

  res.json({
    current: weather.current,
    forecast7: weather.forecast7,
    rainAlerts,
    irrigationSchedule: weather.irrigationSchedule,
    location: weather.location,
    threshold,
    provider: weather.provider,
    cached: weather.cached,
    stale: weather.stale,
    staleWarning: weather.staleWarning || null,
    unavailable: weather.unavailable,
    error: weather.error || null,
    freshness: weather.freshness,
    updatedAt: weather.freshness?.updatedAt || new Date().toISOString(),
    fallback: weather.fallback,
  });
});

export default router;
