export const FRESHNESS_POLICIES_MIN = {
  weather_current:  30,      // 30 minutes
  weather_forecast: 180,     // 3 hours
  market_price:     1440,    // 24 hours (daily mandi reporting)
  disease_advisory: 10080,   // 7 days
  soil_test:        259200,  // 180 days (seasonal soil validity)
  crop_calendar:    43200,   // 30 days
};

export function buildFreshness({
  dataType = 'disease_advisory',
  source = 'AgriMate',
  collectedAt = new Date(),
  updatedAt = collectedAt,
  location = '',
  qualityStatus = 'valid',
  validationStatus = 'verified',
  ttlMinutes,
}) {
  const collected = new Date(collectedAt);
  const updated = new Date(updatedAt);
  const policyMin = ttlMinutes ?? FRESHNESS_POLICIES_MIN[dataType] ?? 60;
  const expiresAt = new Date(collected.getTime() + policyMin * 60_000);
  const ageMinutes = Math.max(0, Math.round((Date.now() - collected.getTime()) / 60_000));
  const isStale = Date.now() > expiresAt.getTime() || qualityStatus === 'stale';

  return {
    dataType,
    source,
    collectedAt: collected.toISOString(),
    updatedAt: updated.toISOString(),
    expiresAt: expiresAt.toISOString(),
    ageMinutes,
    isStale,
    qualityStatus: isStale && qualityStatus === 'valid' ? 'stale' : qualityStatus,
    validationStatus,
    location,
  };
}
