/**
 * server/test-m14-dqn-validation.js
 * M14.11 Security, Intervention Lifecycle, Reward Safety, Checkpoint Integrity & DQN Gate Suite.
 * Executes exclusively in isolated MongoMemoryServer — never touches production records or model gates.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

const { getJwtSecret } = require('./config/validateEnv');
const rlRoutes = require('./routes/reinforcementLearning');
const interventionRoutes = require('./routes/interventions');
const User = require('./models/User');
const Issue = require('./models/Issue');
const InterventionOutcome = require('./models/InterventionOutcome');
const PublicHistoricalIncident = require('./models/PublicHistoricalIncident');
const DQNAgent = require('./ml/reinforcementLearning/dqn/dqnAgent');
const STATE_SPECIFICATION = require('./ml/reinforcementLearning/stateSpecification');
const { ACTION_CATALOG, generateActionMask, encodeAction } = require('./ml/reinforcementLearning/actionEncoder');
const { selectAction } = require('./ml/reinforcementLearning/dqn/actionSelector');
const { evaluateDataHealth } = require('./services/rlDataQualityService');
const { extractRealTransitions } = require('./services/rlDataService');
const dqnTrainingService = require('./services/dqnTrainingService');
const AdaptiveDecisionEngine = require('./services/adaptiveDecisionEngine');
const tf = require('@tensorflow/tfjs');

function requestJson(port, method, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        ...headers,
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {})
      }
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, body: json, raw });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  const results = [];
  let passed = 0;
  let failed = 0;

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

  let memServer = null;
  let httpServer = null;
  try {
    memServer = await MongoMemoryServer.create();
    await mongoose.connect(memServer.getUri());

    const pwd = await bcrypt.hash('TestPass123!', 10);
    const citizen = await User.create({ name: 'M14 Cit', email: 'm14cit@test.local', password: pwd, role: 'citizen' });
    const worker = await User.create({ name: 'M14 Wrk', email: 'm14wrk@test.local', password: pwd, role: 'worker' });
    const admin = await User.create({ name: 'M14 Adm', email: 'm14adm@test.local', password: pwd, role: 'admin' });

    const citToken = jwt.sign({ id: citizen._id, role: 'citizen' }, getJwtSecret(), { expiresIn: '1h' });
    const wrkToken = jwt.sign({ id: worker._id, role: 'worker' }, getJwtSecret(), { expiresIn: '1h' });
    const admToken = jwt.sign({ id: admin._id, role: 'admin' }, getJwtSecret(), { expiresIn: '1h' });

    const app = express();
    app.use(express.json());
    app.use('/api/admin/rl', rlRoutes);
    app.use('/api/admin/interventions', interventionRoutes);

    httpServer = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = httpServer.address().port;

    const genuineIssue = await Issue.create({
      title: 'M14 Verified Road Hazard',
      description: 'Isolated test issue',
      location: 'Bengaluru Test Point',
      department: 'Potholes',
      priority: 'high',
      status: 'in_progress',
      coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
      createdBy: citizen._id,
      provenance: 'GENUINE_OPERATIONAL',
      isDemo: false
    });

    const missingIssueId = new mongoose.Types.ObjectId();

    await check('M14-AUTH-01', 'SecurityRBAC', 'Unauthenticated (401) & Citizen/Worker (403) blocked on /api/admin/rl/train & /api/admin/interventions', async () => {
      const r0 = await requestJson(port, 'POST', '/api/admin/rl/train', {}, { mode: 'production' });
      const r1 = await requestJson(port, 'POST', '/api/admin/rl/train', { Authorization: `Bearer ${citToken}` }, { mode: 'production' });
      const r2 = await requestJson(port, 'POST', '/api/admin/rl/train', { Authorization: `Bearer ${wrkToken}` }, { mode: 'production' });
      const r3 = await requestJson(port, 'GET', '/api/admin/interventions', { Authorization: `Bearer ${citToken}` });
      assert.strictEqual(r0.status, 401);
      assert.strictEqual(r1.status, 403);
      assert.strictEqual(r2.status, 403);
      assert.strictEqual(r3.status, 403);
      return '401 unauth, 403 non-admin enforced';
    });

    await check('M14-GATE-01', 'ProductionGate', 'Production DQN training remains strictly blocked (400 INSUFFICIENT_DATA) at 0 and 49 eligible transitions', async () => {
      const rZero = await requestJson(port, 'POST', '/api/admin/rl/train', { Authorization: `Bearer ${admToken}` }, { mode: 'production' });
      assert.strictEqual(rZero.status, 400);
      assert.strictEqual(rZero.body.status, 'INSUFFICIENT_DATA');

      // Insert 49 valid synthetic-fixture evaluated transitions (still 1 short of 50 gate)
      const docs = [];
      const baseTime = Date.now() - 10 * 86400 * 1000;
      for (let i = 0; i < 49; i++) {
        docs.push({
          issueId: genuineIssue._id,
          category: i % 2 === 0 ? 'Potholes' : 'Water leakage',
          department: i % 2 === 0 ? 'Potholes' : 'Water leakage',
          interventionType: ACTION_CATALOG[i % 2 === 0 ? 0 : 1].type,
          resources: { workers: 2, vehicles: 1, hours: 3, cost: 200, availabilityStatus: 'KNOWN' },
          beforeMetrics: { priorityScore: 70 + (i % 10), riskScore: 65, slaRisk: 100, openIssues: 3, recurringCount: 1, hotspotLevel: 4, departmentWorkload: 20, source: 'LIVE_DATA' },
          afterMetrics: { priorityScore: 40, riskScore: 35, slaRisk: 25, openIssues: 1, recurringCount: 0, hotspotLevel: 2, departmentWorkload: 15, source: 'LIVE_DATA' },
          reward: { value: 90 - (i % 15), riskReduction: 30, slaImprovement: 75, issueReduction: 2 },
          status: 'EVALUATED',
          evaluationSource: 'LIVE_DATA',
          trainingEligible: true,
          executedAt: new Date(baseTime + i * 3600000),
          evaluatedAt: new Date(baseTime + i * 3600000 + 7200000)
        });
      }
      await InterventionOutcome.insertMany(docs);
      const r49 = await requestJson(port, 'POST', '/api/admin/rl/train', { Authorization: `Bearer ${admToken}` }, { mode: 'production' });
      assert.strictEqual(r49.status, 400);
      const dqnDirect = await dqnTrainingService.trainDQN('production', admin._id);
      assert.strictEqual(dqnDirect.status, 'INSUFFICIENT_DATA');
      await InterventionOutcome.deleteMany({});
      return 'Blocked cleanly at both 0/50 and 49/50 transitions';
    });

    await check('M14-LIFE-01', 'LifecycleValidation', 'Invalid state transitions (unapproved execute, unexecuted evaluate, premature <1h, missing afterMetrics) rejected 400', async () => {
      const created = await InterventionOutcome.create({
        issueId: genuineIssue._id,
        category: 'Potholes',
        department: 'Potholes',
        interventionType: ACTION_CATALOG[0].type,
        resources: { workers: 2, vehicles: 1, hours: 2, cost: 300, availabilityStatus: 'KNOWN' },
        beforeMetrics: { priorityScore: 70, riskScore: 60, slaRisk: 100, openIssues: 1, source: 'LIVE_DATA' },
        status: 'RECOMMENDED'
      });

      const badExec = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/execute`, { Authorization: `Bearer ${admToken}` }, {});
      assert.strictEqual(badExec.status, 400);

      const badEval = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/evaluate`, { Authorization: `Bearer ${admToken}` }, {});
      assert.strictEqual(badEval.status, 400);

      const appRes = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/approve`, { Authorization: `Bearer ${admToken}` }, {});
      assert.strictEqual(appRes.status, 200);

      // Negative cost rejected
      const negCost = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/execute`, { Authorization: `Bearer ${admToken}` }, {
        actualResources: { workers: 2, vehicles: 1, hours: 2, cost: -50, availabilityStatus: 'KNOWN' }
      });
      assert.strictEqual(negCost.status, 400);

      const exRes = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/execute`, { Authorization: `Bearer ${admToken}` }, {});
      assert.strictEqual(exRes.status, 200);

      // Premature evaluate (elapsed ~0s with requireObservationWindow=true) rejected 400
      const premRes = await requestJson(port, 'POST', `/api/admin/interventions/${created._id}/evaluate`, { Authorization: `Bearer ${admToken}` }, { requireObservationWindow: true });
      assert.strictEqual(premRes.status, 400);

      // Missing active metrics (orphan issueId) MUST fail closed with 400 instead of fabricating fake improvement!
      const orphan = await InterventionOutcome.create({
        issueId: missingIssueId,
        category: 'Potholes',
        department: 'Potholes',
        interventionType: ACTION_CATALOG[0].type,
        beforeMetrics: { priorityScore: 70, riskScore: 60, slaRisk: 100, openIssues: 1, source: 'LIVE_DATA' },
        status: 'EXECUTED',
        executedAt: new Date(Date.now() - 48 * 3600000)
      });
      const noFakeRes = await requestJson(port, 'POST', `/api/admin/interventions/${orphan._id}/evaluate`, { Authorization: `Bearer ${admToken}` }, {});
      assert.strictEqual(noFakeRes.status, 400);
      assert(noFakeRes.body.error.includes('UNAVAILABLE_AFTER_METRICS'));
      await InterventionOutcome.deleteMany({});
      return 'Lifecycle locks, negative resource guard, premature block, and no-fake-metrics guard verified';
    });

    await check('M14-ISOL-01', 'SourceIsolation', 'Simulation, manual admin entries & PublicHistoricalIncident excluded from extractRealTransitions()', async () => {
      await InterventionOutcome.create([
        {
          issueId: genuineIssue._id, category: 'Potholes', department: 'Potholes', interventionType: ACTION_CATALOG[0].type,
          beforeMetrics: { priorityScore: 60, riskScore: 60, source: 'SIMULATION' }, afterMetrics: { priorityScore: 10, riskScore: 10, source: 'SIMULATION' },
          reward: { value: 50 }, status: 'EVALUATED', evaluationSource: 'SIMULATION', trainingEligible: true
        },
        {
          issueId: genuineIssue._id, category: 'Potholes', department: 'Potholes', interventionType: ACTION_CATALOG[0].type,
          beforeMetrics: { priorityScore: 60, riskScore: 60, source: 'MANUAL_ADMIN_ENTRY' }, afterMetrics: { priorityScore: 10, riskScore: 10, source: 'MANUAL_ADMIN_ENTRY' },
          reward: { value: 50 }, status: 'EVALUATED', evaluationSource: 'MANUAL_ADMIN_ENTRY', trainingEligible: true
        }
      ]);
      await PublicHistoricalIncident.create({
        sourceName: 'BBMP_TEST', sourceDataset: 'bbmp_test', sourceRecordId: 'HIST-M14-1',
        reportedAt: new Date(), category: 'Potholes', description: 'Historical record'
      });
      const real = await extractRealTransitions();
      assert.strictEqual(real.length, 0);
      await InterventionOutcome.deleteMany({});
      await PublicHistoricalIncident.deleteMany({});
      return '0 synthetic/manual/historical records leaked into replay buffer';
    });

    await check('M14-MASK-01', 'ActionMasking', 'Unknown action throws; tight budget masks unaffordable actions & selectAction rejects all-zero masks', () => {
      assert.throws(() => encodeAction('ROAD_PATCHING'), /Unknown action type/);
      const tight = generateActionMask('Potholes', { workers: 0, vehicles: 0, budget: 0, workingHours: 0 });
      assert(tight.mask.every(v => v === 0));
      const dummyQ = tf.tensor1d(new Array(ACTION_CATALOG.length).fill(10));
      const sel = selectAction(dummyQ, tight.mask, 0);
      dummyQ.dispose();
      assert.strictEqual(sel.recommendedActionId, null);
      assert.strictEqual(sel.reason, 'NO_VALID_ACTION');
      return 'Zero-mask & unknown-action protections verified';
    });

    await check('M14-CKPT-01', 'CheckpointIntegrity', 'Pure-JS Node checkpoint save/load matches Q-values & detects SHA-256 weight tampering', async () => {
      const tmpCkpt = path.join(__dirname, 'ml', 'models', 'm14_test_ckpt_tmp');
      fs.rmSync(tmpCkpt, { recursive: true, force: true });
      const a1 = new DQNAgent(STATE_SPECIFICATION.dimension, ACTION_CATALOG.length);
      const testVec = [0.7, 0.6, 1.0, 0.2, 0.1, 0.5, 0.3];
      const qBefore = tf.tidy(() => a1.onlineNetwork.predict(tf.tensor2d([testVec], [1, 7])).dataSync()[0]);
      await a1.save(tmpCkpt);

      const a2 = new DQNAgent(STATE_SPECIFICATION.dimension, ACTION_CATALOG.length);
      await a2.load(tmpCkpt);
      const qAfter = tf.tidy(() => a2.onlineNetwork.predict(tf.tensor2d([testVec], [1, 7])).dataSync()[0]);
      assert(Math.abs(qBefore - qAfter) < 1e-6, 'Reloaded checkpoint Q-values drifted');

      // Corrupt weights.bin -> must throw CHECKPOINT_CORRUPTED
      const wPath = path.join(tmpCkpt, 'weights.bin');
      const buf = fs.readFileSync(wPath);
      buf[0] = buf[0] ^ 0xff;
      fs.writeFileSync(wPath, buf);
      let threwCorrupt = false;
      try {
        await a2.load(tmpCkpt);
      } catch (e) {
        threwCorrupt = e.message.includes('CHECKPOINT_CORRUPTED');
      }
      fs.rmSync(tmpCkpt, { recursive: true, force: true });
      assert.strictEqual(threwCorrupt, true);
      return 'Pure-JS save/load parity <1e-6 & SHA-256 tamper rejection verified';
    });

    await check('M14-SHADOW-01', 'ShadowAndApproval', 'Shadow endpoint preserves executionAllowed=false & AdaptiveEngine refuses unvalidated DQN', async () => {
      const shRes = await requestJson(port, 'POST', '/api/admin/rl/shadow-recommendation', { Authorization: `Bearer ${admToken}` }, { issueId: genuineIssue._id });
      assert.strictEqual(shRes.status, 200);
      assert.strictEqual(shRes.body.executionAllowed, false);
      assert.strictEqual(shRes.body.mode, 'SHADOW');

      const dqnStrat = (await AdaptiveDecisionEngine.getAvailableStrategies()).find(s => s.id === 'DQN');
      assert.strictEqual(dqnStrat.status, 'UNAVAILABLE');
      const detDec = await AdaptiveDecisionEngine.makeDecision(genuineIssue._id, 'DETERMINISTIC', { workers: 5, vehicles: 2, budget: 5000, workingHours: 20 });
      assert.strictEqual(detDec.approvalRequired, true);
      assert.strictEqual(detDec.strategyId, 'DETERMINISTIC');
      return 'Shadow executionAllowed=false & manual approvalRequired=true verified';
    });

    const outDir = path.resolve(__dirname, '..', 'documentation', 'M14_Production_DQN_Training', 'Execution_Logs');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'M14_Validation_Test_Results.json'), JSON.stringify({
      executedAt: new Date().toISOString(),
      total: results.length,
      passed,
      failed,
      results
    }, null, 2));

    console.log(`\n=== M14 DQN VALIDATION SUITE: ${passed}/${results.length} PASSED (${failed} FAILED) ===`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    if (httpServer) await new Promise(r => httpServer.close(r));
    await mongoose.disconnect().catch(() => {});
    if (memServer) await memServer.stop({ doCleanup: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('Fatal M14 suite error:', err);
  process.exit(1);
});
