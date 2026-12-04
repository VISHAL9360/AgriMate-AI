import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sun, Cloud, CloudRain, CloudLightning, Wind, Droplets, MapPin,
  CheckCircle, AlertTriangle, RefreshCw, Thermometer,
} from 'lucide-react';
import { weatherApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import WeatherDiorama3D from '../components/ui3d/WeatherDiorama3D';

const ICON_MAP = {
  sun: { Icon: Sun, color: '#D98C1F' },
  cloud: { Icon: Cloud, color: '#5A755E' },
  rain: { Icon: CloudRain, color: '#2C7DA0' },
  storm: { Icon: CloudLightning, color: '#D64545' },
};

function WeatherIcon({ icon, size = 24 }) {
  const { Icon, color } = ICON_MAP[icon] || ICON_MAP.cloud;
  return <Icon size={size} color={color} />;
}

export default function WeatherIrrigation() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [lastFetch, setLastFetch] = useState(null);

  const load = async (silent = false) => {
    if (silent) setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await weatherApi.forecast();
      setData(res);
      setLastFetch(new Date());
    } catch {
      setErrorMsg('Could not load weather data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    weatherApi
      .forecast()
      .then((res) => {
        if (active) {
          setData(res);
          setLastFetch(new Date());
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Could not load weather data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const id = setInterval(() => load(true), 10 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300 }}>
        <div style={{ width: 38, height: 38, borderRadius: '50%', border: '3px solid rgba(46,111,64,0.16)', borderTop: '3px solid #2E6F40', animation: 'spin 0.8s linear infinite' }} />
      </div>
    );
  }

  const {
    current,
    forecast7 = [],
    rainAlerts = [],
    irrigationSchedule = [],
    location,
    provider,
    stale,
    staleWarning,
    unavailable,
    error: apiErr,
    freshness,
  } = data || {};
  const loc = location ? `${location.city}, ${location.state}` : 'Your Location';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <CloudRain size={12} /> Hyperlocal Agronomy Weather
          </span>
          <h1 className="section-title">Weather &amp; Irrigation</h1>
          <div style={{ color: '#49684B', fontSize: 13, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontWeight: 600 }}>
            <MapPin size={13} color="#2E6F40" /> {loc}
            {provider && provider !== 'none' && <span style={{ color: '#6C8471', fontSize: 11 }}>· Source: {provider}</span>}
            {stale && <span style={{ color: '#B87A14', fontSize: 11 }}>⚠ Stale cached data</span>}
            {unavailable && <span style={{ color: '#D64545', fontSize: 11 }}>⚠ Providers unreachable</span>}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {(freshness?.collectedAt || lastFetch) && (
            <span style={{ color: '#6C8471', fontSize: 11, fontWeight: 600 }}>
              Updated: {new Date(freshness?.collectedAt || lastFetch).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button onClick={() => load(true)} className="btn-secondary" style={{ padding: '7px 14px', fontSize: 12, borderRadius: 999 }}>
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {(errorMsg || unavailable || staleWarning) && (
        <div
          className="card"
          style={{
            padding: '12px 16px',
            borderColor: unavailable || errorMsg ? 'rgba(214,69,69,0.3)' : 'rgba(201,154,59,0.35)',
            color: unavailable || errorMsg ? '#B42D2D' : '#805A10',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          ⚠ {apiErr || staleWarning || errorMsg}
        </div>
      )}

      {/* Smart Rain Alerts */}
      <AnimatePresence>
        {rainAlerts.length > 0 &&
          rainAlerts.slice(0, 2).map((alert, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="card"
              style={{
                padding: '13px 18px',
                background: alert.rainPct >= 80 ? 'rgba(214,69,69,0.08)' : 'rgba(44,125,160,0.09)',
                borderColor: alert.rainPct >= 80 ? 'rgba(214,69,69,0.3)' : 'rgba(44,125,160,0.28)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
              }}
            >
              <AlertTriangle size={20} color={alert.rainPct >= 80 ? '#D64545' : '#2C7DA0'} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ color: alert.rainPct >= 80 ? '#B42D2D' : '#1E607D', fontWeight: 800, fontSize: 14 }}>
                  🌧 Rain Alert — {alert.day} ({alert.date}): {alert.rainPct}% chance
                </div>
                <div style={{ color: '#3E5946', fontSize: 13, marginTop: 2 }}>{alert.message}</div>
              </div>
            </motion.div>
          ))}
      </AnimatePresence>

      {/* Current Weather 3D Hero */}
      {current && (
        <BotanicalCard3D>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <WeatherDiorama3D icon={current.icon || 'sun'} size={118} />
              <div>
                <div style={{ fontSize: 'clamp(42px, 6vw, 62px)', fontWeight: 800, color: '#153B24', lineHeight: 1 }}>
                  {current.temp}°C
                </div>
                <div style={{ color: '#3E5946', fontSize: 16, fontWeight: 700, marginTop: 4 }}>{current.label}</div>
                <div style={{ color: '#6C8471', fontSize: 12, fontWeight: 600 }}>Feels like {current.feelsLike}°C</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3" style={{ flex: '1 1 260px', maxWidth: 420 }}>
              {[
                { icon: Droplets, label: 'Humidity', value: current.humidity !== null && current.humidity !== undefined ? `${current.humidity}%` : '--', color: '#2C7DA0' },
                { icon: Wind, label: 'Wind', value: `${current.windspeed} km/h`, color: '#2E6F40' },
                { icon: CloudRain, label: 'Precipitation', value: `${current.precipitation} mm`, color: '#1E607D' },
                { icon: Thermometer, label: 'Soil Moisture', value: current.soilMoisture !== null && current.soilMoisture !== undefined ? `${current.soilMoisture}%` : '--', color: '#C98A1A' },
              ].map(({ icon: Icon, label, value, color }) => (
                <div key={label} className="sub-tile" style={{ padding: '11px 13px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={16} color={color} />
                  </div>
                  <div>
                    <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700 }}>{label}</div>
                    <div style={{ color: '#153B24', fontWeight: 800, fontSize: 14 }}>{value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </BotanicalCard3D>
      )}

      {/* 7-Day Forecast */}
      <BotanicalCard3D>
        <div style={{ fontSize: 17, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>7-Day Forecast</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {forecast7.map(({ day, date, icon, hi, lo, rain, rainPct }) => (
            <div
              key={day}
              className="sub-tile"
              style={{
                padding: '12px 8px',
                textAlign: 'center',
                background: rainPct >= 60 ? 'rgba(44,125,160,0.09)' : undefined,
                borderColor: rainPct >= 60 ? 'rgba(44,125,160,0.28)' : undefined,
              }}
            >
              <div style={{ color: '#153B24', fontSize: 12, fontWeight: 800 }}>{day}</div>
              <div style={{ color: '#6C8471', fontSize: 10, marginBottom: 8 }}>{date}</div>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                <WeatherIcon icon={icon} size={22} />
              </div>
              <div style={{ color: '#153B24', fontSize: 14, fontWeight: 800 }}>{hi}°</div>
              <div style={{ color: '#6C8471', fontSize: 11 }}>{lo}°</div>
              <div style={{ color: rainPct >= 60 ? '#1E607D' : '#5A755E', fontSize: 10, fontWeight: 700, marginTop: 4 }}>{rain}</div>
            </div>
          ))}
        </div>
      </BotanicalCard3D>

      {/* Irrigation Recommendations */}
      <div>
        <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24', marginBottom: 12 }}>
          Irrigation Recommendations
        </div>

        {irrigationSchedule[0] && (
          <div
            className="card"
            style={{
              padding: '14px 18px',
              background: irrigationSchedule[0].skip ? 'rgba(44,125,160,0.1)' : 'rgba(46,139,78,0.1)',
              borderColor: irrigationSchedule[0].skip ? 'rgba(44,125,160,0.3)' : 'rgba(46,139,78,0.3)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              marginBottom: 14,
            }}
          >
            {irrigationSchedule[0].skip ? (
              <AlertTriangle size={20} color="#2C7DA0" />
            ) : (
              <CheckCircle size={20} color="#2E8B4E" />
            )}
            <div>
              <div style={{ color: irrigationSchedule[0].skip ? '#1E607D' : '#1F6B3A', fontWeight: 800, fontSize: 14 }}>
                {irrigationSchedule[0].skip ? 'Skip Irrigation Today' : 'Irrigation Recommended Today'}
              </div>
              <div style={{ color: '#3E5946', fontSize: 12, marginTop: 2 }}>
                {irrigationSchedule[0].status} — Soil moisture:{' '}
                {current?.soilMoisture !== null && current?.soilMoisture !== undefined ? `${current.soilMoisture}%` : '--'}
              </div>
            </div>
          </div>
        )}

        <BotanicalCard3D style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid rgba(23,62,39,0.08)', fontSize: 15, fontWeight: 800, color: '#153B24' }}>
            Weekly Irrigation Schedule
          </div>
          {irrigationSchedule.map((row, i) => (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1.2fr',
                padding: '12px 20px',
                alignItems: 'center',
                gap: 8,
                background: row.skip ? 'rgba(44,125,160,0.05)' : i % 2 === 0 ? 'rgba(23,62,39,0.02)' : 'transparent',
                borderBottom: i < irrigationSchedule.length - 1 ? '1px solid rgba(23,62,39,0.06)' : 'none',
              }}
            >
              <div>
                <span style={{ color: '#153B24', fontSize: 13, fontWeight: 700 }}>{row.day}</span>
                <span style={{ color: '#6C8471', fontSize: 11, marginLeft: 6 }}>{row.date}</span>
              </div>
              <span style={{ color: '#3E5946', fontSize: 13, fontWeight: 600 }}>{row.amount}</span>
              <span style={{ color: row.skip ? '#1E607D' : '#1F6B3A', fontSize: 12, fontWeight: 700 }}>
                {row.skip && '🌧 '}
                {row.status}
              </span>
            </div>
          ))}
        </BotanicalCard3D>
      </div>
    </div>
  );
}
