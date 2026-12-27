/**
 * server/services/aiGovernance/aiGovernanceService.js
 * Centralized AI Governance Orchestrator for CivicConnect G1-G9.
 * Coordinates telemetry buffering, usage accounting, model and prompt version registries,
 * quality evaluations, threat monitoring, append-only auditing, and incident tracking.
 */

'use strict';

const crypto = require('crypto');
const { MODULE_IDS, EVENT_TYPES, OUTCOMES, ERROR_CATEGORIES, SEVERITIES } = require('./eventSchema');
const { telemetryService } = require('./aiTelemetryService');
const { usageService } = require('./aiUsageService');
const { modelRegistry } = require('./aiModelRegistry');
const { promptRegistry } = require('./aiPromptRegistry');
const { qualityService } = require('./aiQualityService');
const { securityService } = require('./aiSecurityService');
const { auditService } = require('./aiAuditService');
const { incidentService } = require('./aiIncidentService');
const { retentionService } = require('./aiRetentionService');
const AIIncident = require('../../models/AIIncident');
const AISecurityEvent = require('../../models/AISecurityEvent');
const AIQualityEvent = require('../../models/AIQualityEvent');
const AIRequestEvent = require('../../models/AIRequestEvent');

class AIGovernanceService {
  constructor() {
    // Inter-service dependency wiring
    telemetryService.setUsageService(usageService);
    securityService.setIncidentService(incidentService);
    incidentService.setAuditService(auditService);
    retentionService.setAuditService(auditService);

    this.initialized = false;
    this._initializeRegistries();
  }

  async _initializeRegistries() {
    try {
      await modelRegistry.ensureDefaultModelsSeeded();
      await promptRegistry.ensureDefaultPromptsSeeded();
      this.initialized = true;
    } catch (err) {
      console.warn('[AIGovernanceService] Startup initialization notice:', err.message);
    }
  }

  // =========================================================================
  // 1. G1-G8 INSTRUMENTATION HOOKS (FAILURE-ISOLATED & NON-BLOCKING)
  // =========================================================================

  /**
   * Records an AI Request invocation with token accounting and cost tracking.
   * Completely isolated: never throws to caller.
   */
  recordRequest({
    correlationId = null,
    requestId = null,
    moduleId = MODULE_IDS.G1_CORE_FOUNDATION,
    serviceName = 'geminiService',
    modelName = 'gemini-1.5-flash',
    modelVersion = '1.0',
    promptId = null,
    promptVersion = 'v1.0',
    startedAt = new Date(Date.now() - 500),
    completedAt = new Date(),
    latencyMs = null,
    rawUsage = null,
    promptText = '',
    outputText = '',
    outcome = OUTCOMES.SUCCESS,
    errorCategory = ERROR_CATEGORIES.NONE,
    isFallback = false,
    validationStatus = 'PASSED',
    cacheStatus = 'MISS',
    actorRole = 'system',
    actorRef = null,
    metadata = {}
  }) {
    try {
      const eventId = requestId ? `evt_${requestId}` : `evt_req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const resolvedCorrelationId = correlationId || `cor_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const resolvedLatency = latencyMs !== null && latencyMs !== undefined
        ? Math.max(0, latencyMs)
        : Math.max(0, new Date(completedAt).getTime() - new Date(startedAt).getTime());

      const isCacheHit = cacheStatus === 'HIT' || outcome === OUTCOMES.CACHE_HIT;

      // Token and Cost calculation
      const usage = usageService.resolveUsage({
        rawUsage,
        promptText,
        outputText,
        isCacheHit
      });

      const costUsd = isCacheHit
        ? 0.0
        : usageService.calculateCost(modelName, usage.inputTokens, usage.outputTokens);

      const isLiveGeneration = !isFallback && !isCacheHit && outcome === OUTCOMES.SUCCESS;

      const eventPayload = {
        eventId,
        correlationId: resolvedCorrelationId,
        requestId,
        moduleId,
        serviceName,
        eventType: isFallback ? EVENT_TYPES.AI_FALLBACK : (isCacheHit ? EVENT_TYPES.AI_CACHE_HIT : EVENT_TYPES.AI_REQUEST),
        modelProvider: modelName.includes('local') ? 'local_engine' : 'google_gemini',
        modelName,
        modelVersion,
        promptId,
        promptVersion,
        startedAt: new Date(startedAt),
        completedAt: new Date(completedAt),
        latencyMs: resolvedLatency,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        usageType: usage.usageType,
        estimatedCostUsd: costUsd,
        outcome,
        isFallback,
        isLiveGeneration,
        errorCategory,
        validationStatus,
        cacheStatus,
        actorRole,
        actorRef: actorRef ? String(actorRef).slice(0, 100) : null,
        metadata,
        createdAt: new Date()
      };

      telemetryService.enqueue(eventPayload);
      return eventId;
    } catch (err) {
      console.warn('[AIGovernanceService] Request event recording notice:', err.message);
      return null;
    }
  }

