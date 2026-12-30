/**
 * server/services/pilotAuditService.js
 * M13.5–M13.10 Read-Only Local Pilot Data Quality, Feature Availability,
 * Shadow-Mode Tracking & Corpus Readiness Audit Service.
 *
 * Guarantees:
 * - Strictly READ-ONLY: never creates, deletes, or mutates Issue, User, or Outcome records.
 * - Never treats newly submitted 'reported' issues as verified ground truth without human verification.
 * - Preserves missing coverage / insufficient history rather than fabricating 0-lag histories.
 * - Excludes SEEDED_DEMO, AUTOMATED_TEST, SIMULATION, UNVERIFIED_LEGACY, duplicates & invalid GPS.
 */

'use strict';

const Issue = require('../models/Issue');
const User = require('../models/User');
const PublicHistoricalIncident = require('../models/PublicHistoricalIncident');
const InterventionOutcome = require('../models/InterventionOutcome');
const ShadowPredictionLog = require('../models/ShadowPredictionLog');
const { classifyIssueProvenance, PROVENANCE_TYPES } = require('./provenanceService');
const { evaluateDataHealth } = require('./rlDataQualityService');
const { toIsoWeekMondayUtc } = require('./runtimeFeaturePipeline');

const KARE_BBOX = { latMin: 9.52, latMax: 9.63, lonMin: 77.62, lonMax: 77.74 };
const MILESTONE_TARGET = 30;

function validateGeoJsonPoint(coordinates) {
  if (!coordinates || !Array.isArray(coordinates.coordinates) || coordinates.coordinates.length !== 2) {
    return { valid: false, reason: 'MISSING_COORDINATES' };
  }
  const [lon, lat] = coordinates.coordinates.map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { valid: false, reason: 'NON_FINITE_COORDINATES' };
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { valid: false, reason: 'OUT_OF_RANGE_COORDINATES' };
  }
  if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) {
    return { valid: false, reason: 'NULL_ISLAND_0_0_COORDINATES' };
  }
  const inKareRegion = lat >= KARE_BBOX.latMin && lat <= KARE_BBOX.latMax &&
    lon >= KARE_BBOX.lonMin && lon <= KARE_BBOX.lonMax;
  return { valid: true, lat, lon, inKareRegion };
}

/**
 * Evaluates a single Issue for M13 local ground-truth evaluation eligibility.
 * Does NOT alter the underlying database document.
 */
function evaluateRecordEligibility(issue) {
  const provenance = classifyIssueProvenance(issue);
  if (provenance !== PROVENANCE_TYPES.GENUINE_OPERATIONAL) {
    return { bucket: 'EXCLUDED', provenance, reason: `NON_GENUINE_PROVENANCE:${provenance}` };
  }
  if (issue.status === 'rejected') {
    return { bucket: 'EXCLUDED', provenance, reason: 'REJECTED_STATUS' };
  }
  if (Array.isArray(issue.duplicateCandidates) && issue.duplicateCandidates.length > 0) {
    return { bucket: 'EXCLUDED', provenance, reason: 'DUPLICATE_CANDIDATE' };
  }
  if (!issue.title || !String(issue.title).trim() || !issue.description || !String(issue.description).trim()) {
    return { bucket: 'EXCLUDED', provenance, reason: 'MISSING_TITLE_OR_DESCRIPTION' };
  }
  if (!issue.department || !String(issue.department).trim()) {
    return { bucket: 'EXCLUDED', provenance, reason: 'MISSING_CATEGORY' };
  }

  const geo = validateGeoJsonPoint(issue.coordinates);
  if (!geo.valid) {
    return { bucket: 'EXCLUDED', provenance, reason: `INVALID_COORDINATES:${geo.reason}` };
  }

  if (!issue.createdAt || Number.isNaN(new Date(issue.createdAt).getTime())) {
    return { bucket: 'EXCLUDED', provenance, reason: 'INVALID_TIMESTAMP' };
  }

  // Newly reported submissions must NOT automatically become verified ground truth
  const isHumanVerified = Boolean(
    issue.status !== 'reported' &&
    issue.verifiedAt &&
    issue.verifiedBy
  );
  if (!isHumanVerified) {
    return { bucket: 'PENDING_VERIFICATION', provenance, geo, reason: 'AWAITING_AUTHORIZED_VERIFICATION' };
  }

  return { bucket: 'ACCEPTED', provenance, geo, reason: null };
}

