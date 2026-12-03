import { buildFreshness } from './freshness.js';

const DISEASE_PROFILES = [
  {
    crop: 'Rice',
    disease: 'Rice Blast (Magnaporthe oryzae)',
    states: ['Tamil Nadu', 'Andhra Pradesh', 'Karnataka', 'Kerala', 'West Bengal', 'Punjab', 'Odisha'],
    months: [8, 9, 10, 11, 12, 1],
    stages: ['Seedling', 'Vegetative', 'Flowering'],
    idealTemp: [20, 30],
    minHumidity: 78,
    minRainfallMm: 5,
    monitoring: 'Inspect upper leaves and panicle neck every 3 days during overcast humid spells.',
    prevention: 'Avoid excessive nitrogen top-dressing and maintain bund weed hygiene.',
  },
  {
    crop: 'Rice',
    disease: 'Bacterial Leaf Blight (Xanthomonas oryzae)',
    states: ['Tamil Nadu', 'Andhra Pradesh', 'Punjab', 'Haryana', 'Uttar Pradesh', 'Bihar'],
    months: [7, 8, 9, 10, 11],
    stages: ['Vegetative', 'Flowering'],
    idealTemp: [25, 34],
    minHumidity: 75,
    minRainfallMm: 10,
    monitoring: 'Check lower leaf tips for water-soaked yellow stripes after heavy rains or wind.',
    prevention: 'Drain excess standing water temporarily and avoid flooding from infected plots.',
  },
  {
    crop: 'Wheat',
    disease: 'Yellow / Stripe Rust (Puccinia striiformis)',
    states: ['Punjab', 'Haryana', 'Uttar Pradesh', 'Rajasthan', 'Bihar', 'Madhya Pradesh'],
    months: [12, 1, 2, 3],
    stages: ['Vegetative', 'Flowering', 'Grain Filling'],
    idealTemp: [10, 22],
    minHumidity: 70,
    minRainfallMm: 2,
    monitoring: 'Scout cool misty mornings twice weekly for linear yellow-orange pustule stripes.',
    prevention: 'Prefer resistant varieties (e.g., HD-2967) and verify early patches with KVK.',
  },
  {
    crop: 'Cotton',
    disease: 'Whitefly / Leaf Curl Complex & Boll Rot',
    states: ['Punjab', 'Haryana', 'Maharashtra', 'Gujarat', 'Andhra Pradesh', 'Telangana', 'Karnataka'],
    months: [7, 8, 9, 10],
    stages: ['Vegetative', 'Flowering', 'Fruiting'],
    idealTemp: [27, 38],
    minHumidity: 55,
    minRainfallMm: 0,
    monitoring: 'Check leaf undersides weekly and place yellow sticky traps along field edges.',
    prevention: 'Remove alternate weed hosts and avoid unnecessary broad-spectrum sprays.',
  },
  {
    crop: 'Mustard',
    disease: 'Powdery Mildew & Alternaria Blight',
    states: ['Punjab', 'Haryana', 'Rajasthan', 'Uttar Pradesh', 'Madhya Pradesh'],
    months: [1, 2, 3],
    stages: ['Flowering', 'Fruiting'],
    idealTemp: [15, 26],
    minHumidity: 65,
    minRainfallMm: 0,
    monitoring: 'Inspect older leaves and siliquae weekly for white powdery spots or dark concentric rings.',
    prevention: 'Ensure recommended plant spacing for airflow and avoid excess late irrigation.',
  },
  {
    crop: 'Tomato',
    disease: 'Early Blight (Alternaria solani)',
    states: ['Karnataka', 'Maharashtra', 'Tamil Nadu', 'Andhra Pradesh', 'Telangana', 'Gujarat'],
    months: [6, 7, 8, 9, 10, 11, 12],
    stages: ['Vegetative', 'Flowering', 'Fruiting'],
    idealTemp: [22, 31],
    minHumidity: 70,
    minRainfallMm: 2,
    monitoring: 'Inspect lower canopy leaves after dew or light rain for concentric target spots.',
    prevention: 'Stake plants off the soil, mulch base, and remove heavily spotted lower leaves.',
  },
  {
    crop: 'Cassava',
    disease: 'Cassava Mosaic Disease (Whitefly-borne)',
    states: ['Tamil Nadu', 'Kerala', 'Andhra Pradesh', 'Karnataka'],
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    stages: ['Seedling', 'Vegetative'],
    idealTemp: [24, 36],
    minHumidity: 50,
    minRainfallMm: 0,
    monitoring: 'Inspect young emerging leaves weekly during the first 90 days after planting.',
    prevention: 'Use virus-free stem cuttings and rogue severely infected young plants early.',
  },
  {
    crop: 'Apple',
    disease: 'Apple Scab & Cedar-Apple Rust',
    states: ['Himachal Pradesh', 'Jammu and Kashmir', 'Uttarakhand'],
    months: [3, 4, 5, 6, 7],
    stages: ['Vegetative', 'Flowering', 'Fruiting'],
    idealTemp: [12, 24],
    minHumidity: 72,
    minRainfallMm: 3,
    monitoring: 'Check young leaves and fruitlets after spring rain events.',
    prevention: 'Orchard floor sanitation and timely pruning for rapid leaf drying.',
  },
];