  /**
   * Records a verified quality signal (schema validation, factual check, safety stop).
   */
  async recordQuality(params) {
    try {
      return await qualityService.recordQualityEvent(params);
    } catch (err) {
      console.warn('[AIGovernanceService] Quality recording notice:', err.message);
      return null;
    }
  }

  async recordQualityEvent(params) {
    return this.recordQuality(params);
  }

  /**
   * Records a security threat or policy violation with automated incident escalation.
   */
  async recordSecurity(params) {
    try {
      return await securityService.recordSecurityEvent(params);
    } catch (err) {
      console.warn('[AIGovernanceService] Security recording notice:', err.message);
      return null;
    }
  }

  async recordSecurityEvent(params) {
    return this.recordSecurity(params);
  }

  /**
   * Records an append-only audit trail event.
   */
  async recordAudit(params) {
    try {
      return await auditService.recordAuditEvent(params);
    } catch (err) {
      console.warn('[AIGovernanceService] Audit recording notice:', err.message);
      return null;
    }
  }

  async recordAuditLog(params) {
    try {
      if (typeof auditService.recordAuditLog === 'function') {
        return await auditService.recordAuditLog(params);
      }
      return await auditService.recordAuditEvent(params);
    } catch (err) {
      console.warn('[AIGovernanceService] Audit log recording notice:', err.message);
      return null;
    }
  }

  /**
   * Records an incident directly into the lifecycle tracker.
   */
  async recordIncident(params) {
    try {
      return await incidentService.createIncidentInternal(params);
    } catch (err) {
      console.warn('[AIGovernanceService] Incident recording notice:', err.message);
      return null;
    }
  }

  async recordIncidentEvent(params) {
    return this.recordIncident(params);
  }

  /**
   * Explicitly flushes the telemetry queue to database.
   */
  async flush() {
    return telemetryService.flush();
  }

  // =========================================================================
  // 2. ADMINISTRATIVE REPORTING & AUDIT ENDPOINTS
  // =========================================================================

  /**
   * High-level governance overview: volumes, token expenditures, incidents, quality, security.
   */
  async getOverview({ startDate, endDate, moduleId } = {}) {
    await this.flush();

    const [usageSummary, qualityMetrics, incidentSummary, securitySummary] = await Promise.all([
      usageService.getUsageSummary({ startDate, endDate, moduleId }),
      qualityService.getQualityMetrics({ startDate, endDate, moduleId }),
      this._getIncidentSummary(moduleId),
      this._getSecuritySummary(moduleId)
    ]);

    return {
      status: 'HEALTHY',
      timestamp: new Date().toISOString(),
      governanceScope: 'G1-G8 Civic Intelligence System',
      usage: {
        totalRequests: usageSummary.totalRequests,
        successfulRequests: usageSummary.successfulRequests,
        failedRequests: usageSummary.failedRequests,
        fallbackRequests: usageSummary.fallbackRequests,
        cachedRequests: usageSummary.cachedRequests,
        avgLatencyMs: usageSummary.avgLatencyMs,
        tokenAccounting: {
          actualInputTokens: usageSummary.actualInputTokens,
          actualOutputTokens: usageSummary.actualOutputTokens,
          totalActualTokens: usageSummary.totalActualTokens,
          estimatedInputTokens: usageSummary.estimatedInputTokens,
          estimatedOutputTokens: usageSummary.estimatedOutputTokens,
          totalEstimatedTokens: usageSummary.totalEstimatedTokens
        },
        estimatedCostUsd: usageSummary.estimatedCostUsd,
        byModule: usageSummary.byModule,
        byModel: usageSummary.byModel
      },
      quality: {
        totalEvaluations: qualityMetrics.totalEvaluations,
        passedCount: qualityMetrics.passedCount,
        safetyInterceptions: qualityMetrics.safetyInterceptions,
        factualityRejections: qualityMetrics.factualityRejections,
        schemaFailures: qualityMetrics.schemaFailures,
        normalizedCount: qualityMetrics.normalizedCount,
        feedbackAccepted: qualityMetrics.feedbackAccepted,
        feedbackRejected: qualityMetrics.feedbackRejected
      },
      security: securitySummary,
      incidents: incidentSummary,
      diagnostics: telemetryService.getQueueDiagnostics()
    };
  }

