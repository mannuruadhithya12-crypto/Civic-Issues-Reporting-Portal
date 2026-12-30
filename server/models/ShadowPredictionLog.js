/**
 * server/models/ShadowPredictionLog.js
 * M8 Read-Only Shadow Prediction Audit Collection.
 * Strictly isolated from operational Issues, Worker Assignments, and RL Transitions.
 */

'use strict';

const mongoose = require('mongoose');

const shadowPredictionLogSchema = new mongoose.Schema({
  requestId: { type: String, index: true, default: null },
  modelId: { type: String, required: true, index: true },
  modelVersion: { type: String, required: true },
  city: { type: String, required: true, index: true },
  ward: { type: String, default: null },
  category: { type: String, default: null },
  coordinates: {
    lat: { type: Number, default: null },
    lon: { type: Number, default: null }
  },
  calibratedProbability: { type: Number, default: null },
  rawProbability: { type: Number, default: null },
  riskLevel: { type: String, default: 'UNKNOWN' },
  predictedSurgeOrBreach: { type: Boolean, default: null },
  predictionHorizonDays: { type: Number, default: 7 },
  dataProvenance: { type: String, default: 'PUBLIC_HISTORICAL' },
  evaluationEligibility: {
    type: String,
    enum: ['ELIGIBLE', 'RESEARCH_ONLY_NO_LOCAL_OUTCOME', 'INELIGIBLE_ABSTAINED'],
    default: 'RESEARCH_ONLY_NO_LOCAL_OUTCOME'
  },
  abstain: { type: Boolean, default: true },
  abstainReason: { type: String, default: null },
  operationalMode: {
    type: String,
    enum: ['SHADOW_MODE', 'RESEARCH_REFERENCE_ONLY'],
    default: 'SHADOW_MODE',
    immutable: true
  },
  outcomeComparisonStatus: {
    type: String,
    enum: ['PENDING_OUTCOME', 'INSUFFICIENT_DATA', 'OBSERVED_MATCH', 'OBSERVED_MISMATCH', 'EXCLUDED_SEEDED_DEMO'],
    default: 'PENDING_OUTCOME'
  },
  actualObservedCount: { type: Number, default: null },
  evaluatedAt: { type: Date, default: null },
  errorMetrics: {
    absoluteError: { type: Number, default: null },
    brierScore: { type: Number, default: null }
  },
  inferenceLatencyMs: { type: Number, default: null },
  triggeredByRole: { type: String, default: 'admin' },
  createdAt: { type: Date, default: Date.now, index: true }
}, {
  versionKey: false
});

module.exports = mongoose.model('ShadowPredictionLog', shadowPredictionLogSchema);
