import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { TrendingUp, TrendingDown, MapPin, Search, RefreshCw, ArrowUpRight } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { marketApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import CropIllustration3D from '../components/ui3d/CropIllustration3D';

const REFRESH_INTERVAL = 5 * 60 * 1000;

const BASE_PRICES = {
  Wheat: { base: 2350, unit: '₹/qtl', msp: 2275 },
  Rice: { base: 1960, unit: '₹/qtl', msp: 2183 },
  Cotton: { base: 6800, unit: '₹/qtl', msp: 6620 },
  Maize: { base: 1820, unit: '₹/qtl', msp: 1962 },
  Mustard: { base: 5420, unit: '₹/qtl', msp: 5650 },
  Soybean: { base: 4200, unit: '₹/qtl', msp: 4600 },
  Sugarcane: { base: 315, unit: '₹/qtl', msp: 305 },
};

function generatePriceHistory(base) {
  let p = base * 0.92;
  return ['1', '5', '10', '15', '20', '25', '30'].map((d) => {
    p = p + (Math.random() - 0.46) * base * 0.012;
    return { d, p: Math.round(p) };
  });
}

function getLivePrice(base) {
  const delta = (Math.random() - 0.48) * base * 0.008;
  return Math.round(base + delta);
}

const MANDIS_BY_STATE = {
  Punjab: [
    { name: 'Khanna Mandi', district: 'Ludhiana', distance: '12 km' },
    { name: 'Ludhiana APMC', district: 'Ludhiana', distance: '5 km' },
    { name: 'Bathinda Mandi', district: 'Bathinda', distance: '85 km' },
    { name: 'Abohar Mandi', district: 'Fazilka', distance: '120 km' },
    { name: 'Moga APMC', district: 'Moga', distance: '45 km' },
  ],
  Maharashtra: [
    { name: 'Pune APMC', district: 'Pune', distance: '8 km' },
    { name: 'Nashik Mandi', district: 'Nashik', distance: '35 km' },
    { name: 'Nagpur APMC', district: 'Nagpur', distance: '12 km' },
  ],
  default: [
    { name: 'Local APMC', district: 'District', distance: '10 km' },
    { name: 'State Mandi', district: 'Nearby', distance: '25 km' },
  ],
};

const SELL_ADVICE = {
  Wheat: 'Hold 15–20 days — festival demand expected to push prices +8%.',
  Cotton: 'Good time to sell 50% — prices near seasonal peak.',
  Rice: 'Market stable — sell gradually over next 2 weeks.',
  Mustard: 'Prices below MSP — wait for govt procurement window.',
  Maize: 'Prices steady — sell if storage costs are high.',
  Soybean: 'Export demand improving — hold for 10 more days.',
};

const CT = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'rgba(23,62,39,0.96)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 10, padding: '8px 14px' }}>
      <div style={{ color: 'rgba(232,244,230,0.75)', fontSize: 11 }}>Day {label}</div>
      <div style={{ color: '#CBEF78', fontWeight: 800 }}>₹{payload[0].value}/qtl</div>
    </div>
  );
};