/**
 * Assesses weekly feature-engineering readiness from accepted genuine records only.
 * Never treats missing monitoring windows as zero-complaint windows.
 */
function assessLocalFeatureAvailability(acceptedIssues = []) {
  if (acceptedIssues.length === 0) {
    return {
      status: 'INSUFFICIENT_HISTORICAL_COVERAGE',
      monitoredWeeksCount: 0,
      eligibleLocationCategoryPairs: 0,
      earliestObservationAt: null,
      latestObservationAt: null,
      observationSpanDays: 0,
      lagHistorySufficient: false,
      note: '0 genuine verified observations exist. Missing reporting coverage cannot be filled with fabricated 0-count lags.'
    };
  }

  const timestamps = acceptedIssues.map(i => new Date(i.createdAt).getTime()).sort((a, b) => a - b);
  const earliest = new Date(timestamps[0]);
  const latest = new Date(timestamps[timestamps.length - 1]);
  const spanDays = Number(((latest - earliest) / (86400 * 1000)).toFixed(2));

  const weekSet = new Set();
  const pairWeekMap = new Map();
  for (const iss of acceptedIssues) {
    const mon = toIsoWeekMondayUtc(iss.createdAt).toISOString().slice(0, 10);
    weekSet.add(mon);
    const pairKey = `${iss.location || 'UNKNOWN'}::${iss.department || 'Other'}`;
    if (!pairWeekMap.has(pairKey)) pairWeekMap.set(pairKey, new Set());
    pairWeekMap.get(pairKey).add(mon);
  }

  // Require at least 12 distinct ISO weeks and >=30 verified observations for basic lag feature support
  const lagHistorySufficient = weekSet.size >= 12 && acceptedIssues.length >= MILESTONE_TARGET;

  return {
    status: lagHistorySufficient ? 'READY_FOR_BASELINE_CHECK' : 'INSUFFICIENT_HISTORICAL_COVERAGE',
    monitoredWeeksCount: weekSet.size,
    eligibleLocationCategoryPairs: pairWeekMap.size,
    earliestObservationAt: earliest.toISOString(),
    latestObservationAt: latest.toISOString(),
    observationSpanDays: spanDays,
    lagHistorySufficient,
    note: lagHistorySufficient
      ? 'Minimum weekly span met; chronological validation still required prior to local training.'
      : `Only ${weekSet.size} monitored ISO week(s) and ${acceptedIssues.length} verified records observed (minimum 12 weeks & 30 verified issues needed without inventing zero lags).`
  };
}

/**
 * Evaluates shadow predictions without fabricating missing outcomes or accelerating 7-day horizons.
 */
function auditShadowRegister(shadowDocs = [], referenceNow = new Date()) {
  const evaluable = [];
  const pendingHorizon = [];
  const insufficientOrAbstained = [];

  for (const s of shadowDocs) {
    if (s.abstain || s.outcomeComparisonStatus === 'EXCLUDED_SEEDED_DEMO') {
      insufficientOrAbstained.push(s);
      continue;
    }
    const horizonDays = Number(s.predictionHorizonDays || 7);
    const horizonEnd = new Date(new Date(s.createdAt).getTime() + horizonDays * 86400 * 1000);
    if (referenceNow < horizonEnd) {
      pendingHorizon.push({
        predictionId: String(s._id),
        modelId: s.modelId,
        city: s.city,
        createdAt: s.createdAt,
        horizonEndsAt: horizonEnd.toISOString(),
        evaluationStatus: 'PENDING_OUTCOME'
      });
    } else if (s.outcomeComparisonStatus === 'OBSERVED_MATCH' || s.outcomeComparisonStatus === 'OBSERVED_MISMATCH') {
      evaluable.push(s);
    } else {
      insufficientOrAbstained.push(s);
    }
  }

  // Undefined metrics stay null (never silently 0 or 100% when support === 0)
  const metrics = evaluable.length === 0 ? {
    support: 0,
    precision: null,
    recall: null,
    f1: null,
    balancedAccuracy: null,
    mae: null,
    status: 'UNDEFINED_ZERO_SUPPORT'
  } : (() => {
    const matches = evaluable.filter(x => x.outcomeComparisonStatus === 'OBSERVED_MATCH').length;
    return {
      support: evaluable.length,
      precision: null,
      recall: null,
      f1: null,
      balancedAccuracy: Number((matches / evaluable.length).toFixed(4)),
      mae: null,
      status: 'PARTIAL_SUPPORT'
    };
  })();

  return {
    totalShadowRecords: shadowDocs.length,
    awaitingHorizonCount: pendingHorizon.length,
    completedEvaluationsCount: evaluable.length,
    abstainedOrInsufficientCount: insufficientOrAbstained.length,
    pendingHorizonItems: pendingHorizon,
    metrics
  };
}

