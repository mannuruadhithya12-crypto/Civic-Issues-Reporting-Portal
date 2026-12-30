/**
 * server/services/inferenceTraceService.js
 * M10.11 Correlation-Based Lifecycle Observability & Admin Diagnostics.
 * Tracks every stage with shared requestId, latency per stage, status codes,
 * and strictly strips API keys, tokens, PII, and raw complaint text.
 */

'use strict';

const crypto = require('crypto');

const MAX_TRACE_ENTRIES = 200;
const traceBuffer = [];

function createRequestId() {
  return `m10-${crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(8).toString('hex')}`;
}

class InferenceLifecycleTrace {
  constructor({ requestId = null, task = 'unknown', actorRole = 'admin' } = {}) {
    this.requestId = requestId || createRequestId();
    this.startedAtMs = Date.now();
    this.startedAt = new Date(this.startedAtMs).toISOString();
    this.actorRole = actorRole;
    this.task = task;
    this.selectedModelId = null;
    this.selectedModelVersion = null;
    this.dataSource = null;
    this.featureSchemaVersion = null;
    this.observationCutoff = null;
    this.registryDecision = null;
    this.inferenceStatus = null;
    this.outputValidationStatus = null;
    this.geminiExplanationStatus = 'SKIPPED';
    this.finalStatus = 'PENDING';
    this.stages = [];
  }

  recordStage(stageName, status, durationMs = 0, meta = {}) {
    // Strip any forbidden keys before storing trace telemetry
    const safeMeta = {};
    for (const [k, v] of Object.entries(meta || {})) {
      if (/token|secret|password|email|phone|key|text|description/i.test(k)) continue;
      safeMeta[k] = v;
    }
    this.stages.push({
      stage: stageName,
      status,
      durationMs: Number(Number(durationMs).toFixed(2)),
      meta: safeMeta
    });
  }

  finalize(finalStatus) {
    this.finalStatus = finalStatus;
    const entry = {
      requestId: this.requestId,
      startedAt: this.startedAt,
      totalLatencyMs: Date.now() - this.startedAtMs,
      actorRole: this.actorRole,
      task: this.task,
      selectedModelId: this.selectedModelId,
      selectedModelVersion: this.selectedModelVersion,
      dataSource: this.dataSource,
      featureSchemaVersion: this.featureSchemaVersion,
      observationCutoff: this.observationCutoff,
      registryDecision: this.registryDecision,
      inferenceStatus: this.inferenceStatus,
      outputValidationStatus: this.outputValidationStatus,
      geminiExplanationStatus: this.geminiExplanationStatus,
      finalStatus: this.finalStatus,
      stages: this.stages
    };

    traceBuffer.unshift(entry);
    if (traceBuffer.length > MAX_TRACE_ENTRIES) traceBuffer.pop();
    return entry;
  }
}

function getRecentTraces(limit = 50) {
  return traceBuffer.slice(0, Math.min(Number(limit) || 50, MAX_TRACE_ENTRIES));
}

function clearTraces() {
  traceBuffer.length = 0;
}

module.exports = {
  InferenceLifecycleTrace,
  createRequestId,
  getRecentTraces,
  clearTraces
};
