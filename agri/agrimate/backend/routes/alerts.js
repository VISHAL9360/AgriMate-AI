import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireObjectId } from '../middleware/validate.js';
import WeatherAlert from '../models/WeatherAlert.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { fetchLiveWeather } from '../utils/weatherService.js';

const router = Router();

/* GET /api/alerts/forecast — fetch live weather + store alerts */
router.get('/forecast', requireAuth, async (req, res) => {
  const user      = await User.findById(req.user.id);
  const state     = user?.location?.state || user?.farm?.state || 'Punjab';
  const threshold = user?.notifications?.rainThreshold || 60;
  const district  = user?.location?.district || '';

  const weather = await fetchLiveWeather({ state, district, threshold });
  const { current, forecast7, irrigationSchedule, location, coords } = weather;

  const savedAlerts = [];
  if (!weather.unavailable && Array.isArray(forecast7)) {
    const rainDays = forecast7.filter(f => f.rainPct >= threshold);
    for (const day of rainDays) {
      const existing = await WeatherAlert.findOne({
        user: req.user.id,
        'forecast.day': day.day,
        'forecast.date': day.date,
        type: 'rain',
      });
      if (existing) { savedAlerts.push(existing); continue; }

      const severity = day.rainPct >= 80 ? 'high' : 'medium';
      const irrigAction = day.rainPct >= threshold ? 'skip' : 'reduce';

      const alert = await WeatherAlert.create({
        user: req.user.id,
        type: 'rain', severity,
        title: `🌧 Rain Alert — ${day.day} (${day.date})`,
        message: `${day.rainPct}% chance of rain on ${day.day} (${day.date}). Skip irrigation to save water and cost.`,
        forecast: { day: day.day, date: day.date, rainPct: day.rainPct, tempHi: day.hi, tempLo: day.lo, precipitation: day.precipitation, icon: day.icon },
        irrigationAction: irrigAction,
        irrigationNote: `Avoid irrigation on ${day.day}. Rain forecast: ${day.rainPct}%.`,
        location: { state, district: location.city, lat: coords.lat, lon: coords.lon },
        validFrom: new Date(),
        validUntil: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      });
      savedAlerts.push(alert);

      if (user?.notifications?.weatherAlerts !== false) {
        await Notification.create({
          user: req.user.id,
          type: 'weather', severity,
          title: alert.title,
          message: alert.message,
          icon: '🌧',
          actionUrl: '/app/weather',
          actionLabel: 'View Forecast',
          refModel: 'WeatherAlert',
          refId: alert._id,
          expiresAt: alert.validUntil,
        });
      }
    }
  }

  res.json({
    current,
    forecast7,
    rainAlerts: savedAlerts,
    irrigationSchedule,
    location,
    threshold,
    provider: weather.provider,
    stale: weather.stale,
    staleWarning: weather.staleWarning || null,
    unavailable: weather.unavailable,
    error: weather.error || null,
    freshness: weather.freshness,
    updatedAt: weather.freshness?.updatedAt || new Date().toISOString(),
    fallback: weather.fallback,
  });
});

/* GET /api/alerts — list user's weather alerts */
router.get('/', requireAuth, async (req, res) => {
  const alerts = await WeatherAlert.find({ user: req.user.id, isDismissed: false })
    .sort({ createdAt: -1 }).limit(20).lean();
  res.json({ alerts });
});

/* PATCH /api/alerts/:id/read */
router.patch('/:id/read', requireAuth, requireObjectId('id'), async (req, res) => {
  await WeatherAlert.findOneAndUpdate({ _id: req.params.id, user: req.user.id }, { isRead: true });
  res.json({ success: true });
});

/* PATCH /api/alerts/:id/dismiss */
router.patch('/:id/dismiss', requireAuth, requireObjectId('id'), async (req, res) => {
  await WeatherAlert.findOneAndUpdate({ _id: req.params.id, user: req.user.id }, { isDismissed: true });
  res.json({ success: true });
});

export default router;
