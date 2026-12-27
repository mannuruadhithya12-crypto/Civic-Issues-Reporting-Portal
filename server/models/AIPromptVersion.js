/**
 * server/models/AIPromptVersion.js
 * Immutable version tracking for all system instructions and prompt templates across G1-G8.
 * Preserves historical prompt integrity with cryptographic content hashing (SHA-256).
 */

'use strict';

const mongoose = require('mongoose');

const AIPromptVersionSchema = new mongoose.Schema({
  promptId: {
    type: String,
    required: true,
    index: true
  },
  module: {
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
  version: {
    type: String,
    required: true
  },
  contentHash: {
    type: String,
    required: true,
    index: true
  },
  templateText: {
    type: String,
    required: true
  },
  systemInstruction: {
    type: String,
    default: ''
  },
  changeSummary: {
    type: String,
    default: 'Initial registered version'
  },
  author: {
    type: String,
    default: 'CivicConnect AI Engineering'
  },
  active: {
    type: Boolean,
    default: true,
    index: true
  },
  activatedAt: {
    type: Date,
    default: Date.now
  },
  retiredAt: {
    type: Date,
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

// Composite unique index ensures prompt versions are never silently overwritten
AIPromptVersionSchema.index({ promptId: 1, version: 1 }, { unique: true });
AIPromptVersionSchema.index({ module: 1, active: 1 });

module.exports = mongoose.model('AIPromptVersion', AIPromptVersionSchema);

