/**
 * server/test-m14b-research-verification.js
 * Phase 4 & 7 Independent Security, Governance, Research Shadow & Intervention Audit Suite.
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
const modelRegistryService = require('./services/modelRegistryService');
const { PythonInferenceClient } = require('./services/pythonInferenceClient');

function reqJson(port, method, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const p = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        ...headers,
        ...(p ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(p) } : {})
      }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(d); } catch (_) {}
        resolve({ status: res.statusCode, body: j, raw: d });
      });
    });
    req.on('error', reject);
    if (p) req.write(p);
    req.end();
  });
}

async function main() {
  let mem = null;
  let srv = null;
  let passed = 0;
  let failed = 0;

  async function check(id, desc, fn) {
    try {
      await fn();
      console.log(`[PASS] ${id}: ${desc}`);
      passed++;
    } catch (e) {
      console.error(`[FAIL] ${id}: ${desc} -> ${e.message}`);
      failed++;
    }
  }

  try {
    mem = await MongoMemoryServer.create();
    await mongoose.connect(mem.getUri());

    const pwd = await bcrypt.hash('TestPass123!', 10);
    const cit = await User.create({ name: 'C', email: 'm14b_c@test.local', password: pwd, role: 'citizen' });
    const wrk = await User.create({ name: 'W', email: 'm14b_w@test.local', password: pwd, role: 'worker' });
    const adm = await User.create({ name: 'A', email: 'm14b_a@test.local', password: pwd, role: 'admin' });

    const citTok = jwt.sign({ id: cit._id, role: 'citizen' }, getJwtSecret(), { expiresIn: '1h' });
    const wrkTok = jwt.sign({ id: wrk._id, role: 'worker' }, getJwtSecret(), { expiresIn: '1h' });
    const admTok = jwt.sign({ id: adm._id, role: 'admin' }, getJwtSecret(), { expiresIn: '1h' });

    const app = express();
    app.use(express.json());
    app.use('/api/admin/rl', rlRoutes);
    app.use('/api/admin/interventions', interventionRoutes);
    srv = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
    const port = srv.address().port;

    await check('M14B-REG-01', 'Registry enforces RESEARCH_VALIDATED, HISTORICAL_DATA_DRIVEN_SIMULATION, productionEligible=false & checksum validity', () => {
      for (const mid of ['hist-bbmp-double-dqn-v1', 'hist-nyc-double-dqn-v1']) {
        const m = modelRegistryService.getModelById(mid);
        assert(m, `${mid} missing from registry`);
        assert.strictEqual(m.modelType, 'DOUBLE_DQN');
        assert.strictEqual(m.trainingSource, 'HISTORICAL_DATA_DRIVEN_SIMULATION');
        assert.strictEqual(m.approvalStatus, 'RESEARCH_VALIDATED');
        assert.strictEqual(m.productionEligible, false);
        assert.strictEqual(m.executionAllowed, false);
        const integ = modelRegistryService.verifyArtifactIntegrity(mid);
        assert.strictEqual(integ.valid, true, `Integrity failed for ${mid}: ${integ.status}`);
      }
    });

    await check('M14B-SEC-01', 'POST /api/admin/rl/research-shadow enforces 401 unauth and 403 citizen/worker RBAC', async () => {
      const r0 = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', {}, { city: 'BENGALURU', stateVector: new Array(16).fill(0.4) });
      const r1 = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${citTok}` }, { city: 'BENGALURU', stateVector: new Array(16).fill(0.4) });
      const r2 = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${wrkTok}` }, { city: 'BENGALURU', stateVector: new Array(16).fill(0.4) });
      assert.strictEqual(r0.status, 401);
      assert.strictEqual(r1.status, 403);
      assert.strictEqual(r2.status, 403);
    });

    await check('M14B-VAL-01', 'Invalid stateVector, out-of-range values, missing city & negative budget rejected HTTP 400', async () => {
      const badCity = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, { stateVector: new Array(16).fill(0.4) });
      const badLen = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, { city: 'BENGALURU', stateVector: [0.1, 0.2] });
      const badRange = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, { city: 'BENGALURU', stateVector: [1.5, ...new Array(15).fill(0.2)] });
      const badNeg = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, { city: 'BENGALURU', stateVector: new Array(16).fill(0.2), availableBudget: -10 });
      assert.strictEqual(badCity.status, 400);
      assert.strictEqual(badLen.status, 400);
      assert.strictEqual(badRange.status, 400);
      assert.strictEqual(badNeg.status, 400);
    });

    await check('M14B-GEO-01', 'Unsupported cities abstain cleanly as OUT_OF_GEOGRAPHIC_DOMAIN', async () => {
      const r = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, {
        city: 'CHENNAI',
        stateVector: new Array(16).fill(0.3)
      });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.body.prediction.abstain, true);
      assert.strictEqual(r.body.prediction.abstainReason, 'OUT_OF_GEOGRAPHIC_DOMAIN');
      assert.strictEqual(r.body.executionAllowed, false);
    });

    await check('M14B-SHD-01', 'Admin research-shadow returns BBMP & NYC masked predictions with zero DB mutations', async () => {
      const beforeIssues = await Issue.countDocuments();
      const beforeOutcomes = await InterventionOutcome.countDocuments();

      const bbmp = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, {
        city: 'BENGALURU',
        stateVector: new Array(16).fill(0.45),
        availableBudget: 24000,
        availableWorkers: 5
      });
      assert.strictEqual(bbmp.status, 200);
      assert.strictEqual(bbmp.body.available, true);
      assert.strictEqual(bbmp.body.executionAllowed, false);
      assert.strictEqual(bbmp.body.productionEligible, false);

      // Zero budget forces mask=[1,0,0,0,0,0,0] -> action 0
      const masked = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, {
        city: 'NYC',
        stateVector: new Array(16).fill(0.6),
        availableBudget: 0,
        availableWorkers: 1
      });
      assert.strictEqual(masked.status, 200);
      assert.deepStrictEqual(masked.body.prediction.actionMask, [1, 0, 0, 0, 0, 0, 0]);
      assert.strictEqual(masked.body.prediction.recommendedActionId, 0);
      assert.strictEqual(masked.body.executionAllowed, false);

      assert.strictEqual(await Issue.countDocuments(), beforeIssues);
      assert.strictEqual(await InterventionOutcome.countDocuments(), beforeOutcomes);
    });

    await check('M14B-FAIL-01', 'Inference daemon unavailability fails closed cleanly with HTTP 503', async () => {
      app.locals.mlInferenceClient = new PythonInferenceClient({ host: '127.0.0.1', port: 59999, timeoutMs: 250 });
      const down = await reqJson(port, 'POST', '/api/admin/rl/research-shadow', { Authorization: `Bearer ${admTok}` }, {
        city: 'BENGALURU',
        stateVector: new Array(16).fill(0.4)
      });
      delete app.locals.mlInferenceClient;
      assert.strictEqual(down.status, 503);
      assert.strictEqual(down.body.executionAllowed, false);
      assert.strictEqual(down.body.productionEligible, false);
    });

    await check('M14B-M15-01', 'createIntervention blocks missing live metrics from receiving LIVE_DATA label', async () => {
      const noLive = await reqJson(port, 'POST', '/api/admin/interventions', { Authorization: `Bearer ${admTok}` }, {
        category: 'Potholes',
        department: 'Potholes',
        interventionType: 'inspection'
      });
      assert.strictEqual(noLive.status, 400);
      assert(noLive.body.error.includes('Blocked') || noLive.body.error.includes('Failed to capture'));
    });

    console.log(`\n=== M14B VERIFICATION SUITE: ${passed}/${passed + failed} PASSED ===`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (srv) srv.close();
    await mongoose.disconnect();
    if (mem) await mem.stop();
  }
}

main().catch(err => {
  console.error('Fatal M14B suite error:', err);
  process.exit(1);
});
