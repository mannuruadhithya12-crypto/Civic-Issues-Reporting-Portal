/**
 * server/services/modelRegistryService.js
 * M5 Centralized ML Model Registry & Governance Service.
 * Tracks versioned offline/local ML & RL models, SHA-256 artifact checksums,
 * schema versions, approval states, staleness checks, deactivation, and rollback.
 * Strictly preserves metadata_v1.json and aiGovernance/aiModelRegistry.js untouched.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REGISTRY_PATH = process.env.ML_REGISTRY_PATH
  ? path.resolve(process.env.ML_REGISTRY_PATH)
  : path.resolve(__dirname, '../ml/registry/modelRegistry.json');

const STALENESS_MAX_DAYS = 180;

function computeSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function loadRegistry() {
  if (!fs.existsSync(REGISTRY_PATH)) {
    return { schemaVersion: '1.0.0', updatedAt: null, auditTrail: [], models: [] };
  }
  return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
}

function saveRegistry(reg) {
  reg.updatedAt = new Date().toISOString();
  const dir = path.dirname(REGISTRY_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(reg, null, 2), 'utf8');
  return reg;
}

function getAllModels() {
  return loadRegistry().models || [];
}

function getModelById(modelId) {
  return getAllModels().find(m => m.modelId === modelId) || null;
}

function verifyArtifactIntegrity(modelId) {
  const model = getModelById(modelId);
  if (!model) {
    return { valid: false, status: 'NOT_FOUND', reason: `Model '${modelId}' not registered.` };
  }
  if (!model.artifactPath) {
    return { valid: false, status: 'NO_ARTIFACT', reason: 'Model does not reference a binary/JSON artifact.' };
  }
  const absPath = path.resolve(model.artifactPath);
  if (!fs.existsSync(absPath)) {
    return { valid: false, status: 'MISSING_ON_DISK', reason: `Artifact missing at ${absPath}` };
  }
  if (!model.artifactChecksum) {
    return { valid: false, status: 'UNVERIFIED_CHECKSUM', reason: 'No baseline SHA-256 recorded.' };
  }
  const actual = computeSha256(absPath);
  const valid = actual === model.artifactChecksum;
  return {
    valid,
    status: valid ? 'CHECKSUM_VERIFIED' : 'CHECKSUM_MISMATCH',
    expectedChecksum: model.artifactChecksum,
    actualChecksum: actual,
    artifactPath: absPath
  };
}

function checkStaleness(modelId, referenceDate = new Date()) {
  const model = getModelById(modelId);
  if (!model) return { stale: true, reason: 'NOT_FOUND' };
  const ts = model.validationTimestamp || model.trainingTimestamp;
  if (!ts) return { stale: true, reason: 'NO_TIMESTAMP', ageDays: null };
  const ageDays = Math.floor((referenceDate.getTime() - new Date(ts).getTime()) / (1000 * 60 * 60 * 24));
  return {
    stale: ageDays > STALENESS_MAX_DAYS,
    ageDays: Math.max(0, ageDays),
    maxAgeDays: STALENESS_MAX_DAYS
  };
}

function deactivateModel(modelId, reason = 'Manual governance deactivation', actor = 'admin') {
  const reg = loadRegistry();
  const idx = reg.models.findIndex(m => m.modelId === modelId);
  if (idx === -1) throw new Error(`Model '${modelId}' not found`);

  const prevStatus = reg.models[idx].approvalStatus;
  reg.models[idx].previousApprovalStatus = prevStatus;
  reg.models[idx].approvalStatus = 'DEACTIVATED';
  reg.models[idx].productionEligible = false;
  if (reg.models[idx].runtime) reg.models[idx].runtime.enabled = false;

  reg.auditTrail = reg.auditTrail || [];
  reg.auditTrail.unshift({
    timestamp: new Date().toISOString(),
    action: 'DEACTIVATE_MODEL',
    modelId,
    actor,
    previousStatus: prevStatus,
    newStatus: 'DEACTIVATED',
    reason
  });
  saveRegistry(reg);
  return reg.models[idx];
}

function rollbackModel(modelId, actor = 'admin', reason = 'Governance rollback') {
  const reg = loadRegistry();
  const idx = reg.models.findIndex(m => m.modelId === modelId);
  if (idx === -1) throw new Error(`Model '${modelId}' not found`);

  const target = reg.models[idx];
  const fallbackId = target.rollbackTargetModelId;
  if (!fallbackId) {
    throw new Error(`No rollbackTargetModelId configured for '${modelId}'`);
  }
  const prevStatus = target.approvalStatus;
  target.approvalStatus = 'DEACTIVATED';
  target.productionEligible = false;
  if (target.runtime) target.runtime.enabled = false;

  const fbIdx = reg.models.findIndex(m => m.modelId === fallbackId);
  if (fbIdx !== -1 && reg.models[fbIdx].approvalStatus === 'DEACTIVATED' && reg.models[fbIdx].previousApprovalStatus) {
    reg.models[fbIdx].approvalStatus = reg.models[fbIdx].previousApprovalStatus;
    if (reg.models[fbIdx].runtime) reg.models[fbIdx].runtime.enabled = true;
  }

  reg.auditTrail = reg.auditTrail || [];
  reg.auditTrail.unshift({
    timestamp: new Date().toISOString(),
    action: 'ROLLBACK_MODEL',
    modelId,
    rollbackTargetModelId: fallbackId,
    actor,
    previousStatus: prevStatus,
    reason
  });
  saveRegistry(reg);
  return { deactivated: target.modelId, rollbackTarget: fallbackId };
}

function getRegistrySummary() {
  const reg = loadRegistry();
  return {
    schemaVersion: reg.schemaVersion,
    updatedAt: reg.updatedAt,
    totalModels: reg.models.length,
    models: reg.models.map(m => ({
      modelId: m.modelId,
      modelVersion: m.modelVersion,
      task: m.task,
      algorithm: m.algorithm,
      dataSource: m.dataSource,
      geographicScope: m.geographicScope,
      approvalStatus: m.approvalStatus,
      productionEligible: Boolean(m.productionEligible),
      artifactChecksumVerified: m.artifactPath && m.artifactChecksum ? verifyArtifactIntegrity(m.modelId).valid : null,
      staleness: checkStaleness(m.modelId),
      limitations: m.limitations || [],
      metrics: m.metrics || {}
    })),
    recentAuditTrail: (reg.auditTrail || []).slice(0, 20)
  };
}

module.exports = {
  REGISTRY_PATH,
  computeSha256,
  loadRegistry,
  saveRegistry,
  getAllModels,
  getModelById,
  verifyArtifactIntegrity,
  checkStaleness,
  deactivateModel,
  rollbackModel,
  getRegistrySummary
};
