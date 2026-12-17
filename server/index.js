require('dotenv').config();

// ─── Global crash guards — MUST be first, before any other code ───────────────
process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception — server staying alive:', err.message);
});
process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled Rejection — server staying alive:', reason);
});

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const { createServer } = require('http');
const { Server } = require('socket.io');
const logger = require('./config/logger');
const { setupSocketHandlers } = require('./socket/emergencySocket');
const prisma = require('./config/prisma');

// Import routes
const authRoutes = require('./routes/auth');
const emergencyRoutes = require('./routes/emergency');
const civicRoutes = require('./routes/civic');
const safetyRoutes = require('./routes/safety');
const governmentRoutes = require('./routes/government');
const governmentExtraRoutes = require('./routes/government-extra');
const adminRoutes = require('./routes/admin');
const notificationRoutes = require('./routes/notifications');
const publicStatsRoutes = require('./routes/public-stats');
const sosRoutes = require('./routes/sos');
const medicalRoutes = require('./routes/medical');
const roadsRoutes = require('./routes/roads');
const missingPersonsRoutes = require('./routes/missingPersons');
const volunteersRoutes = require('./routes/volunteers');
const healthRoutes = require('./routes/health');

// Background services — each loaded in isolation so a bad import never kills startup
let startWeatherPoller, startEONETPoller, startFIRMSPoller, startAPIHealthMonitor, startFeatureHealthChecker;
try { ({ startWeatherPoller }      = require('./services/weatherPoller'));      } catch(e) { console.warn('[SERVICE] weatherPoller load failed:', e.message); }
try { ({ startEONETPoller }        = require('./services/eonetService'));        } catch(e) { console.warn('[SERVICE] eonetService load failed:', e.message); }
try { ({ startFIRMSPoller }        = require('./services/firmsService'));        } catch(e) { console.warn('[SERVICE] firmsService load failed:', e.message); }
try { ({ startAPIHealthMonitor }   = require('./services/apiHealthMonitor'));    } catch(e) { console.warn('[SERVICE] apiHealthMonitor load failed:', e.message); }
try { ({ startFeatureHealthChecker } = require('./services/featureHealthChecker')); } catch(e) { console.warn('[SERVICE] featureHealthChecker load failed:', e.message); }

// Disaster Intelligence Pipeline — Mandakini Basin satellite pipeline
let startPipeline;
try { ({ startPipeline } = require('./modules/pipeline')); } catch(e) { console.warn('[PIPELINE] Disaster pipeline load failed:', e.message); }

const app = express();
const httpServer = createServer(app);

// Socket.io and CORS configuration.
// Only these origins may call the API with credentials. A permissive fallback would let any
// website exchange a visitor's refresh cookie for an access token, so unknown origins get no
// CORS headers. Add more with CORS_ORIGIN (comma-separated).
const defaultOrigins = [
  'https://akshayjadhav237237-cmd.github.io', // GitHub Pages frontend
  'https://civicax.vercel.app',
  'https://civicax-indol.vercel.app',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
];

const configuredOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
  : [];

const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins]);

const corsOptions = {
  origin: (origin, callback) => {
    // Non-browser clients (curl, uptime pings, server-to-server) send no Origin header.
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    logger.warn(`[CORS] Blocked origin ${origin}`);
    return callback(null, false);
  },
  credentials: true,
};

const io = new Server(httpServer, {
  cors: corsOptions,
});
app.set('io', io);

// Middleware
app.use(compression());
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Request logging
app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

// Static uploads
app.use('/uploads', express.static('uploads'));

// Health check endpoints (both canonical /api/v1/health and root /health for load balancers)
app.use('/api/v1/health', healthRoutes);
app.use('/health', healthRoutes);

// API Routes
app.use('/api/v1/auth',          authRoutes);
app.use('/api/v1/emergency',     emergencyRoutes);
app.use('/api/v1/civic',         civicRoutes);
app.use('/api/v1/safety',        safetyRoutes);
app.use('/api/v1/government',    governmentRoutes);
app.use('/api/v1/government',    governmentExtraRoutes);
app.use('/api/v1/admin',         adminRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/stats',         publicStatsRoutes);
app.use('/api/v1/sos',           sosRoutes);
app.use('/api/v1/medical',       medicalRoutes);
app.use('/api/v1/roads',         roadsRoutes);
app.use('/api/v1/missing',       missingPersonsRoutes);
app.use('/api/v1/volunteers',    volunteersRoutes);

// Global Express error handler
app.use((err, _req, res, _next) => {
  // Upload problems (too large, wrong type) are the client's to fix.
  if (err.name === 'MulterError' || err.code === 'INVALID_FILE') {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be 8 MB or smaller' : err.message;
    return res.status(400).json({ success: false, error: message, code: 'INVALID_UPLOAD' });
  }
  logger.error('Unhandled error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error',
    code: err.code || 'INTERNAL_ERROR',
  });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found', code: 'NOT_FOUND' });
});

const PORT = process.env.PORT || 3001;

// Only bind listener if run directly (allows supertest / integration test imports)
if (require.main === module) {
  httpServer.listen(PORT, async () => {
    logger.info(`🚀 CivicaX server running on port ${PORT}`);

    // WebSocket handlers
    try { setupSocketHandlers(io); } catch(e) { console.warn('[WS] Socket handler setup failed:', e.message); }

    // Start background services asynchronously
    setTimeout(() => {
      if (startWeatherPoller)        try { startWeatherPoller(io);        } catch(e) { console.warn('[SERVICE] weatherPoller start failed:', e.message); }
      if (startEONETPoller)          try { startEONETPoller(io);          } catch(e) { console.warn('[SERVICE] eonetService start failed:', e.message); }
      if (startFIRMSPoller)          try { startFIRMSPoller(io);          } catch(e) { console.warn('[SERVICE] firmsService start failed:', e.message); }
      if (startAPIHealthMonitor)     try { startAPIHealthMonitor(io);     } catch(e) { console.warn('[SERVICE] apiHealthMonitor start failed:', e.message); }
      if (startFeatureHealthChecker) try { startFeatureHealthChecker(io); } catch(e) { console.warn('[SERVICE] featureHealthChecker start failed:', e.message); }
      if (startPipeline)             try { startPipeline(io);             } catch(e) { console.warn('[PIPELINE] Disaster pipeline start failed:', e.message); }
    }, 1000);

    if (process.env.GEMINI_API_KEY) logger.info('[AI] Gemini briefings enabled');
    else if (process.env.OPENAI_API_KEY) logger.info('[AI] OpenAI briefings enabled');
    else logger.warn('[AI] No GEMINI_API_KEY or OPENAI_API_KEY — using rule-based briefings');

    // Startup DB connectivity check
    prisma.$queryRaw`SELECT 1`.then(async () => {
      logger.info('📊 DB Connection: ONLINE');
      // Demo accounts must exist as rows so their SOS/reports/grievances can be saved;
      // empty tables get Kedarnath-valley reference data (set SEED_DEMO_DATA=false to skip).
      try {
        const { seedDatabase } = require('./shared/demoSeed');
        await seedDatabase(prisma, {
          reference: String(process.env.SEED_DEMO_DATA ?? 'true').toLowerCase() !== 'false',
          log: (m) => logger.info(`[Seed] ${m}`),
        });
      } catch (seedErr) {
        logger.warn(`[Seed] Skipped: ${seedErr.message}`);
      }
    }).catch((e) => {
      logger.warn('📊 DB Connection: OFFLINE (Operating in Offline Demo Mode)');
    });
  });
}

module.exports = { app, io, httpServer };
