const { trainModel } = require('../ml/train');
const { getModelStatus, predictGeographicRisk } = require('../services/predictionService');
const Issue = require('../models/Issue');
const modelRegistryService = require('../services/modelRegistryService');
const { defaultClient: pythonInferenceClient } = require('../services/pythonInferenceClient');
const { routePrediction } = require('../services/modelRouterService');
const { recordShadowPrediction, evaluatePendingShadowOutcomes, getShadowValidationSummary } = require('../services/shadowModeService');
const { explainValidatedModelOutput } = require('../services/gemini/predictionIntelligence');
const { logAudit } = require('../services/auditService');
const { getRecentTraces } = require('../services/inferenceTraceService');
const { buildGenuineOperationalFilter, getProvenanceBreakdown } = require('../services/provenanceService');

exports.trainModel = async (req, res) => {
    try {
        const result = await trainModel();
        if (result.status === "INSUFFICIENT_DATA") {
            return res.status(400).json(result);
        }
        res.json(result);
    } catch (err) {
        console.error("Training Error:", err);
        res.status(500).json({ error: "Server error during model training." });
    }
};

exports.getModelStatus = (req, res) => {
    try {
        const status = getModelStatus();
        res.json(status);
    } catch (err) {
        res.status(500).json({ error: "Server error retrieving model status." });
    }
};

exports.getOverview = async (req, res) => {
    try {
        const status = getModelStatus();
        const registrySummary = modelRegistryService.getRegistrySummary();
        const prov = await getProvenanceBreakdown();

        let highRiskAreas = 0;
        let mediumRiskAreas = 0;
        const highRiskCategoriesSet = new Set();

        if (status.status === 'READY') {
            const centers = await Issue.aggregate([
                { $match: buildGenuineOperationalFilter({ 'coordinates.coordinates': { $exists: true, $ne: [] } }) },
                {
                    $addFields: {
                        lon: { $arrayElemAt: ['$coordinates.coordinates', 0] },
                        lat: { $arrayElemAt: ['$coordinates.coordinates', 1] },
                        category: { $ifNull: ['$aiAnalysis.category.value', '$department'] }
                    }
                },
                { $group: { _id: { gridLat: { $round: ['$lat', 3] }, gridLon: { $round: ['$lon', 3] }, category: '$category' } } }
            ]);
            for (const g of centers) {
                const pred = await predictGeographicRisk(g._id.gridLat, g._id.gridLon, g._id.category);
                if (pred.riskLevel === 'HIGH') {
                    highRiskAreas++;
                    highRiskCategoriesSet.add(g._id.category);
                } else if (pred.riskLevel === 'MEDIUM') {
                    mediumRiskAreas++;
                }
            }
        }

        res.json({
            highRiskAreas,
            mediumRiskAreas,
            highRiskCategories: highRiskCategoriesSet.size,
            slaRiskIssues: 0,
            modelStatus: status.status,
            modelVersion: status.modelVersion,
            trainingSamples: status.trainingSamples,
            trainedAt: status.trainedAt,
            registeredModelsCount: registrySummary.totalModels,
            provenance: prov
        });
    } catch (err) {
        res.status(500).json({ error: "Server error retrieving overview." });
    }
};

exports.getGeographicPredictions = async (req, res) => {
    try {
        const status = getModelStatus();
        if (status.status === 'NOT_TRAINED' || status.status === 'INSUFFICIENT_DATA') {
            return res.status(400).json({ error: "Model unavailable. Requires training." });
        }

        // We will predict the risk for a set of known grid centers from the database.
        // In a real scenario, this would be heavily cached or pre-computed.
        const gridCentersAggregation = await Issue.aggregate([
            { $match: { 'coordinates.coordinates': { $exists: true, $ne: [] } } },
            {
              $addFields: {
                lon: { $arrayElemAt: ['$coordinates.coordinates', 0] },
                lat: { $arrayElemAt: ['$coordinates.coordinates', 1] },
                category: { $ifNull: ['$aiAnalysis.category.value', '$department'] }
              }
            },
            {
              $addFields: {
                gridLat: { $round: ['$lat', 3] },
                gridLon: { $round: ['$lon', 3] }
              }
            },
            {
              $group: {
                _id: { gridLat: '$gridLat', gridLon: '$gridLon', category: '$category' }
              }
            }
        ]);

        const predictions = [];
        for (const g of gridCentersAggregation) {
            const pred = await predictGeographicRisk(g._id.gridLat, g._id.gridLon, g._id.category);
            predictions.push(pred);
        }

        res.json(predictions);
    } catch (err) {
        console.error("Prediction Error:", err);
        res.status(500).json({ error: "Server error generating geographic predictions." });
    }
};

