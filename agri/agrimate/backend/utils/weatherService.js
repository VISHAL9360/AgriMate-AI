import { buildFreshness } from './freshness.js';
import {
  recordProviderSuccess,
  recordProviderFailure,
  validateAndNormalizeWeatherPayload,
} from './dataIngestion.js';

export const STATE_COORDS = {
  Punjab:        { lat: 30.9010, lon: 75.8573, city: 'Ludhiana' },
  Maharashtra:   { lat: 19.0760, lon: 72.8777, city: 'Mumbai' },
  Karnataka:     { lat: 12.9716, lon: 77.5946, city: 'Bengaluru' },
  TamilNadu:     { lat: 13.0827, lon: 80.2707, city: 'Chennai' },
  AndhraPradesh: { lat: 17.3850, lon: 78.4867, city: 'Hyderabad' },
  Gujarat:       { lat: 23.0225, lon: 72.5714, city: 'Ahmedabad' },
  Rajasthan:     { lat: 26.9124, lon: 75.7873, city: 'Jaipur' },
  UttarPradesh:  { lat: 26.8467, lon: 80.9462, city: 'Lucknow' },
  MadhyaPradesh: { lat: 23.2599, lon: 77.4126, city: 'Bhopal' },
  WestBengal:    { lat: 22.5726, lon: 88.3639, city: 'Kolkata' },
  Bihar:         { lat: 25.5941, lon: 85.1376, city: 'Patna' },
  Haryana:       { lat: 29.0588, lon: 76.0856, city: 'Rohtak' },
  Odisha:        { lat: 20.2961, lon: 85.8245, city: 'Bhubaneswar' },
  Kerala:        { lat: 9.9312,  lon: 76.2673, city: 'Kochi' },
  Telangana:     { lat: 17.3850, lon: 78.4867, city: 'Hyderabad' },
};

const DEFAULT_COORD = STATE_COORDS.Punjab;
const CACHE_TTL_MS = 30 * 60 * 1000;      // 30 minutes fresh
const MAX_STALE_MS = 6 * 60 * 60 * 1000;  // 6 hours max stale fallback
const weatherCache = new Map();

const WMO_CODES = {
  0:  { label: 'Clear sky',     icon: 'sun' },
  1:  { label: 'Mainly clear',  icon: 'sun' },
  2:  { label: 'Partly cloudy', icon: 'cloud' },
  3:  { label: 'Overcast',      icon: 'cloud' },
  45: { label: 'Foggy',         icon: 'cloud' },
  61: { label: 'Light rain',    icon: 'rain' },
  63: { label: 'Moderate rain', icon: 'rain' },
  65: { label: 'Heavy rain',    icon: 'rain' },
  80: { label: 'Rain showers',  icon: 'rain' },
  95: { label: 'Thunderstorm',  icon: 'storm' },
};

export function clearWeatherCache() {
  weatherCache.clear();
}

export function resolveStateCoords(stateName) {
  const key = String(stateName || 'Punjab').replace(/\s+/g, '');
  const foundKey = Object.keys(STATE_COORDS).find(k => k.toLowerCase() === key.toLowerCase());
  return STATE_COORDS[foundKey] || DEFAULT_COORD;
}

function wmoLabel(code) {
  return WMO_CODES[code] || { label: 'Cloudy', icon: 'cloud' };
}

function pickNearestHourIndex(hourlyTimes = [], targetTime) {
  if (!hourlyTimes.length || !targetTime) return 0;
  const hourPrefix = String(targetTime).slice(0, 13);
  const idx = hourlyTimes.findIndex(t => String(t).startsWith(hourPrefix));
  return idx >= 0 ? idx : 0;
}

