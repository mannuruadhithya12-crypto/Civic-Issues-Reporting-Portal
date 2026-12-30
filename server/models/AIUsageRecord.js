/**
 * server/models/AIUsageRecord.js
 * Daily aggregated ledger for AI request volumes, actual and estimated token accounting,
 * and cost tracking partitioned by module and model.
 * Enables O(1) time-range aggregations without table scans on individual request events.
 */

'use strict';

const mongoose = require('mongoose');

const AIUsageRecordSchema = new mongoose.Schema({
  date: {
    type: String, // Format: YYYY-MM-DD
    required: true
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
      'G8_WORKER_ASSISTANT',
      'G9_GOVERNANCE'
    ]
  },
  modelName: {
    type: String,
    required: true
  },
  totalRequests: {
    type: Number,
    default: 0,
    min: 0
  },
  successfulRequests: {
    type: Number,
    default: 0,
    min: 0
  },
  failedRequests: {
    type: Number,
    default: 0,
    min: 0
  },
  fallbackRequests: {
    type: Number,
    default: 0,
    min: 0
  },
  cachedRequests: {
    type: Number,
    default: 0,
    min: 0
  },
  actualInputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  actualOutputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  estimatedInputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  estimatedOutputTokens: {
    type: Number,
    default: 0,
    min: 0
  },
  estimatedCostUsd: {
    type: Number,
    default: 0,
    min: 0
  },
  totalLatencyMs: {
    type: Number,
    default: 0,
    min: 0
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: false,
  versionKey: false
});

// Composite unique index ensures each date/module/model is tracked exactly once
AIUsageRecordSchema.index({ date: 1, moduleId: 1, modelName: 1 }, { unique: true });
AIUsageRecordSchema.index({ date: -1 });

module.exports = mongoose.model('AIUsageRecord', AIUsageRecordSchema);
