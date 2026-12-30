/**
 * server/models/AIAuditLog.js
 * Append-only audit record tracking administrative actions, automated safety escalations,
 * and high-impact operational governance events.
 * Features automated 365-day TTL retention.
 */

'use strict';

const mongoose = require('mongoose');

const AIAuditLogSchema = new mongoose.Schema({
  auditId: {
    type: String,
    required: true,
    unique: true,
    index: true,
    default: () => `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  },
  correlationId: {
    type: String,
    required: true,
    index: true,
    default: () => `cor_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  },
  actorType: {
    type: String,
    enum: ['CITIZEN', 'WORKER', 'ADMIN', 'SYSTEM', 'citizen', 'worker', 'admin', 'system'],
    default: 'ADMIN',
    index: true
  },
  actorRef: {
    type: String,
    required: true,
    index: true
  },
  action: {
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
      'G8_WORKER_ASSISTANT',
      'G9_GOVERNANCE'
    ],
    default: 'G9_GOVERNANCE',
    index: true
  },
  resourceType: {
    type: String,
    default: 'SYSTEM'
  },
  resourceId: {
    type: String,
    default: null
  },
  outcome: {
    type: String,
    enum: ['SUCCESS', 'FAILURE', 'BLOCKED'],
    default: 'SUCCESS'
  },
  modelIdentifier: {
    type: String,
    default: null
  },
  promptVersion: {
    type: String,
    default: null
  },
  ipAddress: {
    type: String,
    default: null
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },
  createdAt: {
    type: Date,
    default: Date.now,
    immutable: true
  }
}, {
  timestamps: false,
  versionKey: false
});

AIAuditLogSchema.index({ createdAt: -1 });
AIAuditLogSchema.index({ actorRef: 1, createdAt: -1 });
AIAuditLogSchema.index({ moduleId: 1, action: 1 });

// TTL Index: 365 days legal/municipal audit retention (31,536,000 seconds)
AIAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 86400 });

// Application-level append-only guard
AIAuditLogSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany'], function () {
  throw new Error('AIAuditLog is an append-only collection. Updates are strictly forbidden.');
});
AIAuditLogSchema.pre(['deleteOne', 'findOneAndDelete', 'deleteMany'], function () {
  throw new Error('AIAuditLog is an append-only collection. Manual deletions are strictly forbidden.');
});

module.exports = mongoose.model('AIAuditLog', AIAuditLogSchema);