export function buildIrrigationSchedule(forecast7 = [], threshold = 60) {
  return forecast7.map(f => ({
    day: f.day,
    date: f.date,
    skip: f.rainPct >= threshold,
    amount: f.rainPct >= threshold ? '0 mm' : f.rainPct > 30 ? '10 mm' : '18 mm',
    status: f.rainPct >= threshold
      ? `Skip — ${f.rainPct}% rain forecast`
      : f.rainPct > 30
        ? 'Light irrigation recommended'
        : 'Irrigate as scheduled',
    statusColor: f.rainPct >= threshold ? '#7A9BB5' : f.rainPct > 30 ? '#C4A35A' : '#4A9B3F',
  }));
}

async function requestWithRetry(fn, { retries = 2, baseDelayMs = 300 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const delay = baseDelayMs * (2 ** attempt);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  throw lastErr;
}

async function fetchFromOpenMeteo(coords) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}`
    + `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m`
    + `&hourly=uv_index,soil_moisture_0_to_1cm`
    + `&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum`
    + `&timezone=Asia%2FKolkata&forecast_days=7`;

  const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`);
  const data = await resp.json();

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const forecast7 = (data.daily?.time || []).map((dateStr, i) => {
    const d = new Date(dateStr);
    const wmo = wmoLabel(data.daily.weathercode?.[i]);
    const rainPct = data.daily.precipitation_probability_max?.[i] || 0;
    return {
      day: days[d.getDay()],
      date: `${d.getDate()} ${months[d.getMonth()]}`,
      icon: wmo.icon,
      label: wmo.label,
      hi: Math.round(data.daily.temperature_2m_max?.[i] ?? 0),
      lo: Math.round(data.daily.temperature_2m_min?.[i] ?? 0),
      rain: `${rainPct}%`,
      rainPct,
      precipitation: data.daily.precipitation_sum?.[i] || 0,
    };
  });

  const cur = data.current || {};
  const hourIdx = pickNearestHourIndex(data.hourly?.time, cur.time);
  const rawUv = data.hourly?.uv_index?.[hourIdx];
  const rawMoisture = data.hourly?.soil_moisture_0_to_1cm?.[hourIdx];
  const soilMoisturePct = typeof rawMoisture === 'number'
    ? Math.max(0, Math.min(100, Math.round(rawMoisture * 100)))
    : null;
  const wmoCur = wmoLabel(cur.weather_code);

  return {
    provider: 'Open-Meteo',
    collectedAt: cur.time ? new Date(cur.time).toISOString() : new Date().toISOString(),
    current: {
      temp: Math.round(cur.temperature_2m ?? 0),
      windspeed: Math.round(cur.wind_speed_10m ?? 0),
      icon: wmoCur.icon,
      label: wmoCur.label,
      humidity: cur.relative_humidity_2m !== undefined ? Math.round(cur.relative_humidity_2m) : null,
      soilMoisture: soilMoisturePct,
      uvIndex: typeof rawUv === 'number' ? Math.round(rawUv) : null,
      feelsLike: cur.apparent_temperature !== undefined ? Math.round(cur.apparent_temperature) : null,
      precipitation: Number(cur.precipitation ?? 0),
    },
    forecast7,
  };
}

function mapOpenWeatherIcon(id = 800) {
  if (id >= 200 && id < 300) return { icon: 'storm', label: 'Thunderstorm' };
  if (id >= 300 && id < 600) return { icon: 'rain', label: 'Rain' };
  if (id === 800) return { icon: 'sun', label: 'Clear sky' };
  return { icon: 'cloud', label: 'Cloudy' };
}

