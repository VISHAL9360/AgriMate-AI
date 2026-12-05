import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bot, Droplets, CalendarCheck, Bug, FlaskConical, Cloud,
  TrendingUp, Sprout, BarChart3, Sun, Wind, CloudRain,
  ChevronRight, Zap, CloudUpload, ArrowRight, Send, Clock,
  MessageSquare, ShieldCheck, AlertTriangle, TrendingDown, Sparkles,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LangContext';
import { weatherApi, farmApi, marketApi, analysisApi, aiApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import WeatherDiorama3D from '../components/ui3d/WeatherDiorama3D';
import DiseaseScanner3D from '../components/ui3d/DiseaseScanner3D';
import AgriBot3D from '../components/ui3d/AgriBot3D';
import CropIllustration3D from '../components/ui3d/CropIllustration3D';

const defaultProfitData = [
  { month: 'Jan', profit: 10 },
  { month: 'Feb', profit: 22 },
  { month: 'Mar', profit: 28 },
  { month: 'Apr', profit: 32 },
  { month: 'May', profit: 38 },
  { month: 'Jun', profit: 35 },
  { month: 'Jul', profit: 40 },
  { month: 'Aug', profit: 43 },
  { month: 'Sep', profit: 48 },
];

const defaultSoilData = [
  { name: 'N', val: 65 },
  { name: 'P', val: 42 },
  { name: 'K', val: 78 },
  { name: 'pH', val: 68 },
];

function renderFormattedInline(text) {
  const tokens = String(text || '').split(/(\*\*[^*\n]+\*\*|(?:^|\s)_[^_\n]+_(?=$|[\s.,!?:;)]))/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} style={{ color: '#153B24', fontWeight: 800 }}>
          {tok.slice(2, -2)}
        </strong>
      );
    }
    const italicMatch = tok.match(/^(\s?)_([^_\n]+)_$/);
    if (italicMatch) {
      return (
        <span key={i}>
          {italicMatch[1]}
          <em>{italicMatch[2]}</em>
        </span>
      );
    }
    return tok;
  });
}

function renderFormattedReply(reply) {
  const lines = String(reply || '').split('\n');
  return lines.map((line, idx) => {
    const cleaned = line.replace(/^[*-]\s+/, '• ');
    return (
      <div key={idx} style={{ marginTop: idx > 0 && cleaned ? 3 : 0 }}>
        {renderFormattedInline(cleaned)}
      </div>
    );
  });
}

const defaultForecast7 = [
  { day: 'Mon', icon: 'sun', hi: 34, lo: 24, rain: '0%' },
  { day: 'Tue', icon: 'cloud', hi: 32, lo: 25, rain: '20%' },
  { day: 'Wed', icon: 'rain', hi: 29, lo: 23, rain: '80%' },
  { day: 'Thu', icon: 'rain', hi: 28, lo: 22, rain: '90%' },
  { day: 'Fri', icon: 'cloud', hi: 31, lo: 23, rain: '30%' },
  { day: 'Sat', icon: 'sun', hi: 33, lo: 24, rain: '5%' },
  { day: 'Sun', icon: 'sun', hi: 35, lo: 25, rain: '0%' },
];

const fallbackMarketCards = [
  { cropName: 'Wheat', price: 2350, unit: '₹/Q', changePct: 2.5 },
  { cropName: 'Maize', price: 2200, unit: '₹/Q', changePct: 1.8 },
  { cropName: 'Rice', price: 2300, unit: '₹/Q', changePct: 2.1 },
];

const WEATHER_ICONS = { sun: Sun, cloud: Cloud, rain: CloudRain, storm: CloudRain };

function BotanicalTooltip({ active, payload, label, prefix = '₹', suffix = 'K' }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: 'rgba(23, 62, 39, 0.96)',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: 10,
        padding: '6px 12px',
        boxShadow: '0 10px 20px rgba(0,0,0,0.2)',
      }}
    >
      <div style={{ color: 'rgba(232,244,230,0.75)', fontSize: 10 }}>{label}</div>
      <div style={{ color: '#CBEF78', fontWeight: 800, fontSize: 13 }}>
        {prefix}
        {payload[0].value}
        {suffix}
      </div>
    </div>
  );
}

