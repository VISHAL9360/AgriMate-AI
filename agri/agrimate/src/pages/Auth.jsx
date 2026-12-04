import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Leaf, Eye, EyeOff, ArrowRight, ArrowLeft, User,
  Mail, Lock, Phone, MapPin, ShieldCheck, Sparkles,
} from 'lucide-react';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import AgriBot3D from '../components/ui3d/AgriBot3D';
import fallbackFarmBg from '../assets/dashboard-bg.png';

const HERO_BG =
  'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1920&q=80';

export default function Auth() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    state: '',
    district: '',
    village: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login, signup } = useAuth();

  const handle = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (mode === 'signin') {
        await login(form.email, form.password);
      } else {
        await signup(form);
      }
      navigate('/app/dashboard');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        position: 'relative',
        padding: '72px 18px 36px',
        background: 'linear-gradient(160deg, #E5EFE2 0%, #F5F8F3 50%, #DFEBDC 100%)',
      }}
    >
      {/* Top Misty Botanical Image */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
        }}
      >
        <img
          src={HERO_BG}
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = fallbackFarmBg;
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.28 }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(160deg, rgba(235,244,233,0.75) 0%, rgba(246,249,244,0.88) 100%)',
          }}
        />
      </div>

      <button
        onClick={() => navigate('/')}
        className="btn-secondary"
        style={{
          position: 'fixed',
          top: 20,
          left: 20,
          zIndex: 20,
          padding: '8px 15px',
          borderRadius: 999,
          fontSize: 13,
        }}
      >
        <ArrowLeft size={14} /> Back to Home
      </button>

      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        style={{ position: 'relative', zIndex: 10, width: '100%', maxWidth: 960 }}
      >
        {/* Left Botanical 3D Feature Panel */}
        <motion.div
          className="hidden lg:flex lg:col-span-5"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
        >
          <BotanicalCard3D
            variant="forest"
            style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: 32,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, #8CE169, #469B4E)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Leaf size={20} color="#10311C" />
                </div>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#FFFFFF' }}>AgriMate AI</div>
                  <div style={{ fontSize: 11, color: 'rgba(226,240,224,0.72)' }}>
                    Smart Farming. Greener Future.
                  </div>
                </div>
              </div>

              <h1 style={{ fontSize: 28, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.2, marginBottom: 12 }}>
                Your Intelligent Botanical Workspace
              </h1>
              <p style={{ fontSize: 13, color: 'rgba(232,244,230,0.78)', lineHeight: 1.65 }}>
                Diagnose crop diseases in seconds, monitor live mandi prices, and schedule irrigation using real
                hyperlocal forecasts.
              </p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', padding: '18px 0' }}>
              <AgriBot3D size={146} />
            </div>

            <div
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 16,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <ShieldCheck size={18} color="#9EF08A" />
              <span style={{ fontSize: 12, color: '#F0F8EE', fontWeight: 600 }}>
                13 Indian languages · Voice guidance · Secured JWT Sync
              </span>
            </div>
          </BotanicalCard3D>
        </motion.div>

        {/* Right Auth Card */}
        <motion.div
          className="lg:col-span-7"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          <div className="card" style={{ padding: 'clamp(24px, 4vw, 38px)', height: '100%' }}>
            {/* Mobile Logo */}
            <div className="flex lg:hidden items-center justify-center gap-2 mb-6">
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #1E5631, #4AA859)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Leaf size={18} color="#fff" />
              </div>
              <span style={{ fontSize: 20, fontWeight: 800, color: '#153B24' }}>AgriMate AI</span>
            </div>

            {/* Tab Toggle */}
            <div
              style={{
                display: 'flex',
                background: 'rgba(23, 62, 39, 0.06)',
                border: '1px solid rgba(23, 62, 39, 0.1)',
                borderRadius: 14,
                padding: 4,
                marginBottom: 24,
              }}
            >
              {['signin', 'signup'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 11,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 800,
                    background: mode === m ? 'linear-gradient(135deg, #173E27, #2E6F40)' : 'transparent',
                    color: mode === m ? '#FFFFFF' : '#5A755E',
                    boxShadow: mode === m ? '0 8px 18px -6px rgba(21,59,36,0.35)' : 'none',
                    transition: 'all 0.2s',
                  }}
                >
                  {m === 'signin' ? 'Sign In' : 'Sign Up'}
                </button>
              ))}
            </div>

            {/* Heading */}
            <div style={{ marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#2E6F40', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>
                <Sparkles size={12} /> {mode === 'signin' ? 'Farmer Portal' : 'New Registration'}
              </div>
              <h2 style={{ fontSize: 24, fontWeight: 800, color: '#153B24', marginBottom: 4 }}>
                {mode === 'signin' ? 'Welcome back 👋' : 'Create your farm account 🌱'}
              </h2>
              <p style={{ fontSize: 13, color: '#5A755E' }}>
                {mode === 'signin'
                  ? 'Sign in to access your smart farm dashboard.'
                  : 'Join 50,000+ farmers using AI-powered agriculture.'}
              </p>
            </div>

            {/* Form */}
            <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <AnimatePresence mode="wait">
                {mode === 'signup' && (
                  <motion.div
                    key="name"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ overflow: 'hidden' }}
                  >
                    <Field icon={User} name="name" placeholder="Full Name" value={form.name} onChange={handle} />
                  </motion.div>
                )}
              </AnimatePresence>

              <Field
                icon={Mail}
                name="email"
                type="email"
                placeholder="Email Address"
                value={form.email}
                onChange={handle}
                required
              />

              <AnimatePresence mode="wait">
                {mode === 'signup' && (
                  <motion.div
                    key="phone"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ overflow: 'hidden' }}
                  >
                    <Field icon={Phone} name="phone" type="tel" placeholder="Phone Number" value={form.phone} onChange={handle} />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Password */}
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6C8471', pointerEvents: 'none' }}>
                  <Lock size={15} />
                </div>
                <input
                  name="password"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Password"
                  value={form.password}
                  onChange={handle}
                  required
                  className="input-field"
                  style={{ paddingLeft: 42, paddingRight: 42 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label="Toggle password visibility"
                  style={{
                    position: 'absolute',
                    right: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#5A755E',
                    cursor: 'pointer',
                  }}
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              {/* Location Fields */}
              <AnimatePresence mode="wait">
                {mode === 'signup' && (
                  <motion.div
                    key="location"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div style={{ color: '#49684B', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 2 }}>
                      📍 Farm Location
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <Field icon={MapPin} name="state" placeholder="State" value={form.state} onChange={handle} />
                      <Field icon={MapPin} name="district" placeholder="District" value={form.district} onChange={handle} />
                    </div>
                    <Field icon={MapPin} name="village" placeholder="Village / Area" value={form.village} onChange={handle} />
                  </motion.div>
                )}
              </AnimatePresence>

              {mode === 'signin' && (
                <div style={{ textAlign: 'right', marginTop: -4 }}>
                  <a href="#forgot" onClick={(e) => e.preventDefault()} style={{ color: '#2E6F40', fontSize: 12, textDecoration: 'none', fontWeight: 700 }}>
                    Forgot password?
                  </a>
                </div>
              )}

              {error && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: 'rgba(214, 69, 69, 0.1)',
                    border: '1px solid rgba(214, 69, 69, 0.3)',
                    color: '#B42D2D',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {error}
                </div>
              )}

              <motion.button
                type="submit"
                disabled={loading}
                whileTap={{ scale: 0.98 }}
                className="btn-primary"
                style={{ width: '100%', marginTop: 4, padding: '13px' }}
              >
                {loading ? (
                  <>
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        border: '2px solid rgba(255,255,255,0.35)',
                        borderTop: '2px solid #FFFFFF',
                        animation: 'spin 0.8s linear infinite',
                        display: 'inline-block',
                      }}
                    />{' '}
                    Processing...
                  </>
                ) : (
                  <>
                    {mode === 'signin' ? 'Sign In to Dashboard' : 'Create Account'} <ArrowRight size={16} />
                  </>
                )}
              </motion.button>
            </form>

            <p style={{ textAlign: 'center', marginTop: 18, fontSize: 13, color: '#5A755E' }}>
              {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
              <button
                type="button"
                onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                style={{ background: 'none', border: 'none', color: '#1F5132', fontWeight: 800, cursor: 'pointer', fontSize: 13 }}
              >
                {mode === 'signin' ? 'Sign Up' : 'Sign In'}
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function Field({ icon: Icon, name, type = 'text', placeholder, value, onChange, required }) {
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#6C8471', pointerEvents: 'none' }}>
        <Icon size={15} />
      </div>
      <input
        name={name}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        className="input-field"
        style={{ paddingLeft: 42 }}
      />
    </div>
  );
}
