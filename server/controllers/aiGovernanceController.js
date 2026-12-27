/**
 * server/controllers/aiGovernanceController.js
 * Administrative API Controller for AI Governance, Monitoring, Usage, and Incident Lifecycle.
 * Strictly enforces administrator privileges and validates input schemas.
 */

'use strict';

const { aiGovernanceService } = require('../services/aiGovernance/aiGovernanceService');

/**
 * GET /api/admin/ai-governance/overview
 */
exports.getOverview = async (req, res) => {
  try {
    const { startDate, endDate, moduleId } = req.query || {};
    const overview = await aiGovernanceService.getOverview({ startDate, endDate, moduleId });
    res.status(200).json({ success: true, data: overview });
  } catch (err) {
    console.error('[AIGovernanceController] getOverview error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve governance overview', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/usage
 */
exports.getUsage = async (req, res) => {
  try {
    const { startDate, endDate, moduleId } = req.query || {};
    const usage = await aiGovernanceService.getUsage({ startDate, endDate, moduleId });
    res.status(200).json({ success: true, data: usage });
  } catch (err) {
    console.error('[AIGovernanceController] getUsage error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve usage data', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/models
 */
exports.getModels = async (req, res) => {
  try {
    const models = await aiGovernanceService.getModels(req.query);
    res.status(200).json({ success: true, data: models });
  } catch (err) {
    console.error('[AIGovernanceController] getModels error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve model registry', error: err.message });
  }
};

/**
 * POST /api/admin/ai-governance/models
 */
exports.registerModel = async (req, res) => {
  try {
    const { modelId, configurationVersion, pricing, parameters, deploymentReference, reason } = req.body || {};
    if (!modelId || !configurationVersion) {
      return res.status(400).json({ success: false, message: 'modelId and configurationVersion are required' });
    }

    const actor = req.user.email || req.user.name || 'Admin';
    const model = await aiGovernanceService.registerModel(
      { modelId, configurationVersion, pricing, parameters, deploymentReference, reason },
      actor
    );
    res.status(201).json({ success: true, data: model });
  } catch (err) {
    console.error('[AIGovernanceController] registerModel error:', err);
    res.status(500).json({ success: false, message: 'Failed to register model configuration', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/prompts
 */
exports.getPrompts = async (req, res) => {
  try {
    const prompts = await aiGovernanceService.getPrompts(req.query);
    res.status(200).json({ success: true, data: prompts });
  } catch (err) {
    console.error('[AIGovernanceController] getPrompts error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve prompt registry', error: err.message });
  }
};

/**
 * POST /api/admin/ai-governance/prompts
 */
exports.registerPrompt = async (req, res) => {
  try {
    const { promptId, module, version, templateText, systemInstruction, changeSummary } = req.body || {};
    if (!promptId || !module || !version || !templateText) {
      return res.status(400).json({ success: false, message: 'promptId, module, version, and templateText are required' });
    }

    const author = req.user.email || req.user.name || 'Admin';
    const prompt = await aiGovernanceService.registerPrompt({
      promptId,
      module,
      version,
      templateText,
      systemInstruction,
      changeSummary,
      author
    });
    res.status(201).json({ success: true, data: prompt });
  } catch (err) {
    console.error('[AIGovernanceController] registerPrompt error:', err);
    res.status(500).json({ success: false, message: 'Failed to register prompt version', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/quality
 */
exports.getQuality = async (req, res) => {
  try {
    const metrics = await aiGovernanceService.getQualityMetrics(req.query);
    res.status(200).json({ success: true, data: metrics });
  } catch (err) {
    console.error('[AIGovernanceController] getQuality error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve quality metrics', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/security-events
 */
exports.getSecurityEvents = async (req, res) => {
  try {
    const events = await aiGovernanceService.getSecurityEvents(req.query);
    res.status(200).json({ success: true, data: events });
  } catch (err) {
    console.error('[AIGovernanceController] getSecurityEvents error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve security events', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/audit-logs
 */
exports.getAuditLogs = async (req, res) => {
  try {
    const logs = await aiGovernanceService.getAuditLogs(req.query);
    res.status(200).json({ success: true, data: logs });
  } catch (err) {
    console.error('[AIGovernanceController] getAuditLogs error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve audit logs', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/incidents
 */
exports.getIncidents = async (req, res) => {
  try {
    const incidents = await aiGovernanceService.getIncidents(req.query);
    res.status(200).json({ success: true, data: incidents });
  } catch (err) {
    console.error('[AIGovernanceController] getIncidents error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve incidents', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/incidents/:id
 */
exports.getIncidentById = async (req, res) => {
  try {
    const incident = await aiGovernanceService.getIncidentById(req.params.id);
    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }
    res.status(200).json({ success: true, data: incident });
  } catch (err) {
    console.error('[AIGovernanceController] getIncidentById error:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve incident', error: err.message });
  }
};

/**
 * POST /api/admin/ai-governance/incidents
 */
exports.createIncident = async (req, res) => {
  try {
    const { category, severity, sourceModule, correlationId, description, evidenceReferences, assignedReviewerId } = req.body || {};
    if (!description || !sourceModule) {
      return res.status(400).json({ success: false, message: 'description and sourceModule are required' });
    }

    const incident = await aiGovernanceService.createIncident({
      category,
      severity,
      sourceModule,
      correlationId,
      description,
      evidenceReferences,
      assignedReviewerId
    }, req.user);

    res.status(201).json({ success: true, data: incident });
  } catch (err) {
    console.error('[AIGovernanceController] createIncident error:', err);
    res.status(500).json({ success: false, message: 'Failed to create incident', error: err.message });
  }
};

/**
 * PATCH /api/admin/ai-governance/incidents/:id
 */
exports.updateIncident = async (req, res) => {
  try {
    const { status, severity, resolutionSummary, correctiveAction, assignedReviewerId, comment } = req.body || {};
    const incident = await aiGovernanceService.updateIncident(
      req.params.id,
      { status, severity, resolutionSummary, correctiveAction, assignedReviewerId, comment },
      req.user
    );

    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }

    res.status(200).json({ success: true, data: incident });
  } catch (err) {
    console.error('[AIGovernanceController] updateIncident error:', err);
    res.status(500).json({ success: false, message: 'Failed to update incident', error: err.message });
  }
};

/**
 * GET /api/admin/ai-governance/retention
 */
exports.getRetention = async (req, res) => {
  try {
    const status = await aiGovernanceService.verifyRetention();
    res.status(200).json({ success: true, data: status });
  } catch (err) {
    console.error('[AIGovernanceController] getRetention error:', err);
    res.status(500).json({ success: false, message: 'Failed to verify retention policies', error: err.message });
  }
};

/**
 * POST /api/admin/ai-governance/retention/purge
 */
exports.purgeCompliance = async (req, res) => {
  try {
    const { actorRef } = req.body || {};
    if (!actorRef) {
      return res.status(400).json({ success: false, message: 'actorRef is required for compliance purge' });
    }

    const result = await aiGovernanceService.executeCompliancePurge(actorRef, req.user);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    console.error('[AIGovernanceController] purgeCompliance error:', err);
    res.status(500).json({ success: false, message: 'Failed to execute compliance purge', error: err.message });
  }
};
