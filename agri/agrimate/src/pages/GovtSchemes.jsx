import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, CheckCircle, ChevronRight, IndianRupee, ShieldCheck, ExternalLink, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const schemes = [
  { id: 1, title: 'PM Kisan Samman Nidhi', category: 'Income Support', benefit: '₹6,000/year', eligibility: 'All landholding farmers', deadline: 'Ongoing', match: 98, portalUrl: 'https://pmkisan.gov.in/', desc: 'Direct income support of ₹6,000 per year in 3 equal installments to all landholding farmer families in India.' },
  { id: 2, title: 'PM Fasal Bima Yojana', category: 'Crop Insurance', benefit: 'Full coverage', eligibility: 'Farmers growing notified crops', deadline: '31 Jul 2026', match: 95, portalUrl: 'https://pmfby.gov.in/', desc: 'Comprehensive crop insurance covering all non-preventable natural risks from pre-sowing to post-harvest.' },
  { id: 3, title: 'Kisan Credit Card', category: 'Credit & Loans', benefit: 'Up to ₹3 Lakh @ 4%', eligibility: 'Farmers, Tenant Farmers, Sharecroppers', deadline: 'Ongoing', match: 90, portalUrl: 'https://www.myscheme.gov.in/schemes/kcc', desc: 'Provides adequate and timely credit for agriculture operations, post-harvest expenses and maintenance.' },
  { id: 4, title: 'Soil Health Card Scheme', category: 'Farm Health', benefit: 'Free soil testing', eligibility: 'All farmers across India', deadline: 'Ongoing', match: 88, portalUrl: 'https://soilhealth.dac.gov.in/', desc: 'Free soil health cards providing nutrient status of soil along with recommendations for appropriate dosage of nutrients.' },
  { id: 5, title: 'PM Krishi Sinchai Yojana', category: 'Irrigation', benefit: 'Subsidy on irrigation', eligibility: 'Farmers with water source access', deadline: '15 Mar 2027', match: 83, portalUrl: 'https://pmksy.gov.in/', desc: 'Ensures access to some means of protective irrigation to all agricultural farms to produce "more crop per drop".' },
  { id: 6, title: 'National Food Security Mission', category: 'Production Boost', benefit: 'Up to ₹15,000 assistance', eligibility: 'Wheat/Rice/Pulses farmers', deadline: 'Ongoing', match: 79, portalUrl: 'https://www.nfsm.gov.in/', desc: 'Aims to increase production of wheat, rice and pulses through area expansion and productivity enhancement.' },
];

const categories = ['All', 'Income Support', 'Crop Insurance', 'Credit & Loans', 'Farm Health', 'Irrigation'];

