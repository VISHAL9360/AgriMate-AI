import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search, Bell, Bot, Globe, ChevronDown, Check, Menu, Sparkles, ArrowRight, X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLang } from '../../i18n/LangContext';
import { useAuth } from '../../context/AuthContext';
import { notificationsApi } from '../../api';

const QUICK_SEARCH = [
  { label: 'Plant Disease Detection', sub: 'Scan leaf images & inspect Grad-CAM', path: '/app/disease' },
  { label: 'Crop Market Prices', sub: 'Live mandi rates & MSP comparison', path: '/app/market' },
  { label: 'Weather & Irrigation', sub: '7-day forecast & rain alerts', path: '/app/weather' },
  { label: 'Soil Health Analysis', sub: 'NPK gauges, pH & fertilizer tips', path: '/app/soil' },
  { label: 'Seed Recommendation', sub: 'Best crop & seed varieties for season', path: '/app/seeds' },
  { label: 'Pest Forecasting', sub: 'Seasonal risk & outbreak triggers', path: '/app/pests' },
  { label: 'AI Copilot Chat', sub: 'Ask AgriMate AI anything', path: '/app/copilot' },
  { label: 'Profit Prediction', sub: 'ROI & cost breakdown calculator', path: '/app/profit' },
  { label: 'Government Schemes', sub: 'PM-Kisan, PMFBY & subsidies', path: '/app/schemes' },
  { label: 'Farm Calendar', sub: 'Tasks & irrigation reminders', path: '/app/calendar' },
  { label: 'Farmer Community', sub: 'Connect with agronomists & growers', path: '/app/community' },
  { label: 'Profile & Settings', sub: 'Manage farm location & account', path: '/app/profile' },
];

