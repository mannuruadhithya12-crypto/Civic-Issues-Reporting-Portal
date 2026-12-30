/**
 * server/services/aiGovernance/aiTelemetryService.js
 * Asynchronous Buffered Telemetry Pipeline, Bounded Queue, and Batch Persistence for G9.
 * Ensures zero blocking latency on field worker and citizen response cycles.
 */

'use strict';

const AIRequestEvent = require('../../models/AIRequestEvent');
const { validateRequestEventPayload, sanitizeForGovernance } = require('./eventSchema');

const MAX_QUEUE_SIZE = 1000;
const BATCH_SIZE = 50;
const FLUSH_INTERVAL_MS = 1000;

class AITelemetryService {
  constructor() {
    this.queue = [];
    this.droppedEventsCount = 0;
    this.totalEnqueuedCount = 0;
    this.totalPersistedCount = 0;
    this.isFlushing = false;
    this.timer = null;
    this.usageServiceRef = null;

    this._startFlushTimer();
  }

  setUsageService(service) {
    this.usageServiceRef = service;
  }

  _startFlushTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.flush().catch(err => {
        console.warn('[AITelemetryService] Background flush notice:', err.message);
      });
    }, FLUSH_INTERVAL_MS);
    if (this.timer.unref) this.timer.unref();
  }

  /**
   * Enqueues a standardized AI request event into the bounded buffer.
   * If buffer is at capacity, applies backpressure by dropping non-critical request telemetry.
   */
  enqueue(eventPayload) {
    const validation = validateRequestEventPayload(eventPayload);
    if (!validation.valid) {
      console.warn('[AITelemetryService] Invalid telemetry event dropped:', validation.errors.join('; '));
      return false;
    }

    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.droppedEventsCount++;
      console.warn(`[AITelemetryService] Queue full (${MAX_QUEUE_SIZE}). Backpressure shedding non-critical event.`);
      return false;
    }

    // Sanitize metadata payload
    if (eventPayload.metadata) {
      eventPayload.metadata = sanitizeForGovernance(eventPayload.metadata);
    }

    this.queue.push(eventPayload);
    this.totalEnqueuedCount++;

    // Trigger immediate flush if batch threshold reached
    if (this.queue.length >= BATCH_SIZE) {
      setImmediate(() => this.flush().catch(() => {}));
    }

    return true;
  }

  enqueueRequest(payload) {
    if (!payload.eventId) {
      const crypto = require('crypto');
      payload.eventId = `evt_req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    }
    if (!payload.correlationId) {
      const crypto = require('crypto');
      payload.correlationId = `cor_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    }
    if (payload.latencyMs === undefined && payload.startedAt && payload.completedAt) {
      payload.latencyMs = Math.max(0, new Date(payload.completedAt).getTime() - new Date(payload.startedAt).getTime());
    }
    return this.enqueue(payload);
  }

  async flushQueue() {
    while (this.queue.length > 0) {
      await this.flush();
    }
  }

  getStats() {
    return {
      queueLength: this.queue.length,
      droppedEvents: this.droppedEventsCount,
      totalEnqueued: this.totalEnqueuedCount,
      totalPersisted: this.totalPersistedCount
    };
  }

  /**
   * Flushes queued events in batches to MongoDB and updates usage ledgers.
   */
  async flush() {
    if (this.isFlushing || this.queue.length === 0) return 0;

    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      return 0;
    }

    this.isFlushing = true;

    try {
      const batch = this.queue.splice(0, BATCH_SIZE);
      if (batch.length === 0) return 0;

      // Persist to MongoDB with bulkWrite for maximum throughput & idempotency
      try {
        const ops = batch.map(ev => ({
          updateOne: {
            filter: { eventId: ev.eventId },
            update: { $setOnInsert: ev },
            upsert: true
          }
        }));
        const res = await AIRequestEvent.bulkWrite(ops, { ordered: false });
        this.totalPersistedCount += (res.upsertedCount || 0) + (res.modifiedCount || 0);
      } catch (insertErr) {
        console.warn('[AITelemetryService] Batch insert partial notice:', insertErr.message);
      }

      // Update daily aggregated usage ledger in background
      if (this.usageServiceRef) {
        for (const ev of batch) {
          this.usageServiceRef.updateDailyLedger({
            date: ev.startedAt ? new Date(ev.startedAt).toISOString().split('T')[0] : undefined,
            moduleId: ev.moduleId,
            modelName: ev.modelName,
            outcome: ev.outcome,
            isFallback: ev.isFallback,
            isCacheHit: ev.cacheStatus === 'HIT',
            inputTokens: ev.inputTokens,
            outputTokens: ev.outputTokens,
            usageType: ev.usageType,
            costUsd: ev.estimatedCostUsd,
            latencyMs: ev.latencyMs
          }).catch(() => {});
        }
      }

      return batch.length;
    } finally {
      this.isFlushing = false;
    }
  }

  /**
   * Safe graceful shutdown: flushes all remaining items in queue.
   */
  async shutdown() {
    if (this.timer) clearInterval(this.timer);
    while (this.queue.length > 0) {
      await this.flush();
    }
  }

  /**
   * Returns operational diagnostics for telemetry health.
   */
  getQueueDiagnostics() {
    return {
      queueLength: this.queue.length,
      maxQueueSize: MAX_QUEUE_SIZE,
      batchSize: BATCH_SIZE,
      totalEnqueued: this.totalEnqueuedCount,
      totalPersisted: this.totalPersistedCount,
      droppedEventsCount: this.droppedEventsCount,
      isFlushing: this.isFlushing
    };
  }
}

const telemetryService = new AITelemetryService();

module.exports = {
  telemetryService,
  AITelemetryService
};
