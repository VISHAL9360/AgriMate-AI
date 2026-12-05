import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isDbConnected, requireDbConnected } from '../middleware/dbGuard.js';
import MarketPrice from '../models/MarketPrice.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { buildFreshness } from '../utils/freshness.js';
import {
  recordProviderSuccess,
  recordProviderFailure,
  validateAndNormalizeMarketPayload,
} from '../utils/dataIngestion.js';

const router = Router();

const BASE = {
  Wheat:     { base: 2350, msp: 2275, unit: '₹/qtl' },
  Rice:      { base: 1960, msp: 2183, unit: '₹/qtl' },
  Cotton:    { base: 6800, msp: 6620, unit: '₹/qtl' },
  Maize:     { base: 1820, msp: 1962, unit: '₹/qtl' },
  Mustard:   { base: 5420, msp: 5650, unit: '₹/qtl' },
  Soybean:   { base: 4200, msp: 4600, unit: '₹/qtl' },
  Sugarcane: { base: 315,  msp: 305,  unit: '₹/qtl' },
};

const SELL_ADVICE = {
  Wheat:     'Hold 15–20 days — festival demand expected to push prices +8%.',
  Cotton:    'Good time to sell 50% — prices near seasonal peak.',
  Rice:      'Market stable — sell gradually over next 2 weeks.',
  Mustard:   'Prices below MSP — wait for govt procurement window.',
  Maize:     'Prices steady — sell if storage costs are high.',
  Soybean:   'Export demand improving — hold 10 more days.',
  Sugarcane: 'Sell immediately — factory crushing season starting.',
};

const MANDIS = {
  Punjab:      [{ name: 'Khanna Mandi',  district: 'Ludhiana' }, { name: 'Ludhiana APMC', district: 'Ludhiana' }, { name: 'Bathinda Mandi', district: 'Bathinda' }],
  Maharashtra: [{ name: 'Pune APMC',     district: 'Pune' },     { name: 'Nashik Mandi',  district: 'Nashik' },   { name: 'Nagpur APMC',    district: 'Nagpur' }],
  Karnataka:   [{ name: 'APMC Bengaluru',district: 'Bengaluru' },{ name: 'Hubli APMC',    district: 'Dharwad' }],
  TamilNadu:   [{ name: 'Koyambedu APMC',district: 'Chennai' },  { name: 'Madurai Mandi', district: 'Madurai' }],
  default:     [{ name: 'Local APMC',    district: 'District' }, { name: 'State Mandi',   district: 'Nearby' }],
};

function resolveMandis(state) {
  const key = String(state || 'Punjab').replace(/\s+/g, '');
  const foundKey = Object.keys(MANDIS).find(k => k.toLowerCase() === key.toLowerCase());
  return MANDIS[foundKey] || MANDIS.default;
}

function livePrice(base) {
  return Math.round(base + (Math.random() - 0.48) * base * 0.01);
}

function buildHistory(base) {
  let p = base * 0.92;
  return Array.from({ length: 30 }, (_, i) => {
    p = Math.round(p + (Math.random() - 0.46) * base * 0.012);
    return { date: new Date(Date.now() - (29 - i) * 24 * 60 * 60 * 1000), price: p, mandi: 'Average' };
  });
}

async function fetchAgmarknetPrices(state) {
  const apiKey = process.env.DATA_GOV_API_KEY?.trim();
  if (!apiKey) return null;

  const resourceId = process.env.DATA_GOV_RESOURCE_ID?.trim() || '9ef84268-d588-465a-a308-a864a43d0070';
  const t0 = Date.now();
  try {
    const url = `https://api.data.gov.in/resource/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(apiKey)}&format=json&limit=100`
      + (state ? `&filters[state]=${encodeURIComponent(state)}` : '');
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) {
      recordProviderFailure('Agmarknet', 'market', `HTTP ${resp.status}`);
      return null;
    }
    const data = await resp.json();
    recordProviderSuccess('Agmarknet', 'market', Date.now() - t0);
    const records = Array.isArray(data?.records) ? data.records : [];
    if (!records.length) return null;

    const byCrop = {};
    for (const rec of records) {
      const commodity = String(rec.commodity || '').toLowerCase();
      const modal = Number(rec.modal_price);
      if (!Number.isFinite(modal) || modal <= 0) continue;
      for (const crop of Object.keys(BASE)) {
        if (commodity.includes(crop.toLowerCase())) {
          const validation = validateAndNormalizeMarketPayload({ cropName: crop, price: modal, msp: BASE[crop].msp, state });
          if (!validation.valid) continue;
          byCrop[crop] = byCrop[crop] || [];
          byCrop[crop].push({
            price: Math.round(modal),
            mandi: rec.market || 'APMC',
            district: rec.district || '',
          });
        }
      }
    }
    return Object.keys(byCrop).length ? byCrop : null;
  } catch (err) {
    recordProviderFailure('Agmarknet', 'market', err?.message || 'Unreachable');
    return null;
  }
}

