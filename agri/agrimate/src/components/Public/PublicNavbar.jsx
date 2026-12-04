import { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowUpRight, Search, Leaf, X, FileText, ShoppingCart,
  Wrench, Info, Home, Menu,
} from 'lucide-react';
import { useLang } from '../../i18n/LangContext';

const SEARCH_ITEMS = [
  { title: 'Home', desc: 'Landing page — AgriMate AI Intelligence', path: '/', icon: Home, category: 'Pages' },
  { title: 'About Us', desc: 'Our mission, vision, and the story behind AgriMate', path: '/about', icon: Info, category: 'Pages' },
  { title: 'Services', desc: 'AI-powered tools for disease detection, market intelligence & more', path: '/services', icon: Wrench, category: 'Pages' },
  { title: 'Blog', desc: 'Insights, research, and stories from the field', path: '/blog', icon: FileText, category: 'Pages' },
  { title: 'Shop / Marketplace', desc: 'Premium seeds, fertilizers, and IoT devices', path: '/shop', icon: ShoppingCart, category: 'Pages' },
  { title: 'Dashboard', desc: 'Your personal farm intelligence dashboard', path: '/app/dashboard', icon: Home, category: 'App' },
  { title: 'AI Copilot', desc: 'Chat with AgriMate AI for farming advice', path: '/app/copilot', icon: Wrench, category: 'App' },
  { title: 'Disease Detection', desc: 'Instantly diagnose crop diseases using AI', path: '/app/disease', icon: Wrench, category: 'Services' },
  { title: 'Market Intelligence', desc: 'Predict mandi prices and find the optimal time to sell', path: '/app/market', icon: Wrench, category: 'Services' },
  { title: 'Hyperlocal Weather', desc: 'Accurate weather forecasts and smart irrigation scheduling', path: '/app/weather', icon: Wrench, category: 'Services' },
  { title: 'Govt Schemes', desc: 'Match with government subsidies and apply with one click', path: '/app/schemes', icon: FileText, category: 'Services' },
  { title: 'Soil Analysis', desc: 'Analyze your soil health with AI recommendations', path: '/app/soil', icon: Wrench, category: 'Services' },
  { title: 'Seed Recommendation', desc: 'Get the best seed recommendations for your region', path: '/app/seeds', icon: Wrench, category: 'Services' },
  { title: 'Managing Nitrogen Levels in Wheat', desc: 'Agronomy blog post about wheat nitrogen management', path: '/blog', icon: FileText, category: 'Blog Posts' },
  { title: 'Cotton Price Forecast for Winter', desc: 'Market blog post on cotton price predictions', path: '/blog', icon: FileText, category: 'Blog Posts' },
  { title: 'How AI is Changing Pest Control', desc: 'Technology blog post on AI-driven pest management', path: '/blog', icon: FileText, category: 'Blog Posts' },
  { title: 'Organic NPK Fertilizer', desc: '50kg bag of premium organic NPK fertilizer — ₹1,250', path: '/shop', icon: ShoppingCart, category: 'Products' },
  { title: 'Drought-Resistant Wheat Seeds', desc: 'High-yield drought-resistant wheat seeds — ₹850', path: '/shop', icon: ShoppingCart, category: 'Products' },
];

