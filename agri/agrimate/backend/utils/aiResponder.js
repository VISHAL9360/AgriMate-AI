import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFreshness } from './freshness.js';
import { recordProviderSuccess, recordProviderFailure } from './dataIngestion.js';
import { validateRecommendationPolicy } from './policyGuard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KB_PATH = path.join(__dirname, '..', 'data', 'agriKnowledgeBase.json');

let KNOWLEDGE_BASE = [];
try {
  KNOWLEDGE_BASE = JSON.parse(fs.readFileSync(KB_PATH, 'utf8'));
} catch {
  KNOWLEDGE_BASE = [];
}

const LOCATION_CROPS = {
  Punjab:        { Kharif: ['Rice', 'Cotton', 'Maize'], Rabi: ['Wheat', 'Mustard', 'Chickpea'] },
  Maharashtra:   { Kharif: ['Soybean', 'Cotton', 'Jowar'], Rabi: ['Wheat', 'Gram', 'Onion'] },
  Karnataka:     { Kharif: ['Rice', 'Maize', 'Groundnut'], Rabi: ['Wheat', 'Sunflower', 'Mustard'] },
  TamilNadu:     { Kharif: ['Rice', 'Groundnut', 'Cotton'], Rabi: ['Wheat', 'Sugarcane', 'Banana'] },
  AndhraPradesh: { Kharif: ['Rice', 'Cotton', 'Chilli'], Rabi: ['Groundnut', 'Sunflower', 'Maize'] },
};

const LANG_NAMES = {
  en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', kn: 'Kannada',
  ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi',
  or: 'Odia', as: 'Assamese', ur: 'Urdu',
};

const SAFETY_DISCLAIMER =
  'Guidance only — do not apply chemical pesticides or dosages without confirming the diagnosis and checking approved CIB&RC labels or consulting your nearest KVK/agronomist.';

