/**
 * server/services/aiGovernance/eventSchema.js
 * Standardized Event Contract, Validation Schemas, and Privacy Redaction Utilities for G9.
 */

'use strict';

const crypto = require('crypto');

const MODULE_IDS = Object.freeze({
  G1_CORE_FOUNDATION: 'G1_CORE_FOUNDATION',
  G2_ISSUE_INTELLIGENCE: 'G2_ISSUE_INTELLIGENCE',
  G3_SEMANTIC_DUPLICATES: 'G3_SEMANTIC_DUPLICATES',
  G4_HOTSPOT_INTELLIGENCE: 'G4_HOTSPOT_INTELLIGENCE',
  G5_PREDICTIVE_INTELLIGENCE: 'G5_PREDICTIVE_INTELLIGENCE',
  G6_ADMIN_ANALYST: 'G6_ADMIN_ANALYST',
  G7_CITIZEN_ASSISTANT: 'G7_CITIZEN_ASSISTANT',
  G8_WORKER_ASSISTANT: 'G8_WORKER_ASSISTANT',
  G9_GOVERNANCE: 'G9_GOVERNANCE'
});

const EVENT_TYPES = Object.freeze({
  AI_REQUEST: 'AI_REQUEST',
  AI_FALLBACK: 'AI_FALLBACK',
  AI_CACHE_HIT: 'AI_CACHE_HIT',
  AI_QUALITY_EVAL: 'AI_QUALITY_EVAL',
  AI_SECURITY_VIOLATION: 'AI_SECURITY_VIOLATION',
  AI_AUDIT_ACTION: 'AI_AUDIT_ACTION',
  AI_INCIDENT_LIFECYCLE: 'AI_INCIDENT_LIFECYCLE'
});

const OUTCOMES = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE',
  DEGRADED_FALLBACK: 'DEGRADED_FALLBACK',
  CACHE_HIT: 'CACHE_HIT',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  BLOCKED_SAFETY: 'BLOCKED_SAFETY',
  BLOCKED_SECURITY: 'BLOCKED_SECURITY'
});

const ERROR_CATEGORIES = Object.freeze({
  NONE: 'NONE',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  MAX_TOKENS_EXCEEDED: 'MAX_TOKENS_EXCEEDED',
  INVALID_JSON: 'INVALID_JSON',
  SCHEMA_VALIDATION_FAILED: 'SCHEMA_VALIDATION_FAILED',
  FACTUALITY_FAILED: 'FACTUALITY_FAILED',
  AUTHENTICATION_ERROR: 'AUTHENTICATION_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR'
});

const SEVERITIES = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL'
});

const INCIDENT_STATUSES = Object.freeze({
  OPEN: 'OPEN',
  INVESTIGATING: 'INVESTIGATING',
  MITIGATED: 'MITIGATED',
  RESOLVED: 'RESOLVED',
  CLOSED: 'CLOSED'
});

const INCIDENT_CATEGORIES = Object.freeze({
  SAFETY_INTERCEPTION: 'SAFETY_INTERCEPTION',
  FACTUALITY_FAILURE: 'FACTUALITY_FAILURE',
  PROMPT_INJECTION: 'PROMPT_INJECTION',
  UNAUTHORIZED_ACCESS: 'UNAUTHORIZED_ACCESS',
  DATA_LEAKAGE_RISK: 'DATA_LEAKAGE_RISK',
  SYSTEM_DEGRADATION: 'SYSTEM_DEGRADATION',
  RATE_LIMIT_STORM: 'RATE_LIMIT_STORM',
  OTHER: 'OTHER'
});

const USAGE_TYPES = Object.freeze({
  ACTUAL: 'ACTUAL',
  ESTIMATED: 'ESTIMATED',
  ZERO_CACHE: 'ZERO_CACHE'
});

/**
 * Generates an ISO date string for grouping (YYYY-MM-DD)
 */
function getUtcDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().split('T')[0];
}

/**
 * Privacy Sanitizer: Redacts passwords, JWTs, API keys, email addresses, phone numbers,
 * and eliminates arbitrary confidential content from metadata payloads.
 */
function sanitizeForGovernance(obj, depth = 0) {
  if (depth > 4 || obj === null || obj === undefined) return null;
  if (typeof obj === 'string') {
    // Redact Bearer tokens, long hex/base64 strings that look like secrets
    let sanitized = obj
      .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [REDACTED_TOKEN]')
      .replace(/AIza[0-9A-Za-z\-_]{35}/g, '[REDACTED_API_KEY]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]')
      .replace(/\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '[REDACTED_PHONE]');
    if (sanitized.length > 500) {
      sanitized = sanitized.slice(0, 500) + '...[TRUNCATED]';
    }
    return sanitized;
  }
  if (typeof obj === 'number' || typeof obj === 'boolean') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.slice(0, 20).map(item => sanitizeForGovernance(item, depth + 1));
  }
  if (typeof obj === 'object') {
    const clean = {};
    const sensitiveKeys = ['password', 'token', 'jwt', 'secret', 'apikey', 'key', 'auth', 'cookie', 'authorization'];
    for (const [key, value] of Object.entries(obj)) {
      if (sensitiveKeys.some(s => key.toLowerCase().includes(s))) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = sanitizeForGovernance(value, depth + 1);
      }
    }
    return clean;
  }
  return String(obj);
}

/**
 * Validates a standardized AI Request Event payload against required contracts.
 */
function validateRequestEventPayload(event) {
  const errors = [];
  if (!event || typeof event !== 'object') {
    return { valid: false, errors: ['Event payload must be an object'] };
  }

  if (!event.eventId || typeof event.eventId !== 'string') {
    errors.push('Missing or invalid eventId');
  }
  if (!event.correlationId || typeof event.correlationId !== 'string') {
    errors.push('Missing or invalid correlationId');
  }
  if (!event.moduleId || !Object.values(MODULE_IDS).includes(event.moduleId)) {
    errors.push(`Invalid moduleId: received '${event.moduleId}'`);
  }
  if (!event.serviceName || typeof event.serviceName !== 'string') {
    errors.push('Missing serviceName');
  }
  if (!event.modelName || typeof event.modelName !== 'string') {
    errors.push('Missing modelName');
  }
  if (!event.startedAt) {
    errors.push('Missing startedAt timestamp');
  }
  if (!event.completedAt) {
    errors.push('Missing completedAt timestamp');
  }
  if (typeof event.latencyMs !== 'number' || event.latencyMs < 0) {
    errors.push('latencyMs must be a non-negative number');
  }
  if (!event.outcome || !Object.values(OUTCOMES).includes(event.outcome)) {
    errors.push(`Invalid outcome: received '${event.outcome}'`);
  }

  return {
    valid: errors.length === 0,
    isValid: errors.length === 0,
    errors
  };
}

module.exports = {
  MODULE_IDS,
  EVENT_TYPES,
  OUTCOMES,
  ERROR_CATEGORIES,
  SEVERITIES,
  INCIDENT_STATUSES,
  INCIDENT_CATEGORIES,
  USAGE_TYPES,
  getUtcDateString,
  sanitizeForGovernance,
  validateRequestEventPayload
};
