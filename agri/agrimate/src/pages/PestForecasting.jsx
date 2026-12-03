import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Bug, Shield, AlertTriangle, CheckCircle, CloudRain, RefreshCw } from 'lucide-react';
import { diseaseApi } from '../api';
import { useAuth } from '../context/AuthContext';

const CROPS = ['Rice', 'Wheat', 'Cotton', 'Mustard', 'Tomato', 'Cassava', 'Apple'];
const STAGES = ['Seedling', 'Vegetative', 'Flowering', 'Fruiting', 'Grain Filling', 'Maturity'];
const STATES = ['Tamil Nadu', 'Punjab', 'Maharashtra', 'Karnataka', 'Kerala', 'Andhra Pradesh', 'Haryana', 'Uttar Pradesh', 'Gujarat', 'Rajasthan', 'West Bengal', 'Himachal Pradesh'];
const riskColors = { High: '#F87171', Medium: '#C4A35A', Low: '#4A9B3F' };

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
  const [loading, setLoading] = useState(true);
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
    runEvaluation(form);
  }, []); // eslint-disable-line

  const handleSubmit = (e) => {
    e.preventDefault();
    runEvaluation(form);
  };

  const diseases = report?.historicallyAssociatedDiseases || [];
  const overall = report?.overallEnvironmentalRisk || 'Low';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div>
        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 700, color: '#C4A35A' }}>
          Seasonal Disease &amp; Pest Intelligence
        </div>
        <div style={{ color: '#A8C5A0', fontSize: 14, marginTop: 4 }}>
          Location, crop-stage, and live weather risk assessment for {form.district ? `${form.district}, ` : ''}{form.state}
        </div>
      </div>

      {/* Inputs bar */}
      <form onSubmit={handleSubmit} className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, alignItems: 'end' }}>
        <div>
          <label style={{ color: '#A8C5A0', fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 4 }}>Crop</label>
          <select className="input-field" value={form.crop} onChange={e => setForm(f => ({ ...f, crop: e.target.value }))}>
            {CROPS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label style={{ color: '#A8C5A0', fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 4 }}>State</label>
          <select className="input-field" value={form.state} onChange={e => setForm(f => ({ ...f, state: e.target.value }))}>
            {STATES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label style={{ color: '#A8C5A0', fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 4 }}>Growth Stage</label>
          <select className="input-field" value={form.growthStage} onChange={e => setForm(f => ({ ...f, growthStage: e.target.value }))}>
            {STAGES.map(st => <option key={st} value={st}>{st}</option>)}
          </select>
        </div>
        <div>
          <label style={{ color: '#A8C5A0', fontSize: 11, fontWeight: 600, display: 'block', marginBottom: 4 }}>Sowing Date (Optional)</label>
          <input type="date" className="input-field" value={form.sowingDate} onChange={e => setForm(f => ({ ...f, sowingDate: e.target.value }))} />
        </div>
        <button type="submit" disabled={loading} className="btn-primary" style={{ justifyContent: 'center', height: 42 }}>
          <RefreshCw size={14} /> {loading ? 'Checking...' : 'Evaluate Risk'}
        </button>
      </form>

      {error && (
        <div className="card" style={{ borderColor: 'rgba(248,113,113,0.4)', color: '#F87171', fontSize: 13 }}>
          ⚠ {error}
        </div>
      )}

      {/* Disclaimer */}
      {report?.advisoryDisclaimer && (
        <div style={{
          background: 'rgba(196,163,90,0.1)', border: '1px solid rgba(196,163,90,0.3)',
          borderRadius: 12, padding: '10px 14px', color: '#F5ECD7', fontSize: 12, lineHeight: 1.5,
        }}>
          ℹ {report.advisoryDisclaimer}
        </div>
      )}

      {/* Risk Overview */}
      {report && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {[
            { label: 'Environmental Risk', value: overall, icon: Bug, color: riskColors[overall] || '#C4A35A', bg: 'rgba(196,163,90,0.12)' },
            { label: 'Active Warnings', value: `${report.warnings?.length || 0} Advisories`, icon: AlertTriangle, color: '#F87171', bg: 'rgba(248,113,113,0.12)' },
            {
              label: `Weather (${report.inputs?.weather?.source || 'live'})`,
              value: report.inputs?.weather?.temperature !== null && report.inputs?.weather?.temperature !== undefined
                ? `${report.inputs.weather.temperature}°C · ${report.inputs.weather.humidity ?? '--'}% RH`
                : 'Weather Unavailable',
              icon: CheckCircle, color: '#4A9B3F', bg: 'rgba(74,155,63,0.12)',
            },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <motion.div key={label} whileHover={{ scale: 1.02 }} className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: bg, border: `1px solid ${color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                <Icon size={22} color={color} />
              </div>
              <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 700, color }}>{value}</div>
              <div style={{ color: '#A8C5A0', fontSize: 12, marginTop: 4 }}>{label}</div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Disease Risk Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        {diseases.map((p, i) => (
          <motion.div key={p.disease} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: `${riskColors[p.environmentalRisk]}18`, border: `1px solid ${riskColors[p.environmentalRisk]}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Bug size={20} color={riskColors[p.environmentalRisk]} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 15, fontWeight: 700, color: '#F5ECD7' }}>{p.disease}</div>
                <div style={{ color: '#A8C5A0', fontSize: 11 }}>Crop: {p.crop} · Risk score: {p.riskScore}/100</div>
              </div>
              <span className="badge-gold" style={{ color: riskColors[p.environmentalRisk], background: `${riskColors[p.environmentalRisk]}18`, borderColor: `${riskColors[p.environmentalRisk]}40` }}>
                {p.environmentalRisk}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', color: '#A8C5A0', fontSize: 12, marginBottom: 8 }}>
              <CloudRain size={13} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{p.triggers?.length ? p.triggers.join(' · ') : 'Low seasonal overlap'}</span>
            </div>
            <div style={{ color: '#4A9B3F', fontSize: 12, marginBottom: 4 }}>✓ {p.prevention}</div>
            <div style={{ color: '#6B8A65', fontSize: 11 }}>Monitoring: {p.monitoringPeriod}</div>
          </motion.div>
        ))}
      </div>

      {/* Monitoring & Freshness */}
      {report && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Shield size={16} color="#C4A35A" />
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, fontWeight: 700, color: '#C4A35A' }}>Recommended Monitoring Schedule</div>
          </div>
          <div style={{ color: '#F5ECD7', fontSize: 13, lineHeight: 1.6 }}>{report.recommendedMonitoringPeriod}</div>
          {report.freshness?.collectedAt && (
            <div style={{ color: '#6B8A65', fontSize: 11, marginTop: 8 }}>
              Evaluated at {new Date(report.freshness.collectedAt).toLocaleString('en-IN')} · Source: {report.freshness.source}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
