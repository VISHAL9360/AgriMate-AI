import { Suspense, useState } from 'react';
import { Outlet, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import VoiceBar from '../VoiceBar';
import FloatingBotanicalDecor from '../ui3d/FloatingBotanicalDecor';
import { Volume2, X } from 'lucide-react';
import { useLang } from '../../i18n/LangContext';
import fallbackFarmBg from '../../assets/dashboard-bg.png';

const HERO_MISTY_FARM =
  'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1920&q=80';

function Spinner() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh', gap: 12 }}>
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          border: '3px solid rgba(46,111,64,0.16)',
          borderTop: '3px solid #2E6F40',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <span style={{ fontSize: 12, fontWeight: 600, color: '#49684B' }}>Preparing workspace...</span>
    </div>
  );
}

function GlobalAIBar() {
  const [open, setOpen] = useState(false);
  const { t } = useLang();
  const getPageText = () => document.body.innerText.slice(0, 2000);

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 45,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 10,
      }}
    >
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            style={{
              background: 'rgba(252, 253, 249, 0.96)',
              border: '1px solid rgba(23, 62, 39, 0.14)',
              borderRadius: 20,
              padding: '16px 18px',
              backdropFilter: 'blur(18px)',
              boxShadow: '0 24px 48px -12px rgba(21, 59, 36, 0.25)',
              minWidth: 268,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ color: '#173E27', fontSize: 13, fontWeight: 800 }}>🎙 {t('ai_assistant')}</span>
              <button
                onClick={() => setOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6C8471', padding: 2 }}
              >
                <X size={15} />
              </button>
            </div>
            <p style={{ color: '#49684B', fontSize: 12, lineHeight: 1.55, margin: '0 0 12px' }}>
              {t('explain_page')} — tap play to listen in your selected language.
            </p>
            <VoiceBar getText={getPageText} />
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          border: '1px solid rgba(255,255,255,0.28)',
          cursor: 'pointer',
          background: 'linear-gradient(135deg, #173E27 0%, #2E6F40 100%)',
          boxShadow: '0 14px 28px -8px rgba(21, 59, 36, 0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        title={t('explain_page')}
      >
        <Volume2 size={19} color="#F7FAF4" />
      </motion.button>
    </div>
  );
}

export default function Layout() {
  const location = useLocation();
  const { isAuthenticated, loading } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/auth" replace />;

  const sidebarOffset = collapsed ? 102 : 266;

  return (
    <div
      style={{
        minHeight: '100vh',
        position: 'relative',
        background: 'linear-gradient(165deg, #E5EFE2 0%, #F4F7F1 42%, #E8F0E5 100%)',
      }}
    >
      {/* Top Misty Botanical Farm Backdrop */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 390,
          zIndex: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
      >
        <img
          src={HERO_MISTY_FARM}
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = fallbackFarmBg;
          }}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center 38%',
            opacity: 0.46,
            filter: 'saturate(1.12) brightness(1.04)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(235, 243, 232, 0.35) 0%, rgba(238, 244, 236, 0.72) 55%, #F2F6F0 100%)',
          }}
        />
      </div>

      {/* Subtle Botanical Leaves & Ambient Depth */}
      <FloatingBotanicalDecor />

      {/* UI Layer */}
      <div style={{ position: 'relative', zIndex: 2 }}>
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />

        <Topbar
          sidebarWidth={sidebarOffset}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <GlobalAIBar />

        <main
          className="app-main"
          style={{
            marginLeft: sidebarOffset,
            minHeight: 'calc(100vh - 68px)',
            overflowX: 'clip',
            transition: 'margin-left 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              style={{ padding: '10px clamp(14px, 2.5vw, 24px) 84px', maxWidth: 1440, margin: '0 auto', minWidth: 0 }}
            >
              <Suspense fallback={<Spinner />}>
                <Outlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