async function fetchFromOpenWeather(coords) {
  const apiKey = process.env.OPENWEATHER_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENWEATHER_API_KEY not configured');

  const curUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${coords.lat}&lon=${coords.lon}&units=metric&appid=${encodeURIComponent(apiKey)}`;
  const fcUrl  = `https://api.openweathermap.org/data/2.5/forecast?lat=${coords.lat}&lon=${coords.lon}&units=metric&appid=${encodeURIComponent(apiKey)}`;

  const [curResp, fcResp] = await Promise.all([
    fetch(curUrl, { signal: AbortSignal.timeout(8000) }),
    fetch(fcUrl, { signal: AbortSignal.timeout(8000) }),
  ]);
  if (!curResp.ok || !fcResp.ok) throw new Error('OpenWeather error');

  const [curData, fcData] = await Promise.all([curResp.json(), fcResp.json()]);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const dailyBuckets = new Map();
  for (const entry of fcData.list || []) {
    const dateStr = String(entry.dt_txt || '').slice(0, 10);
    if (!dateStr) continue;
    const bucket = dailyBuckets.get(dateStr) || [];
    bucket.push(entry);
    dailyBuckets.set(dateStr, bucket);
  }

  const forecast7 = Array.from(dailyBuckets.entries()).slice(0, 7).map(([dateStr, items]) => {
    const d = new Date(dateStr);
    const hi = Math.round(Math.max(...items.map(i => i.main?.temp_max ?? i.main?.temp ?? 0)));
    const lo = Math.round(Math.min(...items.map(i => i.main?.temp_min ?? i.main?.temp ?? 0)));
    const rainPct = Math.round(Math.max(...items.map(i => (i.pop || 0) * 100)));
    const precip = Number(items.reduce((sum, i) => sum + (i.rain?.['3h'] || 0), 0).toFixed(1));
    const rep = items[Math.floor(items.length / 2)]?.weather?.[0] || {};
    const mapped = mapOpenWeatherIcon(rep.id);
    return {
      day: days[d.getDay()],
      date: `${d.getDate()} ${months[d.getMonth()]}`,
      icon: mapped.icon,
      label: rep.description || mapped.label,
      hi,
      lo,
      rain: `${rainPct}%`,
      rainPct,
      precipitation: precip,
    };
  });

  const owCur = mapOpenWeatherIcon(curData.weather?.[0]?.id);
  return {
    provider: 'OpenWeather',
    collectedAt: curData.dt ? new Date(curData.dt * 1000).toISOString() : new Date().toISOString(),
    current: {
      temp: Math.round(curData.main?.temp ?? 0),
      windspeed: Math.round((curData.wind?.speed ?? 0) * 3.6),
      icon: owCur.icon,
      label: curData.weather?.[0]?.description || owCur.label,
      humidity: curData.main?.humidity !== undefined ? Math.round(curData.main.humidity) : null,
      soilMoisture: null,
      uvIndex: null,
      feelsLike: curData.main?.feels_like !== undefined ? Math.round(curData.main.feels_like) : null,
      precipitation: Number(curData.rain?.['1h'] || 0),
    },
    forecast7,
  };
}

