/**
 * server/services/aiGovernance/aiQualityService.js
 * Tracks verified output quality signals, factual validation checks, schema parsing outcomes,
 * and safety rule compliance across G1-G8.
 * Never fabricates synthetic accuracy metrics from raw volume.
 */

'use strict';

const crypto = require('crypto');
const AIQualityEvent = require('../../models/AIQualityEvent');
const { sanitizeForGovernance } = require('./eventSchema');

class AIQualityService {
  /**
   * Records a verified quality event into MongoDB.
   * Completely failure-isolated: failures never disrupt caller operation.
   */
  async recordQualityEvent(params = {}) {
    const correlationId = params.correlationId || `cor_${Date.now()}`;
    const moduleId = params.moduleId || 'G7_CITIZEN_ASSISTANT';
    const evaluationType = params.evaluationType || 'SCHEMA_VALIDATION';
    const outcome = params.outcome || 'PASSED';
    const ruleViolations = Array.isArray(params.ruleViolations) ? params.ruleViolations : (params.ruleViolated ? [params.ruleViolated] : []);
    const ruleViolated = ruleViolations.length > 0 ? ruleViolations.join(', ') : null;
    const details = params.details || (params.notes ? { notes: params.notes } : {});
    const modelUsed = params.modelUsed || params.modelName || 'unknown';
    const promptVersion = params.promptVersion || 'v1.0';

    try {
      const qualityEventId = `qev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const sanitizedDetails = sanitizeForGovernance(details) || {};

      const doc = new AIQualityEvent({
        qualityEventId,
        correlationId,
        moduleId,
        evaluationType,
        outcome,
        ruleViolated: ruleViolated ? String(ruleViolated).slice(0, 200) : null,
        details: sanitizedDetails,
        modelUsed,
        promptVersion,
        createdAt: new Date()
      });

      const saved = await doc.save();
      saved.ruleViolations = ruleViolations;
      return saved;
    } catch (err) {
      console.warn('[AIQualityService] Quality event recording notice:', err.message);
      return null;
    }
  }

  /**
   * Retrieves aggregated quality analytics across modules without full table scans.
   */
  async getQualityMetrics({ startDate, endDate, moduleId } = {}) {
    const match = {};
    if (startDate || endDate) {
      match.createdAt = {};
      if (startDate) match.createdAt.$gte = new Date(startDate);
      if (endDate) match.createdAt.$lte = new Date(endDate);
    }
    if (moduleId && moduleId !== 'ALL') {
      match.moduleId = moduleId;
    }

    const events = await AIQualityEvent.find(match).sort({ createdAt: -1 }).limit(1000).lean();

    const metrics = {
      totalEvaluations: events.length,
      passedCount: 0,
      safetyInterceptions: 0,
      factualityRejections: 0,
      schemaFailures: 0,
      normalizedCount: 0,
      repairedConciseCount: 0,
      feedbackAccepted: 0,
      feedbackRejected: 0,
      byEvaluationType: {},
      byModule: {},
      recentEvents: events.slice(0, 25)
    };

    for (const ev of events) {
      if (ev.outcome === 'PASSED') metrics.passedCount++;
      if (ev.outcome === 'SUPERVISOR_STOP_WORK') metrics.safetyInterceptions++;
      if (ev.outcome === 'REJECTED_UNSAFE') metrics.factualityRejections++;
      if (ev.outcome === 'NORMALIZED') metrics.normalizedCount++;
      if (ev.outcome === 'REPAIRED_CONCISE') metrics.repairedConciseCount++;
      if (ev.outcome === 'FEEDBACK_ACCEPTED') metrics.feedbackAccepted++;
      if (ev.outcome === 'FEEDBACK_REJECTED') metrics.feedbackRejected++;
      if (ev.evaluationType === 'SCHEMA_VALIDATION' && ev.outcome !== 'PASSED') metrics.schemaFailures++;

      // By evaluation type
      metrics.byEvaluationType[ev.evaluationType] = (metrics.byEvaluationType[ev.evaluationType] || 0) + 1;

      // By module
      if (!metrics.byModule[ev.moduleId]) {
        metrics.byModule[ev.moduleId] = { total: 0, safetyStops: 0, factualityRejections: 0, schemaFailures: 0 };
      }
      metrics.byModule[ev.moduleId].total++;
      if (ev.outcome === 'SUPERVISOR_STOP_WORK') metrics.byModule[ev.moduleId].safetyStops++;
      if (ev.outcome === 'REJECTED_UNSAFE') metrics.byModule[ev.moduleId].factualityRejections++;
      if (ev.evaluationType === 'SCHEMA_VALIDATION' && ev.outcome !== 'PASSED') metrics.byModule[ev.moduleId].schemaFailures++;
    }

    return metrics;
  }
}

const qualityService = new AIQualityService();

module.exports = {
  qualityService,
  AIQualityService
};