const RESPONSES = {
  weather: {
    en: (f, loc) => `**Weather & Irrigation Check — ${loc}:**\n\nCheck the live Weather & Irrigation page for current local temperature, humidity, and rain probability before scheduling irrigation.`,
    hi: (f, loc) => `**मौसम जांच — ${loc}:**\n\nसिंचाई तय करने से पहले लाइव मौसम और सिंचाई पेज पर ताजा तापमान, नमी और बारिश की संभावना देखें।`,
    ta: (f, loc) => `**வானிலை சரிபார்ப்பு — ${loc}:**\n\nநீர்ப்பாசனம் செய்யும் முன் நேரடி வானிலை பக்கத்தில் மழை வாய்ப்பை சரிபார்க்கவும்.`,
    te: (f, loc) => `**వాతావరణ తనిఖీ — ${loc}:**\n\nనీటిపారుదలకు ముందు లైవ్ వాతావరణ పేజీలో వర్ష సూచనను తనిఖీ చేయండి.`,
    kn: (f, loc) => `**ಹವಾಮಾನ ಪರಿಶೀಲನೆ — ${loc}:**\n\nನೀರಾವರಿ ಮಾಡುವ ಮೊದಲು ಲೈವ್ ಹವಾಮಾನ ಪುಟದಲ್ಲಿ ಮಳೆ ಮುನ್ಸೂಚನೆ ನೋಡಿ.`,
    ml: (f, loc) => `**കാലാവസ്ഥ പരിശോധന — ${loc}:**\n\nജലസേചനത്തിന് മുൻപ് ലൈവ് കാലാവസ്ഥ പേജിൽ മഴ സാധ്യത പരിശോധിക്കുക.`,
  },
  market: {
    en: () => `**Mandi Price Guidance:**\n\n• Compare today's modal mandi prices against official MSP on the Market Intelligence tab or Agmarknet/e-NAM.\n• Dry and grade produce before transport for better realization.`,
    hi: () => `**मंडी भाव मार्गदर्शन:**\n\n• मार्केट इंटेलिजेंस टैब या Agmarknet/e-NAM पर आज के मंडी भाव और MSP की तुलना करें।`,
    ta: () => `**மண்டி விலை வழிகாட்டல்:**\n\n• Market Intelligence அல்லது Agmarknet-இல் இன்றைய மண்டி விலையை MSP உடன் ஒப்பிடுங்கள்.`,
    te: () => `**మండి ధరల మార్గదర్శకం:**\n\n• Market Intelligence లేదా Agmarknet లో నేటి ధరలను MSP తో పోల్చండి.`,
    kn: () => `**ಮಂಡಿ ಬೆಲೆ ಮಾರ್ಗದರ್ಶಿ:**\n\n• Market Intelligence ಅಥವಾ Agmarknet ನಲ್ಲಿ ಇಂದಿನ ಬೆಲೆಯನ್ನು MSP ಜೊತೆ ಹೋಲಿಸಿ.`,
    ml: () => `**വിപണി വില മാർഗ്ഗനിർദ്ദേശം:**\n\n• Market Intelligence അല്ലെങ്കിൽ Agmarknet-ൽ ഇന്നത്തെ വിലയും MSP-യും താരതമ്യം ചെയ്യുക.`,
  },
  irrigation: {
    en: (f) => `**Irrigation Guidance for ${f.crops?.join(' & ') || 'your crops'}:**\n\n• Check local 48-hour rain probability before flood irrigation.\n• Drip irrigation can reduce water loss and fertilizer leaching.`,
    hi: (f) => `**${f.crops?.join(' व ') || 'फसल'} सिंचाई सलाह:**\n\n• सिंचाई से पहले 48 घंटे की बारिश संभावना देखें।\n• ड्रिप सिंचाई से पानी बचता है।`,
    ta: (f) => `**${f.crops?.join(', ') || 'பயிர்'} நீர்ப்பாசன ஆலோசனை:**\n\n• அடுத்த 48 மணி நேர மழை வாய்ப்பை சரிபார்த்த பின் பாசனம் செய்யவும்.`,
    te: (f) => `**${f.crops?.join(', ') || 'పంట'} నీటిపారుదల సలహా:**\n\n• 48 గంటల వర్ష సూచన చూసి నీరు పెట్టండి.`,
    kn: (f) => `**${f.crops?.join(', ') || 'ಬೆಳೆ'} ನೀರಾವರಿ ಸಲಹೆ:**\n\n• 48 ಗಂಟೆಗಳ ಮಳೆ ಮುನ್ಸೂಚನೆ ನೋಡಿ ನೀರಾವರಿ ಮಾಡಿ.`,
    ml: (f) => `**${f.crops?.join(', ') || 'വിള'} ജലസേചന നിർദ്ദേശം:**\n\n• 48 മണിക്കൂർ മഴ സാധ്യത നോക്കി ജലസേചനം നടത്തുക.`,
  },
  crops: {
    en: (f, loc) => {
      const season = new Date().getMonth() < 6 ? 'Rabi' : 'Kharif';
      const stateKey = String(f.state || 'Punjab').replace(/\s+/g, '');
      const crops = LOCATION_CROPS[stateKey]?.[season] || ['Wheat', 'Mustard', 'Chickpea'];
      return `**Suggested ${season} Crops for ${loc}:**\n\n${crops.map((c, i) => `${i + 1}. **${c}**`).join('\n')}\n\nBase final seed selection on a verified Soil Health Card and local KVK sowing calendar.`;
    },
    hi: (f, loc) => `**${loc} के लिए संभावित फसलें:**\n\nमिट्टी जांच कार्ड और स्थानीय कृषि विज्ञान केंद्र की सलाह के अनुसार बीज चुनें।`,
    ta: (f, loc) => `**${loc} க்கான பயிர் பரிந்துரை:**\n\nமண் பரிசோதனை அட்டை மற்றும் KVK ஆலோசனை அடிப்படையில் விதை தேர்வு செய்யவும்.`,
    te: (f, loc) => `**${loc} పంట సూచనలు:**\n\nమట్టి పరీక్ష కార్డు మరియు KVK సలహా ప్రకారం విత్తనాలు ఎంచుకోండి.`,
    kn: (f, loc) => `**${loc} ಬೆಳೆ ಸಲಹೆ:**\n\nಮಣ್ಣಿನ ಆರೋಗ್ಯ ಕಾರ್ಡ್ ಮತ್ತು KVK ಸಲಹೆಯಂತೆ ಬೀಜ ಆಯ್ಕೆ ಮಾಡಿ.`,
    ml: (f, loc) => `**${loc} വിള നിർദ്ദേശങ്ങൾ:**\n\nമണ്ണ് പരിശോധന കാർഡും KVK നിർദ്ദേശവും അനുസരിച്ച് വിത്ത് തിരഞ്ഞെടുക്കുക.`,
  },
  disease: {
    en: () => `**Suspected Disease Triage:**\n\n• Symptoms like yellowing or spots can have nutrient, viral, bacterial, or fungal causes.\n• Upload a sharp daylight close-up in **Disease Detection** and verify with your nearest **Krishi Vigyan Kendra (KVK)** before buying pesticides.`,
    hi: () => `**रोग पहचान सलाह:**\n\n• पीलापन या धब्बे पोषण की कमी या संक्रमण से हो सकते हैं।\n• **Disease Detection** में साफ फोटो अपलोड करें और बिना पुष्टि के कीटनाशक न डालें।`,
    ta: () => `**நோய் கண்டறிதல் ஆலோசனை:**\n\n• இலை மஞ்சள் அல்லது புள்ளிகளுக்கு ஊட்டச்சத்து குறைபாடு அல்லது நோய் காரணமாக இருக்கலாம்.\n• **Disease Detection**-இல் தெளிவான படம் பதிவேற்றி KVK மூலம் உறுதிசெய்யவும்.`,
    te: () => `**వ్యాధి గుర్తింపు సలహా:**\n\n• ఆకు పసుపు లేదా మచ్చలకు పోషక లోపం లేదా వ్యాధి కారణం కావచ్చు.\n• స్పష్టమైన ఫోటోను అప్‌లోడ్ చేసి KVK ద్వారా నిర్ధారించండి.`,
    kn: () => `**ರೋಗ ಗುರುತಿಸುವಿಕೆ ಸಲಹೆ:**\n\n• ಎಲೆ ಹಳದಿಯಾಗುವುದು ಪೋಷಕಾಂಶದ ಕೊರತೆ ಅಥವಾ ರೋಗದಿಂದ ಆಗಿರಬಹುದು.\n• ಸ್ಪಷ್ಟ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ KVK ಯಲ್ಲಿ ದೃಢೀಕರಿಸಿ.`,
    ml: () => `**രോഗ നിർണ്ണയ നിർദ്ദേശം:**\n\n• ഇല മഞ്ഞളിപ്പിന് പോഷകക്കുറവോ രോഗമോ കാരണമാകാം.\n• വ്യക്തമായ ഫോട്ടോ അപ്‌ലോഡ് ചെയ്ത് KVK വഴി സ്ഥിരീകരിക്കുക.`,
  },
  schemes: {
    en: (f) => `**Government Schemes for ${f.state || 'Indian'} Farmers:**\n\n1. **PM-KISAN** — Income support (pmkisan.gov.in)\n2. **PMFBY** — Crop insurance (pmfby.gov.in)\n3. **Soil Health Card** — Free soil testing\n4. **KCC** — Subsidized crop credit\n\nApply only via official portals or your nearest Common Service Centre (CSC).`,
    hi: (f) => `**सरकारी योजनाएं (${f.state || 'भारत'}):**\n\n1. **PM-किसान** 2. **PMFBY फसल बीमा** 3. **मृदा स्वास्थ्य कार्ड** 4. **KCC ऋण**। केवल आधिकारिक पोर्टल या CSC से आवेदन करें।`,
    ta: (f) => `**அரசு திட்டங்கள்:**\n\n1. PM-கிசான் 2. PMFBY பயிர் காப்பீடு 3. மண் சுகாதார அட்டை 4. KCC கடன். அதிகாரப்பூர்வ இணையதளம் மூலம் விண்ணப்பிக்கவும்.`,
    te: (f) => `**ప్రభుత్వ పథకాలు:**\n\n1. PM-కిసాన్ 2. PMFBY బీమా 3. నేల ఆరోగ్య కార్డు 4. KCC రుణం.`,
    kn: (f) => `**ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು:**\n\n1. PM-ಕಿಸಾನ್ 2. PMFBY ಬೆಳೆ ವಿಮೆ 3. ಮಣ್ಣು ಆರೋಗ್ಯ ಕಾರ್ಡ್ 4. KCC ಸಾಲ.`,
    ml: (f) => `**സർക്കാർ പദ്ധതികൾ:**\n\n1. PM-കിസാൻ 2. PMFBY ഇൻഷുറൻസ് 3. മണ്ണ് ആരോഗ്യ കാർഡ് 4. KCC വായ്പ.`,
  },
  default: {
    en: (q, f, loc) => `Based on your farm in **${loc}** (${f.area} acres, ${f.crops?.join(' & ')}):\n\nI can help you with:\n• 🌱 Crop & soil guidance\n• 💧 Weather-aware irrigation\n• 🐛 Suspected disease triage\n• 📈 Mandi & MSP comparison\n• 🏛 Official government schemes\n\nWhat would you like to check today?`,
    hi: (q, f, loc) => `आपके ${loc} के खेत (${f.area} एकड़) के लिए:\n\nआप फसल, सिंचाई, रोग जांच, मंडी भाव या सरकारी योजनाओं के बारे में पूछ सकते हैं।`,
    ta: (q, f, loc) => `உங்கள் ${loc} பண்ணை (${f.area} ஏக்கர்) அடிப்படையில்:\n\nபயிர், நீர்ப்பாசனம், நோய், மண்டி விலை, அரசு திட்டங்கள் பற்றி கேளுங்கள்.`,
    te: (q, f, loc) => `మీ ${loc} వ్యవసాయం (${f.area} ఎకరాలు) ఆధారంగా:\n\nపంట, నీటిపారుదల, వ్యాధి, మార్కెట్, పథకాలు అడగండి.`,
    kn: (q, f, loc) => `ನಿಮ್ಮ ${loc} ಕೃಷಿ (${f.area} ಎಕರೆ) ಆಧರಿಸಿ:\n\nಬೆಳೆ, ನೀರಾವರಿ, ರೋಗ, ಮಾರುಕಟ್ಟೆ, ಯೋಜನೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ.`,
    ml: (q, f, loc) => `നിങ്ങളുടെ ${loc} ഫാം (${f.area} ഏക്കർ) അടിസ്ഥാനമാക്കി:\n\nവിള, ജലസേചനം, രോഗം, വിപണി, പദ്ധതികൾ ചോദിക്കുക.`,
  },
};

