import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import PublicNavbar from '../components/Public/PublicNavbar';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import { ShieldAlert, TrendingUp, Cloud, BookOpen, ArrowUpRight, Sparkles } from 'lucide-react';
import { useLang } from '../i18n/LangContext';

export default function Services() {
  const { t } = useLang();
  const navigate = useNavigate();

  const services = [
    { icon: ShieldAlert, titleKey: 'svc1_title', descKey: 'svc1_desc', path: '/app/disease', tag: 'Computer Vision 3D' },
    { icon: TrendingUp, titleKey: 'svc2_title', descKey: 'svc2_desc', path: '/app/market', tag: 'Mandi & MSP' },
    { icon: Cloud, titleKey: 'svc3_title', descKey: 'svc3_desc', path: '/app/weather', tag: 'Irrigation AI' },
    { icon: BookOpen, titleKey: 'svc4_title', descKey: 'svc4_desc', path: '/app/schemes', tag: 'Subsidies' },
  ];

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

      <div style={{ padding: 'clamp(36px, 5vw, 68px) 24px', maxWidth: 1080, margin: '0 auto', flex: 1, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 48 }}>
          <span className="badge-green" style={{ marginBottom: 12 }}>
            <Sparkles size={12} /> Intelligent Farm Suite
          </span>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="section-title"
            style={{ fontSize: 'clamp(32px, 5vw, 48px)', marginBottom: 14 }}
          >
            {t('our_services')}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            style={{ fontSize: 16, color: '#49684B', maxWidth: 620, margin: '0 auto', lineHeight: 1.6 }}
          >
            {t('services_subtitle')}
          </motion.p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {services.map((s, i) => (
            <motion.div
              key={s.titleKey}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: i * 0.04 }}
            >
              <BotanicalCard3D
                onClick={() => navigate(s.path)}
                style={{ padding: 28, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 15,
                        background: 'linear-gradient(135deg, rgba(46,111,64,0.14), rgba(91,182,98,0.18))',
                        border: '1px solid rgba(46,111,64,0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <s.icon size={24} color="#1F5132" />
                    </div>
                    <span className="badge-sage">{s.tag}</span>
                  </div>
                  <h3 style={{ fontSize: 20, fontWeight: 800, marginBottom: 10, color: '#153B24' }}>{t(s.titleKey)}</h3>
                  <p style={{ color: '#49684B', lineHeight: 1.65, fontSize: 14 }}>{t(s.descKey)}</p>
                </div>
                <div
                  style={{
                    marginTop: 20,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    color: '#2E6F40',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  Launch Tool <ArrowUpRight size={14} />
                </div>
              </BotanicalCard3D>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
