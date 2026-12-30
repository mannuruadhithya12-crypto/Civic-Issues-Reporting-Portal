/**
 * Scoped Security Hardening Test Suite (Phase Security Closure)
 * Runs strictly in isolated MongoMemoryServer & ephemeral Express HTTP instance.
 */
require('dotenv').config();
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

const { validateEnv, getJwtSecret } = require('./config/validateEnv');
const { configureTrustProxy, buildHelmetMiddleware } = require('./config/securityHeaders');
const { authBaselineLimiter } = require('./middleware/rateLimiters');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const { auth, admin } = require('./middleware/auth');
const User = require('./models/User');

async function runTests() {
  let passed = 0;
  let failed = 0;
  const check = async (name, fn) => {
    try {
      await fn();
      console.log(`  ✓ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name} -> ${err.message}`);
      failed++;
    }
  };

  let memServer = null;
  let httpServer = null;

  const savedEnv = { ...process.env };
  try {
    console.log('======================================================================');
    console.log('  CIVICCONNECT: FINAL SCOPED SECURITY HARDENING VERIFICATION');
    console.log('======================================================================');

    // --- GROUP 1: Production JWT & Trust-Proxy Env Validation ---
    await check('1. validateEnv rejects short (<32 char), missing, or default JWT_SECRET in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.MONGO_URI = 'mongodb://example:27017/db';

      process.env.JWT_SECRET = 'shortkey';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      process.env.JWT_SECRET = 'SECRET123';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      process.env.JWT_SECRET = '';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      process.env.JWT_SECRET = 'a'.repeat(64);
      const res = validateEnv();
      assert.strictEqual(res.isValid, true);
    });

    await check('2. validateEnv rejects boolean TRUST_PROXY_HOPS="true" in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.MONGO_URI = 'mongodb://example:27017/db';
      process.env.JWT_SECRET = 'b'.repeat(64);
      process.env.TRUST_PROXY_HOPS = 'true';
      assert.throws(() => validateEnv(), /Environment validation failed/);
      delete process.env.TRUST_PROXY_HOPS;
    });

    await check('3. Server .env JWT_SECRET is configured with >= 64 random chars without printing secret', () => {
      process.env.JWT_SECRET = savedEnv.JWT_SECRET;
      process.env.NODE_ENV = 'development';
      assert((process.env.JWT_SECRET || '').length >= 64, 'Expected >= 64 char strong secret in .env');
    });

    // Spin up isolated test server + MemoryDB with small rate-limit thresholds for deterministic HTTP 429 testing
    process.env.AUTH_LOGIN_MAX = '4';
    process.env.AUTH_REGISTER_MAX = '3';
    process.env.AUTH_RECOVERY_MAX = '3';
    process.env.AUTH_GLOBAL_MAX = '50';

    memServer = await MongoMemoryServer.create();
    await mongoose.connect(memServer.getUri());

    const hashed = await bcrypt.hash('ValidPass123!', 10);
    const citizen = await User.create({ name: 'Sec Citizen', email: 'seccitizen@test.local', password: hashed, role: 'citizen' });
    const worker = await User.create({ name: 'Sec Worker', email: 'secworker@test.local', password: hashed, role: 'worker' });
    const adm = await User.create({ name: 'Sec Admin', email: 'secadmin@test.local', password: hashed, role: 'admin' });
    const suspended = await User.create({ name: 'Suspended User', email: 'secsuspended@test.local', password: hashed, role: 'citizen', status: 'suspended' });

    const app = express();
    const proxySetting = configureTrustProxy(app);
    assert.strictEqual(proxySetting, false, 'Default trust proxy must be false');
    app.use(buildHelmetMiddleware(['http://localhost:3000', 'http://localhost:5000']));
    app.use(express.json());
    app.use('/api/auth', authBaselineLimiter, authRoutes);
    app.use('/api/admin', adminRoutes);
    app.get('/api/protected-check', auth, (req, res) => res.json({ ok: true, role: req.user.role }));
    app.get('/api/admin-check', auth, admin, (req, res) => res.json({ ok: true }));

    await new Promise(resolve => { httpServer = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${httpServer.address().port}`;

    // --- GROUP 2: Helmet Headers & Leaflet/API CSP ---
    await check('4. Helmet sets security headers & Leaflet/OSM/Open-Meteo compatible CSP cleanly', async () => {
      const res = await fetch(`${baseUrl}/api/protected-check`);
      const csp = res.headers.get('content-security-policy') || '';
      assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
      assert.strictEqual(res.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.strictEqual(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.strictEqual(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert(csp.includes("default-src 'self'"), 'Missing default-src');
      assert(csp.includes("script-src 'self'"), 'Missing script-src self');
      assert(csp.includes('https://*.tile.openstreetmap.org'), 'Missing Leaflet OSM tiles in img-src');
      assert(csp.includes('https://nominatim.openstreetmap.org'), 'Missing Nominatim in connect-src');
      assert(csp.includes('https://api.open-meteo.com'), 'Missing Open-Meteo in connect-src');
      assert(csp.includes("object-src 'none'"), 'Missing object-src none');
    });

    // --- GROUP 3: Auth & RBAC Enforcement (401/403) ---
    await check('5. Rejects unauthenticated requests, malformed/tampered JWT, and expired JWT with 401', async () => {
      const rNoTok = await fetch(`${baseUrl}/api/protected-check`);
      assert.strictEqual(rNoTok.status, 401);

      const rBadTok = await fetch(`${baseUrl}/api/protected-check`, { headers: { Authorization: 'Bearer invalid.jwt.token' } });
      assert.strictEqual(rBadTok.status, 401);

      const expiredTok = jwt.sign({ id: citizen._id, role: 'citizen' }, getJwtSecret(), { expiresIn: -10 });
      const rExpTok = await fetch(`${baseUrl}/api/protected-check`, { headers: { Authorization: `Bearer ${expiredTok}` } });
      assert.strictEqual(rExpTok.status, 401);
    });

    await check('6. Preserves RBAC: Citizen/Worker rejected (403) on Admin routes; Admin succeeds (200); suspended blocked (403)', async () => {
      const citTok = jwt.sign({ id: citizen._id, role: 'citizen' }, getJwtSecret(), { expiresIn: '1h' });
      const wrkTok = jwt.sign({ id: worker._id, role: 'worker' }, getJwtSecret(), { expiresIn: '1h' });
      const admTok = jwt.sign({ id: adm._id, role: 'admin' }, getJwtSecret(), { expiresIn: '1h' });
      const susTok = jwt.sign({ id: suspended._id, role: 'citizen' }, getJwtSecret(), { expiresIn: '1h' });

      assert.strictEqual((await fetch(`${baseUrl}/api/admin-check`, { headers: { Authorization: `Bearer ${citTok}` } })).status, 403);
      assert.strictEqual((await fetch(`${baseUrl}/api/admin-check`, { headers: { Authorization: `Bearer ${wrkTok}` } })).status, 403);
      assert.strictEqual((await fetch(`${baseUrl}/api/admin-check`, { headers: { Authorization: `Bearer ${admTok}` } })).status, 200);
      assert.strictEqual((await fetch(`${baseUrl}/api/protected-check`, { headers: { Authorization: `Bearer ${susTok}` } })).status, 403);
    });

    // --- GROUP 4: Rate Limiting & Reverse-Proxy Spoof Protection ---
    await check('7. Invalid login credentials return 401 & repeated attempts with spoofed X-Forwarded-For STILL trigger HTTP 429', async () => {
      // Attempts 1..4 -> invalid credentials (401), rotating spoofed X-Forwarded-For each request!
      for (let i = 1; i <= 4; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${i}` },
          body: JSON.stringify({ email: 'seccitizen@test.local', password: 'WrongPassword!' })
        });
        assert.strictEqual(res.status, 401, `Attempt ${i} should return 401, got ${res.status}`);
      }
      // Attempt 5 with yet another spoofed X-Forwarded-For MUST STILL return 429 (cannot bypass limit via headers)
      const limitedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.99' },
        body: JSON.stringify({ email: 'seccitizen@test.local', password: 'ValidPass123!' })
      });
      assert.strictEqual(limitedRes.status, 429, `5th attempt with spoofed XFF must return 429, got ${limitedRes.status}`);
    });

    await check('8. Registration endpoint locks role to citizen AND rate-limits repeated attempts (HTTP 429)', async () => {
      for (let i = 1; i <= 3; i++) {
        const r = await fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `192.0.2.${i}` },
          body: JSON.stringify({ name: `Reg ${i}`, email: `reg${i}@test.local`, password: 'StrongPassword1!', role: 'admin' })
        });
        assert.strictEqual(r.status, 201);
        const body = await r.json();
        assert.strictEqual(body.user.role, 'citizen', 'Public registration must ignore admin role');
      }
      const r4 = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.250' },
        body: JSON.stringify({ name: 'Reg 4', email: 'reg4@test.local', password: 'StrongPassword1!' })
      });
      assert.strictEqual(r4.status, 429);
    });

    await check('9. Password recovery (/forgot-password & /reset-password) enforces generic response & HTTP 429 throttle', async () => {
      for (let i = 1; i <= 3; i++) {
        const r = await fetch(`${baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.${i}` },
          body: JSON.stringify({ email: 'nonexistent@test.local' })
        });
        assert.strictEqual(r.status, 200);
      }
      const rBlocked = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
        body: JSON.stringify({ email: 'seccitizen@test.local' })
      });
      assert.strictEqual(rBlocked.status, 429);

      const rResetBlocked = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'invalid', newPassword: 'NewPassword123!' })
      });
      assert.strictEqual(rResetBlocked.status, 429);
    });

    console.log(`\nSECURITY HARDENING SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    Object.assign(process.env, savedEnv);
    if (httpServer) httpServer.close();
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (memServer) await memServer.stop();
  }
}

runTests().catch(err => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
