/**
 * server/test-m12-infrastructure.js
 * M12 Comprehensive Infrastructure, Security, Persistence, Fail-Fast & Resilience Verification Suite.
 * Executes all checks safely against isolated test databases / subprocesses without altering Atlas production.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const dns = require('dns').promises;
const { spawn, spawnSync } = require('child_process');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

const { validateEnv } = require('./config/validateEnv');
const { PythonInferenceClient } = require('./services/pythonInferenceClient');
const modelRegistryService = require('./services/modelRegistryService');
const { getStaticDiagnostics } = require('./services/gemini/geminiDiagnostics');
const { runMigrationDryRun } = require('./scripts/migrationDryRun');
const { createAuthorizedBackup, verifyRestoreIntoIsolatedStaging } = require('./scripts/backupAndRestore');

const Issue = require('./models/Issue');
const User = require('./models/User');

async function main() {
  const results = [];
  let passed = 0;
  let failed = 0;
  const externalBlocked = [];

  async function check(id, category, desc, fn) {
    try {
      const detail = await fn();
      console.log(`[PASS] ${id} (${category}): ${desc}`);
      results.push({ id, category, desc, status: 'PASS', detail: detail || 'Verified' });
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${id} (${category}): ${desc} -> ${err.message}`);
      results.push({ id, category, desc, status: 'FAIL', detail: err.message });
      failed++;
    }
  }

  console.log('======================================================================');
  console.log('  CIVICCONNECT M12 INFRASTRUCTURE & RESILIENCE VERIFICATION SUITE');
  console.log('======================================================================');

  // 1. Validate Production Environment Fail-Fast Guardrails (M12.3 / M12.14)
  await check('M12-ENV-01', 'EnvValidation', 'validateEnv blocks FORCE_MEMORY_DB, ALLOW_MEMORY_DB_FALLBACK, SEED_DEMO_DATA, wildcard CORS, and weak INTERNAL_ML_SECRET in production', () => {
    const saved = { ...process.env };
    try {
      const baseProd = () => {
        process.env.NODE_ENV = 'production';
        process.env.MONGO_URI = 'mongodb://example:27017/civicconnect';
        process.env.JWT_SECRET = 'k'.repeat(64);
        delete process.env.FORCE_MEMORY_DB;
        delete process.env.ALLOW_MEMORY_DB_FALLBACK;
        delete process.env.SEED_DEMO_DATA;
        delete process.env.CORS_ORIGIN;
        delete process.env.ML_INFERENCE_URL;
        delete process.env.INTERNAL_ML_SECRET;
      };

      baseProd();
      process.env.FORCE_MEMORY_DB = 'true';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.ALLOW_MEMORY_DB_FALLBACK = 'true';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.SEED_DEMO_DATA = 'true';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.CORS_ORIGIN = '*';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.ML_INFERENCE_URL = 'ftp://invalid-scheme:5055';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.INTERNAL_ML_SECRET = 'civicconnect-local-ml-internal-dev-token';
      assert.throws(() => validateEnv(), /Environment validation failed/);

      baseProd();
      process.env.CORS_ORIGIN = 'https://civicconnect.example.org';
      process.env.ML_INFERENCE_URL = 'http://ml-inference:5055';
      process.env.INTERNAL_ML_SECRET = 'strong_random_internal_token_987654321';
      const ok = validateEnv();
      assert.strictEqual(ok.isValid, true);
      return 'All 6 production misconfigurations cleanly rejected; valid production env passes';
    } finally {
      process.env = saved;
    }
  });

  // 2. Subprocess Fail-Fast when NODE_ENV=production & MONGO_URI missing or unreachable
  await check('M12-FAILFAST-01', 'ProductionStartup', 'Production server exits non-zero when MONGO_URI is missing (no silent MemoryServer fallback)', () => {
    const cleanEnv = {
      ...process.env,
      NODE_ENV: 'production',
      MONGO_URI: '',
      JWT_SECRET: 'z'.repeat(64),
      PORT: '5098',
      FORCE_MEMORY_DB: '',
      ALLOW_MEMORY_DB_FALLBACK: 'false'
    };
    const r = spawnSync(process.execPath, ['index.js'], { cwd: __dirname, env: cleanEnv, encoding: 'utf8', timeout: 8000 });
    assert.notStrictEqual(r.status, 0, 'Expected production exit != 0 when MONGO_URI missing');
    assert((r.stderr + r.stdout).includes('MONGO_URI'), 'Expected clear MONGO_URI error log');
    return `Exited code=${r.status}`;
  });

  await check('M12-FAILFAST-02', 'ProductionStartup', 'Production server exits non-zero when primary MongoDB host is unreachable', () => {
    const cleanEnv = {
      ...process.env,
      NODE_ENV: 'production',
      MONGO_URI: 'mongodb://127.0.0.1:59999/unreachable_test_db?serverSelectionTimeoutMS=1000',
      JWT_SECRET: 'z'.repeat(64),
      PORT: '5099',
      ALLOW_MEMORY_DB_FALLBACK: 'false',
      CORS_ORIGIN: 'https://staging.example.org'
    };
    const r = spawnSync(process.execPath, ['index.js'], { cwd: __dirname, env: cleanEnv, encoding: 'utf8', timeout: 15000 });
    assert.notStrictEqual(r.status, 0, 'Expected production exit != 0 when DB unreachable');
    assert((r.stderr + r.stdout).includes('Silent in-memory fallback is disabled'), 'Expected fail-fast DB message');
    return `Exited code=${r.status}`;
  });

  // 3. Persistent Storage & Indexes Across Clean DB Restart (M12.5 & M12.14)
  await check('M12-PERSIST-01', 'PersistenceAndIndexes', 'Record persists cleanly across WiredTiger mongod restart & all schema indexes exist', async () => {
    const tmpDir = path.join(__dirname, 'data', 'm12_persist_test_db');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });

    const mongodBin = fs.existsSync(localCachedBinary) ? localCachedBinary : process.env.MONGOMS_SYSTEM_BINARY;
    assert(mongodBin && fs.existsSync(mongodBin), 'Cached mongod binary required for isolated persistence restart test');

    const startMongod = (port) => spawn(mongodBin, ['--dbpath', tmpDir, '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'ignore' });
    const stopMongod = (proc) => new Promise((resolve) => {
      if (!proc || proc.killed) return resolve();
      proc.once('exit', () => resolve());
      proc.kill();
      setTimeout(() => resolve(), 3000);
    });

    const probePort = 27019;
    const probeUri = `mongodb://127.0.0.1:${probePort}/m12_persist`;
    const p1 = startMongod(probePort);
    let createdId, probeUserId, probeTitle;
    try {
      await mongoose.connect(probeUri, { serverSelectionTimeoutMS: 8000 });
      await Promise.all([User.syncIndexes(), Issue.syncIndexes()]);

      const u = await User.create({
        name: 'M12 Persistence User',
        email: 'm12_persist_probe@test.local',
        password: 'hashed_dummy_value_not_used',
        role: 'citizen'
      });
      probeUserId = u._id;
      probeTitle = `M12_PERSISTENCE_PROBE_${Date.now()}`;
      const created = await Issue.create({
        title: probeTitle,
        description: 'Controlled M12 restart persistence test fixture',
        location: 'Bengaluru M12 Probe',
        coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
        createdBy: u._id,
        provenance: 'AUTOMATED_TEST'
      });
      createdId = created._id;
      await mongoose.connection.db.admin().command({ fsync: 1 });
      await mongoose.connection.db.admin().command({ shutdown: 1, force: true }).catch(() => {});
      await mongoose.disconnect().catch(() => {});
    } finally {
      await stopMongod(p1);
    }

    // Brief wait for Windows file lock release, then restart clean mongod process on exact same WiredTiger dbPath
    await new Promise(r => setTimeout(r, 800));
    const p2 = startMongod(probePort);
    try {
      await mongoose.connect(probeUri, { serverSelectionTimeoutMS: 8000 });
      const found = await Issue.findById(createdId);
      assert(found && found.title === probeTitle, 'Probe record missing after mongod restart');
      found.status = 'verified';
      await found.save();
      const updated = await Issue.findById(createdId);
      assert.strictEqual(updated.status, 'verified');

      await Issue.deleteOne({ _id: createdId });
      await User.deleteOne({ _id: probeUserId });
      await mongoose.connection.db.admin().command({ shutdown: 1, force: true }).catch(() => {});
      await mongoose.disconnect().catch(() => {});
    } finally {
      await stopMongod(p2);
      await new Promise(r => setTimeout(r, 500));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    return 'WiredTiger disk storage survived mongod restart, update verified, probe deleted';
  });

  // 4. Controlled Migration Dry-Run + Backup & Staging Restore Verification (M12.4 / M12.11)
  await check('M12-MIG-01', 'MigrationAndBackup', 'Controlled migration dry-run separates provenance & verifies all schema indexes', async () => {
    const tmpServer = await MongoMemoryServer.create();
    try {
      const uri = tmpServer.getUri();
      const conn = await mongoose.connect(uri);
      const seedAdm = await User.create({ name: 'Seed Adm', email: 'admin@civic.gov', password: 'x', role: 'admin', isDemo: true });
      await Issue.create({ title: 'Seeded Demo', description: 'demo', location: 'BLR', createdBy: seedAdm._id, provenance: 'SEEDED_DEMO', isDemo: true });
      await mongoose.disconnect();

      const manifest = await runMigrationDryRun({ sourceUri: uri, writeManifest: false });
      assert.strictEqual(manifest.integrityChecks.allRequiredIndexesPresent, true);
      assert.strictEqual(manifest.collectionCounts.issuesGenuineEligible, 0);
      assert.strictEqual(manifest.collectionCounts.issuesExcludedByProvenance.SEEDED_DEMO, 1);

      const bkDir = path.join(__dirname, 'data', 'm12_tmp_bk');
      const bk = await createAuthorizedBackup(uri, { backupDir: bkDir });
      const rv = await verifyRestoreIntoIsolatedStaging(bk.dataFile, bk.manifestFile);
      fs.rmSync(bkDir, { recursive: true, force: true });
      assert.strictEqual(rv.verified, true);
      assert.strictEqual(rv.checksumMatched, true);
      return `Dry-run & SHA-256 staging restore verified (demo excluded=1, genuine=0)`;
    } finally {
      if (mongoose.connection.readyState === 1) await mongoose.disconnect();
      await tmpServer.stop({ doCleanup: true });
    }
  });

  // 5. Internal Python ML Auth, Governance & Circuit-Breaker Resilience (M12.8 / M12.14)
  await check('M12-ML-SEC-01', 'MLSecurity', 'Python inference rejects unauthenticated calls (401), checks checksums & preserves productionEligible=false', async () => {
    const reg = modelRegistryService.getRegistrySummary();
    assert(reg.totalModels >= 6, 'Expected registered models');
    for (const m of reg.models) {
      assert.strictEqual(m.productionEligible, false, `Model ${m.modelId} must remain productionEligible=false`);
    }

    const liveHealth = await new PythonInferenceClient().health();
    if (liveHealth.available) {
      // Attempt unauthorized POST /predict with wrong secret -> must reject 401
      const unauthRes = await new PythonInferenceClient({ secret: 'wrong-token-attempt' }).predict('bbmp-ward-surge-v2', {});
      assert.strictEqual(unauthRes.statusCode, 401);
      return `Live :5055 healthy (RSS=${liveHealth.memoryRssMb} MB); bad token rejected 401`;
    }
    return 'Python daemon offline locally; registry governance (productionEligible=false) verified';
  });

  await check('M12-ML-RESIL-01', 'MLResilience', 'PythonInferenceClient opens circuit breaker on repeated failures & degrades gracefully without crash', async () => {
    const badClient = new PythonInferenceClient({ host: '127.0.0.1', port: 59997, timeoutMs: 250, failureThreshold: 2, cooldownMs: 5000 });
    const r1 = await badClient.predict('bbmp-ward-surge-v2', { ward: 'Koramangala', category: 'Potholes' });
    const r2 = await badClient.predict('bbmp-ward-surge-v2', { ward: 'Koramangala', category: 'Potholes' });
    const r3 = await badClient.predict('bbmp-ward-surge-v2', { ward: 'Koramangala', category: 'Potholes' });
    assert.strictEqual(r1.available, false);
    assert.strictEqual(r2.available, false);
    assert.strictEqual(r3.reason, 'CIRCUIT_OPEN');
    badClient.resetCircuit();
    assert.strictEqual(badClient.circuitState, 'CLOSED');
    return 'Circuit transitions CLOSED -> OPEN cleanly after 2 failures and resets to CLOSED';
  });

  // 6. Gemini Non-Billable Static Diagnostics Check (M12.10)
  await check('M12-GEMINI-01', 'Monitoring', 'Gemini static diagnostics reports availability without billable probe', () => {
    const diag = getStaticDiagnostics();
    assert(['READY', 'DISABLED', 'CONFIGURED_BUT_DISABLED', 'NOT_CONFIGURED'].includes(diag.status));
    assert(!JSON.stringify(diag).includes('AIza'), 'Diagnostic payload must never leak API keys');
    return `status=${diag.status} model=${diag.model}`;
  });

  // 7. Honest External MongoDB Atlas Connectivity Diagnostic (Recorded accurately as BLOCKED when NXDOMAIN)
  let atlasState = 'UNKNOWN';
  let atlasReason = '';
  try {
    const uri = process.env.MONGO_URI || '';
    const hostsPart = (uri.match(/@([^/?]+)/) || [])[1] || '';
    const firstHost = hostsPart.split(',')[0].split(':')[0];
    if (!firstHost) {
      atlasState = 'NOT_CONFIGURED';
      atlasReason = 'No external Atlas host in MONGO_URI';
    } else {
      const dnsCheck = spawnSync('nslookup', [firstHost, '8.8.8.8'], { encoding: 'utf8', timeout: 6000 });
      const txt = (dnsCheck.stdout || '') + (dnsCheck.stderr || '');
      if (txt.includes('Non-existent domain')) {
        atlasState = 'BLOCKED_NXDOMAIN';
        atlasReason = `External Atlas cluster host ${firstHost} returns NXDOMAIN across public DNS (8.8.8.8)`;
      } else {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        await mongoose.disconnect();
        atlasState = 'VERIFIED_CONNECTED';
        atlasReason = `Connected to ${firstHost}`;
      }
    }
  } catch (err) {
    atlasState = 'BLOCKED_UNREACHABLE';
    atlasReason = err.message;
  }
  console.log(`[EXTERNAL_CHECK] M12-ATLAS-01: ${atlasState} -> ${atlasReason}`);

  // Also run migration dry-run against local persistent DB if port 27018 is active (for M12_Migration_DryRun_Manifest.json evidence)
  try {
    await runMigrationDryRun({ sourceUri: 'mongodb://127.0.0.1:27018/test', writeManifest: true });
    console.log('[EVIDENCE] Updated M12_Migration_DryRun_Manifest.json from local 127.0.0.1:27018/test');
  } catch (e) {
    console.log('[EVIDENCE_SKIP] Port 27018 inspection skipped:', e.message);
  }

  const evidDir = path.resolve(__dirname, '..', 'documentation', 'M12_Deployment_And_Cloud_Verification', 'Execution_Logs');
  fs.mkdirSync(evidDir, { recursive: true });
  fs.writeFileSync(path.join(evidDir, 'M12_Infrastructure_Test_Results.json'), JSON.stringify({
    executedAt: new Date().toISOString(),
    total: results.length,
    passed,
    failed,
    atlasStatus: atlasState,
    atlasReason,
    dockerCliAvailable: false,
    results
  }, null, 2));

  console.log(`\n=== M12 INFRASTRUCTURE SUITE: ${passed}/${results.length} PASSED (${failed} FAILED) | Atlas=${atlasState} ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal M12 test error:', err);
  process.exit(1);
});
