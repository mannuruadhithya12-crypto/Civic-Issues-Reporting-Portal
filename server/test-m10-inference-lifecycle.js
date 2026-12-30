/**
 * server/test-m10-inference-lifecycle.js
 * Complete M10.4 + M10.13 + M10.15 End-to-End AI Inference Lifecycle Verification Suite.
 * Covers all 30 required lifecycle scenarios, 4-layer Training-Serving consistency,
 * Python service fault-injection + restart recovery, Gemini grounding + claim redaction + timeout,
 * Shadow mode horizon/non-mutation, explicit provenance isolation, and P50/P95/P99 benchmarks.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}
require('dotenv').config({ path: path.join(__dirname, '.env') });
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'test-m10-lifecycle-secret-key-32-chars!!';

const { MongoMemoryServer } = require('mongodb-memory-server');
const modelRegistryService = require('./services/modelRegistryService');
const { PythonInferenceClient, defaultClient } = require('./services/pythonInferenceClient');
const { routePrediction } = require('./services/modelRouterService');
const runtimeFeaturePipeline = require('./services/runtimeFeaturePipeline');
const { validateModelOutput } = require('./services/outputValidatorService');
const { buildGenuineOperationalFilter, getProvenanceBreakdown } = require('./services/provenanceService');
const { buildDataset } = require('./ml/datasetBuilder');
const { evaluatePendingShadowOutcomes, getShadowValidationSummary } = require('./services/shadowModeService');
const { explainValidatedModelOutput, predictionCache } = require('./services/gemini/predictionIntelligence');
const { clearTraces } = require('./services/inferenceTraceService');
const User = require('./models/User');
const Issue = require('./models/Issue');
const InterventionOutcome = require('./models/InterventionOutcome');
const PublicHistoricalIncident = require('./models/PublicHistoricalIncident');
const ShadowPredictionLog = require('./models/ShadowPredictionLog');
const predictionRoutes = require('./routes/predictions');

const PORT_MAIN = 5061;
const PORT_TAMPER = 5062;
const PORT_DOWN = 5063;
const SECRET = process.env.INTERNAL_ML_SECRET || 'civicconnect-local-ml-internal-dev-token';

const M10_DOC = path.resolve(__dirname, '../documentation/M10_Inference_Lifecycle');
const GOLD_PATH = path.join(M10_DOC, 'Inference_Traces/Training_Serving_Gold_Reference.json');

function ensureDirs() {
  for (const sub of ['Execution_Logs', 'Inference_Traces', 'API_Evidence']) {
    fs.mkdirSync(path.join(M10_DOC, sub), { recursive: true });
  }
}

function pct(sorted, p) {
  if (!sorted.length) return 0;
  return Number(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))].toFixed(2));
}

function httpReq(port, method, route, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: route,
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

async function waitForHealth(port, ms = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const h = await httpReq(port, 'GET', '/health');
      if (h.status === 200 && h.body?.status === 'OK') return { coldStartMs: Date.now() - t0, health: h.body };
    } catch (_) {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error(`Python health timeout on ${port}`);
}

async function run() {
  ensureDirs();
  const gold = JSON.parse(fs.readFileSync(GOLD_PATH, 'utf8'));
  const results = [];
  const rec = (id, kind, desc, passed, extra = {}) => {
    results.push({ id, kind, desc, status: passed ? 'PASS' : 'FAIL', extra });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} [${kind}]: ${desc}`);
    if (!passed) console.error('   ->', extra);
  };

  let pyProc = null;
  let pyTamper = null;
  let memServer = null;
  let expServer = null;
  const apiEvidence = [];
  const capturedTraces = [];

  try {
    memServer = await MongoMemoryServer.create();
    await mongoose.connect(memServer.getUri());
    clearTraces();
    predictionCache.clear();

    const adminUser = await User.create({ name: 'M10 Admin', email: 'm10admin@test.local', password: 'Password@123', role: 'admin' });
    const citizenUser = await User.create({ name: 'M10 Cit', email: 'm10cit@test.local', password: 'Password@123', role: 'citizen' });
    const admToken = jwt.sign({ id: adminUser._id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const citToken = jwt.sign({ id: citizenUser._id, role: 'citizen' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    // Mount real inference port on defaultClient temporarily so Express endpoints talk cleanly to isolated test Python process
    const origPort = defaultClient.port;
    defaultClient.port = PORT_MAIN;
    defaultClient.resetCircuit();

    const app = express();
    app.use(express.json());
    app.use('/api/predictions', predictionRoutes);
    expServer = app.listen(0);
    const expPort = expServer.address().port;

    // Boot real Python inference service
    pyProc = spawn('python', [path.join(__dirname, 'ml/inference_service.py')], {
      env: { ...process.env, ML_INFERENCE_PORT: String(PORT_MAIN), INTERNAL_ML_SECRET: SECRET }
    });
    const boot = await waitForHealth(PORT_MAIN);
    const client = new PythonInferenceClient({ port: PORT_MAIN, secret: SECRET, timeoutMs: 5000 });

    // =========================================================================
    // T-M10-01 + TRAINING-SERVING CONSISTENCY (REAL ARCHIVED GOLD COMPARISON)
    // =========================================================================
    const runtimeBbmpFeat = runtimeFeaturePipeline.buildBbmpWeeklyFeatures({
      ward: gold.bbmp_gold.ward,
      category: gold.bbmp_gold.category,
      cutoffDate: gold.bbmp_gold.week_start,
      pairEventDates: gold.bbmp_gold.pair_event_dates,
      wardAllCatDates: gold.bbmp_gold.ward_4w_event_dates
    });
    const featKeys = Object.keys(gold.bbmp_gold.offline_features);
    const allFeatMatch = featKeys.every(k => Math.abs(Number(runtimeBbmpFeat[k]) - Number(gold.bbmp_gold.offline_features[k])) < 1e-3);

    // Layer 2: Direct HTTP Python Service
    const pyHttpRes = await httpReq(PORT_MAIN, 'POST', '/predict', { 'x-internal-ml-token': SECRET }, {
      modelId: 'bbmp-ward-surge-v2', features: runtimeBbmpFeat
    });
    // Layer 3: Node Router
    const nodeRes = await routePrediction({
      city: 'BENGALURU', ward: gold.bbmp_gold.ward, category: gold.bbmp_gold.category,
      features: runtimeBbmpFeat, requireStrictSchema: true
    }, client);
    // Layer 4: Full Express Endpoint
    const expRes = await httpReq(expPort, 'POST', '/api/predictions/validated-predict',
      { Authorization: `Bearer ${admToken}` },
      { city: 'BENGALURU', ward: gold.bbmp_gold.ward, category: gold.bbmp_gold.category, features: runtimeBbmpFeat, requireStrictSchema: true }
    );
    apiEvidence.push({ name: 'BBMP_Gold_Validated_Predict', request: { ward: gold.bbmp_gold.ward, category: gold.bbmp_gold.category }, status: expRes.status, response: expRes.body });
    if (expRes.body?.trace) capturedTraces.push(expRes.body.trace);

    const directCal = gold.bbmp_gold.direct_python_cal;
    const pyCal = pyHttpRes.body?.prediction?.calibratedProbability;
    const nodeCal = nodeRes.calibratedProbability;
    const expCal = expRes.body?.calibratedProbability;

    const bbmpAgree = allFeatMatch &&
      Math.abs(directCal - pyCal) < 1e-4 &&
      Math.abs(pyCal - nodeCal) < 1e-4 &&
      Math.abs(nodeCal - expCal) < 1e-4;

    rec('T-M10-01', 'REAL_ARTIFACT', 'Compatible NYC/BBMP historical inference passes 4-layer consistency cleanly',
      expRes.status === 200 && bbmpAgree, { directCal, pyCal, nodeCal, expCal });

    // T-M10-02: Eligible Shadow-Mode Inference logged cleanly
    const expNycRes = await httpReq(expPort, 'POST', '/api/predictions/validated-predict',
      { Authorization: `Bearer ${admToken}` },
      { city: 'NYC', lat: gold.nyc_grid_gold.lat, lon: gold.nyc_grid_gold.lon, borough: gold.nyc_grid_gold.borough, category: gold.nyc_grid_gold.category, features: gold.nyc_grid_gold.offline_features, requireStrictSchema: true }
    );
    const nycAgree = Math.abs(gold.nyc_grid_gold.direct_python_cal - expNycRes.body?.calibratedProbability) < 1e-4;
    apiEvidence.push({ name: 'NYC_Grid_Gold_Validated_Predict', status: expNycRes.status, response: expNycRes.body });
    rec('T-M10-02', 'REAL_ARTIFACT', 'Shadow-mode BBMP & NYC 250m predictions match direct offline artifacts cleanly',
      expRes.body?.predictionMode === 'SHADOW_MODE' && expNycRes.status === 200 && nycAgree,
      { nycDirect: gold.nyc_grid_gold.direct_python_cal, expNyc: expNycRes.body?.calibratedProbability });

    // T-M10-03 & T-M10-04: Missing historical records & insufficient operational data
    const emptyDs = await buildDataset();
    const overviewEmpty = await httpReq(expPort, 'GET', '/api/predictions/overview', { Authorization: `Bearer ${admToken}` });
    rec('T-M10-03', 'REAL_ARTIFACT', 'Missing historical operational records return honest zero/empty dataset state',
      emptyDs.status === 'INSUFFICIENT_DATA' && overviewEmpty.body?.highRiskAreas === 0);

    // Seed 2 genuine operational issues (still insufficient vs threshold 20)
    await Issue.create([
      { title: 'Gen 1', description: 'Real pothole', location: 'Ward A', provenance: 'GENUINE_OPERATIONAL', status: 'reported', createdBy: citizenUser._id, coordinates: { type: 'Point', coordinates: [77.62, 12.93] } },
      { title: 'Gen 2', description: 'Real drain', location: 'Ward A', provenance: 'GENUINE_OPERATIONAL', status: 'verified', createdBy: citizenUser._id, coordinates: { type: 'Point', coordinates: [77.621, 12.931] } }
    ]);
    const insufDs = await buildDataset();
    rec('T-M10-04', 'REAL_ARTIFACT', 'Insufficient genuine observations (<20 samples) preserves INSUFFICIENT_DATA',
      insufDs.status === 'INSUFFICIENT_DATA');

    // T-M10-05: Invalid feature values (negative / NaN)
    const badVal = await routePrediction({ city: 'BENGALURU', ward: 'Koramangala', category: 'Electrical', features: { lag_1w: -5 } }, client);
    rec('T-M10-05', 'REAL_ARTIFACT', 'Negative lag feature rejected cleanly by runtime validation',
      badVal.resultStatus === 'FEATURE_SCHEMA_MISMATCH' || badVal.status === 'INVALID_REQUEST');

    // T-M10-06: Feature ordering / missing schema check under strict mode
    const badSchema = runtimeFeaturePipeline.validateFeaturePayload('bbmp-ward-surge-v2', { lag_1w: 1 });
    const strictRouteReject = await routePrediction({
      city: 'BENGALURU', ward: 'Koramangala', category: 'Electrical', features: { lag_1w: 1 }, requireStrictSchema: true
    }, client);
    rec('T-M10-06', 'REAL_ARTIFACT', 'Incomplete/mismatched feature schema caught before inference',
      !badSchema.valid && strictRouteReject.resultStatus === 'FEATURE_SCHEMA_MISMATCH');

    // T-M10-07: Training-serving feature pipeline check against offline CSV
    rec('T-M10-07', 'REAL_ARTIFACT', 'Runtime UTC ISO-week binning & growth ratio match offline pandas features to <1e-3',
      allFeatMatch, { runtime: runtimeBbmpFeat.growth_1w_vs_prev1w, offline: gold.bbmp_gold.offline_features.growth_1w_vs_prev1w });

    // T-M10-08: Unsupported category
    const unsupCat = await routePrediction({
      city: 'BENGALURU', ward: 'Koramangala', category: 'AlienInvasionCategory', features: runtimeBbmpFeat
    }, client);
    rec('T-M10-08', 'REAL_ARTIFACT', 'Unsupported category triggers explicit model abstention',
      unsupCat.abstain === true && unsupCat.abstainReason === 'OUT_OF_DOMAIN_WARD_OR_CATEGORY');

    // T-M10-09: Unsupported geographic region
    const unsupRegion = await routePrediction({ city: 'CHENNAI', lat: 13.08, lon: 80.27, category: 'Potholes' }, client);
    rec('T-M10-09', 'REAL_ARTIFACT', 'Unsupported geographic region fails closed as OUT_OF_DOMAIN',
      unsupRegion.resultStatus === 'OUT_OF_DOMAIN' && !unsupRegion.predictionAvailable);

    // T-M10-10: NYC model requested for Bengaluru
    const nycForBlr = await httpReq(PORT_MAIN, 'POST', '/predict', { 'x-internal-ml-token': SECRET }, {
      modelId: 'nyc-grid-risk-v2', features: { lat: 12.9716, lon: 77.5946, borough: 'MANHATTAN', category: 'Roads_and_Traffic' }
    });
    const nycSlaForBlr = await routePrediction({ task: 'sla_72h_breach', city: 'BENGALURU', agency: 'DOT' }, client);
    rec('T-M10-10', 'REAL_ARTIFACT', 'NYC grid & SLA models refuse Bengaluru coordinates/queries explicitly',
      nycForBlr.body?.prediction?.abstain === true && nycForBlr.body?.prediction?.abstainReason === 'OUT_OF_GEOGRAPHIC_DOMAIN' &&
      nycSlaForBlr.resultStatus === 'OUT_OF_DOMAIN');

    // T-M10-11: Non-approved / rejected model
    const rejModel = await routePrediction({ task: 'exact_duration_hours', city: 'NYC', agency: 'DOT' }, client);
    rec('T-M10-11', 'REAL_ARTIFACT', 'Rejected exact-duration capability returns MODEL_NOT_APPROVED cleanly',
      rejModel.resultStatus === 'MODEL_NOT_APPROVED' && !rejModel.predictionAvailable);

    // T-M10-12 & T-M10-13: Missing artifact & Invalid checksum rejection
    const tmpMissing = path.join(__dirname, 'ml/registry/_tmp_m10_miss.json');
    const tmpTamper = path.join(__dirname, 'ml/registry/_tmp_m10_tamp.json');
    const baseReg = JSON.parse(fs.readFileSync(modelRegistryService.REGISTRY_PATH, 'utf8'));
    baseReg.models[0].artifactPath = 'D:\\CSP-V2\\CivicConnect_Datasets\\08_Trained_Models\\v2\\DOES_NOT_EXIST.joblib';
    fs.writeFileSync(tmpMissing, JSON.stringify(baseReg, null, 2));
    const baseReg2 = JSON.parse(fs.readFileSync(modelRegistryService.REGISTRY_PATH, 'utf8'));
    baseReg2.models[0].artifactChecksum = 'deadbeef_invalid_sha';
    fs.writeFileSync(tmpTamper, JSON.stringify(baseReg2, null, 2));

    pyTamper = spawn('python', [path.join(__dirname, 'ml/inference_service.py')], {
      env: { ...process.env, ML_INFERENCE_PORT: String(PORT_TAMPER), INTERNAL_ML_SECRET: SECRET, ML_REGISTRY_PATH: tmpTamper }
    });
    let hTamper = null;
    for (let i = 0; i < 120; i++) {
      try { const r = await httpReq(PORT_TAMPER, 'GET', '/health'); if (r.status === 200) { hTamper = r.body; break; } } catch (_) {}
      await new Promise(r => setTimeout(r, 150));
    }
    pyTamper.kill(); pyTamper = null;

    // Missing file spawn check
    const pyMiss = spawn('python', [path.join(__dirname, 'ml/inference_service.py')], {
      env: { ...process.env, ML_INFERENCE_PORT: String(PORT_TAMPER + 5), INTERNAL_ML_SECRET: SECRET, ML_REGISTRY_PATH: tmpMissing }
    });
    let hMiss = null;
    for (let i = 0; i < 120; i++) {
      try { const r = await httpReq(PORT_TAMPER + 5, 'GET', '/health'); if (r.status === 200) { hMiss = r.body; break; } } catch (_) {}
      await new Promise(r => setTimeout(r, 150));
    }
    pyMiss.kill();
    if (fs.existsSync(tmpMissing)) fs.unlinkSync(tmpMissing);
    if (fs.existsSync(tmpTamper)) fs.unlinkSync(tmpTamper);

    rec('T-M10-12', 'FAULT_INJECTION', 'Missing model artifact file on disk cleanly marked unavailable at startup',
      String(hMiss?.rejectedOrUnavailableModels?.['bbmp-ward-surge-v2']).includes('missing on disk'));
    rec('T-M10-13', 'FAULT_INJECTION', 'Invalid SHA-256 model checksum blocked cleanly from loading',
      String(hTamper?.rejectedOrUnavailableModels?.['bbmp-ward-surge-v2']).includes('checksum mismatch'));

    // T-M10-14 & T-M10-15: Python service unavailable & inference timeout
    const downClient = new PythonInferenceClient({ port: PORT_DOWN, secret: SECRET, timeoutMs: 300, failureThreshold: 2 });
    const downRes = await routePrediction({ city: 'BENGALURU', ward: 'Koramangala', category: 'Electrical', features: runtimeBbmpFeat }, downClient);
    rec('T-M10-14', 'MOCKED_FAULT_PATH', 'Unavailable Python service degrades gracefully to MODEL_UNAVAILABLE without crashing',
      downRes.resultStatus === 'MODEL_UNAVAILABLE' && downRes.success === true);

    const slowSrv = http.createServer((req, res) => { setTimeout(() => { res.end('{}'); }, 800); });
    await new Promise(r => slowSrv.listen(0, '127.0.0.1', r));
    const slowPort = slowSrv.address().port;
    const toClient = new PythonInferenceClient({ port: slowPort, secret: SECRET, timeoutMs: 120 });
    const toRes = await routePrediction({ city: 'BENGALURU', ward: 'Koramangala', category: 'Electrical', features: runtimeBbmpFeat }, toClient);
    slowSrv.close();
    rec('T-M10-15', 'MOCKED_FAULT_PATH', 'Python inference timeout returns TIMEOUT cleanly without hanging Express',
      toRes.resultStatus === 'TIMEOUT');

    // T-M10-16, T-M10-17, T-M10-18: Invalid inference output, Abstention, Invalid calibrated probability
    const badOut1 = validateModelOutput({ predictionAvailable: true, modelId: 'x', modelVersion: '1', calibratedProbability: NaN, riskLevel: 'LOW' });
    const badOut2 = validateModelOutput({ predictionAvailable: true, modelId: 'x', modelVersion: '1', calibratedProbability: 1.45, riskLevel: 'HIGH' });
    const validAbst = await routePrediction({ task: 'department_routing', city: 'NYC', descriptor: 'zxqvw_oov_999', borough: 'QUEENS' }, client);
    rec('T-M10-16', 'UNIT_CONTRACT', 'Invalid/NaN inference output rejected by outputValidatorService', !badOut1.valid);
    rec('T-M10-17', 'REAL_ARTIFACT', 'Classification abstention propagated with status=ABSTAINED', validAbst.resultStatus === 'ABSTAINED');
    rec('T-M10-18', 'UNIT_CONTRACT', 'Out-of-bounds calibrated probability (>1.0) rejected cleanly', !badOut2.valid);

    // T-M10-19, T-M10-20, T-M10-21, T-M10-22, T-M10-30: Gemini unavailable, timeout, unsupported claim, stale/version cache invalidation
    const disGemini = { isAvailable: () => false, getModel: () => 'gemini-2.5-flash' };
    const gemDisRes = await explainValidatedModelOutput({ routedResult: nodeRes, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: disGemini });
    rec('T-M10-19', 'MOCKED_FAULT_PATH', 'Gemini unavailable preserves numeric model output with deterministic fallback',
      gemDisRes.success === true && gemDisRes.fallbackUsed === true && gemDisRes.groundedModelOutput.calibratedProbability === nodeRes.calibratedProbability);

    const toGemini = { isAvailable: () => true, getModel: () => 'gemini-2.5-flash', generateStructuredResponse: async () => { throw new Error('ETIMEDOUT'); } };
    const gemToRes = await explainValidatedModelOutput({ routedResult: nodeRes, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: toGemini });
    rec('T-M10-20', 'MOCKED_FAULT_PATH', 'Gemini timeout degrades safely and preserves numeric prediction',
      gemToRes.fallbackUsed === true && gemToRes.groundedModelOutput.calibratedProbability === nodeRes.calibratedProbability);

    const fakeClaimGem = {
      isAvailable: () => true, getModel: () => 'gemini-2.5-flash',
      generateStructuredResponse: async () => ({
        model: 'gemini-2.5-flash',
        data: {
          summary: 'This model is production-approved and applies directly to new york while crews automatically assigned the ticket.',
          predictionInterpretation: 'Approved for autonomous action.',
          observedHistoricalPatterns: ['Observed history'], contributingFactors: ['Hypothesis: Factor'],
          riskAssessment: { level: 'HIGH', explanation: 'Ok' }, uncertaintyAndLimitations: [],
          recommendedInvestigations: ['Check'], suggestedInterventions: ['Review'], monitoringRecommendations: ['Monitor'], confidenceExplanation: 'Grounded'
        }
      })
    };
    const claimRes = await explainValidatedModelOutput({ routedResult: nodeRes, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: fakeClaimGem });
    rec('T-M10-21', 'MOCKED_GEMINI', 'Unsupported Gemini claims (production-approved, cross-city, auto-dispatch) sanitized cleanly',
      claimRes.claimsSanitized === true && claimRes.explanation.summary.includes('[REDACTED_UNSUPPORTED_CLAIM]'));

    // Version & output change cache invalidation (T-M10-22 & T-M10-30)
    predictionCache.clear();
    let callCounter = 0;
    const countGem = {
      isAvailable: () => true, getModel: () => 'gemini-2.5-flash',
      generateStructuredResponse: async () => {
        callCounter++;
        return { model: 'gemini-2.5-flash', data: { summary: `Narrative call #${callCounter}`, predictionInterpretation: 'Ok', observedHistoricalPatterns: ['1'], contributingFactors: ['Hypothesis: 1'], riskAssessment: { level: 'HIGH', explanation: '1' }, uncertaintyAndLimitations: ['1'], recommendedInvestigations: ['1'], suggestedInterventions: ['1'], monitoringRecommendations: ['1'], confidenceExplanation: '1' } };
      }
    };
    const vA = await explainValidatedModelOutput({ routedResult: nodeRes, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: countGem });
    const vA_cached = await explainValidatedModelOutput({ routedResult: nodeRes, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: countGem });
    const mutatedOut = { ...nodeRes, calibratedProbability: 0.1234, modelVersion: '2.1.0' };
    const vB = await explainValidatedModelOutput({ routedResult: mutatedOut, modelEntry: modelRegistryService.getModelById('bbmp-ward-surge-v2'), queryContext: { ward: 'Koramangala' }, geminiClient: countGem });
    rec('T-M10-22', 'UNIT_CACHE', 'Changed model output invalidates stale cached explanation cleanly',
      vA.metadata.cacheKey !== vB.metadata.cacheKey && callCounter === 2);
    rec('T-M10-30', 'UNIT_CACHE', 'Identical output reuses cache while version bump invalidates cleanly',
      vA_cached.metadata.cached === true && callCounter === 2);

    // T-M10-23 & T-M10-24: Unauthorized prediction request & diagnostics access
    const r401p = await httpReq(expPort, 'POST', '/api/predictions/validated-predict', {}, { city: 'NYC' });
    const r403d = await httpReq(expPort, 'GET', '/api/predictions/diagnostics/traces', { Authorization: `Bearer ${citToken}` });
    const r200d = await httpReq(expPort, 'GET', '/api/predictions/diagnostics/traces', { Authorization: `Bearer ${admToken}` });
    rec('T-M10-23', 'SECURITY', 'Unauthenticated prediction request blocked with HTTP 401', r401p.status === 401);
    rec('T-M10-24', 'SECURITY', 'Non-admin blocked from trace diagnostics (403); admin succeeds (200)',
      r403d.status === 403 && r200d.status === 200 && Array.isArray(r200d.body?.traces) && r200d.body.traces.length >= 2);

    // T-M10-25, T-M10-26, T-M10-27: Shadow-mode non-mutation, seeded fixture exclusion & provenance isolation
    await Issue.create([
      { title: 'Seed Demo A', description: 'Demo', location: 'Loc', provenance: 'SEEDED_DEMO', isDemo: true, status: 'verified', createdBy: adminUser._id },
      { title: 'Test Fix B', description: 'Test', location: 'Loc', provenance: 'AUTOMATED_TEST', status: 'verified', createdBy: adminUser._id }
    ]);
    await PublicHistoricalIncident.create({
      sourceName: 'BBMP_ARCHIVE', sourceDataset: 'bbmp_v1', sourceRecordId: 'src-1',
      reportedAt: new Date('2024-01-01T00:00:00Z'), category: 'Electrical', description: 'Historical lamp out'
    });
    const provSnap = await getProvenanceBreakdown();
    const issueFilterCnt = await Issue.countDocuments(buildGenuineOperationalFilter());
    const outcomesBefore = await InterventionOutcome.countDocuments();
    // Horizon gating check: evaluating shadow logs before 7d elapses keeps PENDING_OUTCOME
    const evalEarly = await evaluatePendingShadowOutcomes(new Date());
    // Clear genuine operational fixtures so ONLY Seed Demo A, Test Fix B, and PublicHistoricalIncident remain,
    // verifying none of those synthetic/archive sources are ever used to evaluate shadow outcomes!
    await Issue.deleteMany({ provenance: 'GENUINE_OPERATIONAL' });
    const evalFutureEmpty = await evaluatePendingShadowOutcomes(new Date(Date.now() + 8 * 86400 * 1000));
    const shadowSum = await getShadowValidationSummary();
    const outcomesAfter = await InterventionOutcome.countDocuments();

    rec('T-M10-25', 'GOVERNANCE', 'Shadow mode causes zero mutations to InterventionOutcome & enforces horizon-elapsed check',
      outcomesBefore === outcomesAfter && evalEarly.evaluated === 0);
    rec('T-M10-26', 'PROVENANCE', 'Seeded demo & automated test fixtures excluded from genuine operational counts',
      issueFilterCnt === 2 && provSnap.seededDemo === 1 && provSnap.automatedTest === 1);
    rec('T-M10-27', 'PROVENANCE', 'Public historical archive isolated separately from operational Issues',
      provSnap.publicHistorical === 1 && evalFutureEmpty.evaluated === 0 && evalFutureEmpty.insufficientData >= 1);

    // T-M10-28 & T-M10-29: DQN gate intact & existing consumer overview compatibility
    rec('T-M10-28', 'GOVERNANCE', 'DQN safety gate blocked at 0/50 eligible transitions (INSUFFICIENT_DATA)',
      shadowSum.dqnSafetyGate.eligibleTransitions === 0 && shadowSum.dqnSafetyGate.readiness === 'INSUFFICIENT_DATA');
    rec('T-M10-29', 'API_COMPAT', 'Existing prediction overview & registry endpoints remain backward compatible',
      overviewEmpty.status === 200 && typeof overviewEmpty.body.registeredModelsCount === 'number' && r200d.body.traces.length > 0);

    // =========================================================================
    // M10.15 COMPLETE LIFECYCLE BENCHMARK + PYTHON RESTART RECOVERY
    // =========================================================================
    const predOnlyLat = [];
    for (let i = 0; i < 60; i++) {
      const t0 = Date.now();
      const r = await httpReq(expPort, 'POST', '/api/predictions/validated-predict',
        { Authorization: `Bearer ${admToken}` },
        { city: 'BENGALURU', ward: gold.bbmp_gold.ward, category: gold.bbmp_gold.category, features: runtimeBbmpFeat, requireStrictSchema: true }
      );
      assert.strictEqual(r.status, 200);
      predOnlyLat.push(Date.now() - t0);
    }
    const predGemLat = [];
    for (let i = 0; i < 15; i++) {
      const t0 = Date.now();
      const r = await httpReq(expPort, 'POST', '/api/predictions/validated-explain',
        { Authorization: `Bearer ${admToken}` },
        { city: 'BENGALURU', ward: gold.bbmp_gold.ward, category: gold.bbmp_gold.category, features: runtimeBbmpFeat }
      );
      assert.strictEqual(r.status, 200);
      predGemLat.push(Date.now() - t0);
    }
    const sOnly = [...predOnlyLat].sort((a, b) => a - b);
    const sGem = [...predGemLat].sort((a, b) => a - b);

    // Fault Recovery: kill Python & restart cleanly, verify recovery
    pyProc.kill();
    pyProc = spawn('python', [path.join(__dirname, 'ml/inference_service.py')], {
      env: { ...process.env, ML_INFERENCE_PORT: String(PORT_MAIN), INTERNAL_ML_SECRET: SECRET }
    });
    const reboot = await waitForHealth(PORT_MAIN);
    defaultClient.resetCircuit();
    const afterRestart = await httpReq(expPort, 'POST', '/api/predictions/validated-predict',
      { Authorization: `Bearer ${admToken}` },
      { city: 'NYC', lat: gold.nyc_grid_gold.lat, lon: gold.nyc_grid_gold.lon, borough: gold.nyc_grid_gold.borough, category: gold.nyc_grid_gold.category, features: gold.nyc_grid_gold.offline_features }
    );
    const restartOk = afterRestart.status === 200 && afterRestart.body?.available === true;

    const perfReport = {
      executedAt: new Date().toISOString(),
      coldStartMs: boot.coldStartMs,
      restartRecoveryMs: reboot.coldStartMs,
      restartPredictionOk: restartOk,
      peakPythonMemoryRssMb: reboot.health.memoryRssMb,
      expressPredictOnly60: {
        p50Ms: pct(sOnly, 50), p95Ms: pct(sOnly, 95), p99Ms: pct(sOnly, 99), maxMs: sOnly[sOnly.length - 1]
      },
      expressPredictWithFallbackGemini15: {
        p50Ms: pct(sGem, 50), p95Ms: pct(sGem, 95), maxMs: sGem[sGem.length - 1]
      }
    };

    const passed = results.filter(x => x.status === 'PASS').length;
    const failed = results.filter(x => x.status === 'FAIL').length;

    fs.writeFileSync(path.join(M10_DOC, 'Execution_Logs/M10_Lifecycle_Test_Results.json'),
      JSON.stringify({ executedAt: new Date().toISOString(), total: results.length, passed, failed, tests: results }, null, 2));
    fs.writeFileSync(path.join(M10_DOC, 'Execution_Logs/M10_Performance_Benchmark.json'),
      JSON.stringify(perfReport, null, 2));
    fs.writeFileSync(path.join(M10_DOC, 'API_Evidence/M10_API_Contract_Evidence.json'),
      JSON.stringify(apiEvidence, null, 2));
    fs.writeFileSync(path.join(M10_DOC, 'Inference_Traces/M10_Sample_Traces.json'),
      JSON.stringify(r200d.body?.traces?.slice(0, 10) || capturedTraces, null, 2));

    defaultClient.port = origPort;
    console.log(`\n=== M10 LIFECYCLE SUITE: ${passed}/${results.length} PASSED, ${failed} FAILED ===`);
    if (failed > 0 || !restartOk) process.exitCode = 1;
  } finally {
    if (pyProc) pyProc.kill();
    if (pyTamper) pyTamper.kill();
    if (expServer) expServer.close();
    await mongoose.disconnect().catch(() => {});
    if (memServer) await memServer.stop().catch(() => {});
  }
}

run().catch(err => {
  console.error('Fatal M10 lifecycle error:', err);
  process.exit(1);
});
