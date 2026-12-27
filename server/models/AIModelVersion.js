/**
 * server/models/AIModelVersion.js
 * Versioned registry for AI models, pricing schedules, and operational parameters.
 * Strictly forbids storing API keys or provider secrets.
 */

'use strict';

const mongoose = require('mongoose');

const AIModelVersionSchema = new mongoose.Schema({
  modelId: {
    type: String,
    required: true,
    index: true
  },
  provider: {
    type: String,
    required: true,
    default: 'google_gemini'
  },
  configurationVersion: {
    type: String,
    required: true
  },
  active: {
    type: Boolean,
    default: true,
    index: true
  },
  effectiveDate: {
    type: Date,
    required: true
  },
  pricing: {
    inputTokenRatePerMillion: { type: Number, required: true, min: 0 },
    outputTokenRatePerMillion: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'USD' },
    pricingSource: { type: String, required: true },
    version: { type: String, required: true }
  },
  parameters: {
    maxOutputTokens: { type: Number, default: 2048 },
    temperature: { type: Number, default: 0.2 },
    timeoutMs: { type: Number, default: 20000 },
    maxRetries: { type: Number, default: 3 }
  },
  deploymentReference: {
    type: String,
    default: 'production-v1'
  },
  changeHistory: [{
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: String, required: true },
    reason: { type: String, required: true },
    previousConfig: { type: mongoose.Schema.Types.Mixed }
  }],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  versionKey: false
});

// Composite unique index ensures configuration history is uniquely versioned
AIModelVersionSchema.index({ modelId: 1, configurationVersion: 1 }, { unique: true });
AIModelVersionSchema.index({ active: 1, effectiveDate: -1 });

module.exports = mongoose.model('AIModelVersion', AIModelVersionSchema);