export default function PublicNavbar({ tone = 'light' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLang();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  const isOverlay = tone === 'overlay';

  const NAV = [
    { label: 'Home', path: '/' },
    { label: 'About', path: '/about' },
    { label: t('our_services').split(' ').slice(-1)[0] || 'Services', path: '/services' },
    { label: t('blog_title').split(' ').slice(-1)[0] || 'Blog', path: '/blog' },
    { label: 'Shop', path: '/shop' },
  ];

  useEffect(() => {
    if (searchOpen && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [searchOpen]);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setMobileMenu(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const results = query.trim().length > 0
    ? SEARCH_ITEMS.filter(
        (item) =>
          item.title.toLowerCase().includes(query.toLowerCase()) ||
          item.desc.toLowerCase().includes(query.toLowerCase()) ||
          item.category.toLowerCase().includes(query.toLowerCase())
      )
    : [];

  const grouped = results.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  const handleSelect = (path) => {
    setSearchOpen(false);
    setMobileMenu(false);
    setQuery('');
    navigate(path);
  };

  return (
    <>
      <nav
        style={{
          position: 'relative',
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 28px',
          background: isOverlay ? 'rgba(255, 255, 255, 0.14)' : 'rgba(252, 253, 249, 0.78)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: isOverlay
            ? '1px solid rgba(255,255,255,0.18)'
            : '1px solid rgba(23,62,39,0.08)',
        }}
      >
        {/* Logo */}
        <button
          onClick={() => navigate('/')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            cursor: 'pointer',
            background: 'none',
            border: 'none',
            padding: 0,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              background: 'linear-gradient(135deg, #2E6F40, #5BB662)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 18px -6px rgba(23, 62, 39, 0.4)',
            }}
          >
            <Leaf size={18} color="#FFFFFF" />
          </div>
          <div style={{ textAlign: 'left' }}>
            <span
              style={{
                fontSize: 19,
                fontWeight: 800,
                color: isOverlay ? '#FFFFFF' : '#153B24',
                letterSpacing: '-0.02em',
                display: 'block',
                lineHeight: 1.05,
              }}
            >
              AgriMate
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: isOverlay ? 'rgba(255,255,255,0.72)' : '#5A755E',
              }}
            >
              Smart Botanical AI
            </span>
          </div>
        </button>

        {/* Desktop Nav Links */}
        <div className="hidden md:flex" style={{ alignItems: 'center', gap: 26 }}>
          {NAV.map(({ label, path }) => {
            const isActive = location.pathname === path || (path !== '/' && location.pathname.startsWith(path));
            return (
              <button
                key={label}
                onClick={() => navigate(path)}
                style={{
                  background: isActive
                    ? isOverlay
                      ? 'rgba(255,255,255,0.2)'
                      : 'rgba(46,111,64,0.1)'
                    : 'transparent',
                  border: 'none',
                  borderRadius: 999,
                  padding: '7px 14px',
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: isActive ? 700 : 600,
                  color: isOverlay
                    ? '#FFFFFF'
                    : isActive
                      ? '#153B24'
                      : '#49684B',
                  transition: 'all 0.18s',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Right Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Search site"
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: isOverlay ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.9)',
              border: isOverlay ? '1px solid rgba(255,255,255,0.28)' : '1px solid rgba(23,62,39,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: isOverlay ? '#FFFFFF' : '#173E27',
              boxShadow: isOverlay ? 'none' : '0 6px 16px -6px rgba(21,59,36,0.14)',
            }}
          >
            <Search size={16} />
          </button>

          <motion.button
            className="hidden sm:inline-flex"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/auth?mode=signin')}
            style={{
              alignItems: 'center',
              gap: 6,
              padding: '9px 18px',
              borderRadius: 999,
              background: isOverlay ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.88)',
              border: isOverlay ? '1.5px solid rgba(255,255,255,0.4)' : '1.5px solid rgba(23,62,39,0.18)',
              color: isOverlay ? '#FFFFFF' : '#153B24',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Sign In
          </motion.button>

          <motion.button
            className="hidden sm:inline-flex"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => navigate('/auth?mode=signup')}
            style={{
              alignItems: 'center',
              gap: 6,
              padding: '9px 19px',
              borderRadius: 999,
              background: isOverlay
                ? 'linear-gradient(135deg, #D9F287, #8CE169)'
                : 'linear-gradient(135deg, #173E27, #2E6F40)',
              border: 'none',
              color: isOverlay ? '#113019' : '#FFFFFF',
              fontWeight: 800,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: '0 10px 22px -6px rgba(21,59,36,0.35)',
            }}
          >
            Sign Up <ArrowUpRight size={14} />
          </motion.button>

          <button
            className="flex md:hidden items-center justify-center"
            onClick={() => setMobileMenu((v) => !v)}
            aria-label="Toggle menu"
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: isOverlay ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.9)',
              border: isOverlay ? '1px solid rgba(255,255,255,0.28)' : '1px solid rgba(23,62,39,0.12)',
              color: isOverlay ? '#FFFFFF' : '#173E27',
              cursor: 'pointer',
            }}
          >
            {mobileMenu ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      {/* Mobile Dropdown Menu */}
      <AnimatePresence>
        {mobileMenu && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="flex flex-col md:hidden"
            style={{
              position: 'relative',
              zIndex: 19,
              background: 'rgba(252, 253, 249, 0.96)',
              backdropFilter: 'blur(18px)',
              borderBottom: '1px solid rgba(23,62,39,0.12)',
              padding: '14px 20px 18px',
              gap: 8,
            }}
          >
            {NAV.map(({ label, path }) => (
              <button
                key={label}
                onClick={() => handleSelect(path)}
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: 'none',
                  background: location.pathname === path ? 'rgba(46,111,64,0.12)' : 'transparent',
                  color: '#153B24',
                  fontWeight: 700,
                  fontSize: 14,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            ))}
            <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
              <button onClick={() => handleSelect('/auth?mode=signin')} className="btn-secondary" style={{ flex: 1 }}>
                Sign In
              </button>
              <button onClick={() => handleSelect('/auth?mode=signup')} className="btn-primary" style={{ flex: 1 }}>
                Sign Up
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search Overlay */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSearchOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(14, 40, 25, 0.5)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'center',
              padding: '90px 16px 20px',
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: -16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 580,
                background: 'rgba(252, 253, 249, 0.98)',
                border: '1px solid rgba(23,62,39,0.14)',
                borderRadius: 22,
                boxShadow: '0 28px 64px -16px rgba(14, 40, 25, 0.4)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '16px 22px',
                  borderBottom: '1px solid rgba(23,62,39,0.08)',
                }}
              >
                <Search size={19} color="#2E6F40" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search pages, services, blog posts, products..."
                  style={{
                    flex: 1,
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    color: '#162C1E',
                    fontSize: 15,
                    fontWeight: 600,
                  }}
                />
                <button
                  onClick={() => setSearchOpen(false)}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 9,
                    background: 'rgba(23,62,39,0.07)',
                    border: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: '#49684B',
                  }}
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ maxHeight: 380, overflowY: 'auto', padding: query.trim() ? '8px 0' : '24px' }}>
                {query.trim().length === 0 && (
                  <div style={{ textAlign: 'center', color: '#6C8471', fontSize: 13 }}>
                    <Search size={30} style={{ margin: '0 auto 10px', opacity: 0.35 }} />
                    <p style={{ fontWeight: 700, color: '#173E27' }}>Start typing to search...</p>
                    <p style={{ fontSize: 12, marginTop: 4 }}>Search pages, services, blog posts, and products</p>
                  </div>
                )}

                {query.trim().length > 0 && results.length === 0 && (
                  <div style={{ textAlign: 'center', color: '#6C8471', fontSize: 13, padding: '18px 0' }}>
                    No results found. Try &quot;blog&quot;, &quot;services&quot;, &quot;seeds&quot;, or &quot;weather&quot;.
                  </div>
                )}

                {Object.entries(grouped).map(([category, items]) => (
                  <div key={category}>
                    <div
                      style={{
                        padding: '8px 22px 4px',
                        fontSize: 10,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        color: '#6C8471',
                        letterSpacing: '0.08em',
                      }}
                    >
                      {category}
                    </div>
                    {items.map((item, i) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={`${item.title}-${i}`}
                          onClick={() => handleSelect(item.path)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 13,
                            width: '100%',
                            padding: '10px 22px',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(46,111,64,0.08)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                        >
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 11,
                              background: 'rgba(46,111,64,0.1)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Icon size={16} color="#1F5132" />
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#162C1E' }}>{item.title}</div>
                            <div style={{ fontSize: 12, color: '#5A755E', marginTop: 2 }}>{item.desc}</div>
                          </div>
                          <span style={{ fontSize: 11, color: '#7D9682', fontWeight: 600 }}>{item.path}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div
                style={{
                  padding: '10px 22px',
                  borderTop: '1px solid rgba(23,62,39,0.08)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  color: '#6C8471',
                }}
              >
                <span>Esc Close</span>
                <span>
                  {results.length} result{results.length !== 1 ? 's' : ''}
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
