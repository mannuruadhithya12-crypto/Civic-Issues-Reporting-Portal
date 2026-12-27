/**
 * server/services/aiGovernance/aiAuditService.js
 * Append-Only Traceable Audit Logging Service for G9.
 * Strictly enforces immutability, data minimization, and role-based traceability.
 */

'use strict';

const crypto = require('crypto');
const AIAuditLog = require('../../models/AIAuditLog');
const { sanitizeForGovernance } = require('./eventSchema');

class AIAuditService {
  /**
   * Appends an immutable audit log entry.
   */
  async recordAuditEvent({
    correlationId,
    actorType,
    actorRef,
    action,
    moduleId,
    resourceType,
    resourceId = null,
    outcome = 'SUCCESS',
    modelIdentifier = null,
    promptVersion = null,
    ipAddress = null,
    details = {}
  }) {
    if (!actorType || !actorRef || !action || !moduleId || !resourceType) {
      return null;
    }

    try {
      const auditId = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const sanitizedDetails = sanitizeForGovernance(details) || {};

      const doc = new AIAuditLog({
        auditId,
        correlationId: correlationId || `cor_${Date.now()}`,
        actorType,
        actorRef: String(actorRef).slice(0, 100),
        action,
        moduleId,
        resourceType,
        resourceId: resourceId ? String(resourceId).slice(0, 100) : null,
        outcome,
        modelIdentifier: modelIdentifier ? String(modelIdentifier).slice(0, 100) : null,
        promptVersion: promptVersion ? String(promptVersion).slice(0, 50) : null,
        ipAddress: ipAddress ? String(ipAddress).slice(0, 45) : null,
        details: sanitizedDetails,
        createdAt: new Date()
      });

      return await doc.save();
    } catch (err) {
      console.warn('[AIAuditService] Audit log recording notice:', err.message);
      return null;
    }
  }

  /**
   * Retrieves paginated audit logs with administrative filtering.
   */
  async listAuditLogs(query = {}) {
    const filter = {};
    if (query.actorType) filter.actorType = query.actorType;
    if (query.actorRef) filter.actorRef = query.actorRef;
    if (query.action) filter.action = query.action;
    if (query.moduleId && query.moduleId !== 'ALL') filter.moduleId = query.moduleId;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.outcome) filter.outcome = query.outcome;
    if (query.startDate || query.endDate) {
      filter.createdAt = {};
      if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
      if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
    }

    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    const skip = Math.max(0, parseInt(query.skip, 10) || 0);

    const [logs, total] = await Promise.all([
      AIAuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AIAuditLog.countDocuments(filter)
    ]);

    return {
      total,
      count: logs.length,
      skip,
      limit,
      pagination: {
        total,
        count: logs.length,
        skip,
        limit,
        page: Math.floor(skip / limit) + 1,
        pages: Math.ceil(total / limit) || 1
      },
      logs
    };
  }

  recordAuditLog(params = {}) {
    return this.recordAuditEvent({
      correlationId: params.correlationId,
      actorType: params.actorRole || params.actorType || 'admin',
      actorRef: params.actorId || params.actorRef || 'system',
      action: params.action,
      moduleId: params.moduleId || 'G6_ADMIN_ANALYST',
      resourceType: params.targetType || params.resourceType || 'SYSTEM',
      resourceId: params.targetId || params.resourceId,
      outcome: params.outcome || 'SUCCESS',
      ipAddress: params.ipAddress,
      details: params.details
    });
  }
}

const auditService = new AIAuditService();

module.exports = {
  auditService,
  AIAuditService
};