/* GET /api/market/prices — all crops, live (Agmarknet if configured, else simulated) */
router.get('/prices', requireAuth, async (req, res) => {
  const user = isDbConnected() ? await User.findById(req.user.id).select('location farm').lean() : null;
  const state = user?.location?.state || user?.farm?.state || 'Punjab';
  const agmarknet = await fetchAgmarknetPrices(state);

  const prices = Object.entries(BASE).map(([name, { base, msp, unit }]) => {
    const realEntries = agmarknet?.[name];
    const price = realEntries?.length
      ? Math.round(realEntries.reduce((sum, r) => sum + r.price, 0) / realEntries.length)
      : livePrice(base);
    const prevPrice = realEntries?.length ? base : livePrice(base);
    const change = price - prevPrice;
    const changePct = Number(((change / prevPrice) * 100).toFixed(1));
    return {
      cropName: name,
      price,
      prevPrice,
      unit,
      msp,
      change,
      changePct,
      trend: change >= 0 ? 'up' : 'down',
      state,
      sellAdvice: SELL_ADVICE[name] || '',
      forecastPrice: Math.round(price * 1.08),
      aboveMsp: price > msp,
    };
  });

  const sourceLabel = agmarknet ? 'Agmarknet (data.gov.in)' : 'Simulated Market Engine';
  res.json({
    prices,
    state,
    source: sourceLabel,
    freshness: buildFreshness({
      dataType: 'market_price',
      source: sourceLabel,
      location: state,
      qualityStatus: agmarknet ? 'valid' : 'stale',
      validationStatus: agmarknet ? 'verified' : 'unverified',
    }),
    updatedAt: new Date().toISOString(),
  });
});

/* GET /api/market/prices/:crop — single crop with history + mandis */
router.get('/prices/:crop', requireAuth, async (req, res) => {
  const crop = req.params.crop;
  const user = isDbConnected() ? await User.findById(req.user.id).select('location farm').lean() : null;
  const state = user?.location?.state || user?.farm?.state || 'Punjab';

  if (!BASE[crop]) return res.status(404).json({ error: 'Crop not found' });
  const { base, msp, unit } = BASE[crop];
  const agmarknet = await fetchAgmarknetPrices(state);
  const realEntries = agmarknet?.[crop];

  const price = realEntries?.length
    ? Math.round(realEntries.reduce((sum, r) => sum + r.price, 0) / realEntries.length)
    : livePrice(base);
  const prevPrice = realEntries?.length ? base : livePrice(base);
  const history = buildHistory(price);
  const mandis = realEntries?.length
    ? realEntries.slice(0, 5).map(r => ({
        name: r.mandi,
        district: r.district || state,
        price: r.price,
        unit,
        trend: r.price >= prevPrice ? 'up' : 'down',
      }))
    : resolveMandis(state).map(m => ({
        ...m,
        price: livePrice(base),
        unit,
        trend: Math.random() > 0.4 ? 'up' : 'down',
      }));

  const cropSource = realEntries?.length ? 'Agmarknet (data.gov.in)' : 'Simulated Market Engine';
  res.json({
    cropName: crop,
    price,
    prevPrice,
    unit,
    msp,
    change: price - prevPrice,
    changePct: Number((((price - prevPrice) / prevPrice) * 100).toFixed(1)),
    trend: price >= prevPrice ? 'up' : 'down',
    history,
    mandis,
    state,
    source: cropSource,
    freshness: buildFreshness({
      dataType: 'market_price',
      source: cropSource,
      location: state,
      qualityStatus: realEntries?.length ? 'valid' : 'stale',
      validationStatus: realEntries?.length ? 'verified' : 'unverified',
    }),
    sellAdvice: SELL_ADVICE[crop] || '',
    forecastPrice: Math.round(price * 1.08),
    aboveMsp: price > msp,
    updatedAt: new Date().toISOString(),
  });
});

/* POST /api/market/save — save price snapshot to DB */
router.post('/save', requireAuth, requireDbConnected, async (req, res) => {
  const { cropName, price, state } = req.body;
  if (!cropName || !price) return res.status(400).json({ error: 'cropName and price required' });

  const info = BASE[cropName] || {};
  const prev = await MarketPrice.findOne({ cropName, state }).sort({ createdAt: -1 });
  const change = prev ? price - prev.price : 0;

  const record = await MarketPrice.create({
    cropName, price, unit: info.unit || '₹/qtl', msp: info.msp || 0,
    prevPrice: prev?.price || price, change,
    changePct: prev ? Number(((change / prev.price) * 100).toFixed(1)) : 0,
    trend: change >= 0 ? 'up' : 'down',
    state: state || 'Punjab',
    sellAdvice: SELL_ADVICE[cropName] || '',
    history: buildHistory(info.base || price),
    fetchedAt: new Date(),
  });

  if (info.msp && price < info.msp) {
    const user = await User.findById(req.user.id);
    if (user?.notifications?.marketAlerts !== false) {
      await Notification.create({
        user: req.user.id,
        type: 'market', severity: 'high',
        title: `📉 ${cropName} Price Below MSP`,
        message: `Current: ₹${price}/qtl | MSP: ₹${info.msp}/qtl. Consider waiting for govt procurement.`,
        icon: '📊', actionUrl: '/app/market', actionLabel: 'View Market',
        refModel: 'MarketPrice', refId: record._id,
      });
    }
  }

  res.status(201).json(record);
});

/* GET /api/market/history/:crop */
router.get('/history/:crop', requireAuth, requireDbConnected, async (req, res) => {
  const records = await MarketPrice.find({ cropName: req.params.crop })
    .sort({ createdAt: -1 }).limit(30).lean();
  res.json({ records });
});

export default router;
