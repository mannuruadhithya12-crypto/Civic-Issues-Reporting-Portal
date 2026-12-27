/**
 * server/services/shadowModeService.js
 * M8 & M10.12 Read-Only Shadow-Mode Validation & Governance Preservation.
 * - Logs shadow predictions with correlation requestId & horizon without mutating operational state.
 * - Verifies data provenance explicitly via provenanceService (never relying solely on user emails).
 * - Evaluates shadow outcomes ONLY after predictionHorizonDays has elapsed & genuine data exists.
 * - Preserves DQN 0/50 INSUFFICIENT_DATA gate intact.
 */

'use strict';

const ShadowPredictionLog = require('../models/ShadowPredictionLog');
const Issue = require('../models/Issue');
const rlDataQualityService = require('./rlDataQualityService');
const { getProvenanceBreakdown, buildGenuineOperationalFilter } = require('./provenanceService');

async function recordShadowPrediction(input = {}, routedResult = {}, actorRole = 'admin') {
  try {
    const isAbstained = Boolean(routedResult.abstain || !routedResult.predictionAvailable);
    const eligibility = isAbstained
      ? 'INELIGIBLE_ABSTAINED'
      : (routedResult.modelId === 'bbmp-ward-surge-v2' ? 'ELIGIBLE' : 'RESEARCH_ONLY_NO_LOCAL_OUTCOME');

    const doc = new ShadowPredictionLog({
      requestId: routedResult.requestId || input.requestId || null,
      modelId: routedResult.modelId || 'domain-router-guard',
      modelVersion: routedResult.modelVersion || '1.0.0',
      city: String(input.city || 'BENGALURU').toUpperCase(),
      ward: input.ward || null,
      category: input.category || null,
      coordinates: {
        lat: input.lat !== undefined && input.lat !== null ? Number(input.lat) : null,
        lon: input.lon !== undefined && input.lon !== null ? Number(input.lon) : null
      },
      calibratedProbability: routedResult.calibratedProbability ?? null,
      rawProbability: routedResult.rawProbability ?? null,
      riskLevel: routedResult.riskLevel || 'UNKNOWN',
      predictedSurgeOrBreach: typeof routedResult.prediction?.predictedSurge === 'boolean'
        ? routedResult.prediction.predictedSurge
        : (typeof routedResult.prediction?.predictedSla72hBreach === 'boolean'
          ? routedResult.prediction.predictedSla72hBreach
          : null),
      predictionHorizonDays: Number(routedResult.prediction?.horizonDays || 7),
      dataProvenance: routedResult.dataSource || 'PUBLIC_HISTORICAL',
      evaluationEligibility: eligibility,
      abstain: isAbstained,
      abstainReason: routedResult.abstainReason || null,
      operationalMode: 'SHADOW_MODE',
      outcomeComparisonStatus: isAbstained ? 'INSUFFICIENT_DATA' : 'PENDING_OUTCOME',
      inferenceLatencyMs: routedResult.inferenceLatencyMs ?? null,
      triggeredByRole: actorRole
    });
    await doc.save();
    return doc;
  } catch (err) {
    console.warn('[ShadowMode] Logging skipped:', err.message);
    return null;
  }
}

/**
 * Evaluates ONLY eligible predictions whose full horizon window has elapsed
 * against genuine non-seeded, non-test operational records. Never fabricates outcomes.
 */
