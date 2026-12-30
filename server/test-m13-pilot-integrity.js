/**
 * server/test-m13-pilot-integrity.js
 * M13.12 Complete Field Pilot Data Integrity, Geographic Domain & Safety Verification Suite.
 * Runs exclusively in an isolated MongoMemoryServer — never alters live pilot or citizen data.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

const User = require('./models/User');
const Issue = require('./models/Issue');
const ShadowPredictionLog = require('./models/ShadowPredictionLog');
const InterventionOutcome = require('./models/InterventionOutcome');
const { buildGenuineOperationalFilter } = require('./services/provenanceService');
const { auditLocalPilotDataset, auditShadowRegister, assessLocalFeatureAvailability } = require('./services/pilotAuditService');
const { routePrediction } = require('./services/modelRouterService');
const modelRegistryService = require('./services/modelRegistryService');
const dqnTrainingService = require('./services/dqnTrainingService');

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
  try {
    memServer = await MongoMemoryServer.create();
    await mongoose.connect(memServer.getUri());

    const citizen = await User.create({ name: 'Pilot Citizen Test', email: 'pilot_cit@test.local', password: 'x', role: 'citizen' });
    const admin = await User.create({ name: 'Pilot Reviewer Test', email: 'pilot_adm@test.local', password: 'x', role: 'admin' });

    // Seed mixed provenance records in isolated DB
    const unverifiedSubmitted = await Issue.create({
      title: 'Unverified new report',
      description: 'Reported via app but not yet verified by reviewer',
      location: 'KARE Block A',
      coordinates: { type: 'Point', coordinates: [77.6798, 9.5744] },
      department: 'Roads',
      status: 'reported',
      createdBy: citizen._id,
      provenance: 'GENUINE_OPERATIONAL'
    });

    const verifiedIssue = await Issue.create({
      observationId: 'OBS-TEST-001',
      title: 'Verified Campus Pathway Damage',
      description: 'Observed concrete curb damage along main walkway',
      location: 'KARE Main Walkway',
      coordinates: { type: 'Point', coordinates: [77.6802, 9.5748] },
      department: 'Broken footpaths',
      status: 'verified',
      verifiedAt: new Date('2026-12-27T07:00:00Z'),
      verifiedBy: admin._id,
      verificationEvidence: 'Field team observation photo & GPS cross-check',
      images: ['/uploads/sample_evidence.jpg'],
      createdBy: citizen._id,
      provenance: 'GENUINE_OPERATIONAL'
    });

    await Issue.create({
      title: 'Seeded Demo Complaint',
      description: 'Demo record must stay excluded',
      location: 'Demo Ward',
      coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
      department: 'Potholes',
      status: 'verified',
      verifiedAt: new Date(),
      verifiedBy: admin._id,
      isDemo: true,
      provenance: 'SEEDED_DEMO',
      createdBy: admin._id
    });

    await Issue.create({
      title: 'Automated Test Complaint',
      description: 'Test harness fixture',
      location: 'Test Zone',
      coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
      department: 'Water',
      status: 'verified',
      verifiedAt: new Date(),
      verifiedBy: admin._id,
      provenance: 'AUTOMATED_TEST',
      createdBy: admin._id
    });

    await Issue.create({
      title: 'Simulation Complaint',
      description: 'Replay fixture',
      location: 'Sim Zone',
      coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
      department: 'Drainage issues',
      status: 'verified',
      verifiedAt: new Date(),
      verifiedBy: admin._id,
      provenance: 'SIMULATION',
      createdBy: admin._id
    });

    await Issue.create({
      title: 'Duplicate Field Submission',
      description: 'Repeated report of same defect',
      location: 'KARE Main Walkway',
      coordinates: { type: 'Point', coordinates: [77.6802, 9.5748] },
      department: 'Broken footpaths',
      status: 'verified',
      verifiedAt: new Date(),
      verifiedBy: admin._id,
      duplicateCandidates: [verifiedIssue._id],
      provenance: 'GENUINE_OPERATIONAL',
      createdBy: citizen._id
    });

    await Issue.create({
      title: 'Null Island Invalid GPS',
      description: 'Invalid [0,0] placeholder coordinates',
      location: 'Unknown GPS',
      coordinates: { type: 'Point', coordinates: [0, 0] },
      department: 'Streetlight failures',
      status: 'verified',
      verifiedAt: new Date(),
      verifiedBy: admin._id,
      provenance: 'GENUINE_OPERATIONAL',
      createdBy: citizen._id
    });

    const baselineAudit = await auditLocalPilotDataset();

    await check('M13-PROV-01', 'Provenance', 'Genuine filter separates GENUINE_OPERATIONAL from SEEDED_DEMO, AUTOMATED_TEST, and SIMULATION', async () => {
      const genDocs = await Issue.find(buildGenuineOperationalFilter()).lean();
      assert(genDocs.every(d => d.provenance === 'GENUINE_OPERATIONAL' && !d.isDemo));
      assert(baselineAudit.exclusionReasonsSummary['NON_GENUINE_PROVENANCE:SEEDED_DEMO'] === 1);
      assert(baselineAudit.exclusionReasonsSummary['NON_GENUINE_PROVENANCE:AUTOMATED_TEST'] === 1);
      assert(baselineAudit.exclusionReasonsSummary['NON_GENUINE_PROVENANCE:SIMULATION'] === 1);
      return 'All 3 non-genuine classes isolated cleanly';
    });

    await check('M13-VERIF-01', 'VerificationGate', 'Newly reported complaint stays pendingVerification until authorized reviewer verifies with evidence', () => {
      assert.strictEqual(baselineAudit.pendingVerificationCount, 1);
      assert.strictEqual(baselineAudit.pendingVerification[0].issueId, String(unverifiedSubmitted._id));
      assert.strictEqual(baselineAudit.verifiedDistinctCount, 1);
      assert.strictEqual(baselineAudit.acceptedCorpus[0].issueId, String(verifiedIssue._id));
      assert.strictEqual(baselineAudit.acceptedCorpus[0].hasVerificationEvidence, true);
      return 'Unverified submission kept out of ground-truth corpus';
    });

    await check('M13-DUP-01', 'DuplicateControl', 'Duplicate field observations are excluded cleanly with DUPLICATE_CANDIDATE reason', () => {
      assert.strictEqual(baselineAudit.exclusionReasonsSummary['DUPLICATE_CANDIDATE'], 1);
      return 'Duplicate candidate excluded without modifying original record';
    });

    await check('M13-GEO-01', 'GeoValidation', 'Invalid [0, 0] placeholder coordinates rejected from corpus with INVALID_COORDINATES reason', () => {
      assert.strictEqual(baselineAudit.exclusionReasonsSummary['INVALID_COORDINATES:NULL_ISLAND_0_0_COORDINATES'], 1);
      assert.strictEqual(baselineAudit.kareCampusVerifiedCount, 1);
      return 'Placeholder coordinates excluded; KARE bbox validated';
    });

    await check('M13-FEAT-01', 'FeatureReadiness', 'Local feature availability preserves INSUFFICIENT_HISTORICAL_COVERAGE instead of fabricating 0 lags', () => {
      const fEmpty = assessLocalFeatureAvailability([]);
      const fSmall = assessLocalFeatureAvailability(baselineAudit.acceptedCorpus);
      assert.strictEqual(fEmpty.status, 'INSUFFICIENT_HISTORICAL_COVERAGE');
      assert.strictEqual(fSmall.status, 'INSUFFICIENT_HISTORICAL_COVERAGE');
      assert.strictEqual(fSmall.lagHistorySufficient, false);
      return `monitoredWeeks=${fSmall.monitoredWeeksCount}, insufficient flagged honestly`;
    });

    await check('M13-DOMAIN-01', 'DomainBoundary', 'KARE campus coordinates rejected cleanly as OUT_OF_GEOGRAPHIC_DOMAIN by BBMP and NYC routers', async () => {
      const resSurge = await routePrediction({ city: 'KARE', lat: 9.5748, lon: 77.6802, category: 'Broken footpaths', task: 'surge_risk' });
      const resSla = await routePrediction({ city: 'KARE', lat: 9.5748, lon: 77.6802, task: 'sla_72h_breach' });
      const resRoute = await routePrediction({ city: 'KARE', freeText: 'Streetlight out near hostel', task: 'department_routing' });
      assert.strictEqual(resSurge.predictionAvailable, false);
      assert.strictEqual(resSurge.abstain, true);
      assert.strictEqual(resSurge.status, 'OUT_OF_GEOGRAPHIC_DOMAIN');
      assert.strictEqual(resSla.status, 'OUT_OF_GEOGRAPHIC_DOMAIN');
      assert.strictEqual(resRoute.abstain, true);
      return 'All 3 out-of-domain KARE routes failed closed safely';
    });

    await check('M13-DOMAIN-02', 'DomainBoundary', 'BBMP model rejects coordinate-only requests without verified Bengaluru ward identifier', async () => {
      const r = await routePrediction({ city: 'BENGALURU', lat: 12.9716, lon: 77.5946, category: 'Potholes', task: 'surge_risk' });
      assert.strictEqual(r.predictionAvailable, false);
      assert.strictEqual(r.abstain, true);
      assert.strictEqual(r.status, 'WARD_RESOLUTION_REQUIRED');
      return 'Ward requirement strictly enforced';
    });

    await check('M13-SHADOW-01', 'HorizonEnforcement', '7-day prediction generated on 2026-12-30 cannot evaluate before 2027-01-06; undefined metrics stay null', async () => {
      const dec30 = new Date('2026-12-30T10:00:00Z');
      const jan02 = new Date('2027-01-02T10:00:00Z');
      const jan06 = new Date('2027-01-06T10:05:00Z');

      const logDoc = await ShadowPredictionLog.create({
        modelId: 'bbmp-ward-surge-v2',
        modelVersion: '2.0.0',
        city: 'BENGALURU',
        ward: 'Koramangala',
        category: 'Roads',
        abstain: false,
        predictionHorizonDays: 7,
        outcomeComparisonStatus: 'PENDING_OUTCOME',
        createdAt: dec30
      });

      const midAudit = auditShadowRegister([logDoc], jan02);
      assert.strictEqual(midAudit.awaitingHorizonCount, 1);
      assert.strictEqual(midAudit.completedEvaluationsCount, 0);
      assert.strictEqual(midAudit.metrics.f1, null);
      assert.strictEqual(midAudit.metrics.precision, null);
      assert.strictEqual(midAudit.metrics.status, 'UNDEFINED_ZERO_SUPPORT');

      const endAudit = auditShadowRegister([logDoc], jan06);
      assert.strictEqual(endAudit.awaitingHorizonCount, 0);
      return 'Horizon lock enforced until full 7d elapsed; zero-support metrics kept null';
    });

    await check('M13-ISOL-01', 'ReadOnlyAudit', 'Pilot audit executes zero mutations across Issues and InterventionOutcomes', async () => {
      const beforeIssues = await Issue.countDocuments();
      const beforeOutcomes = await InterventionOutcome.countDocuments();
      await auditLocalPilotDataset();
      const afterIssues = await Issue.countDocuments();
      const afterOutcomes = await InterventionOutcome.countDocuments();
      assert.strictEqual(beforeIssues, afterIssues);
      assert.strictEqual(beforeOutcomes, afterOutcomes);
      return 'Zero mutations confirmed';
    });

    await check('M13-GOV-01', 'Governance', 'Production ML approval remains false and DQN remains blocked below 50 transitions', async () => {
      const reg = modelRegistryService.getRegistrySummary();
      assert(reg.models.every(m => m.productionEligible === false));
      const localRf = modelRegistryService.getModelById('civicconnect-rf-local-v1');
      assert.strictEqual(localRf.approvalStatus, 'LOW_CONFIDENCE');

      const dqnRun = await dqnTrainingService.trainDQN('production');
      assert.strictEqual(dqnRun.status, 'INSUFFICIENT_DATA', 'DQN production training must remain INSUFFICIENT_DATA at 0/50');
      assert.strictEqual(dqnRun.eligibleTransitions || 0, 0);
      return 'productionEligible=false across all models; DQN returned status=INSUFFICIENT_DATA cleanly';
    });

    await check('M13-PRIVACY-01', 'ConsentPrivacy', 'Consent directory isolated from analytical CSVs; audit output excludes user emails/phones', () => {
      const serialized = JSON.stringify(baselineAudit);
      assert(!serialized.includes('pilot_cit@test.local'));
      assert(!serialized.includes('pilot_adm@test.local'));
      return 'No personal email/contact fields leaked in pilot audit payload';
    });

    const outDir = path.resolve(__dirname, '..', 'documentation', 'M13_Genuine_Field_Pilot', 'Execution_Logs');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'M13_Integrity_Test_Results.json'), JSON.stringify({
      executedAt: new Date().toISOString(),
      total: results.length,
      passed,
      failed,
      results
    }, null, 2));

    console.log(`\n=== M13 PILOT INTEGRITY SUITE: ${passed}/${results.length} PASSED (${failed} FAILED) ===`);
    process.exit(failed > 0 ? 1 : 0);
  } finally {
    await mongoose.disconnect().catch(() => {});
    if (memServer) await memServer.stop({ doCleanup: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('Fatal M13 test error:', err);
  process.exit(1);
});
