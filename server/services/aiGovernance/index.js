/**
 * server/services/aiGovernance/index.js
 * Central barrel export for CivicConnect AI Governance services, registries, schemas, and enums.
 */

'use strict';

const eventSchema = require('./eventSchema');
const { modelRegistry } = require('./aiModelRegistry');
const { promptRegistry } = require('./aiPromptRegistry');
const { usageService } = require('./aiUsageService');
const { qualityService } = require('./aiQualityService');
const { securityService } = require('./aiSecurityService');
const { auditService } = require('./aiAuditService');
const { incidentService } = require('./aiIncidentService');
const { retentionService } = require('./aiRetentionService');
const { telemetryService } = require('./aiTelemetryService');
const { aiGovernanceService, MODULE_IDS, OUTCOMES, ERROR_CATEGORIES } = require('./aiGovernanceService');

module.exports = {
  ...eventSchema,
  aiModelRegistry: modelRegistry,
  aiPromptRegistry: promptRegistry,
  aiUsageService: usageService,
  aiQualityService: qualityService,
  aiSecurityService: securityService,
  aiAuditService: auditService,
  aiIncidentService: incidentService,
  aiRetentionService: retentionService,
  aiTelemetryService: telemetryService,
  aiGovernanceService,
  MODULE_IDS,
  OUTCOMES,
  ERROR_CATEGORIES
};