async function evaluatePendingShadowOutcomes(referenceNow = new Date()) {
  const pending = await ShadowPredictionLog.find({
    outcomeComparisonStatus: 'PENDING_OUTCOME',
    abstain: false
  });

  let updated = 0;
  let stillPendingHorizon = 0;
  let markedInsufficient = 0;

  for (const log of pending) {
    const horizonMs = (log.predictionHorizonDays || 7) * 86400 * 1000;
    const horizonEnd = new Date(log.createdAt.getTime() + horizonMs);
    if (referenceNow < horizonEnd) {
      stillPendingHorizon++;
      continue;
    }

    // Horizon has elapsed: check genuine verified operational observations in window
    const obsCount = await Issue.countDocuments(buildGenuineOperationalFilter({
      createdAt: { $gt: log.createdAt, $lte: horizonEnd }
    }));

    if (obsCount === 0) {
      log.outcomeComparisonStatus = 'INSUFFICIENT_DATA';
      log.evaluatedAt = referenceNow;
      await log.save();
      markedInsufficient++;
      continue;
    }

    log.actualObservedCount = obsCount;
    const actualSurge = obsCount >= 2;
    const match = typeof log.predictedSurgeOrBreach === 'boolean' && (actualSurge === log.predictedSurgeOrBreach);
    log.outcomeComparisonStatus = match ? 'OBSERVED_MATCH' : 'OBSERVED_MISMATCH';
    log.evaluatedAt = referenceNow;
    if (typeof log.calibratedProbability === 'number') {
      const y = actualSurge ? 1 : 0;
      log.errorMetrics = {
        absoluteError: Number(Math.abs(y - log.calibratedProbability).toFixed(4)),
        brierScore: Number(((y - log.calibratedProbability) ** 2).toFixed(5))
      };
    }
    await log.save();
    updated++;
  }

  return { evaluated: updated, pendingHorizon: stillPendingHorizon, insufficientData: markedInsufficient };
}

async function getShadowValidationSummary() {
  const [totalShadowLogs, abstainedCount, pendingCount, insufficientCount, matchedCount, mismatchedCount, prov] = await Promise.all([
    ShadowPredictionLog.countDocuments(),
    ShadowPredictionLog.countDocuments({ abstain: true }),
    ShadowPredictionLog.countDocuments({ outcomeComparisonStatus: 'PENDING_OUTCOME' }),
    ShadowPredictionLog.countDocuments({ outcomeComparisonStatus: 'INSUFFICIENT_DATA' }),
    ShadowPredictionLog.countDocuments({ outcomeComparisonStatus: 'OBSERVED_MATCH' }),
    ShadowPredictionLog.countDocuments({ outcomeComparisonStatus: 'OBSERVED_MISMATCH' }),
    getProvenanceBreakdown()
  ]);

  const nonSeededVerifiedIssues = await Issue.countDocuments(buildGenuineOperationalFilter({
    status: { $in: ['verified', 'assigned', 'in_progress', 'resolved', 'closed'] }
  }));

  let dqnHealth = null;
  try {
    dqnHealth = await rlDataQualityService.evaluateDataHealth();
  } catch (err) {
    dqnHealth = { readiness: 'UNAVAILABLE', error: err.message };
  }

  const evaluatedTotal = matchedCount + mismatchedCount;

  return {
    operationalMode: 'SHADOW_MODE_READ_ONLY',
    autonomousExecutionEnabled: false,
    shadowLogs: {
      total: totalShadowLogs,
      abstained: abstainedCount,
      pendingOutcome: pendingCount,
      insufficientData: insufficientCount,
      observedMatches: matchedCount,
      observedMismatches: mismatchedCount,
      realWorldAgreementRate: evaluatedTotal > 0 ? Number((matchedCount / evaluatedTotal).toFixed(4)) : null
    },
    fieldGroundTruthCheck: {
      totalDatabaseIssues: prov.totalIssuesCollection,
      authenticNonSeededVerifiedIssues: nonSeededVerifiedIssues,
      seededIssuesExcluded: prov.seededDemo + prov.automatedTest + prov.simulation,
      provenanceBreakdown: prov,
      genuineFieldValidationReady: nonSeededVerifiedIssues >= 30,
      note: 'Explicitly excludes SEEDED_DEMO, AUTOMATED_TEST, and SIMULATION records via schema provenance.'
    },
    dqnSafetyGate: {
      readiness: dqnHealth?.readiness || 'INSUFFICIENT_DATA',
      eligibleTransitions: dqnHealth?.summary?.eligibleTransitions ?? 0,
      minimumRequired: 50,
      productionModelStatus: 'NOT_TRAINED'
    }
  };
}

module.exports = {
  recordShadowPrediction,
  evaluatePendingShadowOutcomes,
  getShadowValidationSummary
};
