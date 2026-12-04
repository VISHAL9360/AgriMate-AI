import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Bug, Shield, AlertTriangle, CheckCircle, CloudRain, RefreshCw } from 'lucide-react';
import { diseaseApi } from '../api';
import { useAuth } from '../context/AuthContext';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

const CROPS = ['Rice', 'Wheat', 'Cotton', 'Mustard', 'Tomato', 'Cassava', 'Apple'];
const STAGES = ['Seedling', 'Vegetative', 'Flowering', 'Fruiting', 'Grain Filling', 'Maturity'];
const STATES = [
  'Tamil Nadu', 'Punjab', 'Maharashtra', 'Karnataka', 'Kerala', 'Andhra Pradesh',
  'Haryana', 'Uttar Pradesh', 'Gujarat', 'Rajasthan', 'West Bengal', 'Himachal Pradesh',
];
const riskColors = { High: '#D64545', Medium: '#C98A1A', Low: '#2E8B4E' };

export default function PestForecasting() {
  const { user } = useAuth();
  const [form, setForm] = useState({
    crop: user?.farm?.crops?.[0] || 'Rice',
    state: user?.location?.state || user?.farm?.state || 'Tamil Nadu',
    district: user?.location?.district || '',
    growthStage: 'Vegetative',
    sowingDate: '',
  });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runEvaluation = useCallback(async (payload) => {
    setLoading(true);
    setError('');
    try {
      const res = await diseaseApi.seasonalRisk(payload);
      setReport(res);
    } catch (err) {
      setError(err?.message || 'Could not evaluate seasonal risk.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    diseaseApi
      .seasonalRisk(form)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Could not evaluate seasonal risk.');
      });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (e) => {
    e.preventDefault();
    runEvaluation(form);
  };

  const diseases = report?.historicallyAssociatedDiseases || [];
  const overall = report?.overallEnvironmentalRisk || 'Low';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <span className="badge-green" style={{ marginBottom: 8 }}>
          <Bug size={12} /> Climate-Linked Outbreak Radar
        </span>
        <h1 className="section-title">Seasonal Disease &amp; Pest Intelligence</h1>
        <p className="section-subtitle">
          Location, crop-stage, and live weather risk assessment for {form.district ? `${form.district}, ` : ''}
          {form.state}
        </p>
      </div>

      {/* Inputs bar */}
      <BotanicalCard3D>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label style={{ color: '#49684B', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>Crop</label>
            <select className="input-field" value={form.crop} onChange={(e) => setForm((f) => ({ ...f, crop: e.target.value }))}>
              {CROPS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ color: '#49684B', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>State</label>
            <select className="input-field" value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}>
              {STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ color: '#49684B', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>Growth Stage</label>
            <select className="input-field" value={form.growthStage} onChange={(e) => setForm((f) => ({ ...f, growthStage: e.target.value }))}>
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ color: '#49684B', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Sowing Date (Optional)
            </label>
            <input type="date" className="input-field" value={form.sowingDate} onChange={(e) => setForm((f) => ({ ...f, sowingDate: e.target.value }))} />
          </div>
          <button type="submit" disabled={loading} className="btn-primary" style={{ height: 44 }}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> {loading ? 'Checking...' : 'Evaluate Risk'}
          </button>
        </form>
      </BotanicalCard3D>

      {error && (
        <div className="card" style={{ borderColor: 'rgba(214,69,69,0.3)', color: '#B42D2D', fontSize: 13, fontWeight: 600 }}>
          ⚠ {error}
        </div>
      )}

      {report?.advisoryDisclaimer && (
        <div
          style={{
            background: 'rgba(201,154,59,0.12)',
            border: '1px solid rgba(201,154,59,0.28)',
            borderRadius: 14,
            padding: '11px 15px',
            color: '#6E4F0E',
            fontSize: 12,
            lineHeight: 1.55,
            fontWeight: 600,
          }}
        >
          ℹ {report.advisoryDisclaimer}
        </div>
      )}

      {report && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              label: 'Environmental Risk',
              value: overall,
              icon: Bug,
              color: riskColors[overall] || '#C98A1A',
              bg: 'rgba(201,154,59,0.12)',
            },
            {
              label: 'Active Warnings',
              value: `${report.warnings?.length || 0} Advisories`,
              icon: AlertTriangle,
              color: '#D64545',
              bg: 'rgba(214,69,69,0.1)',
            },
            {
              label: `Weather (${report.inputs?.weather?.source || 'live'})`,
              value:
                report.inputs?.weather?.temperature !== null && report.inputs?.weather?.temperature !== undefined
                  ? `${report.inputs.weather.temperature}°C · ${report.inputs.weather.humidity ?? '--'}% RH`
                  : 'Weather Unavailable',
              icon: CheckCircle,
              color: '#2E8B4E',
              bg: 'rgba(46,139,78,0.12)',
            },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <BotanicalCard3D key={label} style={{ textAlign: 'center', padding: '22px 16px' }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 15,
                  background: bg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 10px',
                }}
              >
                <Icon size={22} color={color} />
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#153B24' }}>{value}</div>
              <div style={{ color: '#5A755E', fontSize: 12, fontWeight: 600, marginTop: 4 }}>{label}</div>
            </BotanicalCard3D>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {diseases.map((p, i) => {
          const rc = riskColors[p.environmentalRisk] || '#2E8B4E';
          return (
            <motion.div key={p.disease} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <BotanicalCard3D style={{ height: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 13,
                      background: `${rc}18`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Bug size={20} color={rc} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24' }}>{p.disease}</div>
                    <div style={{ color: '#5A755E', fontSize: 11, fontWeight: 600 }}>
                      Crop: {p.crop} · Risk score: {p.riskScore}/100
                    </div>
                  </div>
                  <span
                    style={{
                      color: rc,
                      background: `${rc}18`,
                      border: `1px solid ${rc}38`,
                      borderRadius: 999,
                      padding: '3px 9px',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {p.environmentalRisk}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', color: '#49684B', fontSize: 12, marginBottom: 8 }}>
                  <CloudRain size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{p.triggers?.length ? p.triggers.join(' · ') : 'Low seasonal overlap'}</span>
                </div>
                <div style={{ color: '#1F6B3A', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>✓ {p.prevention}</div>
                <div style={{ color: '#6C8471', fontSize: 11 }}>Monitoring: {p.monitoringPeriod}</div>
              </BotanicalCard3D>
            </motion.div>
          );
        })}
      </div>

      {report && (
        <BotanicalCard3D>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Shield size={16} color="#1F5132" />
            <span style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Recommended Monitoring Schedule</span>
          </div>
          <div style={{ color: '#3E5946', fontSize: 13, lineHeight: 1.6 }}>{report.recommendedMonitoringPeriod}</div>
          {report.freshness?.collectedAt && (
            <div style={{ color: '#6C8471', fontSize: 11, marginTop: 8 }}>
              Evaluated at {new Date(report.freshness.collectedAt).toLocaleString('en-IN')} · Source: {report.freshness.source}
            </div>
          )}
        </BotanicalCard3D>
      )}
    </div>
  );
}
