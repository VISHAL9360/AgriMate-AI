import { Component, lazy, Suspense } from 'react';
import { LangProvider } from './i18n/LangContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout/Layout';

const Landing = lazy(() => import('./pages/Landing'));
const Auth = lazy(() => import('./pages/Auth'));
const About = lazy(() => import('./pages/About'));
const Services = lazy(() => import('./pages/Services'));
const Blog = lazy(() => import('./pages/Blog'));
const Shop = lazy(() => import('./pages/Shop'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const AICopilot = lazy(() => import('./pages/AICopilot'));
const AIAssistant = lazy(() => import('./pages/AIAssistant'));
const SeedRecommendation = lazy(() => import('./pages/SeedRecommendation'));
const SoilAnalysis = lazy(() => import('./pages/SoilAnalysis'));
const DiseaseDetection = lazy(() => import('./pages/DiseaseDetection'));
const PestForecasting = lazy(() => import('./pages/PestForecasting'));
const WeatherIrrigation = lazy(() => import('./pages/WeatherIrrigation'));
const MarketIntelligence = lazy(() => import('./pages/MarketIntelligence'));
const ProfitPrediction = lazy(() => import('./pages/ProfitPrediction'));
const GovtSchemes = lazy(() => import('./pages/GovtSchemes'));
const FarmCalendar = lazy(() => import('./pages/FarmCalendar'));
const Community = lazy(() => import('./pages/Community'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));

function Spinner() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
      <div style={{
        width: 48, height: 48, borderRadius: '50%',
        border: '3px solid rgba(196,163,90,0.2)',
        borderTop: '3px solid #C4A35A',
        animation: 'spin 0.8s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: '#040d06', color: '#F5ECD7', padding: 24, fontFamily: "'Inter', system-ui, sans-serif",
        }}>
          <div style={{
            maxWidth: 460, width: '100%', background: 'rgba(13,27,10,0.9)',
            border: '1px solid rgba(248,113,113,0.35)', borderRadius: 20, padding: 28, textAlign: 'center',
          }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>🌾</div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", color: '#C4A35A', margin: '0 0 8px' }}>
              Something went wrong
            </h2>
            <p style={{ color: '#A8C5A0', fontSize: 13, lineHeight: 1.6, margin: '0 0 18px' }}>
              {this.state.message}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                onClick={() => window.location.reload()}
                style={{
                  background: 'linear-gradient(135deg,#4A9B3F,#2D6A1F)', color: '#F5ECD7',
                  border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 600, cursor: 'pointer',
                }}
              >
                Reload Page
              </button>
              <button
                onClick={() => { this.setState({ hasError: false, message: '' }); window.location.href = '/'; }}
                style={{
                  background: 'rgba(196,163,90,0.12)', color: '#C4A35A',
                  border: '1px solid rgba(196,163,90,0.35)', borderRadius: 10, padding: '10px 18px', fontWeight: 600, cursor: 'pointer',
                }}
              >
                Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <Spinner />;
  return isAuthenticated ? children : <Navigate to="/auth" replace />;
}

export default function App() {
  return (
    <LangProvider>
      <AuthProvider>
        <BrowserRouter>
          <ErrorBoundary>
            <Suspense fallback={<Spinner />}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/about" element={<About />} />
                <Route path="/services" element={<Services />} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/shop" element={<Shop />} />
                <Route path="/app" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                  <Route index element={<Navigate to="/app/dashboard" replace />} />
                  <Route path="dashboard" element={<Dashboard />} />
                  <Route path="copilot" element={<AICopilot />} />
                  <Route path="assistant" element={<AIAssistant />} />
                  <Route path="seeds" element={<SeedRecommendation />} />
                  <Route path="soil" element={<SoilAnalysis />} />
                  <Route path="disease" element={<DiseaseDetection />} />
                  <Route path="pests" element={<PestForecasting />} />
                  <Route path="weather" element={<WeatherIrrigation />} />
                  <Route path="market" element={<MarketIntelligence />} />
                  <Route path="profit" element={<ProfitPrediction />} />
                  <Route path="schemes" element={<GovtSchemes />} />
                  <Route path="calendar" element={<FarmCalendar />} />
                  <Route path="community" element={<Community />} />
                  <Route path="notifications" element={<Notifications />} />
                  <Route path="profile" element={<Profile />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </BrowserRouter>
      </AuthProvider>
    </LangProvider>
  );
}
