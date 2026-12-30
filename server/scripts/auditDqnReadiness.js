/**
 * server/scripts/auditDqnReadiness.js
 * M14.3 & M14.7 Read-Only Production Transition Eligibility & Historical Dataset Compatibility Audit.
 * Never mutates InterventionOutcome, RLModel, or Issue collections.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const InterventionOutcome = require('../models/InterventionOutcome');
const Issue = require('../models/Issue');
const RLModel = require('../models/RLModel');
const RLTrainingRun = require('../models/RLTrainingRun');
const PublicHistoricalIncident = require('../models/PublicHistoricalIncident');
const { evaluateDataHealth } = require('../services/rlDataQualityService');
const { ACTION_CATALOG } = require('../ml/reinforcementLearning/actionEncoder');
const stateEncoder = require('../ml/reinforcementLearning/stateEncoder');

async function main() {
  const uri = process.env.PILOT_MONGO_URI || 'mongodb://127.0.0.1:27018/test';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  try {
    const [outcomes, rlModels, rlRuns, pubHistCount, health] = await Promise.all([
      InterventionOutcome.find({}).sort({ recommendedAt: 1 }).lean(),
      RLModel.find({}).lean(),
      RLTrainingRun.find({}).lean(),
      PublicHistoricalIncident.countDocuments(),
      evaluateDataHealth()
    ]);

    const issueIds = outcomes.map(o => o.issueId).filter(Boolean);
    const linkedIssues = await Issue.find({ _id: { $in: issueIds } }).select('title status isDemo provenance').lean();
    const issueMap = new Map(linkedIssues.map(i => [String(i._id), i]));
    const actionSet = new Set(ACTION_CATALOG.map(a => a.type));

    const eligibleTransitions = [];
    const rejectedTransitions = [];

    for (const o of outcomes) {
      const reasons = [];
      const linked = o.issueId ? issueMap.get(String(o.issueId)) : null;

      if (o.status !== 'EVALUATED') reasons.push(`INCOMPLETE_LIFECYCLE:${o.status}`);
      if (o.evaluationSource !== 'LIVE_DATA') reasons.push(`NON_LIVE_SOURCE:${o.evaluationSource || 'NULL'}`);
      if (!o.trainingEligible) reasons.push('TRAINING_ELIGIBLE_FALSE');
      if (!actionSet.has(o.interventionType)) reasons.push(`UNKNOWN_OR_INVALID_ACTION:${o.interventionType}`);
      if (!o.approvedBy || !o.executedBy) reasons.push('MISSING_AUTHORIZED_ACTOR');
      if (!o.executedAt || !o.evaluatedAt) {
        reasons.push('MISSING_EXECUTION_OR_EVALUATION_TIMESTAMP');
      } else {
        const delayMs = new Date(o.evaluatedAt).getTime() - new Date(o.executedAt).getTime();
        if (delayMs < 60 * 60 * 1000) {
          reasons.push(`PREMATURE_EVALUATION:${Math.round(delayMs)}ms_LT_1H`);
        }
      }
      if (!o.beforeMetrics || !o.afterMetrics) {
        reasons.push('MISSING_BEFORE_OR_AFTER_METRICS');
      } else {
        try {
          stateEncoder.encodeState(o);
        } catch (e) {
          reasons.push(`STATE_ENCODING_ERROR:${e.message}`);
        }
        const zeroDelta =
          o.beforeMetrics.riskScore === o.afterMetrics.riskScore &&
          o.beforeMetrics.slaRisk === o.afterMetrics.slaRisk &&
          o.beforeMetrics.openIssues === o.afterMetrics.openIssues;
        if (zeroDelta && (o.reward?.value || 0) === 0) {
          reasons.push('ZERO_OBSERVED_OUTCOME_DELTA');
        }
      }
      if (!linked) {
        reasons.push('ORPHAN_ISSUE_REFERENCE');
      } else if (linked.isDemo === true || linked.provenance !== 'GENUINE_OPERATIONAL') {
        reasons.push(`NON_GENUINE_LINKED_ISSUE:${linked.provenance || (linked.isDemo ? 'DEMO' : 'UNKNOWN')}`);
      }

      const row = {
        transitionId: String(o._id),
        issueId: o.issueId ? String(o.issueId) : '',
        category: o.category,
        department: o.department,
        interventionType: o.interventionType,
        status: o.status,
        evaluationSource: o.evaluationSource || 'NULL',
        recordedTrainingEligibleFlag: Boolean(o.trainingEligible),
        executedAt: o.executedAt ? new Date(o.executedAt).toISOString() : '',
        evaluatedAt: o.evaluatedAt ? new Date(o.evaluatedAt).toISOString() : '',
        rewardValue: o.reward?.value ?? null,
        rejectionReasons: reasons
      };

      if (reasons.length === 0) {
        eligibleTransitions.push(row);
      } else {
        rejectedTransitions.push(row);
      }
    }

    const report = {
      auditedAt: new Date().toISOString(),
      totalInterventionRecords: outcomes.length,
      executedInterventions: outcomes.filter(o => o.status === 'EXECUTED' || o.status === 'EVALUATED').length,
      evaluatedInterventions: outcomes.filter(o => o.status === 'EVALUATED').length,
      genuineEligibleTransitions: eligibleTransitions.length,
      rejectedTransitionsCount: rejectedTransitions.length,
      requiredMinimumTransitions: 50,
      remainingTransitionsRequired: Math.max(0, 50 - eligibleTransitions.length),
      productionTrainingDecision: eligibleTransitions.length >= 50 ? 'ELIGIBLE_FOR_REVIEW' : 'NOT_EXECUTED',
      productionReadinessStatus: eligibleTransitions.length >= 50 ? 'THRESHOLD_MET_PENDING_AUDIT' : 'INSUFFICIENT_DATA',
      rlDataQualitySummary: health,
      rlModelsCount: rlModels.length,
      rlTrainingRunsRecorded: rlRuns.map(r => ({ id: String(r._id), mode: r.mode, status: r.status, eligibleTransitions: r.eligibleTransitions })),
      historicalDatasetCompatibility: {
        bbmpUniqueComplaints: 1316505,
        nyc311Complaints: 10004610,
        publicHistoricalArchiveDocs: pubHistCount,
        compatibilityStatus: 'NOT_APPLICABLE_FOR_PRODUCTION_DQN',
        reason: 'Neither BBMP nor NYC 311 logs contain CivicConnect pre-intervention risk snapshots, approved discrete action types, crew/cost allocations, or post-intervention delta rewards. Closing a municipal ticket does not establish intervention trajectory causality.'
      },
      eligibleTransitions,
      rejectedTransitions
    };

    const outDir = path.resolve(__dirname, '..', '..', 'documentation', 'M14_Production_DQN_Training', 'Evaluation_Evidence');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, 'M14_Transition_Audit_Snapshot.json');
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

    console.log('=== M14 READ-ONLY DQN TRANSITION AUDIT ===');
    console.log(JSON.stringify({
      totalInterventionRecords: report.totalInterventionRecords,
      executedInterventions: report.executedInterventions,
      evaluatedInterventions: report.evaluatedInterventions,
      genuineEligibleTransitions: report.genuineEligibleTransitions,
      rejectedTransitionsCount: report.rejectedTransitionsCount,
      remainingTransitionsRequired: report.remainingTransitionsRequired,
      productionTrainingDecision: report.productionTrainingDecision,
      productionReadinessStatus: report.productionReadinessStatus
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('M14 transition audit error:', err);
  process.exit(1);
});
