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
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: 14 }}>
      <div style={{
        width: 44, height: 44, borderRadius: '50%',
        border: '3px solid rgba(46, 111, 64, 0.16)',
        borderTop: '3px solid #2E6F40',
        animation: 'spin 0.8s linear infinite',
      }} />
      <span style={{ fontSize: 13, fontWeight: 600, color: '#49684B' }}>Loading AgriMate...</span>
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
          background: 'linear-gradient(150deg, #EEF4EC 0%, #F7F9F4 55%, #E3EDE0 100%)',
          color: '#162C1E', padding: 24, fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        }}>
          <div style={{
            maxWidth: 460, width: '100%', background: 'rgba(252,253,249,0.94)',
            border: '1px solid rgba(23,62,39,0.12)', borderRadius: 24, padding: 32, textAlign: 'center',
            boxShadow: '0 24px 56px -14px rgba(21,59,36,0.18)',
          }}>
            <div style={{ fontSize: 38, marginBottom: 12 }}>🌿</div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", color: '#153B24', margin: '0 0 8px', fontSize: 24 }}>
              Something went wrong
            </h2>
            <p style={{ color: '#49684B', fontSize: 13, lineHeight: 1.6, margin: '0 0 20px' }}>
              {this.state.message}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                onClick={() => window.location.reload()}
                className="btn-primary"
              >
                Reload Page
              </button>
              <button
                onClick={() => { this.setState({ hasError: false, message: '' }); window.location.href = '/'; }}
                className="btn-outline"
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