export const CHIPS = {
  weather:    ['Irrigation schedule', 'Pest forecast', 'Market prices'],
  market:     ['Best time to sell', 'Storage tips', 'Profit prediction'],
  irrigation: ['Soil moisture check', 'Drip vs flood', 'Water saving tips'],
  crops:      ['Fertilizer guide', 'Sowing calendar', 'Yield estimate'],
  disease:    ['Upload crop photo', 'Seasonal disease risk', 'Prevention tips'],
  schemes:    ['Apply for PM-Kisan', 'Crop insurance', 'KCC loan'],
  default:    ['Weather update', 'Market prices', 'Crop advice'],
};

export function detectTopic(msg) {
  const m = String(msg || '').toLowerCase();
  if (m.match(/weather|rain|temp|cloud|forecast|mausam|வானிலை|వాతావరణ|ಹವಾಮಾನ|കാലാവസ്ഥ/)) return 'weather';
  if (m.match(/market|price|mandi|sell|mandhi|விலை|ధర|ಬೆಲೆ|വില/)) return 'market';
  if (m.match(/water|irrigat|sincha|நீர்|నీరు|ನೀರು|ജലം|moisture/)) return 'irrigation';
  if (m.match(/crop|seed|sow|plant|soil|npk|பயிர்|పంట|ಬೆಳೆ|വിള|fasal|beej/)) return 'crops';
  if (m.match(/disease|pest|rust|blight|fungus|yellow|spot|pesticide|rog|நோய்|వ్యాధి|ರೋಗ|രോഗ/)) return 'disease';
  if (m.match(/scheme|yojana|subsidy|government|govt|சர்க்கார்|ప్రభుత్వ|ಸರ್ಕಾರ|സർക്കാർ/)) return 'schemes';
  return 'default';
}

