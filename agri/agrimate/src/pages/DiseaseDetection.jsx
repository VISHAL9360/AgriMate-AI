import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ScanLine, CloudUpload, Bug, Shield, CheckCircle,
  AlertTriangle, X, Camera, FlipHorizontal, Eye, Sparkles, Activity,
} from 'lucide-react';
import VoiceBar from '../components/VoiceBar';
import AIPanel from '../components/AIPanel';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import DiseaseScanner3D from '../components/ui3d/DiseaseScanner3D';
import { useLang } from '../i18n/LangContext';
import { analysisApi } from '../api';

const sampleResults = [
  { disease: 'Yellow Rust', crop: 'Wheat', confidence: '94%', severity: 'Medium', color: '#C99A3B' },
  { disease: 'Leaf Blight', crop: 'Cotton', confidence: '91%', severity: 'High', color: '#D64545' },
  { disease: 'Powdery Mildew', crop: 'Mustard', confidence: '88%', severity: 'Low', color: '#2E8B4E' },
];

function isHealthyResult(r) {
  return Boolean(r?.isHealthy) || r?.severity === 'None' || String(r?.disease || '').toLowerCase().includes('healthy');
}

function buildVoiceScript(r) {
  const healthy = isHealthyResult(r);
  const topTreatment = r.treatments?.[0];
  const preventiveText = r.preventive?.length ? `Prevention tips: ${r.preventive.join('. ')}.` : '';

  if (healthy) {
    return `
      Result: ${r.disease}.
      Confidence level: ${r.confidence} percent.
      Your crop looks healthy with no disease detected.
      ${preventiveText}
    `.trim();
  }

  const treatmentText = topTreatment
    ? `Recommended treatment: ${topTreatment.name}${topTreatment.dosage && topTreatment.dosage !== '-' ? `, apply ${topTreatment.dosage}` : ''}${topTreatment.method ? ` by ${topTreatment.method}` : ''}.`
    : 'Consult your local agronomist for targeted treatment.';

  return `
    Disease detected: ${r.disease}.
    Confidence level: ${r.confidence} percent.
    Severity: ${r.severity}.
    Affected area: ${r.affectedArea}.
    ${treatmentText}
    ${preventiveText}
    Act quickly to protect your crop.
  `.trim();
}

function buildExplainText(r) {
  const healthy = isHealthyResult(r);
  const topTreatment = r.treatments?.[0];
  const causeText = r.causes?.length ? ` Likely causes include ${r.causes.join(', ').toLowerCase()}.` : '';
  const preventiveText = r.preventive?.length ? ` To prevent issues going forward: ${r.preventive.join('; ')}.` : '';

  if (healthy) {
    return `Good news! The scan indicates ${r.disease} with ${r.confidence}% confidence. No active disease symptoms were flagged.${preventiveText}`;
  }

  const actionText = topTreatment
    ? ` Recommended immediate treatment: ${topTreatment.name}${topTreatment.dosage && topTreatment.dosage !== '-' ? ` (${topTreatment.dosage})` : ''}${topTreatment.method ? ` — ${topTreatment.method}` : ''}.`
    : ' Consult your local Krishi Vigyan Kendra or agronomist for treatment confirmation.';

  return `The scan detected ${r.disease} with ${r.confidence}% confidence. Estimated affected area is ${r.affectedArea || 'unknown'} with ${r.severity} severity.${causeText}${actionText}${preventiveText}`;
}

function buildNextSteps(r) {
  const healthy = isHealthyResult(r);
  if (healthy) {
    return [
      ...(r.preventive || []),
      'Continue weekly visual monitoring of leaves and stems.',
      'Upload a fresh photo if spots, wilting, or discoloration appear.',
    ];
  }

  const steps = [];
  if (r.treatments?.[0]) {
    const tr = r.treatments[0];
    steps.push(`Apply ${tr.name}${tr.dosage && tr.dosage !== '-' ? ` at ${tr.dosage}` : ''}${tr.method ? ` (${tr.method})` : ''}.`);
  }
  if (r.treatments?.[1]) {
    const tr2 = r.treatments[1];
    steps.push(`Follow up with ${tr2.name}${tr2.dosage && tr2.dosage !== '-' ? ` (${tr2.dosage})` : ''} if symptoms persist.`);
  }
  if (r.preventive?.length) {
    steps.push(...r.preventive);
  }
  steps.push('Take a follow-up photo after 7 days to track recovery.');
  steps.push('Consult your nearest Krishi Vigyan Kendra (KVK) if infection spreads.');
  return steps;
}