export default function Topbar({ sidebarWidth = 266, onOpenMobileMenu }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, lang, setLang, LANGUAGES } = useLang();
  const { user } = useAuth();
  const [langOpen, setLangOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(2);
  const searchBoxRef = useRef(null);
  const langBoxRef = useRef(null);

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AM';

  useEffect(() => {
    let active = true;
    notificationsApi
      .count()
      .then((res) => {
        if (active && typeof res?.count === 'number') setUnreadCount(res.count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  useEffect(() => {
    const onOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
      if (langBoxRef.current && !langBoxRef.current.contains(e.target)) {
        setLangOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setLangOpen(false);
        setMobileSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const filteredSearch = searchQuery.trim()
    ? QUICK_SEARCH.filter(
        (item) =>
          item.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.sub.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : QUICK_SEARCH.slice(0, 5);

  const curLang = LANGUAGES.find((l) => l.code === lang);

  return (
    <header
      className="app-topbar"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 35,
        marginLeft: 0,
        padding: '14px 24px 10px',
      }}
    >
      <style>{`
        @media (min-width: 1024px) {
          .app-topbar { margin-left: ${sidebarWidth}px !important; }
        }
        @media (max-width: 640px) {
          .app-topbar { padding: 12px 14px 8px !important; }
          .topbar-copilot-label, .topbar-user-text, .topbar-lang-name { display: none !important; }
        }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        {/* Mobile Hamburger + Search */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <button
            className="flex lg:hidden items-center justify-center"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            style={{
              width: 40,
              height: 40,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.88)',
              border: '1px solid rgba(23,62,39,0.12)',
              boxShadow: '0 8px 20px -6px rgba(21,59,36,0.15)',
              color: '#173E27',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Menu size={18} />
          </button>

          {/* Mobile Search Icon Button (< 640px) */}
          <button
            className="flex sm:hidden items-center justify-center"
            onClick={() => {
              setMobileSearchOpen((v) => !v);
              setLangOpen(false);
            }}
            aria-label="Search crops or features"
            style={{
              width: 40,
              height: 40,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.88)',
              border: '1px solid rgba(23,62,39,0.12)',
              boxShadow: '0 8px 20px -6px rgba(21,59,36,0.14)',
              color: '#173E27',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {mobileSearchOpen ? <X size={17} /> : <Search size={17} />}
          </button>

          {/* Desktop/Tablet Pill Search (>= 640px) */}
          <div ref={searchBoxRef} className="hidden sm:block" style={{ position: 'relative', flex: 1, maxWidth: 440, minWidth: 0 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 15,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#5D7A62',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => {
                setSearchOpen(true);
                setLangOpen(false);
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder={t('search') === 'Search anything...' ? 'Search for crops, diseases, or tips...' : t('search')}
              style={{
                width: '100%',
                padding: '10px 16px 10px 40px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.88)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.95)',
                outline: '1px solid rgba(23, 62, 39, 0.08)',
                boxShadow: '0 10px 26px -10px rgba(21, 59, 36, 0.14)',
                color: '#162C1E',
                fontSize: 13,
                fontWeight: 500,
              }}
            />

            <AnimatePresence>
              {searchOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    left: 0,
                    right: 0,
                    background: 'rgba(252, 253, 249, 0.98)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid rgba(23, 62, 39, 0.12)',
                    borderRadius: 18,
                    padding: 8,
                    boxShadow: '0 24px 52px -12px rgba(21, 59, 36, 0.22)',
                    zIndex: 90,
                    maxHeight: 320,
                    overflowY: 'auto',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#6C8471', padding: '4px 10px 6px' }}>
                    Quick Jump
                  </div>
                  {filteredSearch.length === 0 ? (
                    <div style={{ padding: '14px 12px', fontSize: 12, color: '#6C8471', textAlign: 'center' }}>
                      No matching features found
                    </div>
                  ) : (
                    filteredSearch.map((item) => (
                      <button
                        key={item.path}
                        onClick={() => {
                          navigate(item.path);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '9px 12px',
                          borderRadius: 12,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(46,111,64,0.08)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#162C1E' }}>{item.label}</div>
                          <div style={{ fontSize: 11, color: '#6C8471' }}>{item.sub}</div>
                        </div>
                        <ArrowRight size={14} color="#2E6F40" />
                      </button>
                    ))
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexShrink: 0 }}>
          {/* Language Selector */}
          <div ref={langBoxRef} style={{ position: 'relative' }}>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setLangOpen((v) => !v);
                setSearchOpen(false);
              }}
              aria-label="Select language"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.88)',
                border: '1px solid rgba(23, 62, 39, 0.1)',
                boxShadow: '0 8px 20px -8px rgba(21, 59, 36, 0.14)',
                color: '#173E27',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Globe size={14} color="#2E6F40" />
              <span>{curLang?.flag}</span>
              <span className="topbar-lang-name">{curLang?.native}</span>
              <ChevronDown
                size={12}
                style={{
                  transition: 'transform 0.2s',
                  transform: langOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                }}
              />
            </motion.button>

            <AnimatePresence>
              {langOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    width: 224,
                    maxHeight: 340,
                    overflowY: 'auto',
                    background: 'rgba(252, 253, 249, 0.98)',
                    border: '1px solid rgba(23, 62, 39, 0.14)',
                    borderRadius: 16,
                    padding: 6,
                    boxShadow: '0 24px 48px -12px rgba(21, 59, 36, 0.24)',
                    backdropFilter: 'blur(18px)',
                    zIndex: 999,
                  }}
                >
                  <div
                    style={{
                      padding: '6px 10px 8px',
                      fontSize: 10,
                      color: '#6C8471',
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {t('select_language')}
                  </div>
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      onClick={() => {
                        setLang(l.code);
                        setLangOpen(false);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: 'none',
                        background: lang === l.code ? 'rgba(46, 111, 64, 0.11)' : 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ fontSize: 17 }}>{l.flag}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ color: lang === l.code ? '#153B24' : '#2C4234', fontSize: 13, fontWeight: 700 }}>
                          {l.native}
                        </div>
                        <div style={{ color: '#6C8471', fontSize: 10 }}>{l.label}</div>
                      </div>
                      {lang === l.code && <Check size={14} color="#2E6F40" />}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* AI Copilot Button */}
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/app/copilot')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 13px',
              borderRadius: 999,
              background: 'linear-gradient(135deg, #1E5631 0%, #2E6F40 100%)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#FFFFFF',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 8px 20px -6px rgba(30, 86, 49, 0.42)',
            }}
          >
            <Sparkles size={14} />
            <span className="topbar-copilot-label">{t('copilot')}</span>
            <Bot size={14} className="sm:hidden" />
          </motion.button>

          {/* Notifications Bell */}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => navigate('/app/notifications')}
            aria-label="Notifications"
            style={{
              position: 'relative',
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: '#173E27',
              border: '1px solid rgba(255,255,255,0.2)',
              boxShadow: '0 10px 22px -6px rgba(21, 59, 36, 0.38)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
            }}
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: -2,
                  right: -2,
                  minWidth: 17,
                  height: 17,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: '#E5484D',
                  border: '2px solid #F7FAF4',
                  color: '#FFFFFF',
                  fontSize: 9,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </motion.button>

          {/* Profile Pill */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => navigate('/app/profile')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255, 255, 255, 0.9)',
              border: '1px solid rgba(23, 62, 39, 0.1)',
              boxShadow: '0 10px 24px -8px rgba(21, 59, 36, 0.16)',
              borderRadius: 999,
              cursor: 'pointer',
              padding: '4px 10px 4px 5px',
            }}
          >
            <div
              style={{
                width: 31,
                height: 31,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2E6F40, #55A664)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: 12,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
              }}
            >
              {initials}
            </div>
            <div className="topbar-user-text" style={{ textAlign: 'left', display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#162C1E', fontSize: 12, fontWeight: 700, lineHeight: 1.1 }}>
                {user?.name?.split(' ')[0] || 'Farmer'}
              </span>
              <span style={{ color: '#5A755E', fontSize: 10, fontWeight: 600 }}>
                {user ? t('farmer') : 'Guest'}
              </span>
            </div>
            <ChevronDown size={13} color="#5A755E" className="topbar-user-text" />
          </motion.button>
        </div>
      </div>

      {/* Mobile Search Drawer */}
      <AnimatePresence>
        {mobileSearchOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="sm:hidden"
            style={{ overflow: 'hidden', marginTop: 10 }}
          >
            <div
              style={{
                background: 'rgba(252,253,249,0.98)',
                borderRadius: 16,
                border: '1px solid rgba(23,62,39,0.12)',
                padding: 10,
                boxShadow: '0 18px 40px -12px rgba(21,59,36,0.22)',
              }}
            >
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search crops, diseases, or tools..."
                className="input-field"
                style={{ borderRadius: 999, marginBottom: 8 }}
              />
              <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                {filteredSearch.map((item) => (
                  <button
                    key={item.path}
                    onClick={() => {
                      navigate(item.path);
                      setMobileSearchOpen(false);
                      setSearchQuery('');
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#162C1E' }}>{item.label}</div>
                      <div style={{ fontSize: 11, color: '#6C8471' }}>{item.sub}</div>
                    </div>
                    <ArrowRight size={14} color="#2E6F40" />
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