  async _getIncidentSummary(moduleId) {
    const filter = {};
    if (moduleId && moduleId !== 'ALL') filter.sourceModule = moduleId;

    const [openCount, investigatingCount, criticalCount, total] = await Promise.all([
      AIIncident.countDocuments({ ...filter, status: 'OPEN' }),
      AIIncident.countDocuments({ ...filter, status: 'INVESTIGATING' }),
      AIIncident.countDocuments({ ...filter, severity: 'CRITICAL', status: { $in: ['OPEN', 'INVESTIGATING'] } }),
      AIIncident.countDocuments(filter)
    ]);

    return {
      totalIncidents: total,
      activeIncidents: openCount + investigatingCount,
      openCount,
      investigatingCount,
      criticalUnresolved: criticalCount
    };
  }

  async _getSecuritySummary(moduleId) {
    const filter = {};
    if (moduleId && moduleId !== 'ALL') filter.moduleId = moduleId;

    const [total, criticalCount, promptInjections, unauthorizedAttempts] = await Promise.all([
      AISecurityEvent.countDocuments(filter),
      AISecurityEvent.countDocuments({ ...filter, severity: 'CRITICAL' }),
      AISecurityEvent.countDocuments({ ...filter, eventType: 'PROMPT_INJECTION_DETECTED' }),
      AISecurityEvent.countDocuments({ ...filter, eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT' })
    ]);

    return {
      totalSecurityEvents: total,
      criticalEvents: criticalCount,
      promptInjectionsQuarantined: promptInjections,
      unauthorizedAccessBlocked: unauthorizedAttempts
    };
  }

  // Delegated administrative methods
  async getUsage(query) {
    await this.flush();
    return usageService.getUsageSummary(query);
  }

  async getModels(query) {
    return modelRegistry.listModels(query);
  }

  async registerModel(data, actorName) {
    return modelRegistry.registerModelVersion(data, actorName);
  }

  async getPrompts(query) {
    return promptRegistry.listPrompts(query);
  }

  async registerPrompt(data) {
    return promptRegistry.registerPromptVersion(data);
  }

  async getQualityMetrics(query) {
    return qualityService.getQualityMetrics(query);
  }

  async getSecurityEvents(query) {
    return securityService.listSecurityEvents(query);
  }

  async getAuditLogs(query) {
    return auditService.listAuditLogs(query);
  }

  async getIncidents(query) {
    return incidentService.listIncidents(query);
  }

  async getIncidentById(id) {
    return incidentService.getIncidentById(id);
  }

  async createIncident(data, adminUser) {
    return incidentService.createIncidentManual(data, adminUser);
  }

  async updateIncident(id, data, adminUser) {
    return incidentService.updateIncident(id, data, adminUser);
  }

  async verifyRetention() {
    return retentionService.verifyTtlIndexes();
  }

  async executeCompliancePurge(actorRef, adminUser) {
    return retentionService.executeCompliancePurge(actorRef, adminUser);
  }
}

const aiGovernanceService = new AIGovernanceService();

module.exports = {
  aiGovernanceService,
  AIGovernanceService,
  MODULE_IDS,
  EVENT_TYPES,
  OUTCOMES,
  ERROR_CATEGORIES,
  SEVERITIES
};