export function retrieveKnowledge(query, user = {}, topic = detectTopic(query)) {
  const text = String(query || '').toLowerCase();
  const userCrops = (user?.farm?.crops || []).map(c => String(c).toLowerCase());
  const tokens = text.split(/[^a-z0-9]+/).filter(t => t.length >= 3);

  const scored = KNOWLEDGE_BASE.map(doc => {
    let score = 0;
    if (doc.topic === topic) score += 3;
    for (const kw of doc.keywords || []) {
      if (text.includes(kw.toLowerCase())) score += 4;
      for (const tok of tokens) {
        if (kw.toLowerCase().includes(tok)) score += 1;
      }
    }
    for (const crop of doc.crops || []) {
      if (text.includes(crop.toLowerCase())) score += 5;
      if (userCrops.includes(crop.toLowerCase())) score += 1;
    }
    return { doc, score };
  })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(item => item.doc);

  return scored;
}

function determineAdvisoryType({ query, retrieved, topic }) {
  const m = String(query || '').toLowerCase();
  if (m.match(/urgent|emergency|dying|widespread|outbreak|destroyed/)) {
    return 'emergency_consultation';
  }
  if (retrieved.some(d => d.advisoryType === 'suspected_guidance') || topic === 'disease') {
    return 'suspected_guidance';
  }
  return 'general_advisory';
}

