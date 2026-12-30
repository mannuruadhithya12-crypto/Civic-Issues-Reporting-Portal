/**
 * server/models/AIRequestEvent.js
 * Model for recording fine-grained, privacy-sanitized AI invocation telemetry across G1-G8.
 * Features automated 30-day TTL data retention and comprehensive index coverage.
 */

'use strict';

const mongoose = require('mongoose');

const AIRequestEventSchema = new mongoose.Schema({
  eventId: {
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
  requestId: {
    type: String,
    default: null,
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
  serviceName: {
    type: String,
    required: true,
    maxlength: 100
  },
  eventType: {
    type: String,
    enum: ['AI_REQUEST', 'AI_FALLBACK', 'AI_CACHE_HIT'],
    default: 'AI_REQUEST',
    index: true
  },
  modelProvider: {
    type: String,
    default: 'google_gemini'
  },
  modelName: {
    type: String,
    required: true,
    maxlength: 100,
    index: true
  },
  modelVersion: {
    type: String,
    default: '1.0'
  },
  promptId: {
    type: String,
    default: null,
    index: true
  },
  promptVersion: {
    type: String,
    default: 'v1.0'
  },
  startedAt: {
    type: Date,
    required: true
  },
  completedAt: {
    type: Date,
    required: true
  },
  latencyMs: {
    type: Number,
    required: true,
    min: 0,
    index: true
  },
  inputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  outputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  totalTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  usageType: {
    type: String,
    enum: ['ACTUAL', 'ESTIMATED', 'ZERO_CACHE'],
    default: 'ACTUAL'
  },
  estimatedCostUsd: {
    type: Number,
    default: 0,
    min: 0
  },
  outcome: {
    type: String,
    enum: [
      'SUCCESS',
      'FAILURE',
      'DEGRADED_FALLBACK',
      'CACHE_HIT',
      'TIMEOUT',
      'RATE_LIMITED',
      'BLOCKED_SAFETY',
      'BLOCKED_SECURITY'
    ],
    required: true,
    index: true
  },
  isFallback: {
    type: Boolean,
    default: false,
    index: true
  },
  isLiveGeneration: {
    type: Boolean,
    default: true
  },
  errorCategory: {
    type: String,
    enum: [
      'NONE',
      'TIMEOUT',
      'RATE_LIMIT_EXCEEDED',
      'MAX_TOKENS_EXCEEDED',
      'INVALID_JSON',
      'SCHEMA_VALIDATION_FAILED',
      'FACTUALITY_FAILED',
      'AUTHENTICATION_ERROR',
      'NETWORK_ERROR',
      'INTERNAL_ERROR'
    ],
    default: 'NONE',
    index: true
  },
  validationStatus: {
    type: String,
    enum: ['PASSED', 'FAILED', 'BYPASSED_FALLBACK', 'NOT_APPLICABLE'],
    default: 'PASSED'
  },
  cacheStatus: {
    type: String,
    enum: ['MISS', 'HIT', 'BYPASS'],
    default: 'MISS',
    index: true
  },
  actorRole: {
    type: String,
    enum: ['citizen', 'worker', 'admin', 'system'],
    default: 'system'
  },
  actorRef: {
    type: String,
    default: null
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: false,
  versionKey: false
});

// Compound indexes for analytics and administrative queries
AIRequestEventSchema.index({ moduleId: 1, createdAt: -1 });
AIRequestEventSchema.index({ outcome: 1, createdAt: -1 });
AIRequestEventSchema.index({ modelName: 1, createdAt: -1 });
AIRequestEventSchema.index({ errorCategory: 1, createdAt: -1 });

// TTL index: 30 days automated retention (2,592,000 seconds)
AIRequestEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 86400 });

module.exports = mongoose.model('AIRequestEvent', AIRequestEventSchema);
