/**
 * server/models/AISecurityEvent.js
 * Audit repository for prompt injections, unauthorized cross-worker/cross-user queries,
 * privilege escalation attempts, and sensitive data leakage blocks.
 * Features automated 180-day TTL data retention.
 */

'use strict';

const mongoose = require('mongoose');

const AISecurityEventSchema = new mongoose.Schema({
  securityEventId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  correlationId: {
    type: String,
    required: true,
    index: true
  },
  moduleId: {
    type: String,
    required: true,
    enum: [
      'G1_CORE_FOUNDATION',
      'G2_ISSUE_INTELLIGENCE',
      'G3_SEMANTIC_DUPLICATES',
      'G4_HOTSPOT_INTELLIGENCE',
      'G5_PREDICTIVE_INTELLIGENCE',
      'G6_ADMIN_ANALYST',
      'G7_CITIZEN_ASSISTANT',
      'G8_WORKER_ASSISTANT'
    ],
    index: true
  },
  eventType: {
    type: String,
    required: true,
    enum: [
      'PROMPT_INJECTION_DETECTED',
      'UNAUTHORIZED_ACCESS_ATTEMPT',
      'CROSS_USER_VIOLATION',
      'CROSS_WORKER_VIOLATION',
      'INVALID_JWT_ATTEMPT',
      'RATE_LIMIT_VIOLATION',
      'SUSPICIOUS_REPEATED_REQUESTS',
      'DATA_LEAKAGE_PREVENTED',
      'UNAUTHORIZED_MUTATION_ATTEMPT'
    ],
    index: true
  },
  severity: {
    type: String,
    required: true,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    index: true
  },
  actorRole: {
    type: String,
    enum: ['citizen', 'worker', 'admin', 'unauthenticated', 'system'],
    default: 'unauthenticated'
  },
  actorRef: {
    type: String,
    default: null
  },
  ipAddress: {
    type: String,
    default: null
  },
  sanitizedVector: {
    type: String,
    required: true,
    maxlength: 500
  },
  actionTaken: {
    type: String,
    required: true,
    enum: [
      'QUARANTINED_AND_SANITIZED',
      'BLOCKED_AND_QUARANTINED',
      'HTTP_401_UNAUTHORIZED',
      'HTTP_403_FORBIDDEN',
      'REJECTED_WITH_403',
      'HTTP_429_RATE_LIMITED',
      'PII_REDACTED',
      'TASK_ACCESS_REVOKED',
      'BLOCKED_ACCESS'
    ]
  },
  incidentCreated: {
    type: Boolean,
    default: false,
    index: true
  },
  incidentId: {
    type: String,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: false,
  versionKey: false
});

AISecurityEventSchema.index({ severity: 1, createdAt: -1 });
AISecurityEventSchema.index({ eventType: 1, createdAt: -1 });

// TTL Index: 180 days retention (15,552,000 seconds)
AISecurityEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 });

module.exports = mongoose.model('AISecurityEvent', AISecurityEventSchema);
