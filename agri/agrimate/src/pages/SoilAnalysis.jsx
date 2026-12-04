import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FlaskConical, CloudUpload, CheckCircle, Leaf, Camera, FlipHorizontal, X, Eye } from 'lucide-react';
import VoiceBar from '../components/VoiceBar';
import AIPanel from '../components/AIPanel';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import SoilStrata3D from '../components/ui3d/SoilStrata3D';
import { useLang } from '../i18n/LangContext';
import { analysisApi } from '../api';

function buildVoiceScript(r) {
  const zinc = r.nutrients?.find((n) => n.name?.toLowerCase().includes('zinc'));
  const zincLine = zinc
    ? `Zinc is ${zinc.status?.toLowerCase() || 'low'} at ${zinc.value} percent — ${zinc.msg || 'apply Zinc Sulphate'}.`
    : '';
  return `
    Your soil health score is ${r.healthScore} out of 100.
    Soil pH is ${r.pH}.
    Nitrogen level is ${r.nitrogen} percent.
    Phosphorus is ${r.phosphorus} percent.
    Potassium is ${r.potassium} percent.
    ${zincLine}
    Your soil texture is ${r.texture}.
    Best crops for your soil: ${(r.suitableCrops || []).join(', ')}.
    Recommendations: ${(r.recommendations || []).join('. ')}.
  `.trim();
}

function buildExplainText(r) {
  const zinc = r.nutrients?.find((n) => n.name?.toLowerCase().includes('zinc'));
  const zincNote = zinc ? ` Zinc is ${zinc.status?.toLowerCase() || 'low'} (${zinc.value}%) — ${zinc.msg}.` : '';
  return `Your soil health score is ${r.healthScore} out of 100 (${r.classification || 'Analyzed'}). The pH of ${r.pH} ${
    r.pH >= 6 && r.pH <= 7.5 ? 'is optimal for most crops' : 'may need soil amendment'
  }. Nitrogen is at ${r.nitrogen}%, Phosphorus at ${r.phosphorus}%, and Potassium at ${r.potassium}%.${zincNote} Your soil texture (${r.texture}) supports ${(r.suitableCrops || ['Wheat', 'Mustard']).join(', ')} best this season.`;
}

const nextSteps = [
  'Apply 45 kg Urea per acre before sowing.',
  'Apply 2 bags of DAP fertilizer as basal dose at sowing time.',
  'Apply 10 kg Zinc Sulphate per acre to fix zinc deficiency.',
  'Add 5 tonnes of Farm Yard Manure to improve organic matter.',
  'Get your soil retested after the next harvest season.',
  'Visit Soil Health Card portal (soilhealth.dac.gov.in) for government support.',
];

function Gauge({ value = 0, color, label, size = 116 }) {
  const safeVal = Math.max(0, Math.min(100, Number(value) || 0));
  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ - (circ * safeVal) / 100;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} viewBox="0 0 116 116">
          <circle cx="58" cy="58" r={r} fill="none" stroke="rgba(23,62,39,0.09)" strokeWidth="9" />
          <motion.circle
            cx="58"
            cy="58"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
            style={{ strokeDasharray: circ }}
          />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 20, fontWeight: 800, color: '#153B24', lineHeight: 1 }}>{safeVal}%</span>
        </div>
      </div>
      <div style={{ color: '#49684B', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>{label}</div>
    </div>
  );
}

