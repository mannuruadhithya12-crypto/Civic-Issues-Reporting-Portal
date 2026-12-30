/**
 * server/models/WorkerAIConversation.js
 * Multi-turn conversational persistence schema for CivicConnect Worker AI Assistant.
 * Strictly enforces per-worker ownership, privacy isolation, and bounded turn histories.
 */

'use strict';

const mongoose = require('mongoose');

const WorkerMessageSchema = new mongoose.Schema({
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
    default: 'WORKER_OVERVIEW'
  },
  answer: {
    summary: { type: String, default: '' },
    keyFindings: [{ type: String }],
    recommendations: [{ type: String }],
    safetyWarnings: [{ type: String }],
    clarificationRequired: { type: Boolean, default: false },
    clarificationQuestion: { type: String, default: null },
    limitations: [{ type: String }]
  },
  tasks: [{
    issueId: { type: String },
    title: { type: String },
    department: { type: String },
    status: { type: String },
    priority: { type: String },
    locationName: { type: String },
    assignedAt: { type: Date },
    slaDeadline: { type: Date }
  }],
  completionDraft: {
    originalNotes: { type: String },
    suggestedSummary: { type: String },
    workPerformed: [{ type: String }],
    materialsUsed: [{ type: String }],
    observedOutcome: { type: String },
    remainingIssues: { type: String },
    evidenceChecklist: [{ type: String }],
    suggestedNextAction: { type: String }
  },
  escalationDraft: {
    taskId: { type: String },
    taskTitle: { type: String },
    category: { type: String },
    urgency: { type: String },
    reason: { type: String },
    suggestedMessage: { type: String },
    supervisorActionRequired: { type: String }
  },
  navigation: {
    taskId: { type: String },
    locationName: { type: String },
    lat: { type: Number },
    lng: { type: Number },
    googleMapsUrl: { type: String },
    coordinatesValid: { type: Boolean }
  },
  guidance: {
    department: { type: String },
    category: { type: String },
    standardProcedure: [{ type: String }],
    requiredTools: [{ type: String }],
    ppe: [{ type: String }],
    hazards: [{ type: String }],
    disclaimer: { type: String }
  },
  suggestedActions: [{ type: String }],
  sources: [{
    source: { type: String },
    description: { type: String },
    generatedAt: { type: String }
  }],
  metadata: {
    model: { type: String },
    latencyMs: { type: Number },
    inputTokens: { type: Number },
    outputTokens: { type: Number },
    cached: { type: Boolean, default: false },
    recovered: { type: Boolean, default: false }
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const WorkerAIConversationSchema = new mongoose.Schema({
  conversationId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  workerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  title: {
    type: String,
    default: 'Field Operations Session',
    maxlength: 120
  },
  activeTaskId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Issue',
    default: null
  },
  messages: {
    type: [WorkerMessageSchema],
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

// Compound index for querying a worker's conversations in reverse chronological order
WorkerAIConversationSchema.index({ workerId: 1, lastActiveAt: -1 });

/**
 * Automated Data Lifecycle Retention:
 * TTL index on lastActiveAt expires documents inactive for 90 days (7,776,000 seconds).
 * Note: MongoDB removes expired documents asynchronously via an internal background task
 * running once every 60 seconds; actual removal occurs shortly after the threshold.
 * Every active worker turn explicitly refreshes lastActiveAt = new Date().
 */
WorkerAIConversationSchema.index({ lastActiveAt: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.model('WorkerAIConversation', WorkerAIConversationSchema);