export default function MarketIntelligence() {
  const { user } = useAuth();
  const userState = user?.location?.state || user?.farm?.state || user?.state || 'Punjab';

  const [crop, setCrop] = useState('Wheat');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [livePrices, setLivePrices] = useState({});
  const [priceHistory, setPriceHistory] = useState({});
  const [apiMandis, setApiMandis] = useState(null);
  const [dataSource, setDataSource] = useState('Loading');
  const [freshness, setFreshness] = useState(null);

  const applyFallbackPrices = useCallback(() => {
    const prices = {};
    const history = {};
    Object.entries(BASE_PRICES).forEach(([name, { base, unit, msp }]) => {
      const live = getLivePrice(base);
      const prev = getLivePrice(base);
      prices[name] = {
        price: live,
        prev,
        unit,
        msp,
        change: live - prev,
        changePct: (((live - prev) / prev) * 100).toFixed(1),
      };
      history[name] = generatePriceHistory(base);
    });
    setLivePrices(prices);
    setPriceHistory((prev) => ({ ...history, ...prev }));
    setDataSource('Reference Fallback');
    setLastUpdated(new Date());
  }, []);

  const refreshPrices = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await marketApi.prices();
      if (Array.isArray(res?.prices) && res.prices.length) {
        const prices = {};
        res.prices.forEach((item) => {
          prices[item.cropName] = {
            price: item.price,
            prev: item.prevPrice,
            unit: item.unit,
            msp: item.msp,
            change: item.change,
            changePct: item.changePct,
            sellAdvice: item.sellAdvice,
          };
        });
        setLivePrices(prices);
        setDataSource(res.source || 'Backend API');
        setFreshness(res.freshness || null);
        setLastUpdated(new Date(res.updatedAt || Date.now()));
        setRefreshing(false);
        return;
      }
    } catch {
      /* fallback below */
    }
    applyFallbackPrices();
    setTimeout(() => setRefreshing(false), 300);
  }, [applyFallbackPrices]);

  useEffect(() => {
    let active = true;
    marketApi
      .prices()
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.prices) && res.prices.length) {
          const prices = {};
          res.prices.forEach((item) => {
            prices[item.cropName] = {
              price: item.price,
              prev: item.prevPrice,
              unit: item.unit,
              msp: item.msp,
              change: item.change,
              changePct: item.changePct,
              sellAdvice: item.sellAdvice,
            };
          });
          setLivePrices(prices);
          setDataSource(res.source || 'Backend API');
          setFreshness(res.freshness || null);
          setLastUpdated(new Date(res.updatedAt || Date.now()));
          return;
        }
        applyFallbackPrices();
      })
      .catch(() => {
        if (active) applyFallbackPrices();
      });

    const id = setInterval(() => refreshPrices(true), REFRESH_INTERVAL);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [applyFallbackPrices, refreshPrices]);

  useEffect(() => {
    let active = true;
    marketApi
      .cropDetail(crop)
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.history) && res.history.length) {
          const pts = res.history.map((pt, idx) => ({
            d: String(new Date(pt.date).getDate() || idx + 1),
            p: pt.price,
          }));
          setPriceHistory((prev) => ({ ...prev, [crop]: pts }));
        }
        if (Array.isArray(res?.mandis) && res.mandis.length) {
          setApiMandis(
            res.mandis.map((m) => ({
              name: m.name,
              district: m.district,
              distance: m.distance || 'Nearby',
              price: `₹${Number(m.price).toLocaleString('en-IN')}/${(m.unit || '₹/qtl').replace('₹/', '')}`,
              trend: m.trend || 'up',
            }))
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setApiMandis(null);
        setPriceHistory((prev) =>
          prev[crop] ? prev : { ...prev, [crop]: generatePriceHistory(BASE_PRICES[crop]?.base || 2350) }
        );
      });
    return () => {
      active = false;
    };
  }, [crop]);

  const fallbackMandis = (MANDIS_BY_STATE[userState] || MANDIS_BY_STATE.default).map((m, idx) => ({
    ...m,
    price: `₹${Math.round((BASE_PRICES[crop]?.base || 2350) + (idx % 2 === 0 ? 35 : -25)).toLocaleString('en-IN')}/qtl`,
    trend: idx % 2 === 0 ? 'up' : 'down',
  }));
  const mandis = apiMandis || fallbackMandis;

  const filteredMandis = mandis.filter(
    (m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.district.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const currentLive = livePrices[crop];
  const ticker = Object.entries(livePrices)
    .map(
      ([n, v]) =>
        `${n} ₹${v?.price?.toLocaleString('en-IN') || '--'}/${BASE_PRICES[n]?.unit?.replace('₹/', '') || 'qtl'} ${
          Number(v?.changePct) >= 0 ? '▲' : '▼'
        }  •  `
    )
    .join('');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <TrendingUp size={12} /> Agmarknet &amp; Mandi Analytics
          </span>
          <h1 className="section-title">Market Intelligence</h1>
          <div style={{ color: '#49684B', fontSize: 13, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontWeight: 600 }}>
            <MapPin size={13} color="#2E6F40" /> {userState} Region · <span style={{ color: '#6C8471', fontSize: 12 }}>{dataSource}</span>
            {freshness?.collectedAt && (
              <span style={{ color: '#6C8471', fontSize: 11 }}>
                · Reported: {new Date(freshness.collectedAt).toLocaleDateString('en-IN')}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge-green">
            <span className="live-dot" /> LIVE
          </span>
          <button onClick={() => refreshPrices()} className="btn-secondary" style={{ padding: '7px 14px', fontSize: 12, borderRadius: 999 }}>
            <RefreshCw size={12} className={refreshing ? 'spin' : ''} /> Refresh
          </button>
          <span style={{ color: '#6C8471', fontSize: 11, fontWeight: 600 }}>
            {lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Live Ticker */}
      {ticker && (
        <div
          className="ticker-wrap card"
          style={{
            padding: '10px 0',
            background: 'linear-gradient(90deg, rgba(23,62,39,0.95), rgba(35,94,58,0.95))',
            borderColor: 'rgba(255,255,255,0.16)',
            borderRadius: 14,
          }}
        >
          <span className="ticker-content" style={{ color: '#DFF798', fontSize: 13, fontWeight: 700, letterSpacing: '0.02em' }}>
            {ticker}
            {ticker}
          </span>
        </div>
      )}

      {/* Crop Price Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {Object.entries(livePrices).map(([name, v]) => {
          const active = crop === name;
          const up = Number(v?.changePct) >= 0;
          return (
            <BotanicalCard3D
              key={name}
              onClick={() => setCrop(name)}
              variant={active ? 'forest' : 'ivory'}
              style={{ padding: '13px 12px' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ color: active ? 'rgba(255,255,255,0.82)' : '#5A755E', fontSize: 12, fontWeight: 700 }}>{name}</span>
                <CropIllustration3D crop={name} size={28} />
              </div>
              <div style={{ color: active ? '#FFFFFF' : '#153B24', fontWeight: 800, fontSize: 16 }}>
                ₹{v?.price?.toLocaleString('en-IN')}
              </div>
              <div
                style={{
                  color: up ? (active ? '#9EF08A' : '#2E8B4E') : '#F87171',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  marginTop: 2,
                }}
              >
                {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                {v?.changePct}%
              </div>
            </BotanicalCard3D>
          );
        })}
      </div>

      {/* Main Chart + Mandis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <BotanicalCard3D>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#153B24' }}>{crop} — 30-Day Price Trend</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {Object.keys(BASE_PRICES).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCrop(c)}
                    style={{
                      padding: '5px 11px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: 'none',
                      background: crop === c ? '#1F5132' : 'rgba(23,62,39,0.07)',
                      color: crop === c ? '#FFFFFF' : '#49684B',
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={priceHistory[crop] || []}>
                <defs>
                  <linearGradient id="mktBotGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2E6F40" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#2E6F40" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,62,39,0.08)" vertical={false} />
                <XAxis dataKey="d" stroke="transparent" tick={{ fill: '#5A755E', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis stroke="transparent" tick={{ fill: '#5A755E', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip content={<CT />} />
                <Area
                  type="monotone"
                  dataKey="p"
                  stroke="#1F5132"
                  strokeWidth={2.5}
                  fill="url(#mktBotGrad)"
                  dot={false}
                  activeDot={{ r: 5, fill: '#1F5132', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </BotanicalCard3D>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <BotanicalCard3D variant="forest">
              <div style={{ color: '#CBEF78', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                🤖 AI Sell Advice
              </div>
              <div style={{ color: '#FFFFFF', fontSize: 14, lineHeight: 1.65, fontWeight: 500 }}>
                {currentLive?.sellAdvice || SELL_ADVICE[crop] || 'Monitor market trends before selling.'}
              </div>
            </BotanicalCard3D>

            <BotanicalCard3D>
              <div style={{ color: '#5A755E', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                MSP vs Live Price
              </div>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <div>
                  <div style={{ color: '#6C8471', fontSize: 11 }}>Live</div>
                  <div style={{ color: '#2E8B4E', fontWeight: 800, fontSize: 18 }}>
                    ₹{currentLive?.price?.toLocaleString('en-IN') || '--'}
                  </div>
                </div>
                <ArrowUpRight size={18} color={currentLive?.price > BASE_PRICES[crop]?.msp ? '#2E8B4E' : '#D64545'} />
                <div>
                  <div style={{ color: '#6C8471', fontSize: 11 }}>MSP</div>
                  <div style={{ color: '#153B24', fontWeight: 800, fontSize: 18 }}>
                    ₹{BASE_PRICES[crop]?.msp?.toLocaleString('en-IN') || '--'}
                  </div>
                </div>
              </div>
              <div style={{ color: currentLive?.price > BASE_PRICES[crop]?.msp ? '#2E8B4E' : '#D64545', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                {currentLive?.price > BASE_PRICES[crop]?.msp
                  ? `+₹${(currentLive.price - BASE_PRICES[crop].msp).toLocaleString('en-IN')} above MSP ✓`
                  : 'Below MSP — wait for govt procurement'}
              </div>
            </BotanicalCard3D>
          </div>
        </div>

        {/* Right: Nearby Mandis */}
        <BotanicalCard3D className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Nearby Mandis — {userState}</div>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6C8471' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 34, fontSize: 13 }}
              placeholder="Search mandi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, overflowY: 'auto' }}>
            <AnimatePresence>
              {filteredMandis.length === 0 ? (
                <div style={{ color: '#6C8471', fontSize: 13, textAlign: 'center', marginTop: 20 }}>No mandis found</div>
              ) : (
                filteredMandis.map((m, i) => (
                  <motion.div
                    key={m.name}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="sub-tile"
                    style={{ padding: '11px 13px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ color: '#153B24', fontSize: 13, fontWeight: 800 }}>{m.name}</div>
                        <div style={{ color: '#5A755E', fontSize: 11, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={10} /> {m.district} · {m.distance}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ color: '#1F5132', fontWeight: 800, fontSize: 13 }}>{m.price}</div>
                        <div style={{ color: m.trend === 'up' ? '#2E8B4E' : '#D64545', fontSize: 10 }}>
                          {m.trend === 'up' ? <TrendingUp size={11} style={{ display: 'inline' }} /> : <TrendingDown size={11} style={{ display: 'inline' }} />}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>
          <div style={{ color: '#6C8471', fontSize: 11, textAlign: 'center' }}>Prices auto-update every 5 minutes</div>
        </BotanicalCard3D>
      </div>
    </div>
  );
}