export default function SoilAnalysis() {
  const [image, setImage] = useState(null);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [accessMode, setAccessMode] = useState(false);
  const { t } = useLang();

  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const startCamera = useCallback(
    async (mode = facingMode) => {
      try {
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } });
        streamRef.current = stream;
        setCameraOpen(true);
        setTimeout(() => {
          if (videoRef.current) videoRef.current.srcObject = stream;
        }, 60);
      } catch {
        alert('Camera not available.');
      }
    },
    [facingMode]
  );

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => streamRef.current?.getTracks().forEach((tr) => tr.stop());
  }, []);

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    setImage(canvas.toDataURL('image/jpeg'));
    setFile(null);
    setErrorMsg('');
    stopCamera();
  };

  const analyze = async () => {
    if (!file && !image) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await analysisApi.soil(file || image);
      setReport(data);
      if (window.speechSynthesis) {
        setTimeout(() => {
          const utt = new SpeechSynthesisUtterance(buildVoiceScript(data));
          utt.lang = 'en-IN';
          utt.rate = 0.92;
          window.speechSynthesis.speak(utt);
        }, 650);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Soil analysis service is unavailable. Please ensure the backend and ML service are running.');
    } finally {
      setLoading(false);
    }
  };

  const FS = accessMode ? 16 : 14;
  const pHPct = report ? ((report.pH - 4) / 6) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <FlaskConical size={12} /> Soil Chemistry &amp; 3D Strata
          </span>
          <h1 className="section-title" style={{ fontSize: accessMode ? 34 : 28 }}>
            {t('soil')}
          </h1>
          <p className="section-subtitle" style={{ fontSize: FS }}>
            Upload or capture a soil photo or Soil Health Card report for AI-driven recommendations.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <VoiceBar getText={() => (report ? buildVoiceScript(report) : 'Upload a soil photo to begin analysis.')} />
          <button
            onClick={() => setAccessMode((v) => !v)}
            className="btn-secondary"
            style={{ padding: '7px 14px', fontSize: 12, borderRadius: 999 }}
          >
            <Eye size={14} color="#2E6F40" /> {accessMode ? t('normal_mode') : t('farmer_mode')}
          </button>
        </div>
      </div>

      {/* Camera modal */}
      <AnimatePresence>
        {cameraOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 200,
              background: 'rgba(14,40,25,0.88)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              padding: 16,
            }}
          >
            <video ref={videoRef} autoPlay playsInline style={{ width: '100%', maxWidth: 520, borderRadius: 18, border: '2px solid rgba(255,255,255,0.35)' }} />
            <div style={{ display: 'flex', gap: 14 }}>
              <button
                onClick={capturePhoto}
                style={{
                  background: 'linear-gradient(135deg,#7CD45B,#2E6F40)',
                  border: '2px solid #fff',
                  borderRadius: '50%',
                  width: 62,
                  height: 62,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Camera size={24} color="#fff" />
              </button>
              <button
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startCamera(next);
                }}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.3)',
                  borderRadius: '50%',
                  width: 46,
                  height: 46,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#fff',
                }}
              >
                <FlipHorizontal size={18} />
              </button>
              <button
                onClick={stopCamera}
                style={{
                  background: 'rgba(214,69,69,0.2)',
                  border: '1px solid rgba(214,69,69,0.5)',
                  borderRadius: '50%',
                  width: 46,
                  height: 46,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#FCA5A5',
                }}
              >
                <X size={18} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Upload / 3D Strata Sidebar */}
        <div className={report ? 'lg:col-span-4' : 'lg:col-span-5'} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <BotanicalCard3D>
            <div style={{ fontSize: accessMode ? 18 : 16, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>
              {t('upload_soil')}
            </div>

            <div
              onClick={() => document.getElementById('soil-upload').click()}
              style={{
                border: `2px dashed ${file || image ? '#2E6F40' : 'rgba(46,111,64,0.28)'}`,
                borderRadius: 16,
                padding: '22px 14px',
                textAlign: 'center',
                cursor: 'pointer',
                background: 'rgba(243,248,241,0.85)',
                marginBottom: 12,
              }}
            >
              <input
                type="file"
                id="soil-upload"
                accept=".pdf,.jpg,.png"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const picked = e.target.files[0];
                  if (picked) {
                    setFile(picked);
                    setErrorMsg('');
                    if (picked.type?.startsWith('image/')) {
                      const reader = new FileReader();
                      reader.onload = (ev) => setImage(ev.target.result);
                      reader.readAsDataURL(picked);
                    } else {
                      setImage(null);
                    }
                  }
                }}
              />
              {image ? (
                <img src={image} alt="soil" style={{ maxHeight: 140, maxWidth: '100%', borderRadius: 10, objectFit: 'cover', margin: '0 auto' }} />
              ) : (
                <CloudUpload size={36} color="#2E6F40" style={{ margin: '0 auto 8px' }} />
              )}
              <div style={{ color: '#153B24', fontSize: accessMode ? 15 : 13, fontWeight: 700, marginTop: 8 }}>
                {file ? file.name : image ? 'camera-capture.jpg' : 'Click to upload soil photo / PDF'}
              </div>
              <div style={{ color: '#6C8471', fontSize: 11, marginTop: 3 }}>PDF, JPG, PNG (max 5MB)</div>
            </div>

            <button onClick={() => startCamera()} className="btn-outline" style={{ width: '100%', marginBottom: 10 }}>
              <Camera size={16} /> {t('open_camera')}
            </button>

            <button onClick={analyze} disabled={(!file && !image) || loading} className="btn-primary" style={{ width: '100%' }}>
              {loading ? (
                <>
                  <div style={{ width: 15, height: 15, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTop: '2px solid #fff', animation: 'spin 0.8s linear infinite' }} />
                  {t('analyzing')}
                </>
              ) : (
                <>
                  <FlaskConical size={16} /> {t('analyze')}
                </>
              )}
            </button>

            {errorMsg && (
              <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(214,69,69,0.1)', border: '1px solid rgba(214,69,69,0.28)', color: '#B42D2D', fontSize: 12, fontWeight: 600 }}>
                ⚠ {errorMsg}
              </div>
            )}
          </BotanicalCard3D>

          <BotanicalCard3D>
            <SoilStrata3D
              nitrogen={report?.nitrogen ?? 65}
              phosphorus={report?.phosphorus ?? 42}
              potassium={report?.potassium ?? 78}
              pH={report?.pH ?? 6.8}
              texture={report?.texture ?? 'Loamy Sample'}
            />
          </BotanicalCard3D>
        </div>

        {/* Results / Empty State */}
        <div className={report ? 'lg:col-span-8' : 'lg:col-span-7'}>
          {report ? (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ color: '#1F5132', fontSize: 13, fontWeight: 700 }}>🔊 {t('voice_started')}</span>
                <VoiceBar getText={() => buildVoiceScript(report)} />
              </div>

              <BotanicalCard3D>
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <Gauge value={report.healthScore} color="#2E8B4E" label={t('soil_health')} size={108} />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ color: '#153B24', fontSize: accessMode ? 17 : 15, fontWeight: 800, marginBottom: 6 }}>
                      pH: <span style={{ color: '#2E8B4E' }}>{report.pH}</span>{' '}
                      <span className="badge-green" style={{ marginLeft: 6 }}>Optimal</span>
                    </div>
                    <div style={{ color: '#49684B', fontSize: 13, marginBottom: 10 }}>
                      Texture: <strong style={{ color: '#153B24' }}>{report.texture}</strong>
                    </div>
                    <div style={{ color: '#5A755E', fontSize: 11, fontWeight: 700, marginBottom: 6 }}>{t('suitable_crops')}:</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(report.suitableCrops || []).map((c) => (
                        <span key={c} className="badge-green">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </BotanicalCard3D>

              <BotanicalCard3D>
                <div style={{ display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: 16 }}>
                  <Gauge value={report.nitrogen} color="#2E8B4E" label="Nitrogen (N)" />
                  <Gauge value={report.phosphorus} color="#D98C1F" label="Phosphorus (P)" />
                  <Gauge value={report.potassium} color="#2C7DA0" label="Potassium (K)" />
                </div>
              </BotanicalCard3D>

              <BotanicalCard3D>
                <div style={{ color: '#49684B', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Soil pH Level</div>
                <div style={{ fontSize: accessMode ? 28 : 24, fontWeight: 800, color: '#153B24', marginBottom: 10 }}>{report.pH}</div>
                <div style={{ height: 10, borderRadius: 999, background: 'linear-gradient(90deg,#D64545 0%,#D98C1F 40%,#2E8B4E 65%,#2C7DA0 100%)', marginBottom: 8, position: 'relative' }}>
                  <div
                    style={{
                      position: 'absolute',
                      top: -4,
                      width: 12,
                      height: 18,
                      background: '#FFFFFF',
                      border: '2px solid #153B24',
                      borderRadius: 4,
                      left: `${Math.max(0, Math.min(100, pHPct))}%`,
                      transform: 'translateX(-50%)',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6C8471', fontSize: 11, fontWeight: 600 }}>
                  <span>Acidic (4)</span>
                  <span>Neutral (7)</span>
                  <span>Alkaline (10)</span>
                </div>
              </BotanicalCard3D>

              {report.nutrients?.length > 0 && (
                <BotanicalCard3D>
                  <div style={{ fontSize: accessMode ? 18 : 16, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>
                    {t('nutrient_levels')}
                  </div>
                  {report.nutrients.map((n) => (
                    <div key={n.name} style={{ marginBottom: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5, gap: 8, flexWrap: 'wrap' }}>
                        <div>
                          <span style={{ color: '#153B24', fontSize: accessMode ? 15 : 13, fontWeight: 700 }}>{n.name}</span>
                          <span style={{ color: '#5A755E', fontSize: 12, marginLeft: 8 }}>{n.msg}</span>
                        </div>
                        <span style={{ color: n.color, fontWeight: 800, fontSize: 12 }}>{n.status}</span>
                      </div>
                      <div style={{ height: 8, background: 'rgba(23,62,39,0.08)', borderRadius: 999, overflow: 'hidden' }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${n.value}%` }}
                          transition={{ duration: 0.9 }}
                          style={{ height: '100%', background: n.color, borderRadius: 999 }}
                        />
                      </div>
                    </div>
                  ))}
                </BotanicalCard3D>
              )}

              <BotanicalCard3D>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Leaf size={17} color="#2E6F40" />
                  <span style={{ fontSize: accessMode ? 18 : 16, fontWeight: 800, color: '#153B24' }}>{t('fertilizer_rec')}</span>
                </div>
                {(report.recommendations || []).map((r, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 9, alignItems: 'flex-start' }}>
                    <CheckCircle size={15} color="#2E8B4E" style={{ marginTop: 2, flexShrink: 0 }} />
                    <span style={{ color: '#3E5946', fontSize: accessMode ? 15 : 13, lineHeight: 1.6 }}>{r}</span>
                  </div>
                ))}
                <AIPanel explainText={buildExplainText(report)} nextSteps={nextSteps} />
              </BotanicalCard3D>
            </motion.div>
          ) : (
            <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 380, textAlign: 'center' }}>
              <div
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 22,
                  background: 'rgba(46,111,64,0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 16,
                }}
              >
                <FlaskConical size={34} color="#2E6F40" />
              </div>
              <div style={{ fontSize: accessMode ? 20 : 18, fontWeight: 800, color: '#153B24', marginBottom: 6 }}>
                Upload a soil photo or Soil Health Card
              </div>
              <div style={{ color: '#5A755E', fontSize: 13, maxWidth: 360, lineHeight: 1.6 }}>
                Inspect soil texture, pH balance, macro-nutrients, and tailored organic fertilizer guidance.
              </div>
            </BotanicalCard3D>
          )}
        </div>
      </div>
    </div>
  );
}
