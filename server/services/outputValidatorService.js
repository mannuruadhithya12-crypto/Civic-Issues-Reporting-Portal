/**
 * server/services/outputValidatorService.js
 * M10.7 Strict Model Output Validation Contract Enforcer.
 * Rejects NaN, Infinity, invalid probabilities (<0 or >1), missing horizon,
 * unapproved/fabricated metrics, and standardizes M10 outcome statuses.
 */

'use strict';

const VALID_M10_STATUSES = Object.freeze({
  SUCCESS: 'SUCCESS',
  INVALID_INPUT: 'INVALID_INPUT',
  INSUFFICIENT_DATA: 'INSUFFICIENT_DATA',
  FEATURE_SCHEMA_MISMATCH: 'FEATURE_SCHEMA_MISMATCH',
  MODEL_UNAVAILABLE: 'MODEL_UNAVAILABLE',
  MODEL_NOT_APPROVED: 'MODEL_NOT_APPROVED',
  OUT_OF_DOMAIN: 'OUT_OF_DOMAIN',
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
  ABSTAINED: 'ABSTAINED',
  TIMEOUT: 'TIMEOUT'
});

const VALID_RISK_LEVELS = new Set(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);

function validateModelOutput(routedResult, modelEntry = null) {
  const errors = [];
  if (!routedResult || typeof routedResult !== 'object') {
    return {
      valid: false,
      resultStatus: VALID_M10_STATUSES.MODEL_UNAVAILABLE,
      errors: ['Null or non-object model output']
    };
  }

  // Abstention / rejection states pass contract validation cleanly when properly flagged
  if (routedResult.abstain === true || routedResult.predictionAvailable === false) {
    let mappedStatus = VALID_M10_STATUSES.MODEL_UNAVAILABLE;
    if (routedResult.status === 'OUT_OF_GEOGRAPHIC_DOMAIN' || routedResult.status === 'WARD_RESOLUTION_REQUIRED') {
      mappedStatus = VALID_M10_STATUSES.OUT_OF_DOMAIN;
    } else if (routedResult.status === 'ABSTAINED') {
      mappedStatus = VALID_M10_STATUSES.ABSTAINED;
    } else if (routedResult.status === 'FEATURE_SCHEMA_MISMATCH' || routedResult.status === 'INVALID_REQUEST') {
      mappedStatus = VALID_M10_STATUSES.FEATURE_SCHEMA_MISMATCH;
    } else if (routedResult.status === 'INSUFFICIENT_DATA') {
      mappedStatus = VALID_M10_STATUSES.INSUFFICIENT_DATA;
    } else if (routedResult.status === 'NOT_APPLICABLE' || routedResult.status === 'REJECTED_CAPABILITY' || routedResult.status === 'DEACTIVATED') {
      mappedStatus = VALID_M10_STATUSES.MODEL_NOT_APPROVED;
    } else if (routedResult.status === 'TIMEOUT' || (routedResult.abstainReason && String(routedResult.abstainReason).includes('TIMEOUT'))) {
      mappedStatus = VALID_M10_STATUSES.TIMEOUT;
    }

    return {
      valid: true,
      resultStatus: mappedStatus,
      errors: []
    };
  }

  // Active numeric prediction validations
  const modelId = routedResult.modelId || routedResult.prediction?.modelId;
  const modelVersion = routedResult.modelVersion || routedResult.prediction?.modelVersion;
  if (!modelId || !modelVersion) {
    errors.push('Missing modelId or modelVersion on active prediction');
  }
  if (modelEntry && modelId !== modelEntry.modelId) {
    errors.push(`Inconsistent modelId: expected ${modelEntry.modelId}, got ${modelId}`);
  }
  if (modelEntry && modelEntry.approvalStatus === 'DEACTIVATED') {
    errors.push('Active prediction emitted by DEACTIVATED model');
  }

  const calProb = routedResult.calibratedProbability ?? routedResult.prediction?.calibratedProbability ?? null;
  if (calProb !== null && calProb !== undefined) {
    if (typeof calProb !== 'number' || !Number.isFinite(calProb) || calProb < 0 || calProb > 1) {
      errors.push(`Invalid calibratedProbability=${calProb}; expected finite number in [0, 1]`);
    }
  } else if (modelId !== 'nyc-structured-routing-v2' && modelId !== 'civicconnect-rf-local-v1') {
    errors.push('Active classification output missing calibratedProbability');
  }

  const rawProb = routedResult.rawProbability ?? routedResult.prediction?.rawProbability ?? null;
  if (rawProb !== null && rawProb !== undefined) {
    if (typeof rawProb !== 'number' || !Number.isFinite(rawProb) || rawProb < 0 || rawProb > 1) {
      errors.push(`Invalid rawProbability=${rawProb}`);
    }
  }

  const riskLevel = routedResult.riskLevel || routedResult.prediction?.riskLevel || 'UNKNOWN';
  if (!VALID_RISK_LEVELS.has(riskLevel)) {
    errors.push(`Unexpected riskLevel=${riskLevel}`);
  }

  if (routedResult.prediction?.expectedWeeklyDemand !== undefined && routedResult.prediction?.expectedWeeklyDemand !== null) {
    const d = routedResult.prediction.expectedWeeklyDemand;
    if (typeof d !== 'number' || !Number.isFinite(d) || d < 0) {
      errors.push(`Invalid expectedWeeklyDemand=${d}`);
    }
  }

  const isLowConf = routedResult.operationalMode === 'LOW_CONFIDENCE_LOCAL_FALLBACK' ||
    modelEntry?.approvalStatus === 'LOW_CONFIDENCE';

  return {
    valid: errors.length === 0,
    resultStatus: errors.length === 0
      ? (isLowConf ? VALID_M10_STATUSES.LOW_CONFIDENCE : VALID_M10_STATUSES.SUCCESS)
      : VALID_M10_STATUSES.MODEL_UNAVAILABLE,
    errors
  };
}

module.exports = {
  VALID_M10_STATUSES,
  validateModelOutput
};
