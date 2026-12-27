// server/index.js
require("dotenv").config({ path: require("path").join(__dirname, ".env") });
const { validateEnv } = require("./config/validateEnv");
validateEnv();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const { configureTrustProxy, buildHelmetMiddleware } = require("./config/securityHeaders");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const NodeGeocoder = require("node-geocoder");

const interventionsRoutes = require('./routes/interventions');

const User = require("./models/User");
const Issue = require("./models/Issue");
const { auth, admin } = require("./middleware/auth");

const fs = require('fs');

const app = express();

// Explicit reverse-proxy trust configuration: never enable boolean 'true' (prevents X-Forwarded-For rate-limit spoofing)
configureTrustProxy(app);

// Secure CORS configuration (production never defaults to localhost or allows wildcard '*')
const isProdEnv = process.env.NODE_ENV === 'production';
const rawOrigins = process.env.CORS_ORIGIN || (isProdEnv ? '' : 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5000,http://127.0.0.1:5000');
const allowedOrigins = rawOrigins
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(o => Boolean(o) && !(isProdEnv && o === '*'));

// Helmet HTTP security headers + CSP compatible with Leaflet tiles, Open-Meteo, Nominatim & React SPA
app.use(buildHelmetMiddleware(allowedOrigins));

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g., server-to-server, health probes, curl)
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    const allowWildcard = !isProdEnv && allowedOrigins.includes('*');
    if (allowWildcard || allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin '${origin}' not permitted by CORS policy`));
  },
  credentials: true
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// M15 restricted cloud academic demonstration: text-only forms remain supported.
// Parse bounded multipart fields in memory; reject any file before route disk storage.
const stagingFieldsOnly = multer({ limits: { files: 0, fields: 25, parts: 26, fieldSize: 64 * 1024 } }).none();
app.use((req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  stagingFieldsOnly(req, res, err => {
    if (err) return res.status(415).json({ message: 'Staging supports text-only submissions. File attachments are disabled.' });
    req.headers['content-type'] = 'application/json';
    return next();
  });
});
// Database import remains disabled even for authenticated administrators in this public staging snapshot.
app.use('/api/dataset-import', (req, res) => res.status(403).json({ message: 'Dataset imports are disabled in academic staging.' }));
// Secure email delivery is not configured; prevent issuing reset credentials to logs.
app.use(['/api/auth/forgot-password', '/api/auth/reset-password'], (req, res) => res.status(403).json({ message: 'Password reset is unavailable in academic staging.' }));


// Global logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Configure persistent uploads directory
const uploadDir = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Serve static files from uploads directory
app.use('/uploads', (req, res) => res.status(404).json({ message: 'File media is disabled in academic staging.' }));

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Configure geocoder
const geocoder = NodeGeocoder({
  provider: 'openstreetmap'
});

const PORT = process.env.PORT || 5000;

const { MongoMemoryServer } = require('mongodb-memory-server');
let mongoServer;
const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

// Connect to MongoDB with strict production fail-fast vs development fallback behavior
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return;
  const isProduction = process.env.NODE_ENV === 'production';
  // Production never silently falls back to ephemeral/local MongoMemoryServer
  const allowMemoryFallback = !isProduction && process.env.ALLOW_MEMORY_DB_FALLBACK === 'true';

  try {
    let mongoUri = process.env.MONGO_URI;

    // Try primary MONGO_URI first; in production fail fast if missing or unreachable
    try {
      if (mongoUri && (!process.env.FORCE_MEMORY_DB || isProduction)) {
        await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: isProduction ? 5000 : 2000 });
        console.log("MongoDB connected directly to primary URI");
      } else {
        if (isProduction) {
          throw new Error("MONGO_URI is required in production mode (memory fallback disabled).");
        }
        throw new Error("Using Memory Server");
      }
    } catch (primaryErr) {
      if (isProduction) {
        console.error("❌ FATAL: Primary MongoDB connection failed in production mode. Silent in-memory fallback is disabled.");
        console.error("   Reason:", primaryErr.message);
        process.exit(1);
      }

      console.log("Primary MongoDB connection skipped or failed (" + primaryErr.message + "). Starting Memory Server (non-production fallback)...");
      try { await mongoose.disconnect(); } catch (e) { }

      if (!mongoServer) {
        const dbPath = path.join(__dirname, 'data', 'temp_mongo_db');
        if (!fs.existsSync(dbPath)) fs.mkdirSync(dbPath, { recursive: true });

        try {
          mongoServer = await MongoMemoryServer.create({
            instance: {
              port: 27018,
              dbPath: dbPath,
              dbName: 'mernDB'
            }
          });
          mongoUri = mongoServer.getUri();
        } catch (memErr) {
          try {
            mongoServer = await MongoMemoryServer.create({
              instance: { dbName: 'mernDB' }
            });
            mongoUri = mongoServer.getUri();
          } catch (e) {
            mongoUri = 'mongodb://127.0.0.1:27018/mernDB';
          }
        }
      } else {
        try {
          mongoUri = mongoServer.getUri();
        } catch (e) {
          mongoServer = null;
          return connectDB();
        }
      }

      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
      console.log("MongoDB connected via Memory Server at " + mongoUri);
    }

    // Never seed demo/privilege fixtures automatically in production
    if (!isProduction && process.env.SEED_DEMO_DATA !== 'false') {
      try {
        const seedDatabase = require('./seedDatabase');
        await seedDatabase();
      } catch (seedErr) {
        console.error("Seeding notice:", seedErr.message);
      }
    } else {
      console.log("Production/no-seed mode active: automatic demonstration seeding skipped.");
    }
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    if (mongoServer) {
      try { await mongoServer.stop({ doCleanup: true }); } catch (e) { }
      mongoServer = null;
    }
    if (isProduction) {
      process.exit(1);
    }
    if (allowMemoryFallback) {
      console.log("Retrying in 3 seconds...");
    }
    setTimeout(connectDB, 3000);
  }
};

// Database auto-reconnect middleware
app.use(async (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    console.log(`[DB Auto-Reconnect] Mongoose connection state is ${mongoose.connection.readyState}. Reconnecting...`);
    try {
      await connectDB();
    } catch (err) {
      console.error("[DB Auto-Reconnect Failed]:", err.message);
    }
  }
  next();
});

connectDB();

// Health check endpoints
app.get("/", (req, res, next) => {
  if (fs.existsSync(path.join(__dirname, '..', 'client', 'build', 'index.html'))) return next();
  res.json({ message: "Civic Issues API running!" });
});

// Health check endpoints (separating critical DB readiness from optional AI/ML diagnostics, without billable Gemini calls)
app.get("/api/health/live", (req, res) => {
  res.status(200).json({
    status: "UP",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0'
  });
});

async function buildReadinessReport() {
  const dbStatusMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };
  const dbReadyState = mongoose.connection.readyState;
  const isDbHealthy = dbReadyState === 1;

  let mlHealth = { available: false, status: 'UNAVAILABLE' };
  try {
    const { defaultClient } = require('./services/pythonInferenceClient');
    mlHealth = await defaultClient.health();
  } catch (e) {
    mlHealth = { available: false, status: 'UNAVAILABLE' };
  }

  let registryStatus = { available: false, totalModels: 0, checksumVerifiedCount: 0, productionEligibleCount: 0 };
  try {
    const reg = require('./services/modelRegistryService').getRegistrySummary();
    registryStatus = {
      available: true,
      schemaVersion: reg.schemaVersion,
      totalModels: reg.totalModels,
      checksumVerifiedCount: (reg.models || []).filter(m => m.artifactChecksumVerified === true).length,
      productionEligibleCount: (reg.models || []).filter(m => m.productionEligible === true).length
    };
  } catch (e) {
    registryStatus = { available: false, totalModels: 0, checksumVerifiedCount: 0, productionEligibleCount: 0 };
  }

  let geminiStatus = { status: 'DISABLED', available: false, configured: false };
  try {
    const diag = require('./services/gemini/geminiDiagnostics').getStaticDiagnostics();
    geminiStatus = {
      status: diag.status,
      available: Boolean(diag.available),
      configured: Boolean(diag.keyConfigured),
      model: diag.model
    };
  } catch (e) {
    geminiStatus = { status: 'UNAVAILABLE', available: false, configured: false };
  }

  return {
    isDbHealthy,
    payload: {
      status: isDbHealthy ? 'UP' : 'DEGRADED',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      database: {
        status: dbStatusMap[dbReadyState] || 'unknown',
        readyState: dbReadyState
      },
      dependencies: {
        database: { required: true, ready: isDbHealthy },
        pythonInference: {
          required: false,
          available: Boolean(mlHealth.available),
          status: mlHealth.status || (mlHealth.available ? 'OK' : 'UNAVAILABLE'),
          circuitState: mlHealth.circuitState || 'CLOSED'
        },
        modelRegistry: { required: false, ...registryStatus },
        gemini: { required: false, ...geminiStatus },
        shadowMode: { mode: 'SHADOW_MODE_READ_ONLY', autonomousExecutionEnabled: false }
      },
      version: '1.0.0'
    }
  };
}

app.get("/api/health", async (req, res) => {
  const { isDbHealthy, payload } = await buildReadinessReport();
  res.status(isDbHealthy ? 200 : 503).json(payload);
});

app.get("/api/health/ready", async (req, res) => {
  const { isDbHealthy, payload } = await buildReadinessReport();
  res.status(isDbHealthy ? 200 : 503).json(payload);
});

// --- Auth Routes ---
const { authBaselineLimiter } = require("./middleware/rateLimiters");
const authRoutes = require("./routes/auth");
app.use("/api/auth", authBaselineLimiter, authRoutes);

// --- User Routes ---
const userRoutes = require("./routes/users");
app.use("/api/users", userRoutes);


// --- AI Routes ---
const aiRoutes = require("./routes/ai");
app.use("/api/ai", aiRoutes);

// --- Issue Routes ---
const issueRoutes = require("./routes/issues");
app.use("/api/issues", issueRoutes);

// --- Citizen AI Assistant Routes ---
app.use("/api/citizen/ai-assistant", require("./routes/citizenAssistant"));

// --- Subsystem Backend Routes (Admin Core) ---
app.use("/api/admin/intelligence", require("./routes/intelligence"));
app.use("/api/admin/ai-analyst", require("./routes/adminAnalyst"));
app.use("/api/admin/ai-governance", require("./routes/aiGovernance"));
app.use("/api/admin/interventions", interventionsRoutes);
app.use("/api/admin/rl", require("./routes/reinforcementLearning"));
app.use("/api/admin/adaptive", require("./routes/adaptiveRoutes"));
app.use("/api/admin/operations", require("./routes/operations"));
app.use("/api/admin/dashboard", require("./routes/dashboard"));

// --- Admin Routes ---
const adminRoutes = require("./routes/admin");
app.use("/api/admin", adminRoutes);

// --- Dataset Import Routes ---
const datasetImportRoutes = require("./routes/datasetImport");
app.use("/api/dataset-import", datasetImportRoutes);

// --- Worker Routes ---
const workerRoutes = require("./routes/workers");
app.use("/api/worker", workerRoutes);
app.use("/api/worker/ai-assistant", require("./routes/workerAssistant"));

// --- Notification Routes ---
const notificationRoutes = require("./routes/notifications");
app.use("/api/notifications", notificationRoutes);

// --- Announcement Routes ---
const announcementRoutes = require("./routes/announcements");
app.use("/api/announcements", announcementRoutes);

// --- Support Routes ---
const supportRoutes = require("./routes/support");
app.use("/api/support", supportRoutes);

// --- Location Routes (Centralized throttled Nominatim proxy) ---
const locationRoutes = require("./routes/location");
app.use("/api/location", locationRoutes);

// Bulk update status (Admin only)
app.put("/api/issues/bulk-update", auth, admin, async (req, res) => {
  const { ids, status } = req.body;
  try {
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Invalid issue IDs" });
    }

    const result = await Issue.updateMany(
      { _id: { $in: ids } },
      {
        $set: { status },
        $push: {
          timeline: {
            at: new Date(),
            who: req.user.email || req.user.username,
            text: `Bulk status update to ${status}`,
            status: status
          }
        }
      }
    );

    res.json({ message: `Updated ${result.modifiedCount} issues`, count: result.modifiedCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Export issues as CSV (Admin only)
app.get("/api/issues/export", auth, admin, async (req, res) => {
  try {
    const escapeCsv = (val) => {
      const str = String(val ?? '').replace(/\r?\n/g, ' ');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const issues = await Issue.find().populate("assignedTo", "name department").lean();

    const csvHeader = "ID,Title,Description,Department,Status,Priority,Location,Assigned Worker,Created At\n";
    const csvRows = issues.map(issue => {
      const row = [
        escapeCsv(issue._id),
        escapeCsv(issue.title || ''),
        escapeCsv(issue.description || ''),
        escapeCsv(issue.department || 'Other'),
        escapeCsv(issue.status || 'open'),
        escapeCsv(issue.priority || 'normal'),
        escapeCsv(issue.locationName || issue.location || ''),
        escapeCsv(issue.assignedTo?.name || 'Unassigned'),
        escapeCsv(new Date(issue.createdAt).toISOString())
      ];
      return row.join(',');
    });

    const csv = csvHeader + csvRows.join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=issues-${Date.now()}.csv`);
    res.send(csv);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

