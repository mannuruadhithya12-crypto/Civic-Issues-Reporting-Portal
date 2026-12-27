/**
 * server/models/AIQualityEvent.js
 * Tracks verified output quality signals, factual validation checks, schema parsing outcomes,
 * and safety rule compliance across G1-G8.
 * Features automated 90-day TTL data retention.
 */

'use strict';

const mongoose = require('mongoose');

const AIQualityEventSchema = new mongoose.Schema({
  qualityEventId: {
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
  evaluationType: {
    type: String,
    required: true,
    enum: [
      'SCHEMA_VALIDATION',
      'FACTUALITY_CHECK',
      'TAXONOMY_NORMALIZATION',
      'DUPLICATE_SCORING',
      'SAFETY_INTERCEPTION',
      'OUTPUT_NORMALIZATION',
      'HUMAN_FEEDBACK'
    ],
    index: true
  },
  outcome: {
    type: String,
    required: true,
    enum: [
      'PASSED',
      'REJECTED_UNSAFE',
      'NORMALIZED',
      'REPAIRED_CONCISE',
      'SUPERVISOR_STOP_WORK',
      'FEEDBACK_ACCEPTED',
      'FEEDBACK_REJECTED'
    ],
    index: true
  },
  ruleViolated: {
    type: String,
    default: null,
    maxlength: 200
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },
  modelUsed: {
    type: String,
    default: null
  },
  promptVersion: {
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

AIQualityEventSchema.index({ moduleId: 1, createdAt: -1 });
AIQualityEventSchema.index({ evaluationType: 1, outcome: 1 });

// TTL Index: 90 days retention (7,776,000 seconds)
AIQualityEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.model('AIQualityEvent', AIQualityEventSchema);