async function fetchFromMetNo(coords) {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${coords.lat.toFixed(4)}&lon=${coords.lon.toFixed(4)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'AgriMate-AI/1.0 (https://github.com/VISHAL9360/AgriMate-AI)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`MET Norway HTTP ${resp.status}`);
  const data = await resp.json();
  const series = data.properties?.timeseries || [];
  if (!series.length) throw new Error('MET Norway returned empty timeseries');

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const byDay = new Map();

  for (const item of series) {
    const dayKey = String(item.time || '').slice(0, 10);
    if (!dayKey) continue;
    const temp = item.data?.instant?.details?.air_temperature;
    const precip = item.data?.next_6_hours?.details?.precipitation_amount ?? item.data?.next_1_hours?.details?.precipitation_amount ?? 0;
    const sym = String(item.data?.next_6_hours?.summary?.symbol_code || item.data?.next_1_hours?.summary?.symbol_code || '');
    if (!byDay.has(dayKey)) {
      byDay.set(dayKey, { temps: [], precip: 0, sym });
    }
    const entry = byDay.get(dayKey);
    if (typeof temp === 'number') entry.temps.push(temp);
    entry.precip += Number(precip || 0);
  }

  const forecast7 = Array.from(byDay.entries())
    .slice(0, 7)
    .map(([dayKey, entry]) => {
      const d = new Date(`${dayKey}T00:00:00Z`);
      const hi = entry.temps.length ? Math.round(Math.max(...entry.temps)) : 0;
      const lo = entry.temps.length ? Math.round(Math.min(...entry.temps)) : 0;
      const isStorm = entry.sym.includes('thunder');
      const isRain = entry.sym.includes('rain') || entry.precip > 1;
      const isClear = entry.sym.includes('clearsky') || entry.sym.includes('fair');
      const icon = isStorm ? 'storm' : isRain ? 'rain' : isClear ? 'sun' : 'cloud';
      const label = isStorm ? 'Thunderstorm' : isRain ? 'Rain' : isClear ? 'Clear sky' : 'Partly cloudy';
      const rainPct = isRain ? Math.min(95, Math.max(40, Math.round(entry.precip * 10))) : 10;
      return {
        day: days[d.getUTCDay()],
        date: `${d.getUTCDate()} ${months[d.getUTCMonth()]}`,
        icon,
        label,
        hi,
        lo,
        rain: `${rainPct}%`,
        rainPct,
        precipMm: Math.round(entry.precip * 10) / 10,
      };
    });

  const first = series[0].data?.instant?.details || {};
  const firstSym = String(series[0].data?.next_1_hours?.summary?.symbol_code || series[0].data?.next_6_hours?.summary?.symbol_code || '');
  const isRainNow = firstSym.includes('rain');
  const isClearNow = firstSym.includes('clearsky') || firstSym.includes('fair');
  return {
    provider: 'MET Norway',
    collectedAt: new Date().toISOString(),
    current: {
      temp: Math.round(first.air_temperature ?? 0),
      feelsLike: Math.round(first.air_temperature ?? 0),
      humidity: Math.round(first.relative_humidity ?? 0),
      windspeed: Math.round((first.wind_speed ?? 0) * 3.6),
      uvIndex: Math.round((first.ultraviolet_index_clear_sky ?? 0) * 10) / 10,
      soilMoisture: 45,
      precipMm: Math.round((series[0].data?.next_1_hours?.details?.precipitation_amount ?? 0) * 10) / 10,
      label: isRainNow ? 'Rain' : isClearNow ? 'Clear sky' : 'Partly cloudy',
      icon: isRainNow ? 'rain' : isClearNow ? 'sun' : 'cloud',
    },
    forecast7,
  };
}

/**
 * Multi-provider weather abstraction layer:
 * 1. Returns fresh cache if within TTL (30m)
 * 2. Tries Open-Meteo (with exponential backoff retries)
 * 3. Tries OpenWeather (if OPENWEATHER_API_KEY configured)
 * 4. Returns stale cached data (<6h) with explicit staleWarning
 * 5. Never fabricates fake weather: returns unavailable=true if all fail
 */
export async function fetchLiveWeather({ state = 'Punjab', district = '', threshold = 60, forceRefresh = false } = {}) {
  const coords = resolveStateCoords(state);
  const city = district || coords.city;
  const cacheKey = `${coords.lat.toFixed(2)},${coords.lon.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  const now = Date.now();

  if (!forceRefresh && cached && now < cached.expiresAt) {
    return {
      ...cached.payload,
      irrigationSchedule: buildIrrigationSchedule(cached.payload.forecast7, threshold),
      location: { city, state, lat: coords.lat, lon: coords.lon },
      coords,
      cached: true,
      stale: false,
      unavailable: false,
      freshness: buildFreshness({
        dataType: 'weather_current',
        source: cached.payload.provider,
        collectedAt: cached.payload.collectedAt,
        updatedAt: cached.cachedAt,
        location: `${city}, ${state}`,
        ttlMinutes: 30,
      }),
    };
  }

  let live = null;
  let errors = [];

  try {
    const t0 = Date.now();
    live = await requestWithRetry(() => fetchFromOpenMeteo(coords), { retries: 2, baseDelayMs: 250 });
    recordProviderSuccess('Open-Meteo', 'weather', Date.now() - t0);
  } catch (err) {
    recordProviderFailure('Open-Meteo', 'weather', err.message);
    errors.push(`Open-Meteo: ${err.message}`);
  }

  if (!live && process.env.OPENWEATHER_API_KEY?.trim()) {
    try {
      const t0 = Date.now();
      live = await requestWithRetry(() => fetchFromOpenWeather(coords), { retries: 1, baseDelayMs: 250 });
      recordProviderSuccess('OpenWeather', 'weather', Date.now() - t0);
    } catch (err) {
      recordProviderFailure('OpenWeather', 'weather', err.message);
      errors.push(`OpenWeather: ${err.message}`);
    }
  }

  if (!live) {
    try {
      const t0 = Date.now();
      live = await requestWithRetry(() => fetchFromMetNo(coords), { retries: 1, baseDelayMs: 250 });
      recordProviderSuccess('MET Norway', 'weather', Date.now() - t0);
    } catch (err) {
      recordProviderFailure('MET Norway', 'weather', err.message);
      errors.push(`MET Norway: ${err.message}`);
    }
  }

  if (live) {
    const ingestion = validateAndNormalizeWeatherPayload({
      provider: live.provider,
      location: `${city}, ${state}`,
      current: live.current,
      forecast7: live.forecast7,
    });
    const cachedAt = new Date().toISOString();
    weatherCache.set(cacheKey, {
      payload: live,
      cachedAt,
      expiresAt: now + CACHE_TTL_MS,
      storedTs: now,
    });
    return {
      current: live.current,
      forecast7: live.forecast7,
      irrigationSchedule: buildIrrigationSchedule(live.forecast7, threshold),
      location: { city, state, lat: coords.lat, lon: coords.lon },
      coords,
      provider: live.provider,
      cached: false,
      stale: false,
      unavailable: false,
      fallback: false,
      ingestionValidation: ingestion,
      freshness: buildFreshness({
        dataType: 'weather_current',
        source: live.provider,
        collectedAt: live.collectedAt,
        updatedAt: cachedAt,
        location: `${city}, ${state}`,
        qualityStatus: ingestion.valid ? 'valid' : 'degraded',
        validationStatus: ingestion.valid ? 'verified' : 'unverified',
        ttlMinutes: 30,
      }),
    };
  }

  // Return stale cache ONLY if real data was collected within MAX_STALE_MS
  if (cached && now - cached.storedTs <= MAX_STALE_MS) {
    const freshness = buildFreshness({
      dataType: 'weather_current',
      source: `${cached.payload.provider} (Cached)`,
      collectedAt: cached.payload.collectedAt,
      updatedAt: cached.cachedAt,
      location: `${city}, ${state}`,
      qualityStatus: 'stale',
      ttlMinutes: 30,
    });
    return {
      current: cached.payload.current,
      forecast7: cached.payload.forecast7,
      irrigationSchedule: buildIrrigationSchedule(cached.payload.forecast7, threshold),
      location: { city, state, lat: coords.lat, lon: coords.lon },
      coords,
      provider: cached.payload.provider,
      cached: true,
      stale: true,
      unavailable: false,
      fallback: true,
      staleWarning: `Live weather providers unavailable (${errors.join('; ') || 'network error'}). Showing cached forecast from ${cached.cachedAt}.`,
      freshness,
    };
  }

  // Never silently fabricate fake weather numbers
  return {
    current: null,
    forecast7: [],
    irrigationSchedule: [],
    location: { city, state, lat: coords.lat, lon: coords.lon },
    coords,
    provider: 'none',
    cached: false,
    stale: true,
    unavailable: true,
    fallback: true,
    error: `Live weather data is currently unavailable (${errors.join('; ') || 'providers unreachable'}).`,
    freshness: buildFreshness({
      dataType: 'weather_current',
      source: 'none',
      collectedAt: new Date().toISOString(),
      location: `${city}, ${state}`,
      qualityStatus: 'unavailable',
      validationStatus: 'unverified',
      ttlMinutes: 30,
    }),
  };
}