// Get departments list
app.get("/api/departments", (req, res) => {
  const { DEPARTMENTS } = require('./config/departments');
  res.json(DEPARTMENTS);
});

// Get staff list (Admin only)
app.get("/api/staff", auth, admin, async (req, res) => {
  try {
    const workers = await User.find({ role: 'worker' }).select('name email department dutyStatus').lean();
    res.json(workers);
  } catch (err) {
    res.status(500).json({ message: "Server error fetching staff" });
  }
});

// --- Legacy Alias Routes ---
const analyticsRoutes = require("./routes/analytics");
app.use("/api/analytics", analyticsRoutes);

const decisionSupportRoutes = require("./routes/decisionSupport");
app.use("/api/decision-support", decisionSupportRoutes);

const predictionsRoutes = require('./routes/predictions');
app.use("/api/predictions", predictionsRoutes);

app.use("/api/interventions", interventionsRoutes);

const reinforcementLearningRoutes = require('./routes/reinforcementLearning');
app.use("/api/reinforcement-learning", reinforcementLearningRoutes);

const adaptiveRoutes = require('./routes/adaptiveRoutes');
app.use("/api/adaptive-intelligence", adaptiveRoutes);


// SPA client fallback for production deployments
const clientBuildPath = path.join(__dirname, '..', 'client', 'build');
if (fs.existsSync(clientBuildPath)) {
  app.use(express.static(clientBuildPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
      return res.sendFile(path.join(clientBuildPath, 'index.html'));
    }
    next();
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Global error handler:', err);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File too large. Max size is 5MB.' });
    }
    return res.status(400).json({ message: err.message });
  }
  res.status(500).json({ message: err.message || 'Server error' });
});

const server = app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.requestTimeout = 300000;

async function gracefulShutdown(signal) {
  console.log(`[Shutdown] Received ${signal}. Closing HTTP server and DB connections...`);
  server.close(async () => {
    try { await mongoose.disconnect(); } catch (_) {}
    if (mongoServer) {
      try { await mongoServer.stop({ doCleanup: false }); } catch (_) {}
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));