function SoilGaugeMini({ pct, color, label }) {
  const size = 62;
  const r = 24;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(23,62,39,0.09)" strokeWidth={5.5} />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={5.5}
            strokeLinecap="round"
            strokeDasharray={circ}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ - dash }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            fontWeight: 800,
            color: '#153B24',
          }}
        >
          {pct}%
        </div>
      </div>
      <span style={{ fontSize: 10, fontWeight: 700, color: '#5A755E' }}>{label}</span>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang } = useLang();

  const [show7Day, setShow7Day] = useState(false);
  const [weatherData, setWeatherData] = useState(null);
  const [dashData, setDashData] = useState(null);
  const [marketPrices, setMarketPrices] = useState(fallbackMarketCards);
  const [marketLive, setMarketLive] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [insightTab, setInsightTab] = useState('profit'); // 'profit' | 'soil'

  // Quick Disease Scan widget state
  const [scanImage, setScanImage] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef(null);

  // Quick AI widget state
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState('');

  useEffect(() => {
    let active = true;
    weatherApi
      .forecast()
      .then((res) => {
        if (active) setWeatherData(res);
      })
      .catch(() => {});

    farmApi
      .dashboard()
      .then((res) => {
        if (active) setDashData(res);
      })
      .catch(() => {});

    marketApi
      .prices()
      .then((res) => {
        if (active && Array.isArray(res?.prices) && res.prices.length) {
          setMarketPrices(res.prices.slice(0, 3));
          setMarketLive(true);
        }
      })
      .catch(() => {});

    analysisApi
      .history()
      .then((res) => {
        if (active && Array.isArray(res?.history)) {
          setHistoryList(res.history.slice(0, 3));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const profitData = dashData?.profitData || defaultProfitData;
  const soilData = dashData?.soilData || defaultSoilData;
  const weatherUnavailable = Boolean(weatherData?.unavailable);
  const forecast7 = weatherUnavailable ? [] : weatherData?.forecast7 || dashData?.forecast7 || defaultForecast7;
  const currentWeather = weatherUnavailable
    ? null
    : weatherData?.current || {
        temp: dashData?.weather?.temp ?? 28,
        humidity: dashData?.weather?.humidity ?? 68,
        windspeed: 12,
        soilMoisture: dashData?.weather?.soilMoisture ?? 68,
        label: dashData?.weather?.condition || 'Partly Cloudy',
        icon: 'sun',
      };

  const todayRain = forecast7[0]?.rain || '--';
  const farmArea = user?.farm?.area || 12;
  const farmCrops = (user?.farm?.crops || ['Wheat', 'Cotton']).join(' & ');
  const locationText =
    [
      user?.village || user?.location?.village,
      user?.district || user?.location?.district || weatherData?.location?.city,
      user?.state || user?.location?.state || weatherData?.location?.state,
    ]
      .filter(Boolean)
      .join(', ') || 'India';

  const weatherLocationLabel =
    [weatherData?.location?.city || user?.district, weatherData?.location?.state || user?.state]
      .filter(Boolean)
      .join(', ') || locationText;

  /* Quick Inline Leaf Scan Handler */
  const handleQuickLeafFile = (file) => {
    if (!file) return;
    setScanError('');
    setScanResult(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      setScanImage(dataUrl);
      setScanLoading(true);
      try {
        const res = await analysisApi.disease(file);
        setScanResult(res);
        analysisApi
          .history()
          .then((hRes) => {
            if (Array.isArray(hRes?.history)) setHistoryList(hRes.history.slice(0, 3));
          })
          .catch(() => {});
      } catch (err) {
        setScanError(err?.message || 'Could not complete scan. Open full Disease Lab for detailed guidance.');
      } finally {
        setScanLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  /* Quick Inline AI Question Handler */
  const askQuickAI = async (questionText) => {
    const q = (questionText || aiInput).trim();
    if (!q) return;
    setAiInput('');
    setAiLoading(true);
    try {
      const res = await aiApi.chat(q, lang);
      setAiReply(res?.text || 'Response received. Open AI Copilot for full conversation.');
    } catch {
      setAiReply('Unable to reach AI Copilot right now. Open AI Copilot to retry.');
    } finally {
      setAiLoading(false);
    }
  };

  const quickActions = [
    { icon: Bug, label: 'Scan Disease', path: '/app/disease' },
    { icon: TrendingUp, label: 'Check Prices', path: '/app/market' },
    { icon: FlaskConical, label: 'Soil Health', path: '/app/soil' },
    { icon: Cloud, label: 'Weather Update', path: '/app/weather' },
    { icon: Sprout, label: 'Seed Advisory', path: '/app/seeds' },
    { icon: BarChart3, label: 'Profit Calc', path: '/app/profit' },
  ];

  const recentFeed =
    historyList.length > 0
      ? historyList.map((h, idx) => ({
          id: idx,
          icon: h.type === 'soil' ? FlaskConical : Bug,
          bg: h.type === 'soil' ? 'rgba(44, 125, 160, 0.12)' : 'rgba(46, 139, 78, 0.12)',
          color: h.type === 'soil' ? '#2C7DA0' : '#2E8B4E',
          title: h.type === 'soil' ? 'Soil analysis completed' : h.result?.disease || 'Disease scan completed',
          time: h.createdAt ? new Date(h.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recent',
          path: h.type === 'soil' ? '/app/soil' : '/app/disease',
        }))
      : [
          {
            id: 'a1',
            icon: ShieldCheck,
            bg: 'rgba(46, 139, 78, 0.12)',
            color: '#2E8B4E',
            title: dashData?.alerts?.[0]?.message || 'Disease scan ready — monitor crop leaves',
            time: 'Active alert',
            path: '/app/disease',
          },
          {
            id: 'a2',
            icon: Droplets,
            bg: 'rgba(44, 125, 160, 0.12)',
            color: '#2C7DA0',
            title: `Soil moisture ${currentWeather?.soilMoisture ?? 68}% · ${
              weatherData?.rainAlerts?.length ? 'Rain alert active' : 'Optimal hydration'
            }`,
            time: 'Live telemetry',
            path: '/app/weather',
          },
          {
            id: 'a3',
            icon: CalendarCheck,
            bg: 'rgba(201, 154, 59, 0.14)',
            color: '#916913',
            title: dashData?.alerts?.[2]?.message || 'Next task: Fertilizer & irrigation check',
            time: t('tomorrow_6am'),
            path: '/app/calendar',
          },
        ];

  const latestProfit = profitData[profitData.length - 1]?.profit ?? 48;
  const scanBadgeTitle = scanLoading
    ? 'Scanning Leaf...'
    : scanResult
      ? scanResult.disease
      : scanError
        ? 'Scan Attention'
        : '3D Specimen Ready';
  const scanBadgeSub = scanLoading
    ? 'Running AI vision'
    : scanResult
      ? `${scanResult.confidence}% Confidence`
      : scanError
        ? 'Open full scanner'
        : 'Drop image to diagnose';
  const scanTone = scanResult
    ? scanResult.isHealthy || String(scanResult.disease || '').toLowerCase().includes('healthy')
      ? 'healthy'
      : 'alert'
    : scanError
      ? 'alert'
      : 'healthy';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ── WELCOME HEADER ── */}
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: 12,
          paddingTop: 6,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="badge-green">
              <span className="live-dot" /> {t('system_online')}
            </span>
            <span className="badge-sage">
              {locationText} · {farmArea} Acres · {farmCrops}
            </span>
          </div>
          <h1
            style={{
              fontSize: 'clamp(26px, 3.4vw, 34px)',
              fontWeight: 800,
              color: '#153B24',
              letterSpacing: '-0.025em',
              lineHeight: 1.15,
            }}
          >
            {t('good_morning')}, {user?.name || t('farmer')}! 🌿
          </h1>
          <p style={{ color: '#49684B', fontSize: 14, marginTop: 4, fontWeight: 500 }}>
            Let&apos;s make your farm healthier and more productive today.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/app/disease')}
            className="btn-secondary"
            style={{ padding: '10px 16px', fontSize: 13 }}
          >
            <Bug size={15} color="#2E6F40" /> {t('detect_disease')}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/app/copilot')}
            className="btn-primary"
            style={{ padding: '10px 18px', fontSize: 13 }}
          >
            <Bot size={15} /> {t('copilot')}
          </motion.button>
        </div>
      </motion.div>

      {/* ── ROW 1: WEATHER TODAY + CROP MARKET PRICES ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Weather Today */}
        <motion.div
          className="xl:col-span-6"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.04 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(201, 154, 59, 0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sun size={18} color="#C98A1A" />
                </span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Weather Today</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#5A755E' }}>{weatherLocationLabel}</div>
                </div>
              </div>
              <button
                onClick={() => setShow7Day((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'rgba(46, 111, 64, 0.08)',
                  border: '1px solid rgba(46, 111, 64, 0.16)',
                  borderRadius: 999,
                  padding: '5px 11px',
                  color: '#1F5132',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {t('day_forecast_7')}{' '}
                <ChevronRight
                  size={13}
                  style={{ transform: show7Day ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}
                />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 'clamp(38px, 4.5vw, 48px)', fontWeight: 800, color: '#153B24', lineHeight: 1 }}>
                  {currentWeather?.temp !== null && currentWeather?.temp !== undefined ? `${currentWeather.temp}°C` : '--'}
                </div>
                <div style={{ color: '#49684B', fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                  {weatherUnavailable ? 'Live weather unavailable' : currentWeather?.label || t('partly_cloudy')}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" style={{ flex: '1 1 210px' }}>
                {[
                  {
                    icon: Droplets,
                    label: t('humidity'),
                    val: currentWeather?.humidity !== null && currentWeather?.humidity !== undefined ? `${currentWeather.humidity}%` : '--',
                    color: '#2C7DA0',
                  },
                  {
                    icon: Wind,
                    label: 'Wind Speed',
                    val:
                      currentWeather?.windspeed !== null && currentWeather?.windspeed !== undefined
                        ? `${currentWeather.windspeed} km/h`
                        : '--',
                    color: '#3B7A57',
                  },
                  {
                    icon: CloudRain,
                    label: 'Soil Moisture',
                    val:
                      currentWeather?.soilMoisture !== null && currentWeather?.soilMoisture !== undefined
                        ? `${currentWeather.soilMoisture}%`
                        : todayRain,
                    color: '#C98A1A',
                  },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="sub-tile"
                    style={{ padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 3 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <m.icon size={13} color={m.color} />
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#6C8471' }}>{m.label}</span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#153B24' }}>{m.val}</div>
                  </div>
                ))}
              </div>

              <WeatherDiorama3D icon={currentWeather?.icon || 'sun'} size={102} />
            </div>

            {weatherData?.rainAlerts?.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: 'rgba(44, 125, 160, 0.1)',
                  border: '1px solid rgba(44, 125, 160, 0.24)',
                  color: '#1D5B75',
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertTriangle size={14} /> Rain alert: {weatherData.rainAlerts[0].message}
              </div>
            )}

            <AnimatePresence>
              {show7Day && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  style={{ overflow: 'hidden', marginTop: 12 }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(46px, 1fr))', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
                    {forecast7.map(({ day, icon, hi, lo }) => {
                      const DayIcon = typeof icon === 'string' ? WEATHER_ICONS[icon] || Cloud : icon;
                      return (
                        <div
                          key={day}
                          className="sub-tile"
                          style={{
                            padding: '8px 4px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 3,
                          }}
                        >
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#5A755E' }}>{day}</span>
                          <DayIcon size={15} color="#2E6F40" />
                          <span style={{ fontSize: 12, fontWeight: 800, color: '#153B24' }}>{hi}°</span>
                          <span style={{ fontSize: 10, color: '#6C8471' }}>{lo}°</span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </BotanicalCard3D>
        </motion.div>

        {/* Crop Market Prices */}
        <motion.div
          className="xl:col-span-6"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(46, 111, 64, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <TrendingUp size={17} color="#1F5132" />
                </span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Crop Market Prices</div>
                  <div style={{ fontSize: 11, color: '#5A755E', fontWeight: 600 }}>
                    {marketLive ? 'Live Mandi Feed' : 'Reference Mandi Rates'}
                  </div>
                </div>
              </div>
              <button
                onClick={() => navigate('/app/market')}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#1F5132',
                  fontSize: 12,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                View All <ArrowRight size={13} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {marketPrices.map((item) => {
                const up = Number(item.changePct) >= 0;
                return (
                  <div
                    key={item.cropName}
                    onClick={() => navigate('/app/market')}
                    className="sub-tile"
                    style={{
                      padding: '13px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      cursor: 'pointer',
                    }}
                  >
                    <CropIllustration3D crop={item.cropName} size={48} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#49684B' }}>{item.cropName}</div>
                      <div style={{ fontSize: 17, fontWeight: 800, color: '#153B24', lineHeight: 1.2 }}>
                        ₹{Number(item.price).toLocaleString('en-IN')}
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#6C8471' }}>/Q</span>
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: up ? '#2E8B4E' : '#D64545',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 3,
                          marginTop: 2,
                        }}
                      >
                        {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                        {up ? `+${item.changePct}` : item.changePct}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </BotanicalCard3D>
        </motion.div>
      </div>

      {/* ── ROW 2: PLANT DISEASE DETECTION 3D HERO + ASK AGRIMATE AI ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Plant Disease Detection Hero Card */}
        <motion.div
          className="xl:col-span-7"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(46, 111, 64, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sprout size={18} color="#1F5132" />
                </span>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#153B24' }}>Plant Disease Detection</div>
                  <div style={{ fontSize: 12, color: '#5A755E' }}>Scan your plant for instant diagnosis</div>
                </div>
              </div>
              <button
                onClick={() => navigate('/app/disease')}
                style={{
                  background: 'rgba(46,111,64,0.08)',
                  border: '1px solid rgba(46,111,64,0.18)',
                  borderRadius: 999,
                  padding: '6px 12px',
                  color: '#1F5132',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                Full Lab <ArrowRight size={13} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              {/* Dropzone */}
              <div
                className="md:col-span-5"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleQuickLeafFile(e.dataTransfer.files[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${dragging ? '#2E6F40' : 'rgba(46, 111, 64, 0.24)'}`,
                  background: dragging ? 'rgba(46, 111, 64, 0.08)' : 'rgba(244, 248, 242, 0.8)',
                  borderRadius: 18,
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  minHeight: 220,
                  transition: 'all 0.2s',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleQuickLeafFile(e.target.files[0])}
                />
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: 'rgba(46,111,64,0.11)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CloudUpload size={24} color="#1F5132" />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#153B24', lineHeight: 1.35 }}>
                    Drag &amp; drop leaf image here
                  </div>
                  <div style={{ fontSize: 12, color: '#6C8471', marginTop: 2 }}>or click to upload</div>
                </div>
                <span className="btn-primary" style={{ padding: '9px 18px', fontSize: 13, borderRadius: 999 }}>
                  Upload Image <ArrowRight size={14} />
                </span>
                {scanError && (
                  <div style={{ fontSize: 11, color: '#B42D2D', fontWeight: 600 }}>{scanError}</div>
                )}
              </div>

              {/* 3D Pedestal Scanner Stage */}
              <div className="md:col-span-7">
                <DiseaseScanner3D
                  imageSrc={scanImage}
                  scanning={scanLoading}
                  badgeTitle={scanBadgeTitle}
                  badgeSub={scanBadgeSub}
                  badgeTone={scanTone}
                  height={224}
                />
              </div>
            </div>
          </BotanicalCard3D>
        </motion.div>

        {/* Ask AgriMate AI Card */}
        <motion.div
          className="xl:col-span-5"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(46, 111, 64, 0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <MessageSquare size={17} color="#1F5132" />
                </span>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#153B24' }}>Ask AgriMate AI</div>
                  <div style={{ fontSize: 12, color: '#5A755E' }}>Get expert farming advice</div>
                </div>
              </div>
              <button
                onClick={() => navigate('/app/copilot')}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#1F5132',
                  fontSize: 12,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                Copilot <ArrowRight size={13} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    askQuickAI();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: 'rgba(255, 255, 255, 0.92)',
                    border: '1px solid rgba(23, 62, 39, 0.12)',
                    borderRadius: 999,
                    padding: '5px 5px 5px 15px',
                    boxShadow: '0 6px 16px -6px rgba(21, 59, 36, 0.1)',
                    marginBottom: 14,
                  }}
                >
                  <input
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    placeholder={t('ask_anything')}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      color: '#162C1E',
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={aiLoading}
                    aria-label="Send question"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'linear-gradient(135deg, #173E27, #2E6F40)',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Send size={14} />
                  </button>
                </form>

                <div style={{ fontSize: 12, fontWeight: 700, color: '#49684B', marginBottom: 8 }}>
                  Popular Questions:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  {['Control leaf blight?', 'Best fertilizer?', 'Soil health tips?'].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => askQuickAI(q)}
                      style={{
                        background: 'rgba(255, 255, 255, 0.85)',
                        border: '1px solid rgba(23, 62, 39, 0.12)',
                        borderRadius: 999,
                        padding: '6px 12px',
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#2C4A34',
                        cursor: 'pointer',
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hidden sm:block">
                <AgriBot3D size={124} state={aiLoading ? 'thinking' : 'idle'} />
              </div>
            </div>

            {(aiLoading || aiReply) && (
              <div
                style={{
                  marginTop: 12,
                  background: 'rgba(235, 245, 232, 0.85)',
                  border: '1px solid rgba(46, 111, 64, 0.18)',
                  borderRadius: 14,
                  padding: '10px 13px',
                  fontSize: 12,
                  color: '#162C1E',
                  lineHeight: 1.55,
                }}
              >
                {aiLoading ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#2E6F40', fontWeight: 700 }}>
                    <Sparkles size={13} /> AgriMate AI is thinking...
                  </span>
                ) : (
                  <div>
                    <div style={{ maxHeight: 84, overflowY: 'auto' }}>{renderFormattedReply(aiReply)}</div>
                    <button
                      onClick={() => navigate('/app/copilot')}
                      style={{
                        marginTop: 6,
                        background: 'none',
                        border: 'none',
                        color: '#1F5132',
                        fontWeight: 800,
                        fontSize: 11,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Continue in AI Copilot →
                    </button>
                  </div>
                )}
              </div>
            )}
          </BotanicalCard3D>
        </motion.div>
      </div>

      {/* ── ROW 3: FARM INSIGHTS / SOIL MATRIX + RECENT ACTIVITY + QUICK ACTIONS ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Farm Insights & Soil Matrix */}
        <motion.div
          className="lg:col-span-5"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BarChart3 size={18} color="#1F5132" />
                <span style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>
                  {insightTab === 'profit' ? 'Farm Insights' : t('soil_health_matrix')}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  background: 'rgba(23,62,39,0.06)',
                  borderRadius: 999,
                  padding: 3,
                }}
              >
                {[
                  { id: 'profit', label: 'Profit Trend' },
                  { id: 'soil', label: 'Soil NPK' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setInsightTab(tab.id)}
                    style={{
                      border: 'none',
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: insightTab === tab.id ? '#1F5132' : 'transparent',
                      color: insightTab === tab.id ? '#FFFFFF' : '#5A755E',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {insightTab === 'profit' ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-7" style={{ height: 158 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={profitData}>
                      <defs>
                        <linearGradient id="botanicalProfitGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3E925B" stopOpacity={0.34} />
                          <stop offset="95%" stopColor="#3E925B" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="month" stroke="transparent" tick={{ fill: '#6C8471', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis stroke="transparent" tick={{ fill: '#6C8471', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}K`} width={32} />
                      <Tooltip content={<BotanicalTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="profit"
                        stroke="#2E6F40"
                        strokeWidth={2.5}
                        fill="url(#botanicalProfitGrad)"
                        dot={{ r: 3, fill: '#FFFFFF', stroke: '#2E6F40', strokeWidth: 2 }}
                        activeDot={{ r: 5, fill: '#173E27', stroke: '#FFFFFF', strokeWidth: 2 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="sm:col-span-5" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    { icon: Sprout, label: 'Monthly Profit', value: `₹${latestProfit}K`, color: '#2E8B4E' },
                    { icon: ShieldCheck, label: 'Disease Risk', value: 'Low', color: '#3B7A57' },
                    { icon: TrendingUp, label: 'Growth Trend', value: '+12%', color: '#1F5132' },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="sub-tile"
                      style={{ padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 9 }}
                    >
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          background: 'rgba(46,111,64,0.1)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <kpi.icon size={14} color={kpi.color} />
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: '#6C8471', fontWeight: 700 }}>{kpi.label}</div>
                        <div style={{ fontSize: 14, color: kpi.color, fontWeight: 800 }}>{kpi.value}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 8 }}>
                  <SoilGaugeMini pct={soilData[0]?.val ?? 65} color="#2E8B4E" label="Nitrogen" />
                  <SoilGaugeMini pct={soilData[1]?.val ?? 42} color="#D98C1F" label="Phosphorus" />
                  <SoilGaugeMini pct={soilData[2]?.val ?? 78} color="#2C7DA0" label="Potassium" />
                  <SoilGaugeMini pct={soilData[3]?.val ?? 68} color="#5B7B4A" label="pH" />
                </div>
                <div style={{ height: 74 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={soilData} barSize={26}>
                      <XAxis dataKey="name" stroke="transparent" tick={{ fill: '#5A755E', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip content={<BotanicalTooltip prefix="" suffix="%" />} />
                      <Bar dataKey="val" radius={[6, 6, 0, 0]}>
                        {soilData.map((_, i) => (
                          <Cell key={i} fill={['#2E8B4E', '#D98C1F', '#2C7DA0', '#5B7B4A'][i]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </BotanicalCard3D>
        </motion.div>

        {/* Recent Activity */}
        <motion.div
          className="lg:col-span-3"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.24 }}
        >
          <BotanicalCard3D style={{ height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={17} color="#1F5132" />
                <span style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>{t('recent_activity')}</span>
              </div>
              <button
                onClick={() => navigate('/app/notifications')}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#1F5132',
                  fontSize: 12,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                View All <ArrowRight size={12} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentFeed.map((item) => (
                <div
                  key={item.id}
                  onClick={() => navigate(item.path)}
                  className="sub-tile"
                  style={{
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: item.bg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <item.icon size={16} color={item.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#162C1E',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.title}
                    </div>
                    <div style={{ fontSize: 11, color: '#6C8471', marginTop: 1 }}>{item.time}</div>
                  </div>
                  <ChevronRight size={14} color="#6C8471" />
                </div>
              ))}
            </div>
          </BotanicalCard3D>
        </motion.div>

        {/* Quick Actions Dark Forest Card */}
        <motion.div
          className="lg:col-span-4"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.28 }}
        >
          <BotanicalCard3D variant="forest" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Zap size={17} color="#E8C66D" />
                  <span style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF' }}>{t('quick_actions')}</span>
                </div>
                <button
                  onClick={() => navigate('/app/calendar')}
                  style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.72)', cursor: 'pointer' }}
                  aria-label="Open farm calendar"
                >
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {quickActions.map(({ icon: Icon, label, path }) => (
                  <motion.button
                    key={path}
                    whileHover={{ scale: 1.04, y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => navigate(path)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      padding: '13px 6px',
                      borderRadius: 15,
                      cursor: 'pointer',
                      background: 'rgba(255, 255, 255, 0.13)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                      color: '#FFFFFF',
                    }}
                  >
                    <Icon size={19} color="#DFF798" />
                    <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', lineHeight: 1.2 }}>{label}</span>
                  </motion.button>
                ))}
              </div>
            </div>

            <div
              style={{
                textAlign: 'center',
                marginTop: 14,
                fontFamily: "'Playfair Display', Georgia, serif",
                fontStyle: 'italic',
                fontSize: 13,
                color: '#E8C66D',
                letterSpacing: '0.02em',
              }}
            >
              Smarter Farming. Greener Future.
            </div>
          </BotanicalCard3D>
        </motion.div>
      </div>
    </div>
  );
}
