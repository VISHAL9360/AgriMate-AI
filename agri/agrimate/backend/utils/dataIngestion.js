import crypto from 'node:crypto';

const providerStats = new Map();
const seenRecords = new Map(); // key -> { hash, payload, ts }

export function recordProviderSuccess(provider, category = 'external', latencyMs = 0) {
  const key = `${category}:${provider}`;
  const prev = providerStats.get(key) || {
    provider,
    category,
    totalCalls: 0,
    failures: 0,
    consecutiveFailures: 0,
    avgLatencyMs: 0,
    status: 'healthy',
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
  };

  const totalCalls = prev.totalCalls + 1;
  const avgLatencyMs = Math.round(((prev.avgLatencyMs * prev.totalCalls) + latencyMs) / totalCalls);
  const updated = {
    ...prev,
    totalCalls,
    consecutiveFailures: 0,
    avgLatencyMs,
    status: 'healthy',
    lastSuccessAt: new Date().toISOString(),
  };
  providerStats.set(key, updated);
  return updated;
}

export function recordProviderFailure(provider, category = 'external', errorMsg = 'Unknown error') {
  const key = `${category}:${provider}`;
  const prev = providerStats.get(key) || {
    provider,
    category,
    totalCalls: 0,
    failures: 0,
    consecutiveFailures: 0,
    avgLatencyMs: 0,
    status: 'healthy',
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
  };

  const consecutiveFailures = prev.consecutiveFailures + 1;
  const updated = {
    ...prev,
    totalCalls: prev.totalCalls + 1,
    failures: prev.failures + 1,
    consecutiveFailures,
    status: consecutiveFailures >= 3 ? 'down' : 'degraded',
    lastFailureAt: new Date().toISOString(),
    lastError: String(errorMsg).slice(0, 200),
  };
  providerStats.set(key, updated);
  return updated;
}

export function getProviderHealthSnapshot() {
  return Array.from(providerStats.values());
}

export function resetProviderHealth() {
  providerStats.clear();
  seenRecords.clear();
}

function stableHash(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

export function validateAndNormalizeWeatherPayload({ provider, location, current, forecast7 = [] }) {
  const issues = [];
  if (!current || typeof current !== 'object') {
    issues.push('Missing current weather object');
  } else {
    if (typeof current.temp !== 'number' || current.temp < -15 || current.temp > 58) {
      issues.push(`Out-of-range temperature (${current.temp}°C)`);
    }
    if (current.humidity !== null && current.humidity !== undefined && (current.humidity < 0 || current.humidity > 100)) {
      issues.push(`Out-of-range humidity (${current.humidity}%)`);
    }
    if (current.windspeed !== null && current.windspeed !== undefined && (current.windspeed < 0 || current.windspeed > 250)) {
      issues.push(`Out-of-range windspeed (${current.windspeed} km/h)`);
    }
  }

  for (const day of forecast7) {
    if (day.rainPct < 0 || day.rainPct > 100) {
      issues.push(`Invalid rain probability on ${day.day}: ${day.rainPct}%`);
    }
  }

  const key = `weather:${location}`;
  const hash = stableHash({ current, forecast7 });
  const prev = seenRecords.get(key);
  const duplicate = prev?.hash === hash;
  const conflict = Boolean(prev && prev.hash !== hash && (Date.now() - prev.ts) < 60_000 && prev.provider !== provider);

  seenRecords.set(key, { hash, provider, ts: Date.now() });

  return {
    pipeline: 'weather',
    valid: issues.length === 0,
    issues,
    duplicate,
    conflict,
    units: { temp: '°C', humidity: '%', windspeed: 'km/h', precipitation: 'mm' },
    ingestedAt: new Date().toISOString(),
  };
}

export function validateAndNormalizeMarketPayload({ cropName, price, msp = 0, unit = '₹/qtl', state = '' }) {
  const issues = [];
  if (!cropName) issues.push('Missing cropName');
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 200000) {
    issues.push(`Invalid mandi price (${price})`);
  }
  if (unit !== '₹/qtl') {
    issues.push(`Unexpected price unit '${unit}' (expected '₹/qtl')`);
  }
  if (msp < 0) issues.push('Negative MSP value');

  const key = `market:${state}:${cropName}`;
  const hash = stableHash({ cropName, price, msp, unit, state });
  const prev = seenRecords.get(key);
  const duplicate = prev?.hash === hash;
  seenRecords.set(key, { hash, ts: Date.now() });

  return {
    pipeline: 'market',
    valid: issues.length === 0,
    issues,
    duplicate,
    conflict: false,
    units: { price: unit },
    ingestedAt: new Date().toISOString(),
  };
}
