/**
 * server/routes/aiGovernance.js
 * Admin-Only REST endpoints for AI Governance, Monitoring, Usage, and Incident Management.
 * Strictly requires JWT authentication and Administrator role authorization.
 */

'use strict';

const express = require('express');
const router = express.Router();
const { auth, admin } = require('../middleware/auth');
const aiGovernanceController = require('../controllers/aiGovernanceController');

// All AI Governance endpoints are strictly restricted to authenticated Administrators
router.use(auth, admin);

// Overview and High-Level KPI Summary
router.get('/overview', aiGovernanceController.getOverview);

// Token and Financial Cost Usage
router.get('/usage', aiGovernanceController.getUsage);

// Model Version Registry
router.get('/models', aiGovernanceController.getModels);
router.post('/models', aiGovernanceController.registerModel);

// Prompt Version Catalog
router.get('/prompts', aiGovernanceController.getPrompts);
router.post('/prompts', aiGovernanceController.registerPrompt);

// Quality Metrics and Validation Outcomes
router.get('/quality', aiGovernanceController.getQuality);

// Security Threat Telemetry and Interceptions
router.get('/security-events', aiGovernanceController.getSecurityEvents);

// Append-Only Audit Trail
router.get('/audit-logs', aiGovernanceController.getAuditLogs);

// Incident Management Lifecycle
router.get('/incidents', aiGovernanceController.getIncidents);
router.get('/incidents/:id', aiGovernanceController.getIncidentById);
router.post('/incidents', aiGovernanceController.createIncident);
router.patch('/incidents/:id', aiGovernanceController.updateIncident);

// Data Retention and Compliance Purge
router.get('/retention', aiGovernanceController.getRetention);
router.post('/retention/purge', aiGovernanceController.purgeCompliance);

module.exports = router;