async function callGroq({ prompt }) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
  const t0 = Date.now();
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 512,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      recordProviderFailure('Groq', 'llm', `HTTP ${resp.status}`);
      return null;
    }
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (text) recordProviderSuccess('Groq', 'llm', Date.now() - t0);
    return text || null;
  } catch (err) {
    recordProviderFailure('Groq', 'llm', err?.message || 'Unreachable');
    return null;
  }
}

async function callGemini({ message, farm, loc, activeLang, retrieved, advisoryType }) {
  const langName = LANG_NAMES[activeLang] || 'English';

  const contextBlock = retrieved.length
    ? retrieved.map((d, i) => `[Ref ${i + 1} | ${d.source}] ${d.title}: ${d.guidance} Actions: ${(d.safeActions || []).join(' ')}`).join('\n')
    : 'No exact disease record retrieved; give conservative general guidance only.';

  const prompt = [
    `You are AgriMate AI, a safety-conscious agricultural advisor for Indian farmers.`,
    `Farmer profile: Location=${loc}, Area=${farm.area || 12} acres, Soil=${farm.soilType || 'Loamy'}, Crops=${(farm.crops || []).join(', ') || 'Wheat'}.`,
    `Advisory classification: ${advisoryType}.`,
    `STRICT SAFETY RULES:`,
    `1. Ground recommendations in the Verified References below.`,
    `2. NEVER invent pesticide names, chemical dosages, or spray intervals not explicitly present in Verified References.`,
    `3. Clearly distinguish suspected problems from confirmed lab/image diagnoses and recommend KVK / agronomist verification before chemical use.`,
    `4. Respond strictly in ${langName}.`,
    ``,
    `Verified References:`,
    contextBlock,
    ``,
    `Farmer question: ${message}`,
  ].join('\n');

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const t0 = Date.now();
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 512 },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('\n').trim();
        if (text) {
          recordProviderSuccess('Gemini', 'llm', Date.now() - t0);
          return { text, provider: 'gemini-rag' };
        }
      } else {
        recordProviderFailure('Gemini', 'llm', `HTTP ${resp.status}`);
      }
    } catch (err) {
      recordProviderFailure('Gemini', 'llm', err?.message || 'Unreachable');
    }
  }

  const groqText = await callGroq({ prompt });
  if (groqText) {
    return { text: groqText, provider: 'groq-rag' };
  }

  return null;
}

