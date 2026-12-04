import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, CheckCircle, ChevronRight, IndianRupee, ShieldCheck, ExternalLink, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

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

  const filtered = schemes.filter(
    (s) =>
      (filter === 'All' || s.category === filter) &&
      (s.title.toLowerCase().includes(search.toLowerCase()) || s.desc.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div>
        <span className="badge-green" style={{ marginBottom: 8 }}>
          <ShieldCheck size={12} /> Matched Subsidies &amp; Portals
        </span>
        <h1 className="section-title">Government Schemes &amp; Subsidies</h1>
        <p className="section-subtitle">Matched benefits based on your farmer profile</p>
      </div>

      {/* Match Banner */}
      <BotanicalCard3D
        variant="forest"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          flexWrap: 'wrap',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 1, minWidth: 240 }}>
          <div style={{ width: 58, height: 58, borderRadius: 16, background: 'rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <ShieldCheck size={28} color="#CBEF78" />
          </div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#FFFFFF' }}>
              You are eligible for ₹1.2 Lakhs in benefits
            </div>
            <div style={{ color: 'rgba(232,244,230,0.8)', fontSize: 13, marginTop: 4 }}>
              Based on your profile ({area} acres, {state}, {crops}), {schemes.length} central schemes are matched below.
            </div>
          </div>
        </div>
        <button
          onClick={() => setBatchOpen(true)}
          style={{
            padding: '11px 20px',
            borderRadius: 999,
            border: 'none',
            background: 'linear-gradient(135deg, #D9F287, #8CE169)',
            color: '#113019',
            fontWeight: 800,
            fontSize: 13,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          Apply for All <ChevronRight size={15} />
        </button>
      </BotanicalCard3D>

      {/* Batch Modal */}
      <AnimatePresence>
        {batchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 300,
              background: 'rgba(14,40,25,0.52)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 18,
            }}
            onClick={() => setBatchOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 560,
                background: 'rgba(252,253,249,0.98)',
                border: '1px solid rgba(23,62,39,0.14)',
                borderRadius: 22,
                padding: 24,
                maxHeight: '85vh',
                overflowY: 'auto',
                boxShadow: '0 28px 64px -16px rgba(14,40,25,0.4)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24' }}>Official Application Portals</div>
                <button onClick={() => setBatchOpen(false)} style={{ background: 'none', border: 'none', color: '#5A755E', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
              <p style={{ color: '#49684B', fontSize: 13, lineHeight: 1.6, marginBottom: 14 }}>
                Keep your Aadhaar, land record (Khata/Khasra), and bank passbook ready. Open each official portal below or apply via your nearest Common Service Centre (CSC):
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {schemes.map((s) => (
                  <div key={s.id} className="sub-tile" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '11px 14px' }}>
                    <div>
                      <div style={{ color: '#153B24', fontSize: 13, fontWeight: 800 }}>{s.title}</div>
                      <div style={{ color: '#6C8471', fontSize: 11 }}>
                        {s.benefit} · Deadline: {s.deadline}
                      </div>
                    </div>
                    <a
                      href={s.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                      style={{ padding: '7px 13px', fontSize: 12, textDecoration: 'none' }}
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
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6C8471' }} />
          <input className="input-field" style={{ paddingLeft: 38, borderRadius: 999 }} placeholder="Search schemes..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: '1px solid rgba(23,62,39,0.1)',
                background: filter === c ? '#1F5132' : 'rgba(255,255,255,0.85)',
                color: filter === c ? '#FFFFFF' : '#49684B',
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Scheme Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((s, i) => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 10 }}>
                <div>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#2E6F40', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.category}</span>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#153B24', marginTop: 2 }}>{s.title}</div>
                </div>
                <span className="badge-green" style={{ flexShrink: 0 }}>
                  <CheckCircle size={11} /> {s.match}% Match
                </span>
              </div>

              <p style={{ color: '#49684B', fontSize: 13, lineHeight: 1.6, flex: 1, marginBottom: 14 }}>{s.desc}</p>

              <div className="sub-tile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '12px 14px', marginBottom: 14 }}>
                <div>
                  <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Benefit</div>
                  <div style={{ color: '#1F5132', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 3 }}>
                    <IndianRupee size={13} />
                    {s.benefit}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Deadline</div>
                  <div style={{ color: '#153B24', fontWeight: 700, fontSize: 13 }}>{s.deadline}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ color: '#5A755E', fontSize: 12 }}>Eligibility: {s.eligibility}</span>
                <a href={s.portalUrl} target="_blank" rel="noopener noreferrer" className="btn-primary" style={{ padding: '7px 14px', fontSize: 12, textDecoration: 'none' }}>
                  Apply Now <ExternalLink size={12} />
                </a>
              </div>
            </BotanicalCard3D>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
