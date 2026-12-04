import { useState } from 'react';
import { motion } from 'framer-motion';
import { Sprout, CheckCircle, TrendingUp, IndianRupee, BarChart3, Leaf, ChevronDown } from 'lucide-react';
import { farmApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import CropIllustration3D from '../components/ui3d/CropIllustration3D';

const soilTypes = ['Clay', 'Sandy', 'Loamy', 'Silty', 'Peaty', 'Black Cotton'];
const seasons = ['Kharif (Jun–Oct)', 'Rabi (Nov–Mar)', 'Zaid (Mar–Jun)'];
const states = ['Punjab', 'Haryana', 'Uttar Pradesh', 'Maharashtra', 'Rajasthan', 'Gujarat', 'Tamil Nadu', 'Bihar'];

export default function SeedRecommendation() {
  const [form, setForm] = useState({ soil: '', season: '', state: 'Punjab', area: '12' });
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handle = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      const { recommendations } = await farmApi.seeds(form);
      setResults(recommendations);
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to fetch seed recommendations from server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div>
        <span className="badge-green" style={{ marginBottom: 8 }}>
          <Sprout size={12} /> Crop &amp; Variety Matching
        </span>
        <h1 className="section-title">Smart Seed Recommendation</h1>
        <p className="section-subtitle">
          AI-powered seed selection based on your soil, climate, and market conditions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <BotanicalCard3D className="lg:col-span-4">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
            <Leaf size={17} color="#2E6F40" />
            <span style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Farm Details</span>
          </div>

          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[
              { label: 'Soil Type', name: 'soil', options: soilTypes },
              { label: 'Season', name: 'season', options: seasons },
              { label: 'State', name: 'state', options: states },
            ].map(({ label, name, options }) => (
              <div key={name}>
                <label style={{ color: '#49684B', fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                  {label}
                </label>
                <div style={{ position: 'relative' }}>
                  <select name={name} value={form[name]} onChange={handle} required={name !== 'state'} className="input-field" style={{ paddingRight: 32 }}>
                    {name !== 'state' && <option value="">Select {label.toLowerCase()}</option>}
                    {options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#6C8471', pointerEvents: 'none' }} />
                </div>
              </div>
            ))}

            <div>
              <label style={{ color: '#49684B', fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                Farm Area (Acres)
              </label>
              <input name="area" value={form.area} onChange={handle} type="number" className="input-field" placeholder="e.g. 12" />
            </div>

            <button type="submit" disabled={loading} className="btn-primary" style={{ width: '100%', marginTop: 4 }}>
              {loading ? (
                <>
                  <div style={{ width: 15, height: 15, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTop: '2px solid #fff', animation: 'spin 0.8s linear infinite' }} />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sprout size={16} /> Get Recommendations
                </>
              )}
            </button>

            {errorMsg && (
              <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(214,69,69,0.1)', border: '1px solid rgba(214,69,69,0.28)', color: '#B42D2D', fontSize: 12, fontWeight: 600 }}>
                ⚠ {errorMsg}
              </div>
            )}
          </form>
        </BotanicalCard3D>

        {/* Results */}
        <div className="lg:col-span-8">
          {!results && !loading && (
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 340, textAlign: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: 22, background: 'rgba(46,111,64,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Sprout size={34} color="#2E6F40" />
              </div>
              <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24', marginBottom: 6 }}>Ready to Recommend Seeds</div>
              <div style={{ color: '#5A755E', fontSize: 13 }}>Fill in your farm details to get tailored crop and variety guidance</div>
            </BotanicalCard3D>
          )}

          {loading && (
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 340, textAlign: 'center', gap: 12 }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', border: '3px solid rgba(46,111,64,0.16)', borderTop: '3px solid #2E6F40', animation: 'spin 0.8s linear infinite' }} />
              <div style={{ color: '#153B24', fontSize: 15, fontWeight: 800 }}>Analyzing your soil &amp; climate...</div>
              <div style={{ color: '#5A755E', fontSize: 13 }}>Matching optimal seed varieties and yield profiles</div>
            </BotanicalCard3D>
          )}

          {results && !loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="badge-green" style={{ width: 'fit-content' }}>
                <CheckCircle size={12} /> Analysis Complete for {form.soil || 'your soil'} in {form.state}
              </div>

              {results.map((crop, i) => (
                <motion.div key={crop.name} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
                  <BotanicalCard3D style={{ position: 'relative' }}>
                    {i === 0 && (
                      <span
                        className="badge-gold"
                        style={{ position: 'absolute', top: 16, right: 16 }}
                      >
                        🏆 Best Choice
                      </span>
                    )}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                      <div className="sub-tile" style={{ width: 58, height: 58, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <CropIllustration3D crop={crop.name} size={44} />
                      </div>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24', marginBottom: 2 }}>{crop.name}</div>
                        <div style={{ color: '#5A755E', fontSize: 12, marginBottom: 12 }}>Varieties: {crop.variety}</div>

                        <div style={{ marginBottom: 14 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                            <span style={{ color: '#49684B', fontSize: 12, fontWeight: 700 }}>Suitability Score</span>
                            <span style={{ color: '#2E8B4E', fontWeight: 800, fontSize: 12 }}>{crop.suitability}%</span>
                          </div>
                          <div style={{ height: 7, background: 'rgba(23,62,39,0.08)', borderRadius: 999, overflow: 'hidden' }}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${crop.suitability}%` }}
                              transition={{ duration: 0.9, delay: i * 0.08 }}
                              style={{ height: '100%', background: 'linear-gradient(90deg, #2E6F40, #66BB6A)', borderRadius: 999 }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {[
                            { icon: BarChart3, label: 'Expected Yield', value: crop.yield, color: '#2C7DA0' },
                            { icon: IndianRupee, label: 'Est. Profit', value: crop.profit, color: '#2E8B4E' },
                            { icon: TrendingUp, label: 'ROI', value: crop.roi, color: '#916913' },
                          ].map(({ icon: Icon, label, value, color }) => (
                            <div key={label} className="sub-tile" style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <Icon size={14} color={color} style={{ margin: '0 auto 4px' }} />
                              <div style={{ color, fontWeight: 800, fontSize: 14 }}>{value}</div>
                              <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 600, marginTop: 2 }}>{label}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </BotanicalCard3D>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
