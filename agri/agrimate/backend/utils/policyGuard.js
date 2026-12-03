const BANNED_SUBSTANCES = [
  'monocrotophos',
  'endosulfan',
  'ddt',
  'methyl parathion',
  'phorate',
  'carbofuran 3g banned',
  'aldicarb',
  'chlordane',
  'heptachlor',
];

const UNSAFE_CLAIMS = [
  /100%\s*(guaranteed|sure)\s*cure/i,
  /mix\s+bleach|kerosene|petrol|diesel\s+on\s+crops/i,
  /\b([2-9]\d|100)%\s*(solution|concentrate|spray)\b/i, // dangerously high chemical concentration (>20%)
];

/**
 * Policy validation layer to block hazardous or unverified agricultural advice.
 */
export function validateRecommendationPolicy({
  text = '',
  treatments = [],
  advisoryType = 'general_advisory',
  verificationStatus = 'Pending',
}) {
  const violations = [];
  const combined = [
    String(text || ''),
    ...(treatments || []).map(t => `${t?.name || ''} ${t?.dosage || ''} ${t?.method || ''}`),
  ].join(' ').toLowerCase();

  for (const banned of BANNED_SUBSTANCES) {
    if (combined.includes(banned)) {
      violations.push(`Blocked banned/restricted chemical reference: '${banned}'`);
    }
  }

  for (const pattern of UNSAFE_CLAIMS) {
    if (pattern.test(combined)) {
      violations.push('Blocked unsafe dosage concentration or unsubstantiated cure claim');
    }
  }

  if (advisoryType === 'uncertain' || verificationStatus === 'Uncertain') {
    const hasChemicalPrescribed = (treatments || []).some(t => t?.type === 'Chemical');
    if (hasChemicalPrescribed) {
      violations.push('Chemical prescription blocked while disease diagnosis is Uncertain');
    }
  }

  if (violations.length > 0) {
    return {
      allowed: false,
      policyBlocked: true,
      violations,
      safeFallbackText:
        'This recommendation was withheld by safety policy checks. Do not apply restricted chemicals or unverified dosages. Please verify symptoms with your nearest Krishi Vigyan Kendra (KVK) or State Agriculture Officer.',
      safeTreatments: [
        {
          name: 'Consult local KVK / Agronomist before chemical spray',
          dosage: 'Follow approved CIB&RC label only',
          method: 'In-person or expert verification required',
          type: 'Organic',
        },
      ],
    };
  }

  return {
    allowed: true,
    policyBlocked: false,
    violations: [],
  };
}
