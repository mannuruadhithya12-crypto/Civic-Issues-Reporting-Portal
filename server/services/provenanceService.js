/**
 * server/services/provenanceService.js
 * M10.3 Verified Data Provenance Enforcement.
 * Explicitly separates:
 *  1. GENUINE_OPERATIONAL (CivicConnect verified real citizen/field observations)
 *  2. SEEDED_DEMO (explicitly flagged demo fixtures, never inferred solely by email/role)
 *  3. AUTOMATED_TEST (isolated test harness fixtures)
 *  4. PUBLIC_HISTORICAL (PublicHistoricalIncident / offline CSV cohorts)
 *  5. SIMULATION (what-if & replay simulations)
 */

'use strict';

const Issue = require('../models/Issue');
const PublicHistoricalIncident = require('../models/PublicHistoricalIncident');

const PROVENANCE_TYPES = Object.freeze({
  GENUINE_OPERATIONAL: 'GENUINE_OPERATIONAL',
  SEEDED_DEMO: 'SEEDED_DEMO',
  AUTOMATED_TEST: 'AUTOMATED_TEST',
  SIMULATION: 'SIMULATION',
  PUBLIC_HISTORICAL: 'PUBLIC_HISTORICAL'
});

/**
 * MongoDB filter matching ONLY authentic non-demo, non-test, non-simulation operational records.
 */
function buildGenuineOperationalFilter(extra = {}) {
  return {
    ...extra,
    isDemo: { $ne: true },
    provenance: PROVENANCE_TYPES.GENUINE_OPERATIONAL
  };
}

/**
 * Classifies a single Issue document's provenance explicitly without email heuristics.
 */
function classifyIssueProvenance(issueDoc) {
  if (!issueDoc) return 'UNKNOWN';
  if (issueDoc.provenance && Object.values(PROVENANCE_TYPES).includes(issueDoc.provenance)) {
    if (issueDoc.isDemo === true && issueDoc.provenance === PROVENANCE_TYPES.GENUINE_OPERATIONAL) {
      return PROVENANCE_TYPES.SEEDED_DEMO;
    }
    return issueDoc.provenance;
  }
  return issueDoc.isDemo === true ? PROVENANCE_TYPES.SEEDED_DEMO : 'UNVERIFIED_LEGACY';
}

/**
 * Returns exact MongoDB counts broken down cleanly by explicit provenance source.
 */
async function getProvenanceBreakdown() {
  const [
    genuineOperational,
    seededDemo,
    automatedTest,
    simulation,
    unverifiedLegacy,
    publicHistorical
  ] = await Promise.all([
    Issue.countDocuments({ isDemo: { $ne: true }, provenance: PROVENANCE_TYPES.GENUINE_OPERATIONAL }),
    Issue.countDocuments({ $or: [{ provenance: PROVENANCE_TYPES.SEEDED_DEMO }, { isDemo: true }] }),
    Issue.countDocuments({ provenance: PROVENANCE_TYPES.AUTOMATED_TEST }),
    Issue.countDocuments({ provenance: PROVENANCE_TYPES.SIMULATION }),
    Issue.countDocuments({ isDemo: { $ne: true }, provenance: { $exists: false } }),
    PublicHistoricalIncident.countDocuments()
  ]);

  return {
    generatedAt: new Date().toISOString(),
    genuineOperational,
    seededDemo,
    automatedTest,
    simulation,
    unverifiedLegacy,
    publicHistorical,
    totalIssuesCollection: genuineOperational + seededDemo + automatedTest + simulation + unverifiedLegacy
  };
}

module.exports = {
  PROVENANCE_TYPES,
  buildGenuineOperationalFilter,
  classifyIssueProvenance,
  getProvenanceBreakdown
};
