import { motion } from 'framer-motion';
import PublicNavbar from '../components/Public/PublicNavbar';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import { ArrowUpRight, Target, Eye, Leaf } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../i18n/LangContext';

export default function About() {
  const navigate = useNavigate();
  const { t } = useLang();

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(165deg, #E5EFE2 0%, #F6F9F4 52%, #E3EDE0 100%)',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <PublicNavbar />

      <div style={{ padding: 'clamp(36px, 5vw, 68px) 24px', maxWidth: 980, margin: '0 auto', flex: 1, width: '100%' }}>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <span className="badge-green" style={{ marginBottom: 14 }}>
            <Leaf size={12} /> About AgriMate AI
          </span>
          <h1 className="section-title" style={{ fontSize: 'clamp(32px, 5vw, 52px)', marginBottom: 18 }}>
            {t('about_title')}
          </h1>
          <p style={{ fontSize: 17, color: '#3E5946', lineHeight: 1.75, marginBottom: 42, maxWidth: 780 }}>
            {t('about_desc')}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6" style={{ marginBottom: 44 }}>
          <BotanicalCard3D style={{ padding: 28 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'rgba(46,111,64,0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Target size={22} color="#1F5132" />
            </div>
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#153B24', marginBottom: 10 }}>{t('our_mission')}</h3>
            <p style={{ color: '#49684B', lineHeight: 1.7, fontSize: 14 }}>{t('mission_text')}</p>
          </BotanicalCard3D>

          <BotanicalCard3D variant="forest" style={{ padding: 28 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'rgba(255,255,255,0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Eye size={22} color="#CBEF78" />
            </div>
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', marginBottom: 10 }}>{t('our_vision')}</h3>
            <p style={{ color: 'rgba(235,246,232,0.84)', lineHeight: 1.7, fontSize: 14 }}>{t('vision_text')}</p>
          </BotanicalCard3D>
        </div>

        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => navigate('/auth?mode=signup')}
          className="btn-primary"
          style={{ padding: '14px 28px', fontSize: 15, borderRadius: 999 }}
        >
          {t('join_mission')} <ArrowUpRight size={18} />
        </motion.button>
      </div>
    </div>
  );
}