exports.getCategoryPredictions = async (req, res) => {
    // Re-use geographic predictions for simplicity, grouping by area + category
    req.url = '/geographic'; 
    exports.getGeographicPredictions(req, res);
};

exports.getModelRegistry = (req, res) => {
    try {
        return res.json(modelRegistryService.getRegistrySummary());
    } catch (err) {
        return res.status(500).json({ error: 'Failed to read ML model registry', details: err.message });
    }
};

exports.deactivateRegistryModel = async (req, res) => {
    try {
        const { modelId } = req.params;
        const { reason } = req.body || {};
        const actor = req.user?.email || req.user?.id || 'admin';
        const updated = modelRegistryService.deactivateModel(modelId, reason || 'Admin governance deactivation', actor);
        await logAudit({
            req,
            action: 'ML_MODEL_DEACTIVATED',
            targetType: 'ML_MODEL',
            targetId: modelId,
            targetLabel: updated.modelId,
            details: { reason: reason || 'Admin governance deactivation', previousStatus: updated.previousApprovalStatus }
        }).catch(() => {});
        return res.json({ success: true, model: updated });
    } catch (err) {
        const code = err.message.includes('not found') ? 404 : 400;
        return res.status(code).json({ success: false, error: err.message });
    }
};

exports.rollbackRegistryModel = async (req, res) => {
    try {
        const { modelId } = req.params;
        const { reason } = req.body || {};
        const actor = req.user?.email || req.user?.id || 'admin';
        const result = modelRegistryService.rollbackModel(modelId, actor, reason || 'Admin governance rollback');
        await logAudit({
            req,
            action: 'ML_MODEL_ROLLED_BACK',
            targetType: 'ML_MODEL',
            targetId: modelId,
            targetLabel: modelId,
            details: result
        }).catch(() => {});
        return res.json({ success: true, ...result });
    } catch (err) {
        const code = err.message.includes('not found') ? 404 : 400;
        return res.status(code).json({ success: false, error: err.message });
    }
};

exports.getInferenceHealth = async (req, res) => {
    try {
        const health = await pythonInferenceClient.health();
        return res.status(health.available ? 200 : 503).json(health);
    } catch (err) {
        return res.status(503).json({ available: false, status: 'UNAVAILABLE', reason: err.message });
    }
};

exports.runValidatedPrediction = async (req, res) => {
    try {
        const result = await routePrediction(req.body || {});
        await recordShadowPrediction(req.body || {}, result, req.user?.role || 'admin');
        return res.status(result.status === 'INVALID_REQUEST' ? 400 : 200).json(result);
    } catch (err) {
        return res.status(500).json({ predictionAvailable: false, status: 'ERROR', error: err.message });
    }
};

exports.explainValidatedPrediction = async (req, res) => {
    try {
        const routedResult = await routePrediction(req.body || {});
        await recordShadowPrediction(req.body || {}, routedResult, req.user?.role || 'admin');
        const modelEntry = routedResult.modelId ? modelRegistryService.getModelById(routedResult.modelId) : null;
        const explained = await explainValidatedModelOutput({
            routedResult,
            modelEntry,
            queryContext: req.body || {},
            geminiClient: req.geminiClient || null
        });
        return res.status(200).json(explained);
    } catch (err) {
        return res.status(500).json({ success: false, available: false, error: err.message });
    }
};

exports.getShadowSummary = async (req, res) => {
    try {
        const summary = await getShadowValidationSummary();
        return res.json(summary);
    } catch (err) {
        return res.status(500).json({ error: 'Failed to retrieve shadow mode summary', details: err.message });
    }
};

exports.evaluateShadowOutcomes = async (req, res) => {
    try {
        const evalRes = await evaluatePendingShadowOutcomes();
        return res.json({ success: true, ...evalRes });
    } catch (err) {
        return res.status(500).json({ error: 'Failed to evaluate shadow outcomes', details: err.message });
    }
};

exports.getLifecycleTraces = (req, res) => {
    try {
        const limit = req.query?.limit ? Number(req.query.limit) : 50;
        return res.json({ success: true, traces: getRecentTraces(limit) });
    } catch (err) {
        return res.status(500).json({ error: 'Failed to fetch lifecycle traces' });
    }
};

exports.getDataProvenance = async (req, res) => {
    try {
        const prov = await getProvenanceBreakdown();
        return res.json({ success: true, provenance: prov });
    } catch (err) {
        return res.status(500).json({ error: 'Failed to inspect database provenance' });
    }
};
