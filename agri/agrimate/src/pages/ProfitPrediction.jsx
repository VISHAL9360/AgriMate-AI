import { useState } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, Calculator, IndianRupee, Zap, ChevronDown } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from 'recharts';
import { farmApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

function formatInrCompact(amount = 0) {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString('en-IN')}`;
}

const CT = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'rgba(23,62,39,0.96)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 10, padding: '8px 12px' }}>
      <div style={{ color: 'rgba(232,244,230,0.75)', fontSize: 11 }}>{label}</div>
      <div style={{ color: '#CBEF78', fontWeight: 800 }}>₹{payload[0].value?.toLocaleString('en-IN')}</div>
    </div>
  );
};

export default function ProfitPrediction() {
  const [form, setForm] = useState({ crop: 'Wheat', area: '12', season: 'Rabi', cost: '125000' });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handle = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const calc = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await farmApi.profit(form);
      setResult(data);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not compute profit forecast from server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div>
        <span className="badge-green" style={{ marginBottom: 8 }}>
          <Calculator size={12} /> ROI &amp; Cashflow Modeler
        </span>
        <h1 className="section-title">Profit Prediction Dashboard</h1>
        <p className="section-subtitle">Forecast earnings based on your crop, area, and live market data</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <BotanicalCard3D className="lg:col-span-4">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Calculator size={16} color="#2E6F40" />
            <span style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Investment Details</span>
          </div>

          <form onSubmit={calc} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {[
              { label: 'Crop Name', name: 'crop', type: 'select', options: ['Wheat', 'Cotton', 'Rice', 'Maize', 'Mustard'] },
              { label: 'Land Area (Acres)', name: 'area', type: 'number' },
              { label: 'Season', name: 'season', type: 'select', options: ['Rabi', 'Kharif', 'Zaid'] },
              { label: 'Expected Input Cost (₹)', name: 'cost', type: 'number' },
            ].map(({ label, name, type, options }) => (
              <div key={name}>
                <label style={{ color: '#49684B', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 5 }}>{label}</label>
                {type === 'select' ? (
                  <div style={{ position: 'relative' }}>
                    <select name={name} value={form[name]} onChange={handle} className="input-field" style={{ paddingRight: 28 }}>
                      {options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                    <ChevronDown size={13} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: '#6C8471', pointerEvents: 'none' }} />
                  </div>
                ) : (
                  <input name={name} value={form[name]} onChange={handle} type={type} className="input-field" />
                )}
              </div>
            ))}

            <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', marginTop: 4 }}>
              {loading ? 'Calculating...' : <><BarChart3 size={15} /> Calculate Profit</>}
            </button>

            {errorMsg && (
              <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(214,69,69,0.1)', border: '1px solid rgba(214,69,69,0.28)', color: '#B42D2D', fontSize: 12, fontWeight: 600 }}>
                ⚠ {errorMsg}
              </div>
            )}
          </form>
        </BotanicalCard3D>

        <div className="lg:col-span-8">
          {!result && !loading && (
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 330, textAlign: 'center' }}>
              <div style={{ width: 70, height: 70, borderRadius: 22, background: 'rgba(46,111,64,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <BarChart3 size={34} color="#2E6F40" />
              </div>
              <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24', marginBottom: 6 }}>Awaiting Investment Inputs</div>
              <div style={{ color: '#5A755E', fontSize: 13 }}>Fill in the details on the left to calculate expected revenue and ROI</div>
            </BotanicalCard3D>
          )}

          {loading && (
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 330, textAlign: 'center', gap: 12 }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', border: '3px solid rgba(46,111,64,0.16)', borderTop: '3px solid #2E6F40', animation: 'spin 0.8s linear infinite' }} />
              <div style={{ color: '#153B24', fontWeight: 800 }}>Analyzing market trends &amp; costs...</div>
            </BotanicalCard3D>
          )}

          {result && !loading && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <BotanicalCard3D variant="forest" style={{ textAlign: 'center', padding: '28px 24px' }}>
                <div style={{ color: 'rgba(232,244,230,0.78)', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Expected Net Profit</div>
                <div style={{ fontSize: 'clamp(36px, 5vw, 52px)', fontWeight: 800, color: result.profit >= 0 ? '#CBEF78' : '#FCA5A5', lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                  <IndianRupee size={34} />
                  {formatInrCompact(result.profit)}
                </div>
                <div style={{ color: '#FFFFFF', fontSize: 14, fontWeight: 700, marginTop: 8 }}>
                  ROI: {result.roi}% on ₹{(result.cost / 1000).toFixed(0)}K invested
                </div>
              </BotanicalCard3D>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Total Revenue', value: `₹${(result.revenue / 1000).toFixed(0)}K`, color: '#2C7DA0', note: `${result.yield} Quintals` },
                  { label: 'Total Cost', value: `₹${(result.cost / 1000).toFixed(0)}K`, color: '#D64545', note: 'Input & Labor' },
                  { label: 'Net Profit', value: `₹${(result.profit / 1000).toFixed(0)}K`, color: '#2E8B4E', note: `${result.roi}% ROI` },
                ].map(({ label, value, color, note }) => (
                  <BotanicalCard3D key={label} style={{ padding: 18 }}>
                    <div style={{ color: '#5A755E', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{label}</div>
                    <div style={{ fontSize: 26, fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
                    <div style={{ color: '#6C8471', fontSize: 11, fontWeight: 600, marginTop: 4 }}>{note}</div>
                  </BotanicalCard3D>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <BotanicalCard3D>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>Cost Breakdown</div>
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={result.breakdown}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,62,39,0.08)" vertical={false} />
                      <XAxis dataKey="name" stroke="transparent" tick={{ fill: '#5A755E', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis stroke="transparent" tick={{ fill: '#5A755E', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v / 1000}K`} />
                      <Tooltip content={<CT />} />
                      <Bar dataKey="cost" fill="#2E6F40" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </BotanicalCard3D>

                <BotanicalCard3D>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>Monthly Cashflow</div>
                  <ResponsiveContainer width="100%" height={180}>
                    <LineChart data={result.monthly}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(23,62,39,0.08)" vertical={false} />
                      <XAxis dataKey="m" stroke="transparent" tick={{ fill: '#5A755E', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis stroke="transparent" tick={{ fill: '#5A755E', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v / 1000}K`} />
                      <Tooltip content={<CT />} />
                      <Line type="monotone" dataKey="v" stroke="#1F5132" strokeWidth={2.5} dot={{ r: 4, fill: '#2E8B4E', stroke: '#FFFFFF', strokeWidth: 2 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </BotanicalCard3D>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Best Case', profit: `₹${formatInrCompact(Math.round(result.profit * 1.25))}`, note: 'High yield + good prices', color: '#2E8B4E' },
                  { label: 'Expected Case', profit: `₹${formatInrCompact(result.profit)}`, note: 'Normal conditions', color: '#916913' },
                  { label: 'Worst Case', profit: `₹${formatInrCompact(Math.round(result.profit * 0.55))}`, note: 'Disease / price drop', color: '#D64545' },
                ].map(({ label, profit, note, color }) => (
                  <BotanicalCard3D key={label} style={{ textAlign: 'center', padding: 18 }}>
                    <div style={{ color: '#5A755E', fontSize: 11, fontWeight: 700, marginBottom: 6 }}>{label}</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color }}>{profit}</div>
                    <div style={{ color: '#6C8471', fontSize: 11, marginTop: 4 }}>{note}</div>
                  </BotanicalCard3D>
                ))}
              </div>

              <BotanicalCard3D>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Zap size={16} color="#2E6F40" />
                  <span style={{ fontSize: 15, fontWeight: 800, color: '#153B24' }}>AI Suggestions to Maximize Profit</span>
                </div>
                {(result.suggestions || []).map((s, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(46,111,64,0.12)', color: '#1F5132', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0, marginTop: 1 }}>
                      {i + 1}
                    </div>
                    <span style={{ color: '#3E5946', fontSize: 13, lineHeight: 1.55 }}>{s}</span>
                  </div>
                ))}
              </BotanicalCard3D>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
