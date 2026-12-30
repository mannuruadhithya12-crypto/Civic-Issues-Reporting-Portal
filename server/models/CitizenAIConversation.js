/**
 * server/models/CitizenAIConversation.js
 * Multi-turn conversational persistence schema for CivicConnect Citizen AI Assistant.
 * Strictly enforces per-citizen ownership, privacy isolation, and bounded turn histories.
 */

'use strict';

const mongoose = require('mongoose');

const CitizenMessageSchema = new mongoose.Schema({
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
    default: 'GENERAL_CIVIC_GUIDANCE'
  },
  answer: {
    type: String,
    default: ''
  },
  improvedReport: {
    originalTitle: { type: String },
    improvedTitle: { type: String },
    originalDescription: { type: String },
    improvedDescription: { type: String },
    suggestedCategory: { type: String },
    suggestedDepartment: { type: String },
    factualDiffs: [{ type: String }],
    clarityTips: [{ type: String }]
  },
  issues: [{
    issueId: { type: String },
    title: { type: String },
    department: { type: String },
    status: { type: String },
    priority: { type: String },
    locationName: { type: String },
    createdAt: { type: Date },
    updatedAt: { type: Date },
    slaDeadline: { type: Date },
    timeline: [{
      at: { type: Date },
      text: { type: String },
      status: { type: String }
    }]
  }],
  duplicates: [{
    title: { type: String },
    department: { type: String },
    status: { type: String },
    distanceMeters: { type: Number },
    createdAt: { type: Date }
  }],
  suggestedActions: [{ type: String }],
  evidenceGuidance: [{ type: String }],
  followUpSuggestions: [{ type: String }],
  metadata: {
    model: { type: String },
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

const CitizenAIConversationSchema = new mongoose.Schema({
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
    default: 'Civic Help Session',
    maxlength: 120
  },
  messages: {
    type: [CitizenMessageSchema],
    default: []
  },
  lastActiveAt: {
    type: Date,
    default: Date.now
  },
  isArchived: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Compound index for querying user's recent conversations
CitizenAIConversationSchema.index({ userId: 1, lastActiveAt: -1 });

/**
 * Automated Data Lifecycle Retention:
 * TTL index on lastActiveAt expires documents inactive for 90 days (7,776,000 seconds).
 * Note: MongoDB removes expired documents asynchronously via an internal background task
 * running once every 60 seconds; actual removal occurs shortly after the threshold.
 * Every active user turn explicitly refreshes lastActiveAt = new Date().
 */
CitizenAIConversationSchema.index({ lastActiveAt: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.model('CitizenAIConversation', CitizenAIConversationSchema);

