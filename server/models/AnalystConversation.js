/**
 * server/models/AnalystConversation.js
 * Multi-turn conversational persistence schema for CivicConnect Admin AI Analyst.
 * Strictly enforces per-administrator ownership and bounded turn histories.
 */

'use strict';

const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['user', 'assistant'],
    required: true
  },
  content: {
    type: String,
    required: true,
    maxlength: 4000
  },
  intent: {
    type: String,
    default: 'GENERAL_OVERVIEW'
  },
  answer: {
    summary: { type: String, default: '' },
    keyFindings: [{ type: String }],
    supportingMetrics: [{
      label: { type: String },
      value: { type: mongoose.Schema.Types.Mixed },
      context: { type: String }
    }],
    insights: [{ type: String }],
    recommendations: [{ type: String }],
    limitations: [{ type: String }]
  },
  sources: [{
    source: { type: String },
    description: { type: String },
    generatedAt: { type: String },
    fingerprint: { type: String }
  }],
  followUpSuggestions: [{ type: String }],
  metadata: {
    model: { type: String },
    promptVersion: { type: String },
    latencyMs: { type: Number },
    inputTokens: { type: Number },
    outputTokens: { type: Number },
    cached: { type: Boolean, default: false }
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const AnalystConversationSchema = new mongoose.Schema({
  conversationId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  title: {
    type: String,
    default: 'Civic Intelligence Consultation',
    maxlength: 120
  },
  filters: {
    period: { type: String, default: '30d' },
    department: { type: String, default: 'all' }
  },
  messages: {
    type: [MessageSchema],
    default: []
  },
  lastActiveAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Auto-cleanup conversations inactive for 90 days
AnalystConversationSchema.index({ lastActiveAt: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.model('AnalystConversation', AnalystConversationSchema);
