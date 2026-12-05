import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';

import { createRateLimiter } from './middleware/rateLimit.js';
import { sanitizeBody } from './middleware/validate.js';
import { registerDbChecker, requireDbConnected, isDbConnected, logSystemIncident } from './middleware/dbGuard.js';

registerDbChecker(() => mongoose.connection.readyState === 1);

import authRoutes          from './routes/auth.js';
import aiRoutes            from './routes/ai.js';
import analysisRoutes      from './routes/analysis.js';
import farmRoutes          from './routes/farm.js';
import weatherRoutes       from './routes/weather.js';
import diseaseRoutes       from './routes/disease.js';
import soilRoutes          from './routes/soil.js';
import chatRoutes          from './routes/chat.js';
import alertRoutes         from './routes/alerts.js';
import marketRoutes        from './routes/market.js';
import cropRoutes          from './routes/crops.js';
import notificationRoutes  from './routes/notifications.js';
import intelligenceRoutes  from './routes/intelligence.js';

const app  = express();
const PORT = process.env.PORT || 5001;

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is not set');
}

app.disable('x-powered-by');
app.set('trust proxy', 1);

const parseOrigins = raw =>
  String(raw || '')
    .split(',')
    .map(origin => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const allowedOrigins = Array.from(new Set([
  ...parseOrigins(process.env.CORS_ORIGIN),
  ...parseOrigins(process.env.CORS_ORIGINS),
  ...parseOrigins(process.env.FRONTEND_URL),
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'https://agri11-06-frontend.onrender.com',
]));

const allowVercelPreviews = process.env.ALLOW_VERCEL_PREVIEWS === 'true';

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    const cleanOrigin = origin.replace(/\/+$/, '');
    const isVercelPreview = allowVercelPreviews && /^https:\/\/[a-z0-9-]+(?:-[a-z0-9-]+)*\.vercel\.app$/i.test(cleanOrigin);
    if (allowedOrigins.includes(cleanOrigin) || isVercelPreview) cb(null, true);
    else cb(new Error(`Origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
}));

app.use(express.json({ limit: '15mb' }));
app.use(sanitizeBody);

/* Security headers */
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
});

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 120, keyPrefix: 'api' });
const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts; try again later.',
});
const aiMlLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 25,
  keyPrefix: 'ml_ai',
  message: 'Too many AI/ML requests; please wait a moment.',
});

app.use('/api', apiLimiter);

if (process.env.MONGODB_URI) {
  mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  })
    .then(() => console.log('MongoDB Connected ✅'))
    .catch(err => {
      logSystemIncident(err, null, 'MONGODB_CONNECT_FAILED');
      console.error('MongoDB Failed ❌', err.message);
    });
} else {
  console.warn('MONGODB_URI is not set — DB-dependent routes will return controlled 503.');
}

/* Health */
app.get('/', (_req, res) => res.send('🚀 AgriMate API running'));
app.get('/api/health', (_req, res) => res.json({
  status: isDbConnected() ? 'ok' : 'degraded',
  service: 'agrimate-api',
  database: isDbConnected() ? 'connected' : 'unavailable',
  ts: Date.now(),
}));

/* Original routes */
app.use('/api/auth',     authLimiter, requireDbConnected, authRoutes);
app.use('/api/ai',       aiMlLimiter, aiRoutes);
app.use('/api/analysis', aiMlLimiter, analysisRoutes);
app.use('/api/farm',     farmRoutes);
app.use('/api/weather',  weatherRoutes);

/* MongoDB-backed & unified intelligence routes */
app.use('/api/disease',       aiMlLimiter, diseaseRoutes);
app.use('/api/soil',          aiMlLimiter, soilRoutes);
app.use('/api/chat',          aiMlLimiter, requireDbConnected, chatRoutes);
app.use('/api/alerts',        requireDbConnected, alertRoutes);
app.use('/api/market',        marketRoutes);
app.use('/api/crops',         cropRoutes);
app.use('/api/notifications', requireDbConnected, notificationRoutes);
app.use('/api/intelligence',  aiMlLimiter, intelligenceRoutes);

/* Global error handler */
app.use((err, req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    const incident = logSystemIncident(err, req, 'UPLOAD_TOO_LARGE');
    return res.status(413).json({
      error: 'Uploaded file exceeds the 10 MB size limit.',
      code: 'LIMIT_FILE_SIZE',
      incidentId: incident.incidentId,
    });
  }
  if (err?.name === 'MulterError' || err?.type === 'entity.parse.failed') {
    const incident = logSystemIncident(err, req, 'BAD_REQUEST_PAYLOAD');
    return res.status(400).json({
      error: err.message || 'Invalid upload or request payload.',
      code: err.code || err.type || 'BAD_REQUEST',
      incidentId: incident.incidentId,
    });
  }
  const incident = logSystemIncident(err, req, 'UNHANDLED_API_ERROR');
  const isProd = process.env.NODE_ENV === 'production';
  res.status(err.status || 500).json({
    error: isProd && (err.status || 500) >= 500 ? 'Internal server error' : (err.message || 'Internal server error'),
    incidentId: incident.incidentId,
  });
});

app.listen(PORT, () => console.log(`AgriMate API → http://localhost:${PORT}`));
