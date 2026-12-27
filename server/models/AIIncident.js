/**
 * server/models/AIIncident.js
 * First-class incident tracking model for AI safety violations, critical factuality failures,
 * model degradation, and unauthorized system access attempts.
 */

'use strict';

const mongoose = require('mongoose');

const AIIncidentSchema = new mongoose.Schema({
  incidentId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  category: {
    type: String,
    required: true,
    enum: [
      'SAFETY_INTERCEPTION',
      'FACTUALITY_FAILURE',
      'PROMPT_INJECTION',
      'UNAUTHORIZED_ACCESS',
      'DATA_LEAKAGE_RISK',
      'SYSTEM_DEGRADATION',
      'RATE_LIMIT_STORM',
      'OTHER'
    ],
    index: true
  },
  severity: {
    type: String,
    required: true,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    index: true
  },
  sourceModule: {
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
    ],
    index: true
  },
  correlationId: {
    type: String,
    required: true,
    index: true
  },
  description: {
    type: String,
    required: true,
    maxlength: 2000
  },
  evidenceReferences: [{
    refType: {
      type: String,
      enum: ['REQUEST_EVENT', 'QUALITY_EVENT', 'SECURITY_EVENT', 'AUDIT_LOG'],
      required: true
    },
    refId: {
      type: String,
      required: true
    }
  }],
  status: {
    type: String,
    required: true,
    enum: ['OPEN', 'INVESTIGATING', 'MITIGATED', 'RESOLVED', 'CLOSED'],
    default: 'OPEN',
    index: true
  },
  assignedReviewer: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, default: null },
    assignedAt: { type: Date, default: null }
  },
  resolutionSummary: {
    type: String,
    default: null,
    maxlength: 2000
  },
  correctiveAction: {
    type: String,
    default: null,
    maxlength: 2000
  },
  history: [{
    status: { type: String, required: true },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
    comment: { type: String, required: true }
  }],
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  versionKey: false
});

AIIncidentSchema.index({ status: 1, severity: 1, createdAt: -1 });
AIIncidentSchema.index({ category: 1, status: 1 });

module.exports = mongoose.model('AIIncident', AIIncidentSchema);