async function auditLocalPilotDataset(options = {}) {
  const referenceNow = options.referenceNow ? new Date(options.referenceNow) : new Date();

  const [issues, usersCount, publicHistCount, rlHealth, outcomesCount, shadowDocs] = await Promise.all([
    Issue.find({}).lean(),
    User.countDocuments({ isDemo: { $ne: true } }),
    PublicHistoricalIncident.countDocuments(),
    evaluateDataHealth(),
    InterventionOutcome.countDocuments(),
    ShadowPredictionLog.find({}).sort({ createdAt: -1 }).lean()
  ]);

  const acceptedCorpus = [];
  const pendingVerification = [];
  const excludedRecords = [];
  const exclusionReasonsSummary = {};
  const categoryDistribution = {};
  const statusDistribution = {};

  for (const iss of issues) {
    const ev = evaluateRecordEligibility(iss);
    if (ev.bucket === 'ACCEPTED') {
      acceptedCorpus.push({
        issueId: String(iss._id),
        observationId: iss.observationId || null,
        title: iss.title,
        category: iss.department,
        status: iss.status,
        coordinates: ev.geo,
        hasPhotograph: Array.isArray(iss.images) && iss.images.length > 0,
        verifiedAt: iss.verifiedAt,
        hasVerificationEvidence: Boolean(iss.verificationEvidence),
        createdAt: iss.createdAt
      });
      categoryDistribution[iss.department] = (categoryDistribution[iss.department] || 0) + 1;
      statusDistribution[iss.status] = (statusDistribution[iss.status] || 0) + 1;
    } else if (ev.bucket === 'PENDING_VERIFICATION') {
      pendingVerification.push({
        issueId: String(iss._id),
        title: iss.title,
        category: iss.department,
        status: iss.status,
        reason: ev.reason,
        createdAt: iss.createdAt
      });
    } else {
      excludedRecords.push({
        issueId: String(iss._id),
        title: iss.title,
        provenance: ev.provenance,
        status: iss.status,
        exclusionReason: ev.reason
      });
      exclusionReasonsSummary[ev.reason] = (exclusionReasonsSummary[ev.reason] || 0) + 1;
    }
  }

  const featureAvailability = assessLocalFeatureAvailability(acceptedCorpus);
  const shadowAudit = auditShadowRegister(shadowDocs, referenceNow);

  return {
    auditedAt: new Date().toISOString(),
    milestoneTarget: MILESTONE_TARGET,
    genuineSubmittedCount: acceptedCorpus.length + pendingVerification.length,
    verifiedDistinctCount: acceptedCorpus.length,
    pendingVerificationCount: pendingVerification.length,
    excludedCount: excludedRecords.length,
    milestoneProgressPct: Number(((acceptedCorpus.length / MILESTONE_TARGET) * 100).toFixed(1)),
    acceptedWithPhotographsCount: acceptedCorpus.filter(i => i.hasPhotograph).length,
    nonDemoRegisteredUsersCount: usersCount,
    publicHistoricalSeparateCount: publicHistCount,
    exclusionReasonsSummary,
    categoryDistribution,
    statusDistribution,
    kareCampusVerifiedCount: acceptedCorpus.filter(i => i.coordinates?.inKareRegion).length,
    featureAvailability,
    shadowAudit,
    interventionAndDqn: {
      totalInterventionOutcomesRecorded: outcomesCount,
      eligibleGenuineTransitions: rlHealth.eligibleCount || 0,
      requiredMinimumTransitions: rlHealth.requiredMinimum || 50,
      dqnReadiness: rlHealth.eligibleCount >= (rlHealth.requiredMinimum || 50) ? 'ELIGIBLE_FOR_REVIEW' : 'INSUFFICIENT_DATA'
    },
    acceptedCorpus,
    pendingVerification,
    excludedRecords
  };
}

module.exports = {
  KARE_BBOX,
  MILESTONE_TARGET,
  validateGeoJsonPoint,
  evaluateRecordEligibility,
  assessLocalFeatureAvailability,
  auditShadowRegister,
  auditLocalPilotDataset
};
