/**
 * server/services/aiGovernance/aiRetentionService.js
 * Data Retention Verification, TTL Policy Governance, and Compliance Purge Utilities for G9.
 */

'use strict';

const mongoose = require('mongoose');
const AIRequestEvent = require('../../models/AIRequestEvent');
const AIQualityEvent = require('../../models/AIQualityEvent');
const AISecurityEvent = require('../../models/AISecurityEvent');
const AIAuditLog = require('../../models/AIAuditLog');
const AIIncident = require('../../models/AIIncident');
const AIUsageRecord = require('../../models/AIUsageRecord');

const RETENTION_POLICIES = Object.freeze({
  AIRequestEvent: { days: 30, purpose: 'Operational invocation telemetry & latency diagnostics' },
  AIQualityEvent: { days: 90, purpose: 'Model validation, factuality checking & schema health' },
  AISecurityEvent: { days: 180, purpose: 'Threat modeling, prompt injection & access control audits' },
  AIAuditLog: { days: 365, purpose: 'Statutory municipal compliance and tamper-resistant audit trail' },
  AIIncident: { days: null, purpose: 'Indefinite retention until explicitly resolved and archived' },
  AIUsageRecord: { days: 365, purpose: 'Aggregated financial ledger and token expenditure tracking' }
});

class AIRetentionService {
  constructor() {
    this.auditServiceRef = null;
  }

  setAuditService(service) {
    this.auditServiceRef = service;
  }

  /**
   * Retrieves retention policy documentation.
   */
  getPolicies() {
    return RETENTION_POLICIES;
  }

  getRetentionPolicies() {
    const policies = {};
    for (const [key, val] of Object.entries(RETENTION_POLICIES)) {
      policies[key] = {
        ttlDays: val.days,
        days: val.days,
        purpose: val.purpose
      };
    }
    return policies;
  }

  /**
   * Inspects MongoDB collections and verifies TTL index configurations.
   */
  async verifyTtlIndexes() {
    const results = {};
    const models = [
      { name: 'AIRequestEvent', model: AIRequestEvent, expectedSeconds: 30 * 86400 },
      { name: 'AIQualityEvent', model: AIQualityEvent, expectedSeconds: 90 * 86400 },
      { name: 'AISecurityEvent', model: AISecurityEvent, expectedSeconds: 180 * 86400 },
      { name: 'AIAuditLog', model: AIAuditLog, expectedSeconds: 365 * 86400 }
    ];

    for (const { name, model, expectedSeconds } of models) {
      try {
        const indexes = await model.collection.indexes();
        const ttlIndex = indexes.find(idx => idx.expireAfterSeconds !== undefined);
        results[name] = {
          hasTtlIndex: Boolean(ttlIndex),
          expireAfterSeconds: ttlIndex ? ttlIndex.expireAfterSeconds : null,
          expectedSeconds,
          isCompliant: ttlIndex ? ttlIndex.expireAfterSeconds === expectedSeconds : false
        };
      } catch (err) {
        results[name] = {
          hasTtlIndex: false,
          error: err.message,
          isCompliant: false
        };
      }
    }

    return results;
  }

  /**
   * General expired records purge for administrative compliance maintenance.
   */
  async purgeExpiredRecords({ olderThanDays = 365, actorId = 'system', collections = ['AIRequestEvent'] } = {}) {
    const cutoff = new Date(Date.now() - olderThanDays * 86400 * 1000);
    let deletedCount = 0;
    if (collections.includes('AIRequestEvent')) {
      const res = await AIRequestEvent.deleteMany({ createdAt: { $lt: cutoff } });
      deletedCount += res.deletedCount || 0;
    }
    return {
      success: true,
      deletedCount,
      cutoffDate: cutoff
    };
  }

  /**
   * Compliance purge utility for specific actor references (GDPR Right to Be Forgotten / Municipal Purge).
   * Note: AIAuditLog is protected from manual purge; actor references can be pseudonomized.
   */
  async executeCompliancePurge(actorRef, adminUser) {
    if (!actorRef) throw new Error('actorRef is required for compliance purge');

    const result = {
      actorRef,
      requestEventsDeleted: 0,
      securityEventsPseudonymized: 0,
      timestamp: new Date().toISOString()
    };

    // 1. Purge request events belonging to this actor
    const delReq = await AIRequestEvent.deleteMany({ actorRef });
    result.requestEventsDeleted = delReq.deletedCount || 0;

    // 2. Pseudonymize security events (do not destroy threat audit trail, but eliminate actor link)
    const updSec = await AISecurityEvent.updateMany(
      { actorRef },
      { $set: { actorRef: `[PURGED_COMPLIANCE_${Date.now()}]` } }
    );
    result.securityEventsPseudonymized = updSec.modifiedCount || 0;

    // 3. Record audit log for the purge operation
    if (this.auditServiceRef) {
      await this.auditServiceRef.recordAuditEvent({
        correlationId: `compliance_purge_${Date.now()}`,
        actorType: 'ADMIN',
        actorRef: adminUser.email || adminUser._id,
        action: 'EXECUTE_COMPLIANCE_PURGE',
        moduleId: 'G9_GOVERNANCE',
        resourceType: 'UserCompliance',
        resourceId: actorRef,
        outcome: 'SUCCESS',
        details: result
      });
    }

    return result;
  }
}

const retentionService = new AIRetentionService();

module.exports = {
  retentionService,
  AIRetentionService,
  RETENTION_POLICIES
};
