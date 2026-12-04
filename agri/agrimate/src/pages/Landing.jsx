import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight, ScanLine, CloudSun, TrendingUp, Sparkles } from 'lucide-react';
import PublicNavbar from '../components/Public/PublicNavbar';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import WeatherDiorama3D from '../components/ui3d/WeatherDiorama3D';
import AgriBot3D from '../components/ui3d/AgriBot3D';
import fallbackFarmBg from '../assets/dashboard-bg.png';

const HERO_BG =
  'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1920&q=80';
const WHEAT_CARD =
  'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80';
const WHEAT_TALL =
  'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?auto=format&fit=crop&w=500&q=80';

const AVATARS = ['#2E6F40', '#58A85B', '#1B4B2E', '#77B960'];

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(155deg, #123320 0%, #1F4E30 48%, #DCE7D7 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(12px, 2.5vw, 28px)',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
      }}
    >
      {/* Main Floating Botanical Frame */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 1220,
          borderRadius: 28,
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.22)',
          boxShadow: '0 36px 90px -16px rgba(10, 30, 18, 0.55)',
          background: '#173E27',
        }}
      >
        {/* Hero Background Image */}
        <img
          src={HERO_BG}
          alt="Verdant farmland"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = fallbackFarmBg;
          }}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
          }}
        />

        {/* Forest botanical atmospheric overlay */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(135deg, rgba(16, 46, 28, 0.88) 0%, rgba(28, 72, 43, 0.66) 52%, rgba(18, 48, 29, 0.88) 100%)',
          }}
        />

        <PublicNavbar tone="overlay" />

        {/* Responsive Hero Grid */}
        <div
          className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8"
          style={{
            position: 'relative',
            zIndex: 5,
            padding: 'clamp(28px, 4vw, 48px) clamp(20px, 4vw, 44px) 48px',
          }}
        >
          {/* Left Headline & CTAs */}
          <motion.div
            className="lg:col-span-5"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.65 }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.14)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#DFF798',
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 18,
              }}
            >
              <Sparkles size={13} /> Precision Botanical AI Platform
            </span>

            <h1
              style={{
                fontSize: 'clamp(36px, 5vw, 62px)',
                fontWeight: 800,
                color: '#FFFFFF',
                lineHeight: 1.07,
                letterSpacing: '-0.03em',
                marginBottom: 18,
              }}
            >
              Rooted in{' '}
              <span style={{ color: '#CBEF78', fontFamily: "'Playfair Display', serif", fontStyle: 'italic' }}>
                Intelligence,
              </span>
              <br />
              Growing the Future
            </h1>

            <p
              style={{
                color: 'rgba(240, 248, 238, 0.82)',
                fontSize: 15,
                lineHeight: 1.7,
                maxWidth: 440,
                marginBottom: 28,
              }}
            >
              AgriMate AI unites 3D plant diagnostics, live mandi market forecasts, hyperlocal weather alerts, and
              multilingual agronomy into one intuitive workspace.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 28 }}>
              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate('/app/dashboard')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '13px 26px',
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #D9F287, #8CE169)',
                  border: 'none',
                  color: '#113019',
                  fontWeight: 800,
                  fontSize: 14,
                  cursor: 'pointer',
                  boxShadow: '0 14px 30px -8px rgba(140, 225, 105, 0.5)',
                }}
              >
                Enter Dashboard <ArrowUpRight size={16} />
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate('/services')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '13px 22px',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.12)',
                  border: '1.5px solid rgba(255,255,255,0.34)',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                  backdropFilter: 'blur(10px)',
                }}
              >
                Explore Services
              </motion.button>
            </div>

            {/* Farmer Social Proof */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ display: 'flex' }}>
                {AVATARS.map((c, i) => (
                  <div
                    key={i}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: c,
                      border: '2px solid #184229',
                      marginLeft: i === 0 ? 0 : -10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                      color: '#fff',
                    }}
                  >
                    {['RK', 'AS', 'MV', 'PK'][i]}
                  </div>
                ))}
              </div>
              <div>
                <div style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 13 }}>
                  Empowering 50,000+ Farmers
                </div>
                <div style={{ color: 'rgba(230, 244, 226, 0.68)', fontSize: 11 }}>
                  Across 15 states in India
                </div>
              </div>
            </div>
          </motion.div>

          {/* Center Arch Crop Stage */}
          <motion.div
            className="lg:col-span-3 flex justify-center"
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <div
              style={{
                position: 'relative',
                width: 'min(260px, 72vw)',
                height: 380,
                borderRadius: '140px 140px 24px 24px',
                overflow: 'hidden',
                border: '2px solid rgba(255,255,255,0.3)',
                boxShadow: '0 28px 60px rgba(0,0,0,0.45)',
              }}
            >
              <img
                src={WHEAT_TALL}
                alt="Healthy crop stalks"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = fallbackFarmBg;
                }}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'linear-gradient(180deg, transparent 55%, rgba(16, 46, 28, 0.85) 100%)',
                }}
              />
              <div style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}>
                <div style={{ color: '#CBEF78', fontSize: 11, fontWeight: 700 }}>LIVE FIELD TELEMETRY</div>
                <div style={{ color: '#FFFFFF', fontSize: 15, fontWeight: 800 }}>Crop Health &amp; Yield AI</div>
              </div>
            </div>
          </motion.div>

          {/* Right 3D Floating Preview Cards */}
          <motion.div
            className="lg:col-span-4 flex flex-col gap-4"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.12 }}
          >
            <BotanicalCard3D style={{ padding: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <span className="badge-green" style={{ marginBottom: 8 }}>
                    <ScanLine size={11} /> AI Vision Ready
                  </span>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24', lineHeight: 1.3 }}>
                    Instant Disease &amp; Soil Diagnostics
                  </div>
                  <div style={{ fontSize: 12, color: '#5A755E', marginTop: 4 }}>
                    Grad-CAM heatmaps &amp; 13-language voice explanations
                  </div>
                </div>
                <AgriBot3D size={86} />
              </div>
            </BotanicalCard3D>

            <div className="grid grid-cols-2 gap-3">
              <BotanicalCard3D style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#5A755E' }}>Smart Weather</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#153B24', marginTop: 2 }}>28°C</div>
                    <div style={{ fontSize: 11, color: '#2E6F40', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <CloudSun size={12} /> 7-Day Plan
                    </div>
                  </div>
                  <WeatherDiorama3D icon="sun" size={56} />
                </div>
              </BotanicalCard3D>

              <BotanicalCard3D style={{ padding: 0, overflow: 'hidden' }}>
                <img
                  src={WHEAT_CARD}
                  alt="Wheat harvest"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  style={{ width: '100%', height: 64, objectFit: 'cover', display: 'block' }}
                />
                <div style={{ padding: '10px 12px' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#153B24' }}>Mandi Market AI</div>
                  <div style={{ fontSize: 11, color: '#2E6F40', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    <TrendingUp size={11} /> Live MSP &amp; Trends
                  </div>
                </div>
              </BotanicalCard3D>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
