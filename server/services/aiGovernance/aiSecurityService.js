/**
 * server/services/aiGovernance/aiSecurityService.js
 * Security Telemetry and Threat Interception Monitoring for G9.
 * Monitors prompt injections, authorization violations, and data leak blocks with automated incident escalation.
 */

'use strict';

const crypto = require('crypto');
const AISecurityEvent = require('../../models/AISecurityEvent');
const { SEVERITIES, sanitizeForGovernance } = require('./eventSchema');

class AISecurityService {
  constructor() {
    this.incidentServiceRef = null;
  }

  setIncidentService(service) {
    this.incidentServiceRef = service;
  }

  /**
   * Records a security event with strict PII and secret redaction.
   */
  async recordSecurityEvent(params = {}) {
    const correlationId = params.correlationId || `cor_${Date.now()}`;
    const moduleId = params.moduleId || 'G7_CITIZEN_ASSISTANT';
    let eventType = params.eventType || params.threatType || 'UNAUTHORIZED_ACCESS_ATTEMPT';
    if (eventType === 'PROMPT_INJECTION') eventType = 'PROMPT_INJECTION_DETECTED';

    const severity = params.severity || SEVERITIES.LOW;
    const actorRole = params.actorRole || 'citizen';
    const actorRef = params.actorRef || params.actorId || 'unknown';
    const ipAddress = params.ipAddress || null;
    const vector = params.vector || params.sanitizedVector || '';
    const actionTaken = params.actionTaken || params.mitigationAction || 'QUARANTINED_AND_SANITIZED';

    try {
      const securityEventId = `sec_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const sanitizedVector = sanitizeForGovernance(vector) || '[REDACTED_VECTOR]';

      let incidentCreated = false;
      let incidentId = null;

      // Auto-escalate CRITICAL severity events to Incident Management
      if (severity === SEVERITIES.CRITICAL || severity === SEVERITIES.HIGH) {
        if (this.incidentServiceRef && typeof this.incidentServiceRef.createIncidentInternal === 'function') {
          try {
            const inc = await this.incidentServiceRef.createIncidentInternal({
              category: eventType.includes('INJECTION') ? 'PROMPT_INJECTION' : 'UNAUTHORIZED_ACCESS',
              severity,
              sourceModule: moduleId,
              correlationId: correlationId || securityEventId,
              description: `Automated security alert: ${eventType} detected from actor [${actorRole}:${actorRef || 'anonymous'}]`,
              evidenceReferences: [{ refType: 'SECURITY_EVENT', refId: securityEventId }]
            });
            if (inc) {
              incidentCreated = true;
              incidentId = inc.incidentId;
            }
          } catch (incErr) {
            console.warn('[AISecurityService] Incident escalation notice:', incErr.message);
          }
        }
      }

      const doc = new AISecurityEvent({
        securityEventId,
        correlationId: correlationId || `cor_${Date.now()}`,
        moduleId,
        eventType,
        severity,
        actorRole,
        actorRef: actorRef ? String(actorRef).slice(0, 100) : null,
        ipAddress: ipAddress ? String(ipAddress).slice(0, 45) : null,
        sanitizedVector: String(sanitizedVector).slice(0, 500),
        actionTaken,
        incidentCreated,
        incidentId,
        createdAt: new Date()
      });

      const saved = await doc.save();
      // Attach threatType and mitigationAction aliases for compatibility
      saved.threatType = saved.eventType;
      saved.mitigationAction = saved.actionTaken;
      return saved;
    } catch (err) {
      console.warn('[AISecurityService] Security event recording notice:', err.message);
      return null;
    }
  }

  /**
   * Retrieves security events with pagination and filtering.
   */
  async listSecurityEvents(query = {}) {
    const filter = {};
    if (query.severity) filter.severity = query.severity;
    if (query.eventType) filter.eventType = query.eventType;
    if (query.moduleId && query.moduleId !== 'ALL') filter.moduleId = query.moduleId;
    if (query.startDate || query.endDate) {
      filter.createdAt = {};
      if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
      if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
    }

    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    const skip = Math.max(0, parseInt(query.skip, 10) || 0);

    const [events, total] = await Promise.all([
      AISecurityEvent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AISecurityEvent.countDocuments(filter)
    ]);

    return {
      total,
      count: events.length,
      skip,
      limit,
      events
    };
  }
}

const securityService = new AISecurityService();

module.exports = {
  securityService,
  AISecurityService
};
