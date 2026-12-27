/**
 * server/services/pythonInferenceClient.js
 * M6 Localhost-Only HTTP Client for Python Joblib ML Inference Service.
 * Includes timeout handling, bounded concurrency queue, circuit breaker,
 * internal shared-secret header, and graceful UNAVAILABLE fallback.
 */

'use strict';

const http = require('http');
const https = require('https');

const DEFAULT_HOST = process.env.ML_INFERENCE_HOST || '127.0.0.1';
const DEFAULT_PORT = Number(process.env.ML_INFERENCE_PORT || 5055);
const DEV_FALLBACK_TOKEN = 'civicconnect-local-ml-internal-dev-token';
const ENV_ML_TOKEN = (process.env.INTERNAL_ML_SECRET || process.env.ML_INTERNAL_TOKEN || '').trim();
const INTERNAL_SECRET = ENV_ML_TOKEN || (process.env.NODE_ENV === 'production' ? '' : DEV_FALLBACK_TOKEN);

function resolveInferenceTarget(opts = {}) {
  if (opts.baseUrl || process.env.ML_INFERENCE_URL) {
    const parsed = new URL(opts.baseUrl || process.env.ML_INFERENCE_URL);
    return {
      protocol: parsed.protocol,
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : (parsed.protocol === 'https:' ? 443 : 80)
    };
  }
  return {
    protocol: 'http:',
    host: opts.host || DEFAULT_HOST,
    port: opts.port || DEFAULT_PORT
  };
}

class PythonInferenceClient {
  constructor(opts = {}) {
    const target = resolveInferenceTarget(opts);
    this.protocol = target.protocol;
    this.host = target.host;
    this.port = target.port;
    this.secret = opts.secret !== undefined ? opts.secret : INTERNAL_SECRET;
    this.timeoutMs = opts.timeoutMs || 5000;
    this.maxConcurrent = opts.maxConcurrent || 8;
    this.maxQueue = opts.maxQueue || 32;
    this.failureThreshold = opts.failureThreshold || 3;
    this.cooldownMs = opts.cooldownMs || 15000;

    this.activeCount = 0;
    this.queue = [];
    this.consecutiveFailures = 0;
    this.circuitState = 'CLOSED';
    this.openedAt = null;
    this.stats = {
      requests: 0,
      successes: 0,
      failures: 0,
      circuitRejections: 0,
      avgLatencyMs: 0
    };
  }

  _checkCircuit() {
    if (this.circuitState === 'OPEN') {
      if (Date.now() - this.openedAt >= this.cooldownMs) {
        this.circuitState = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true;
  }

  _recordSuccess(latencyMs) {
    this.consecutiveFailures = 0;
    this.circuitState = 'CLOSED';
    this.stats.successes += 1;
    const n = this.stats.successes;
    this.stats.avgLatencyMs = Number((((this.stats.avgLatencyMs * (n - 1)) + latencyMs) / n).toFixed(2));
  }

  _recordFailure() {
    this.consecutiveFailures += 1;
    this.stats.failures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.circuitState = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  resetCircuit() {
    this.consecutiveFailures = 0;
    this.circuitState = 'CLOSED';
    this.openedAt = null;
  }

  _request(method, path, bodyObj = null, timeoutOverrideMs = null) {
    const t0 = Date.now();
    const transport = this.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
      const payload = bodyObj ? JSON.stringify(bodyObj) : null;
      const req = transport.request({
        hostname: this.host,
        port: this.port,
        path,
        method,
        timeout: timeoutOverrideMs || this.timeoutMs,
        headers: {
          'x-internal-ml-token': this.secret,
          ...(payload ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
          } : {})
        }
      }, (res) => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try { parsed = JSON.parse(raw); } catch (_) {}
          resolve({ statusCode: res.statusCode, body: parsed, raw, latencyMs: Date.now() - t0 });
        });
      });

      req.on('timeout', () => {
        req.destroy(new Error(`ML_INFERENCE_TIMEOUT after ${timeoutOverrideMs || this.timeoutMs}ms`));
      });
      req.on('error', (err) => reject(err));
      if (payload) req.write(payload);
      req.end();
    });
  }

  async _withConcurrency(fn) {
    if (this.activeCount < this.maxConcurrent) {
      this.activeCount += 1;
      try {
        return await fn();
      } finally {
        this.activeCount -= 1;
        if (this.queue.length > 0) {
          const next = this.queue.shift();
          next();
        }
      }
    }
    if (this.queue.length >= this.maxQueue) {
      const err = new Error('CONCURRENCY_QUEUE_FULL');
      err.code = 'CONCURRENCY_QUEUE_FULL';
      throw err;
    }
    await new Promise(resolve => this.queue.push(resolve));
    this.activeCount += 1;
    try {
      return await fn();
    } finally {
      this.activeCount -= 1;
      if (this.queue.length > 0) {
        const next = this.queue.shift();
        next();
      }
    }
  }

  async health() {
    try {
      const res = await this._request('GET', '/health', null, 2000);
      if (res.statusCode === 200 && res.body) {
        return { available: true, ...res.body, circuitState: this.circuitState, clientStats: this.stats };
      }
      return { available: false, status: 'UNAVAILABLE', statusCode: res.statusCode, circuitState: this.circuitState };
    } catch (err) {
      return { available: false, status: 'UNAVAILABLE', reason: err.message, circuitState: this.circuitState };
    }
  }

  async predict(modelId, features, opts = {}) {
    this.stats.requests += 1;
    if (!this._checkCircuit()) {
      this.stats.circuitRejections += 1;
      return {
        available: false,
        status: 'UNAVAILABLE',
        reason: 'CIRCUIT_OPEN',
        circuitState: this.circuitState
      };
    }

    try {
      const res = await this._withConcurrency(() =>
        this._request('POST', '/predict', { modelId, features }, opts.timeoutMs || this.timeoutMs)
      );

      if (res.statusCode >= 500) {
        this._recordFailure();
        return {
          available: false,
          status: 'UNAVAILABLE',
          statusCode: res.statusCode,
          reason: res.body?.error || 'ML_SERVICE_5XX',
          circuitState: this.circuitState
        };
      }

      if (res.statusCode === 400 || res.statusCode === 401 || res.statusCode === 413) {
        return {
          available: false,
          status: 'INVALID_REQUEST',
          statusCode: res.statusCode,
          reason: res.body?.details || res.body?.error || 'Schema rejection',
          circuitState: this.circuitState
        };
      }

      if (res.statusCode === 200 && res.body?.success) {
        this._recordSuccess(res.latencyMs);
        return {
          available: true,
          status: 'OK',
          prediction: res.body.prediction,
          roundTripLatencyMs: res.latencyMs,
          circuitState: this.circuitState
        };
      }

      this._recordFailure();
      return { available: false, status: 'UNAVAILABLE', reason: res.body?.error || 'Unexpected ML response' };
    } catch (err) {
      if (err.code === 'CONCURRENCY_QUEUE_FULL') {
        return { available: false, status: 'BUSY', reason: 'Concurrency queue limit exceeded', circuitState: this.circuitState };
      }
      this._recordFailure();
      return {
        available: false,
        status: 'UNAVAILABLE',
        reason: err.message,
        circuitState: this.circuitState
      };
    }
  }
}

const defaultClient = new PythonInferenceClient();

module.exports = {
  PythonInferenceClient,
  defaultClient
};
