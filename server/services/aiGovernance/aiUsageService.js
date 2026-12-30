/**
 * server/services/aiGovernance/aiUsageService.js
 * Token Accounting, Cost Computation, and Ledger Aggregation for G9.
 * Strictly separates actual provider-reported tokens from calculated estimates.
 */

'use strict';

const AIUsageRecord = require('../../models/AIUsageRecord');
const { modelRegistry } = require('./aiModelRegistry');
const { getUtcDateString, USAGE_TYPES } = require('./eventSchema');

class AIUsageService {
  /**
   * Resolves token usage and classifies whether tokens are ACTUAL or ESTIMATED.
   */
  resolveUsage({ rawUsage, promptText = '', outputText = '', isCacheHit = false }) {
    if (isCacheHit) {
      return {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        usageType: USAGE_TYPES.ZERO_CACHE,
        estimatedCostUsd: 0.0
      };
    }

    const hasActualTokens = Boolean(
      rawUsage &&
      typeof rawUsage.promptTokens === 'number' &&
      typeof rawUsage.candidateTokens === 'number'
    );

    if (hasActualTokens) {
      const inputTokens = Math.max(0, rawUsage.promptTokens);
      const outputTokens = Math.max(0, rawUsage.candidateTokens);
      const totalTokens = rawUsage.totalTokens !== null && rawUsage.totalTokens !== undefined
        ? rawUsage.totalTokens
        : inputTokens + outputTokens;

      return {
        inputTokens,
        outputTokens,
        totalTokens,
        usageType: USAGE_TYPES.ACTUAL
      };
    }

    // Heuristic estimation: ~4 English characters per token
    const estimatedInput = Math.max(1, Math.ceil((promptText?.length || 0) / 4));
    const estimatedOutput = Math.max(0, Math.ceil((outputText?.length || 0) / 4));

    return {
      inputTokens: estimatedInput,
      outputTokens: estimatedOutput,
      totalTokens: estimatedInput + estimatedOutput,
      usageType: USAGE_TYPES.ESTIMATED
    };
  }

  /**
   * Calculates estimated cost using the active model pricing schedule.
   */
  calculateCost(modelName, inputTokens, outputTokens) {
    return modelRegistry.calculateCost(modelName, inputTokens, outputTokens);
  }

  /**
   * Updates the aggregated daily usage ledger atomically via MongoDB upsert.
   */
  async updateDailyLedger({
    date = getUtcDateString(),
    moduleId,
    modelName,
    outcome,
    isFallback,
    isCacheHit,
    inputTokens = 0,
    outputTokens = 0,
    usageType = USAGE_TYPES.ACTUAL,
    costUsd = 0,
    latencyMs = 0
  }) {
    if (!moduleId || !modelName) return;

    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) return;

    try {
      const isSuccess = outcome === 'SUCCESS' || outcome === 'CACHE_HIT';
      const incFields = {
        totalRequests: 1,
        totalLatencyMs: Math.max(0, latencyMs),
        estimatedCostUsd: costUsd
      };

      if (isSuccess && !isFallback) incFields.successfulRequests = 1;
      if (!isSuccess && !isFallback && !isCacheHit) incFields.failedRequests = 1;
      if (isFallback) incFields.fallbackRequests = 1;
      if (isCacheHit) incFields.cachedRequests = 1;

      if (usageType === USAGE_TYPES.ACTUAL) {
        incFields.actualInputTokens = inputTokens;
        incFields.actualOutputTokens = outputTokens;
      } else if (usageType === USAGE_TYPES.ESTIMATED) {
        incFields.estimatedInputTokens = inputTokens;
        incFields.estimatedOutputTokens = outputTokens;
      }

      await AIUsageRecord.findOneAndUpdate(
        { date, moduleId, modelName },
        {
          $inc: incFields,
          $set: { updatedAt: new Date() }
        },
        { upsert: true, new: true }
      );
    } catch (err) {
      console.warn('[AIUsageService] Ledger update notice:', err.message);
    }
  }

  /**
   * Queries aggregated usage summary with optional date filtering.
   */
  async getUsageSummary({ startDate, endDate, moduleId } = {}) {
    const match = {};
    if (startDate || endDate) {
      match.date = {};
      if (startDate) match.date.$gte = startDate;
      if (endDate) match.date.$lte = endDate;
    }
    if (moduleId && moduleId !== 'ALL') {
      match.moduleId = moduleId;
    }

    const records = await AIUsageRecord.find(match).sort({ date: -1 }).lean();

    const summary = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      fallbackRequests: 0,
      cachedRequests: 0,
      actualInputTokens: 0,
      actualOutputTokens: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      totalActualTokens: 0,
      totalEstimatedTokens: 0,
      estimatedCostUsd: 0.0,
      avgLatencyMs: 0,
      byModule: {},
      byModel: {},
      records
    };

    let totalLatencyMs = 0;

    for (const r of records) {
      summary.totalRequests += r.totalRequests || 0;
      summary.successfulRequests += r.successfulRequests || 0;
      summary.failedRequests += r.failedRequests || 0;
      summary.fallbackRequests += r.fallbackRequests || 0;
      summary.cachedRequests += r.cachedRequests || 0;
      summary.actualInputTokens += r.actualInputTokens || 0;
      summary.actualOutputTokens += r.actualOutputTokens || 0;
      summary.estimatedInputTokens += r.estimatedInputTokens || 0;
      summary.estimatedOutputTokens += r.estimatedOutputTokens || 0;
      summary.estimatedCostUsd += r.estimatedCostUsd || 0;
      totalLatencyMs += r.totalLatencyMs || 0;

      // Module breakdown
      if (!summary.byModule[r.moduleId]) {
        summary.byModule[r.moduleId] = { requests: 0, costUsd: 0, tokens: 0 };
      }
      summary.byModule[r.moduleId].requests += r.totalRequests || 0;
      summary.byModule[r.moduleId].costUsd += r.estimatedCostUsd || 0;
      summary.byModule[r.moduleId].tokens += (r.actualInputTokens + r.actualOutputTokens + r.estimatedInputTokens + r.estimatedOutputTokens);

      // Model breakdown
      if (!summary.byModel[r.modelName]) {
        summary.byModel[r.modelName] = { requests: 0, costUsd: 0, tokens: 0 };
      }
      summary.byModel[r.modelName].requests += r.totalRequests || 0;
      summary.byModel[r.modelName].costUsd += r.estimatedCostUsd || 0;
      summary.byModel[r.modelName].tokens += (r.actualInputTokens + r.actualOutputTokens + r.estimatedInputTokens + r.estimatedOutputTokens);
    }

    summary.totalActualTokens = summary.actualInputTokens + summary.actualOutputTokens;
    summary.totalEstimatedTokens = summary.estimatedInputTokens + summary.estimatedOutputTokens;
    summary.estimatedCostUsd = parseFloat(summary.estimatedCostUsd.toFixed(6));
    summary.avgLatencyMs = summary.totalRequests > 0
      ? Math.round(totalLatencyMs / summary.totalRequests)
      : 0;

    return summary;
  }
}

const usageService = new AIUsageService();

module.exports = {
  usageService,
  AIUsageService
};