function normalizeText(v) {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function inferStageFromSowing(sowingDate) {
  if (!sowingDate) return null;
  const parsed = new Date(sowingDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const days = Math.floor((Date.now() - parsed.getTime()) / (24 * 60 * 60 * 1000));
  if (days < 0) return 'Seedling';
  if (days <= 25) return 'Seedling';
  if (days <= 60) return 'Vegetative';
  if (days <= 90) return 'Flowering';
  if (days <= 125) return 'Fruiting';
  return 'Maturity';
}

export function evaluateSeasonalDiseaseRisk({
  crop = 'Rice',
  state = 'Tamil Nadu',
  district = '',
  month = new Date().getMonth() + 1,
  sowingDate = '',
  growthStage = '',
  temperature = null,
  humidity = null,
  rainfall = null,
  weatherSource = 'user-or-live',
} = {}) {
  const normCrop = normalizeText(crop);
  const normState = normalizeText(state);
  const activeMonth = Math.max(1, Math.min(12, Number(month) || new Date().getMonth() + 1));
  const resolvedStage = growthStage || inferStageFromSowing(sowingDate) || 'Vegetative';

  let candidates = DISEASE_PROFILES.filter(p => normalizeText(p.crop) === normCrop);
  if (!candidates.length) {
    candidates = DISEASE_PROFILES.filter(p =>
      p.states.some(s => normalizeText(s).replace(/\s+/g, '') === normState.replace(/\s+/g, ''))
    );
  }
  if (!candidates.length) {
    candidates = DISEASE_PROFILES.slice(0, 2);
  }

  const evaluated = candidates.map(p => {
    let score = 0;
    const triggers = [];

    const stateMatch = p.states.some(s => normalizeText(s).replace(/\s+/g, '') === normState.replace(/\s+/g, ''));
    if (stateMatch) {
      score += 25;
      triggers.push(`Historically reported in ${state}`);
    }

    if (p.months.includes(activeMonth)) {
      score += 25;
      triggers.push(`Seasonal window matches month ${activeMonth}`);
    }

    if (p.stages.some(st => normalizeText(st) === normalizeText(resolvedStage))) {
      score += 20;
      triggers.push(`Crop is in susceptible ${resolvedStage} stage`);
    }

    if (typeof temperature === 'number') {
      if (temperature >= p.idealTemp[0] && temperature <= p.idealTemp[1]) {
        score += 15;
        triggers.push(`Temperature (${temperature}°C) is within favorable range (${p.idealTemp[0]}–${p.idealTemp[1]}°C)`);
      }
    }

    if (typeof humidity === 'number') {
      if (humidity >= p.minHumidity) {
        score += 15;
        triggers.push(`High humidity (${humidity}% >= ${p.minHumidity}%) favors infection`);
      }
    }

    if (typeof rainfall === 'number' && rainfall > p.minRainfallMm) {
      score += 10;
      triggers.push(`Recent/forecast rainfall (${rainfall} mm) increases leaf wetness`);
    }

    const environmentalRisk = score >= 75 ? 'High' : score >= 45 ? 'Medium' : 'Low';
    return {
      disease: p.disease,
      crop: p.crop,
      environmentalRisk,
      riskScore: Math.min(100, score),
      triggers,
      monitoringPeriod: p.monitoring,
      prevention: p.prevention,
    };
  }).sort((a, b) => b.riskScore - a.riskScore);

  const highest = evaluated[0]?.environmentalRisk || 'Low';
  const warnings = evaluated
    .filter(e => e.environmentalRisk !== 'Low')
    .map(e => `${e.environmentalRisk} environmental risk for ${e.disease}: ${e.triggers.join('; ')}.`);

  return {
    inputs: {
      crop,
      state,
      district,
      month: activeMonth,
      sowingDate: sowingDate || null,
      growthStage: resolvedStage,
      weather: {
        temperature,
        humidity,
        rainfall,
        source: weatherSource,
      },
    },
    overallEnvironmentalRisk: highest,
    historicallyAssociatedDiseases: evaluated,
    warnings,
    recommendedMonitoringPeriod: evaluated[0]?.monitoringPeriod || 'Inspect fields weekly in morning daylight.',
    advisoryDisclaimer:
      'Seasonal & weather-based risk estimate only — NOT proof of an active disease outbreak. Confirm symptoms via leaf inspection or KVK diagnosis before applying treatments.',
    freshness: buildFreshness({
      dataType: 'crop_calendar',
      source: `AgriMate Seasonal Intelligence (${weatherSource})`,
      location: [district, state].filter(Boolean).join(', '),
      ttlMinutes: 180,
    }),
  };
}