export async function generateAgriReply({ message, user, lang }) {
  const cleanMsg = String(message || '').trim();
  const farm = user?.farm || { state: 'Punjab', area: 12, crops: ['Wheat', 'Cotton'], soilType: 'Loamy' };
  const location = user?.location || { state: 'Punjab', district: 'Ludhiana', village: '' };
  const loc = [location.village, location.district, location.state].filter(Boolean).join(', ') || 'Punjab';
  const activeLang = lang || user?.preferredLang || 'en';
  const topic = detectTopic(cleanMsg);
  const retrieved = retrieveKnowledge(cleanMsg, user, topic);
  const advisoryType = determineAdvisoryType({ query: cleanMsg, retrieved, topic });
  const sources = retrieved.map(d => ({ title: d.title, source: d.source }));

  const llmReply = await callGemini({ message: cleanMsg, farm, loc, activeLang, retrieved, advisoryType });
  if (llmReply?.text) {
    const policy = validateRecommendationPolicy({ text: llmReply.text, advisoryType });
    return {
      text: policy.allowed ? llmReply.text : policy.safeFallbackText,
      chips: CHIPS[topic] || CHIPS.default,
      topic,
      lang: activeLang,
      location: loc,
      source: llmReply.provider,
      advisoryType,
      policyBlocked: policy.policyBlocked,
      policyViolations: policy.violations,
      sources,
      disclaimer: SAFETY_DISCLAIMER,
      freshness: buildFreshness({ dataType: 'disease_advisory', source: `${llmReply.provider} + Grounded KB`, location: loc }),
    };
  }

  // Build grounded response from retrieved KB + multilingual template fallback
  const tpl = RESPONSES[topic]?.[activeLang] || RESPONSES[topic]?.en || RESPONSES.default.en;
  let text;
  try {
    text = topic === 'default'
      ? tpl(cleanMsg, farm, loc)
      : (topic === 'weather' || topic === 'crops' || topic === 'schemes')
        ? tpl(farm, loc)
        : tpl(farm);
  } catch {
    text = RESPONSES.default.en(cleanMsg, farm, loc);
  }

  if (activeLang === 'en' && retrieved.length > 0 && topic !== 'default') {
    const topRef = retrieved[0];
    text = `**${topRef.title}**\n\n${topRef.guidance}\n\n${(topRef.safeActions || []).map(a => `• ${a}`).join('\n')}\n\n_Reference: ${topRef.source}_`;
  }

  const policy = validateRecommendationPolicy({ text, advisoryType });

  return {
    text: policy.allowed ? text : policy.safeFallbackText,
    chips: CHIPS[topic] || CHIPS.default,
    topic,
    lang: activeLang,
    location: loc,
    source: retrieved.length ? 'rag-knowledge-base' : 'template',
    advisoryType,
    policyBlocked: policy.policyBlocked,
    policyViolations: policy.violations,
    sources,
    disclaimer: SAFETY_DISCLAIMER,
    freshness: buildFreshness({ dataType: 'disease_advisory', source: 'AgriMate Verified Reference KB', location: loc }),
  };
}