export default function GovtSchemes() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);

  const area = user?.farm?.area || 12;
  const state = user?.location?.state || user?.farm?.state || user?.state || 'Punjab';
  const crops = (user?.farm?.crops || ['Wheat', 'Cotton']).join('/');

  const filtered = schemes.filter(s =>
    (filter === 'All' || s.category === filter) &&
    (s.title.toLowerCase().includes(search.toLowerCase()) || s.desc.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 700, color: '#C4A35A' }}>Government Schemes &amp; Subsidies</div>
        <div style={{ color: '#A8C5A0', fontSize: 14, marginTop: 4 }}>Matched benefits based on your farmer profile</div>
      </div>

      {/* Match Banner */}
      <div className="card" style={{
        background: 'linear-gradient(120deg, rgba(74,155,63,0.15) 0%, rgba(196,163,90,0.08) 100%)',
        display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap',
      }}>
        <div style={{ width: 60, height: 60, borderRadius: '50%', background: 'rgba(74,155,63,0.15)', border: '2px solid rgba(74,155,63,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <ShieldCheck size={28} color="#4A9B3F" />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 18, fontWeight: 700, color: '#F5ECD7' }}>You are eligible for ₹1.2 Lakhs in benefits</div>
          <div style={{ color: '#A8C5A0', fontSize: 13, marginTop: 4 }}>
            Based on your profile ({area} acres, {state}, {crops}), {schemes.length} relevant central schemes are matched below.
          </div>
        </div>
        <button
          onClick={() => setBatchOpen(true)}
          className="btn-primary"
          style={{ flexShrink: 0 }}
        >
          Apply for All <ChevronRight size={14} />
        </button>
      </div>

      {/* Batch Application Portal Modal */}
      <AnimatePresence>
        {batchOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.78)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
            }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
              style={{
                width: '100%', maxWidth: 560, background: '#0b160a',
                border: '1px solid rgba(196,163,90,0.35)', borderRadius: 20, padding: 24,
                maxHeight: '85vh', overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 700, color: '#C4A35A' }}>
                  Official Application Portals
                </div>
                <button onClick={() => setBatchOpen(false)} style={{ background: 'none', border: 'none', color: '#A8C5A0', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
              <p style={{ color: '#A8C5A0', fontSize: 13, lineHeight: 1.6, marginTop: 0 }}>
                Keep your Aadhaar, land record (Khata/Khasra), and bank passbook ready. Open each official portal below or apply via your nearest Common Service Centre (CSC):
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {schemes.map(s => (
                  <div key={s.id} style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
                    background: 'rgba(196,163,90,0.06)', border: '1px solid rgba(196,163,90,0.18)',
                    borderRadius: 12, padding: '10px 14px',
                  }}>
                    <div>
                      <div style={{ color: '#F5ECD7', fontSize: 13, fontWeight: 600 }}>{s.title}</div>
                      <div style={{ color: '#6B8A65', fontSize: 11 }}>{s.benefit} · Deadline: {s.deadline}</div>
                    </div>
                    <a
                      href={s.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                      style={{ padding: '6px 12px', fontSize: 12, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      Open Portal <ExternalLink size={12} />
                    </a>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search + Filter */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6B8A65' }} />
          <input
            className="input-field"
            style={{ paddingLeft: 36, borderRadius: 24 }}
            placeholder="Search schemes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {categories.map(c => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              style={{
                padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
                background: filter === c ? '#C4A35A' : 'rgba(196,163,90,0.1)',
                color: filter === c ? '#0A1508' : '#A8C5A0',
                transition: 'all 0.2s',
              }}
            >{c}</button>
          ))}
        </div>
      </div>

      {/* Scheme Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 16 }}>
        {filtered.map((s, i) => (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.06 }}
            whileHover={{ scale: 1.02, y: -4 }}
            className="card card-hover"
            style={{ display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
              <div>
                <span style={{ fontSize: 10, fontWeight: 700, color: '#C4A35A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{s.category}</span>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, fontWeight: 700, color: '#F5ECD7', marginTop: 2 }}>{s.title}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(74,155,63,0.12)', border: '1px solid rgba(74,155,63,0.3)', borderRadius: 20, padding: '3px 8px', flexShrink: 0 }}>
                <CheckCircle size={11} color="#4A9B3F" />
                <span style={{ color: '#4A9B3F', fontSize: 11, fontWeight: 700 }}>{s.match}% Match</span>
              </div>
            </div>

            <p style={{ color: '#A8C5A0', fontSize: 13, lineHeight: 1.6, flex: 1, marginBottom: 14 }}>{s.desc}</p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, background: 'rgba(13,27,10,0.5)', borderRadius: 12, padding: '12px 14px', border: '1px solid rgba(196,163,90,0.1)', marginBottom: 14 }}>
              <div>
                <div style={{ color: '#6B8A65', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Benefit</div>
                <div style={{ color: '#C4A35A', fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IndianRupee size={12} />{s.benefit}
                </div>
              </div>
              <div>
                <div style={{ color: '#6B8A65', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Deadline</div>
                <div style={{ color: '#F5ECD7', fontWeight: 600, fontSize: 13 }}>{s.deadline}</div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#A8C5A0', fontSize: 12 }}>Eligibility: {s.eligibility}</span>
              <a
                href={s.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ padding: '6px 14px', fontSize: 12, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
              >
                Apply Now <ExternalLink size={12} />
              </a>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