function ConfidenceArc({ score = 0, healthy = true }) {
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  const r = 42;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const color = healthy ? '#2E8B4E' : pct >= 70 ? '#D64545' : '#D98C1F';

  return (
    <div style={{ position: 'relative', width: 108, height: 108, flexShrink: 0 }}>
      <svg width={108} height={108} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={54} cy={54} r={r} fill="none" stroke="rgba(23,62,39,0.1)" strokeWidth={9} />
        <motion.circle
          cx={54}
          cy={54}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span style={{ fontSize: 21, fontWeight: 800, color: '#153B24', lineHeight: 1 }}>{pct}%</span>
        <span style={{ fontSize: 10, fontWeight: 700, color: '#6C8471', marginTop: 2 }}>Confidence</span>
      </div>
    </div>
  );
}

export default function DiseaseDetection() {
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [accessMode, setAccessMode] = useState(false);
  const [qualityError, setQualityError] = useState(null);
  const [serviceError, setServiceError] = useState('');
  const [showGradcam, setShowGradcam] = useState(true);
  const { t } = useLang();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const voiceText = result ? buildVoiceScript(result) : '';

  const startCamera = useCallback(async (mode = facingMode) => {
    try {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      alert('Camera permission denied or not available on this device.');
    }
  }, [facingMode]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    setImage(canvas.toDataURL('image/jpeg'));
    setQualityError(null);
    setServiceError('');
    stopCamera();
  };

  const flipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraOpen) startCamera(next);
  };

  const handleFile = (file) => {
    if (!file) return;
    setQualityError(null);
    setServiceError('');
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => setImage(e.target.result);
    reader.readAsDataURL(file);
  };

  const analyze = async ({ skipQuality = false } = {}) => {
    if (!image) return;
    setLoading(true);
    setQualityError(null);
    setServiceError('');
    try {
      const data = await analysisApi.disease(image, { skipQuality });
      setResult(data);
      if (window.speechSynthesis) {
        setTimeout(() => {
          const utt = new SpeechSynthesisUtterance(buildVoiceScript(data));
          utt.lang = 'en-IN';
          utt.rate = 0.92;
          window.speechSynthesis.speak(utt);
        }, 650);
      }
    } catch (err) {
      if (err?.status === 422 || err?.status === 400) {
        setQualityError({
          message: err.message || 'Image did not pass quality validation.',
          quality: err.data?.quality || null,
          recommendation: err.data?.recommendation || 'Capture a sharp, well-lit close-up photo in natural daylight.',
        });
      } else {
        setServiceError(
          err?.message || 'Detection service is currently unavailable. Please verify backend / ML service connectivity and try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const FS = accessMode ? 16 : 14;
  const healthy = result ? isHealthyResult(result) : true;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, minWidth: 0, maxWidth: '100%', overflowX: 'clip' }}>
      {/* ── Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, minWidth: 0 }}>
        <div style={{ minWidth: 0, maxWidth: '100%' }}>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <Sparkles size={12} /> 3D Plant Pathology Lab
          </span>
          <h1 className="section-title" style={{ fontSize: accessMode ? 34 : 28 }}>
            {t('disease')}
          </h1>
          <p className="section-subtitle" style={{ fontSize: FS }}>
            Upload or capture a leaf photo for 3D optical scanning, Grad-CAM localization, and verified treatment advice.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <VoiceBar getText={() => (result ? buildVoiceScript(result) : 'Upload a crop photo to detect disease.')} />
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setAccessMode((v) => !v)}
            className="btn-secondary"
            style={{ padding: '7px 14px', fontSize: 12, borderRadius: 999 }}
          >
            <Eye size={14} color="#2E6F40" /> {accessMode ? t('normal_mode') : t('farmer_mode')}
          </motion.button>
        </div>
      </div>

      {/* ── CAMERA MODAL ── */}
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
              background: 'rgba(14, 40, 25, 0.86)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              padding: 16,
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              style={{
                width: '100%',
                maxWidth: 540,
                borderRadius: 20,
                border: '2px solid rgba(255,255,255,0.35)',
                boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
              }}
            />
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={capturePhoto}
                style={{
                  background: 'linear-gradient(135deg, #7CD45B, #2E6F40)',
                  border: '2px solid #fff',
                  borderRadius: '50%',
                  width: 64,
                  height: 64,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: '0 0 24px rgba(124,212,91,0.5)',
                }}
              >
                <Camera size={26} color="#FFFFFF" />
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={flipCamera}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.3)',
                  borderRadius: '50%',
                  width: 48,
                  height: 48,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#FFFFFF',
                }}
              >
                <FlipHorizontal size={18} />
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={stopCamera}
                style={{
                  background: 'rgba(214,69,69,0.2)',
                  border: '1px solid rgba(214,69,69,0.5)',
                  borderRadius: '50%',
                  width: 48,
                  height: 48,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#FCA5A5',
                }}
              >
                <X size={18} />
              </motion.button>
            </div>
            <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13 }}>
              Center the affected leaf in natural daylight and tap capture
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── STAGE 1: UPLOAD & 3D SPECIMEN PREVIEW ── */}
      {!image && !cameraOpen && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" style={{ minWidth: 0 }}>
          {/* Upload + Camera Actions */}
          <BotanicalCard3D className="lg:col-span-6" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files[0]);
              }}
              onClick={() => document.getElementById('disease-upload').click()}
              style={{
                minHeight: accessMode ? 228 : 206,
                borderRadius: 18,
                border: `2px dashed ${dragging ? '#2E6F40' : 'rgba(46,111,64,0.28)'}`,
                background: dragging ? 'rgba(46,111,64,0.08)' : 'rgba(243,248,241,0.85)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                cursor: 'pointer',
                padding: 20,
                textAlign: 'center',
                transition: 'all 0.2s',
              }}
            >
              <input
                type="file"
                id="disease-upload"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files[0])}
              />
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 16,
                  background: 'rgba(46,111,64,0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CloudUpload size={accessMode ? 30 : 26} color="#1F5132" />
              </div>
              <div style={{ color: '#153B24', fontSize: accessMode ? 17 : 15, fontWeight: 800 }}>
                {t('upload_photo')}
              </div>
              <div style={{ color: '#5A755E', fontSize: 12 }}>
                Drag &amp; drop a leaf photo or browse (JPG, PNG, WebP)
              </div>
              <span className="btn-primary" style={{ padding: '9px 20px', fontSize: 13, borderRadius: 999 }}>
                Choose Leaf Image
              </span>
            </div>

            <button
              onClick={() => startCamera()}
              className="btn-outline"
              style={{ width: '100%', padding: '12px', borderRadius: 14 }}
            >
              <Camera size={17} /> {t('open_camera')} — Take Live Photo
            </button>
          </BotanicalCard3D>

          {/* 3D Interactive Pedestal Stage */}
          <BotanicalCard3D className="lg:col-span-6" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: '#153B24' }}>3D Optical Specimen Stage</span>
              <span className="badge-sage">
                <Activity size={11} /> Ready
              </span>
            </div>
            <DiseaseScanner3D
              scanning={false}
              badgeTitle="3D Leaf Model"
              badgeSub="Upload image to analyze"
              badgeTone="healthy"
              height={264}
            />
          </BotanicalCard3D>
        </div>
      )}

      {/* ── STAGE 2: IMAGE PREVIEW + 3D SCANNER ── */}
      {image && !result && (
        <BotanicalCard3D style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: '#153B24', fontWeight: 800, fontSize: FS + 1 }}>
              🔬 Specimen Ready for 3D Optical Scan
            </span>
            <button
              onClick={() => {
                setImage(null);
                setResult(null);
                setQualityError(null);
                setServiceError('');
              }}
              aria-label="Clear image"
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                background: 'rgba(23,62,39,0.08)',
                border: 'none',
                cursor: 'pointer',
                color: '#173E27',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} />
            </button>
          </div>

          <DiseaseScanner3D
            imageSrc={image}
            scanning={loading}
            badgeTitle={loading ? 'Scanning Leaf Tissue' : 'Specimen Loaded'}
            badgeSub={loading ? 'Evaluating quality & pathology...' : 'Tap Analyze below'}
            badgeTone="healthy"
            height={300}
            showBadge
          />

          {loading && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: '10px',
                borderRadius: 14,
                background: 'rgba(46, 111, 64, 0.08)',
                color: '#1F5132',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: '2.5px solid rgba(46,111,64,0.2)',
                  borderTop: '2.5px solid #2E6F40',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
              AI Vision &amp; Hierarchical Router analyzing leaf lesions...
            </div>
          )}

          {!loading && (
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => analyze()}
              className="btn-primary"
              style={{ width: '100%', padding: accessMode ? '15px 22px' : '13px 20px', fontSize: accessMode ? 16 : 14 }}
            >
              <ScanLine size={18} /> {t('analyze')} Specimen
            </motion.button>
          )}

          {qualityError && (
            <div
              style={{
                background: 'rgba(214, 69, 69, 0.08)',
                border: '1px solid rgba(214, 69, 69, 0.28)',
                borderRadius: 14,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ color: '#B42D2D', fontWeight: 800, fontSize: 13 }}>
                ⚠ Image Rejected by Quality Gate — {qualityError.message}
              </div>
              {qualityError.quality?.issues?.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 18, color: '#3E5946', fontSize: 12, lineHeight: 1.6 }}>
                  {qualityError.quality.issues.map((iss, idx) => (
                    <li key={idx}>{iss}</li>
                  ))}
                </ul>
              )}
              <div style={{ color: '#49684B', fontSize: 12 }}>{qualityError.recommendation}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                <button
                  onClick={() => {
                    setImage(null);
                    setQualityError(null);
                  }}
                  className="btn-primary"
                  style={{ padding: '7px 14px', fontSize: 12 }}
                >
                  Upload Better Photo
                </button>
                <button
                  onClick={() => {
                    setQualityError(null);
                    startCamera();
                  }}
                  className="btn-outline"
                  style={{ padding: '7px 14px', fontSize: 12 }}
                >
                  Retake with Camera
                </button>
              </div>
            </div>
          )}

          {serviceError && (
            <div
              style={{
                background: 'rgba(217, 140, 31, 0.1)',
                border: '1px solid rgba(217, 140, 31, 0.35)',
                borderRadius: 14,
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ color: '#915C10', fontWeight: 800, fontSize: 13 }}>
                ⚠ Detection Unavailable — {serviceError}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button onClick={() => analyze()} className="btn-primary" style={{ padding: '7px 14px', fontSize: 12 }}>
                  Retry Scan
                </button>
                <button
                  onClick={() => {
                    setImage(null);
                    setServiceError('');
                  }}
                  className="btn-secondary"
                  style={{ padding: '7px 14px', fontSize: 12 }}
                >
                  Choose Another Image
                </button>
              </div>
            </div>
          )}
        </BotanicalCard3D>
      )}

      {/* ── STAGE 3: RESULTS ── */}
      <AnimatePresence>
        {result && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Auto-voice Banner */}
            <div
              className="card"
              style={{
                padding: '12px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🔊</span>
                <span style={{ color: '#1F5132', fontSize: 13, fontWeight: 700 }}>{t('voice_started')}</span>
              </div>
              <VoiceBar getText={() => voiceText} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Column: Specimen + Grad-CAM + Top-3 */}
              <div className="lg:col-span-5" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <BotanicalCard3D>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: '#153B24' }}>
                      {result.gradcamOverlay ? 'Grad-CAM Attention Heatmap' : 'Scanned Specimen'}
                    </span>
                    {result.gradcamOverlay && (
                      <button
                        onClick={() => setShowGradcam((v) => !v)}
                        className="btn-outline"
                        style={{ padding: '4px 10px', fontSize: 11, borderRadius: 999 }}
                      >
                        {showGradcam ? 'Show Original' : 'Show Heatmap'}
                      </button>
                    )}
                  </div>
                  <DiseaseScanner3D
                    imageSrc={result.gradcamOverlay && showGradcam ? result.gradcamOverlay : image}
                    badgeTitle={result.disease}
                    badgeSub={`${result.confidence}% Confidence`}
                    badgeTone={healthy ? 'healthy' : 'alert'}
                    height={250}
                  />
                  {result.gradcamOverlay && (
                    <div style={{ color: '#6C8471', fontSize: 11, marginTop: 8, lineHeight: 1.5 }}>
                      Highlighted regions indicate pixels influencing the model — explanation aid only.
                    </div>
                  )}
                </BotanicalCard3D>

                {result.top3?.length > 0 && (
                  <BotanicalCard3D>
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#49684B', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
                      Top Model Predictions
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {result.top3.map((item, idx) => (
                        <div key={idx}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                            <span style={{ color: '#153B24', fontWeight: idx === 0 ? 800 : 600 }}>{item.class}</span>
                            <span style={{ color: '#1F5132', fontWeight: 800 }}>{item.confidence}%</span>
                          </div>
                          <div style={{ height: 7, borderRadius: 999, background: 'rgba(23,62,39,0.08)', overflow: 'hidden' }}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, Number(item.confidence) || 0)}%` }}
                              transition={{ duration: 0.8, delay: idx * 0.08 }}
                              style={{
                                height: '100%',
                                borderRadius: 999,
                                background: idx === 0 ? 'linear-gradient(90deg, #2E6F40, #5BB662)' : 'rgba(46,111,64,0.45)',
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </BotanicalCard3D>
                )}
              </div>

              {/* Right Column: Full Diagnostic Breakdown */}
              <div className="lg:col-span-7" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <BotanicalCard3D>
                  {(() => {
                    const realAI = Boolean(result.usedRealAI ?? result.isRealAI);
                    const accent = healthy ? '#2E8B4E' : '#D64545';
                    const bannerBg = healthy ? 'rgba(46,139,78,0.08)' : 'rgba(214,69,69,0.08)';
                    const bannerBorder = healthy ? 'rgba(46,139,78,0.25)' : 'rgba(214,69,69,0.25)';

                    return (
                      <div style={{ background: bannerBg, border: `1px solid ${bannerBorder}`, borderRadius: 16, padding: 18 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                          <span style={{ color: accent, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                            {healthy ? '✅ Healthy Crop' : `⚠ ${t('disease_detected')}`}
                          </span>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {result.model && <span className="cnn-badge">🧠 {result.architecture || 'MobileNetV2'}</span>}
                            <span className={realAI ? 'badge-green' : 'badge-gold'}>
                              {realAI ? 'Live ML Vision' : 'Simulation Fallback'}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                          <ConfidenceArc score={result.confidence} healthy={healthy} />
                          <div style={{ flex: 1, minWidth: 190 }}>
                            <h2 style={{ fontSize: accessMode ? 22 : 20, fontWeight: 800, color: '#153B24', marginBottom: 10 }}>
                              {result.disease}
                            </h2>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10 }}>
                              <div className="sub-tile" style={{ padding: '8px 10px' }}>
                                <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700 }}>{t('severity')}</div>
                                <div style={{ color: accent, fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>
                                  {!healthy && <AlertTriangle size={13} />} {result.severity}
                                </div>
                              </div>
                              <div className="sub-tile" style={{ padding: '8px 10px' }}>
                                <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700 }}>{t('area_affected')}</div>
                                <div style={{ color: '#153B24', fontWeight: 800, fontSize: 13 }}>{result.affectedArea}</div>
                              </div>
                              {result.predictionStatus && (
                                <div className="sub-tile" style={{ padding: '8px 10px' }}>
                                  <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 700 }}>Verification</div>
                                  <div
                                    style={{
                                      fontWeight: 800,
                                      fontSize: 12,
                                      color: result.predictionStatus === 'Confirmed' ? '#2E8B4E' : '#B87A14',
                                    }}
                                  >
                                    {result.predictionStatus}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {(result.predictionStatus === 'Needs Verification' ||
                          result.predictionStatus === 'Uncertain' ||
                          result.lowConfidence ||
                          result.confidence < 50) && (
                          <div
                            style={{
                              marginTop: 12,
                              padding: '9px 12px',
                              borderRadius: 10,
                              background: 'rgba(201,154,59,0.14)',
                              border: '1px solid rgba(201,154,59,0.32)',
                              color: '#6E4F0E',
                              fontSize: 12,
                              lineHeight: 1.5,
                            }}
                          >
                            ⚠ <strong>{result.predictionStatus || 'Needs Verification'}:</strong>{' '}
                            {result.statusMessage || 'Similar symptoms may occur across other leaf diseases.'}{' '}
                            {result.recommendation || 'Capture another image in natural daylight or verify with an agronomist.'}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Causes */}
                  {result.causes?.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ color: '#805A10', fontSize: 12, fontWeight: 800, marginBottom: 6 }}>Likely Causes</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {result.causes.map((c, i) => (
                          <span key={i} className="badge-gold">
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Treatments */}
                  {result.treatments?.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ color: '#1F5132', fontSize: 13, fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Shield size={15} /> {t('treatment')}
                      </div>
                      {result.treatments.map((tr, i) => (
                        <div key={i} className="sub-tile" style={{ padding: '11px 14px', marginBottom: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span style={{ color: '#153B24', fontSize: accessMode ? 15 : 13, fontWeight: 800 }}>{tr.name}</span>
                            <span className={tr.type === 'Chemical' ? 'badge-gold' : 'badge-green'}>{tr.type}</span>
                          </div>
                          <div style={{ color: '#49684B', fontSize: 12, marginTop: 4 }}>
                            {tr.dosage} · {tr.method}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Symptoms & Differential */}
                  {(result.visualSymptoms?.length > 0 || result.similarDiseases?.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ marginTop: 14 }}>
                      {result.visualSymptoms?.length > 0 && (
                        <div className="sub-tile" style={{ padding: '11px 13px' }}>
                          <div style={{ color: '#1F5132', fontSize: 11, fontWeight: 800, marginBottom: 6 }}>Observed Symptoms</div>
                          {result.visualSymptoms.map((s, idx) => (
                            <div key={idx} style={{ color: '#3E5946', fontSize: 12, lineHeight: 1.55 }}>
                              • {s}
                            </div>
                          ))}
                        </div>
                      )}
                      {result.similarDiseases?.length > 0 && (
                        <div className="sub-tile" style={{ padding: '11px 13px' }}>
                          <div style={{ color: '#916913', fontSize: 11, fontWeight: 800, marginBottom: 6 }}>Similar Diseases</div>
                          {result.similarDiseases.map((d, idx) => (
                            <div key={idx} style={{ color: '#3E5946', fontSize: 12, lineHeight: 1.55 }}>
                              • {d}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Prevention */}
                  {result.preventive?.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ color: '#1F5132', fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
                        {t('prevention')}
                      </div>
                      {result.preventive.map((p, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
                          <CheckCircle size={15} color="#2E8B4E" style={{ marginTop: 2, flexShrink: 0 }} />
                          <span style={{ color: '#3E5946', fontSize: accessMode ? 15 : 13, lineHeight: 1.6 }}>{p}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Limitations & References */}
                  {(result.limitations || result.references?.length > 0) && (
                    <div
                      style={{
                        marginTop: 14,
                        background: 'rgba(23,62,39,0.04)',
                        border: '1px solid rgba(23,62,39,0.1)',
                        borderRadius: 12,
                        padding: '10px 13px',
                        fontSize: 11,
                        color: '#5A755E',
                        lineHeight: 1.6,
                      }}
                    >
                      {result.limitations && (
                        <div>
                          <strong>Limitations:</strong> {result.limitations}
                        </div>
                      )}
                      {result.references?.length > 0 && (
                        <div>
                          <strong>References:</strong> {result.references.join(' · ')}
                        </div>
                      )}
                      {result.freshness?.collectedAt && (
                        <div>
                          <strong>Analyzed:</strong> {new Date(result.freshness.collectedAt).toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                  )}

                  <AIPanel explainText={buildExplainText(result)} nextSteps={buildNextSteps(result)} />

                  <button
                    onClick={() => {
                      setImage(null);
                      setResult(null);
                      window.speechSynthesis?.cancel();
                    }}
                    className="btn-outline"
                    style={{ width: '100%', marginTop: 16 }}
                  >
                    📷 {t('analyze_another')}
                  </button>
                </BotanicalCard3D>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SAMPLE REFERENCE GALLERY ── */}
      {!image && (
        <div>
          <div style={{ color: '#49684B', fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
            Sample Pathology Reference Library:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {sampleResults.map((r, i) => (
              <BotanicalCard3D key={i} style={{ padding: 18 }}>
                <div
                  style={{
                    height: 64,
                    background: 'rgba(46,111,64,0.07)',
                    borderRadius: 12,
                    marginBottom: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Bug size={28} color={r.color} />
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24', marginBottom: 3 }}>{r.disease}</div>
                <div style={{ color: '#5A755E', fontSize: 12, marginBottom: 10 }}>Crop: {r.crop}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ height: 6, width: 90, background: 'rgba(23,62,39,0.08)', borderRadius: 999, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: r.color, borderRadius: 999, width: r.confidence }} />
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: r.color,
                      background: `${r.color}18`,
                      border: `1px solid ${r.color}38`,
                      borderRadius: 999,
                      padding: '2px 9px',
                    }}
                  >
                    {r.severity}
                  </span>
                </div>
              </BotanicalCard3D>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
