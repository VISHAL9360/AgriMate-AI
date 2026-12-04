import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Calendar, Sprout, FlaskConical,
  ScanLine, Bug, TrendingUp, PiggyBank, Building2,
  Bot, LogOut, Leaf, CloudSun, Users, Bell, User,
  Sparkles, ArrowRight, ChevronLeft, ChevronRight, X,
} from 'lucide-react';
import { useLang } from '../../i18n/LangContext';
import { useAuth } from '../../context/AuthContext';

export default function Sidebar({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLang();
  const { logout } = useAuth();
  const [showConfirm, setShowConfirm] = useState(false);

  const NAV_SECTIONS = [
    {
      title: 'Core Farm',
      items: [
        { icon: LayoutDashboard, label: t('dashboard'), path: '/app/dashboard' },
        { icon: ScanLine, label: t('disease'), path: '/app/disease' },
        { icon: Sparkles, label: t('copilot'), path: '/app/copilot' },
        { icon: Bot, label: t('assistant'), path: '/app/assistant' },
        { icon: TrendingUp, label: t('market'), path: '/app/market' },
      ],
    },
    {
      title: 'Agronomy & Plan',
      items: [
        { icon: FlaskConical, label: t('soil'), path: '/app/soil' },
        { icon: Sprout, label: t('seeds'), path: '/app/seeds' },
        { icon: Bug, label: 'Pest Forecasting', path: '/app/pests' },
        { icon: CloudSun, label: t('weather'), path: '/app/weather' },
        { icon: PiggyBank, label: t('profit'), path: '/app/profit' },
      ],
    },
    {
      title: 'Community & More',
      items: [
        { icon: Building2, label: t('schemes'), path: '/app/schemes' },
        { icon: Calendar, label: t('calendar'), path: '/app/calendar' },
        { icon: Users, label: t('community'), path: '/app/community' },
        { icon: Bell, label: t('notifications'), path: '/app/notifications' },
        { icon: User, label: t('profile'), path: '/app/profile' },
      ],
    },
  ];

  const handleNav = (path) => {
    navigate(path);
    if (onCloseMobile) onCloseMobile();
  };

  const width = collapsed ? 82 : 246;

  const renderSidebarBody = (isMobile = false) => {
    const isCompact = !isMobile && collapsed;
    return (
      <div
        style={{
          width: isMobile ? 270 : width,
          height: isMobile ? '100vh' : 'calc(100vh - 24px)',
          borderRadius: isMobile ? '0 24px 24px 0' : 24,
          background: 'linear-gradient(175deg, #173E27 0%, #1F5132 52%, #29663E 100%)',
          border: '1px solid rgba(255,255,255,0.14)',
          boxShadow: '0 24px 54px -12px rgba(14, 40, 25, 0.45), inset 0 1px 0 rgba(255,255,255,0.16)',
          display: 'flex',
          flexDirection: 'column',
          padding: isCompact ? '16px 10px 12px' : '16px 12px 14px',
          color: '#F7FAF4',
          overflow: 'hidden',
          transition: 'width 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Brand Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: isCompact ? 'center' : 'space-between',
            gap: 10,
            padding: isCompact ? '0 0 12px' : '2px 4px 12px',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            marginBottom: 10,
            flexShrink: 0,
          }}
        >
          <button
            onClick={() => handleNav('/')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              textAlign: 'left',
              padding: 0,
              minWidth: 0,
            }}
            title="AgriMate AI Home"
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #7CD45B 0%, #3F964A 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 18px rgba(12, 34, 20, 0.35), inset 0 1px 0 rgba(255,255,255,0.4)',
                flexShrink: 0,
              }}
            >
              <Leaf size={20} color="#10311C" strokeWidth={2.4} />
            </div>
            {!isCompact && (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF', lineHeight: 1.1 }}>
                  AgriMate
                </div>
                <div style={{ fontSize: 10, color: 'rgba(226, 240, 224, 0.72)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Smart Farming. Better Tomorrow.
                </div>
              </div>
            )}
          </button>

          {isMobile ? (
            <button
              onClick={onCloseMobile}
              aria-label="Close navigation"
              style={{
                width: 32, height: 32, borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)',
                background: 'rgba(255,255,255,0.08)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          ) : (
            !isCompact && onToggleCollapse && (
              <button
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                style={{
                  width: 28, height: 28, borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.8)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
                }}
              >
                <ChevronLeft size={15} />
              </button>
            )
          )}
        </div>

        {isCompact && onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            style={{
              width: 34, height: 28, margin: '0 auto 10px', borderRadius: 9,
              border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.09)',
              color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
            }}
          >
            <ChevronRight size={15} />
          </button>
        )}

        {/* Navigation Links */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: isCompact ? 0 : 2, paddingBottom: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {!isCompact && (
                <div style={{
                  fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em',
                  color: 'rgba(220, 236, 218, 0.5)', padding: '2px 10px 4px',
                }}>
                  {section.title}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {section.items.map(({ icon: Icon, label, path }) => {
                  const active = location.pathname === path;
                  return (
                    <motion.button
                      key={path}
                      onClick={() => handleNav(path)}
                      whileHover={{ x: isCompact ? 0 : 3 }}
                      whileTap={{ scale: 0.98 }}
                      title={label}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isCompact ? 'center' : 'flex-start',
                        gap: 10,
                        padding: isCompact ? '8px' : '7px 10px',
                        borderRadius: 12,
                        border: active ? '1px solid rgba(255,255,255,0.32)' : '1px solid transparent',
                        cursor: 'pointer',
                        background: active
                          ? 'linear-gradient(90deg, rgba(255,255,255,0.94) 0%, rgba(235,244,232,0.88) 100%)'
                          : 'transparent',
                        color: active ? '#153B24' : 'rgba(239, 247, 238, 0.86)',
                        fontSize: 12.5,
                        fontWeight: active ? 700 : 500,
                        boxShadow: active ? '0 10px 22px -8px rgba(10, 28, 16, 0.4)' : 'none',
                        transition: 'background 0.2s, color 0.2s',
                        textAlign: 'left',
                      }}
                    >
                      <span
                        style={{
                          width: 25,
                          height: 25,
                          borderRadius: 8,
                          background: active ? 'rgba(31, 81, 50, 0.12)' : 'rgba(255,255,255,0.08)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={14} color={active ? '#1F5132' : '#B7DEB7'} strokeWidth={active ? 2.3 : 1.9} />
                      </span>
                      {!isCompact && (
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {label}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Promo Card (matching AgriCare sidebar bottom card) */}
        {!isCompact && (
          <div
            style={{
              marginTop: 8,
              borderTop: '1px solid rgba(255,255,255,0.1)',
              paddingTop: 10,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                borderRadius: 14,
                padding: '10px 12px',
                background: 'linear-gradient(145deg, rgba(255,255,255,0.12) 0%, rgba(16, 48, 28, 0.55) 100%)',
                border: '1px solid rgba(255,255,255,0.15)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 7 }}>
                <div
                  style={{
                    width: 30, height: 30, borderRadius: 9,
                    background: 'linear-gradient(135deg, #8AD862, #469B4E)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}
                >
                  <Sprout size={16} color="#123620" />
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.2 }}>
                    Grow More With AgriMate
                  </div>
                  <div style={{ fontSize: 10, color: 'rgba(232,244,230,0.72)' }}>
                    AI Yield &amp; Seed Planner
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleNav('/app/seeds')}
                style={{
                  width: '100%', padding: '6px 10px', borderRadius: 9,
                  background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.2)',
                  color: '#FFFFFF', fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
              >
                Explore Seed AI <ArrowRight size={12} />
              </button>
            </div>
          </div>
        )}

        {/* Sign Out */}
        <button
          onClick={() => setShowConfirm(true)}
          title="Sign Out"
          style={{
            marginTop: 10,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isCompact ? 'center' : 'flex-start',
            gap: 10,
            padding: '9px 12px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(255,255,255,0.06)',
            color: '#FCA5A5',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <LogOut size={16} />
          {!isCompact && <span>{t('sign_out')}</span>}
        </button>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className="hidden lg:block"
        style={{
          position: 'fixed',
          left: 12,
          top: 12,
          zIndex: 50,
        }}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCloseMobile}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 120,
              background: 'rgba(15, 38, 24, 0.45)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
            }}
          >
            <motion.div
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={{ type: 'spring', stiffness: 340, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderSidebarBody(true)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sign-out confirmation modal */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(15, 38, 24, 0.48)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
            }}
            onClick={() => setShowConfirm(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'rgba(252, 253, 249, 0.98)',
                border: '1px solid rgba(23, 62, 39, 0.14)',
                borderRadius: 24,
                padding: '28px 30px',
                width: '100%',
                maxWidth: 340,
                textAlign: 'center',
                boxShadow: '0 28px 64px -16px rgba(15, 38, 24, 0.35)',
              }}
            >
              <div style={{ fontSize: 36, marginBottom: 8 }}>🌿</div>
              <div style={{ color: '#153B24', fontSize: 18, fontWeight: 800, marginBottom: 6 }}>
                Sign Out of AgriMate?
              </div>
              <div style={{ color: '#5A755E', fontSize: 13, marginBottom: 22 }}>
                Your farm workspace and preferences will stay safely saved.
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => setShowConfirm(false)}
                  className="btn-secondary"
                  style={{ flex: 1, padding: '10px' }}
                >
                  {t('cancel')}
                </button>
                <button
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 14,
                    background: '#D64545',
                    border: 'none',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Yes, Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
