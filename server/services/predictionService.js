const fs = require('fs');
const path = require('path');
const { RandomForestClassifier } = require('ml-random-forest');
const PREDICTION_CONFIG = require('../config/prediction');
const { generateFeatures, vectorizeFeatures } = require('./featureEngineeringService');
const { generateExplanation } = require('./predictionExplanationService');

let loadedModel = null;
let loadedMetadata = null;

function loadModelArtifacts() {
    const artifactPath = path.resolve(__dirname, '../ml/artifacts/model_v1.json');
    const metadataPath = path.resolve(__dirname, '../ml/artifacts/metadata_v1.json');

    if (!fs.existsSync(artifactPath) || !fs.existsSync(metadataPath)) {
        return null;
    }

    if (!loadedModel) {
        const modelJSON = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
        loadedModel = RandomForestClassifier.load(modelJSON);
        loadedMetadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    }

    return { model: loadedModel, metadata: loadedMetadata };
}

async function predictGeographicRisk(gridLat, gridLon, category) {
    const artifacts = loadModelArtifacts();
    if (!artifacts) {
        return { status: 'NOT_TRAINED', message: 'No model artifacts found. Please train the model.' };
    }
    
    if (artifacts.metadata.status === 'LOW_CONFIDENCE') {
        // We still predict, but denote it
    }

    // 1. Generate features for NOW
    const cutoff = new Date();
    const rawFeatures = await generateFeatures(gridLat, gridLon, category, cutoff);
    const vector = vectorizeFeatures(rawFeatures);

    // 2. Predict genuine tree probability from RandomForestClassifier
    const prediction = artifacts.model.predict([vector])[0];
    let rawProbability = null;
    if (typeof artifacts.model.predictProbability === 'function') {
        const probArr = artifacts.model.predictProbability([vector], 1);
        const val = Array.isArray(probArr) ? probArr[0] : probArr;
        if (typeof val === 'number' && Number.isFinite(val)) {
            rawProbability = Math.max(0, Math.min(1, val));
        }
    }
    const riskScore = rawProbability !== null ? Math.round(rawProbability * 100) : (prediction === 1 ? 50 : 0);
    const riskLevel = prediction === 1 ? 'HIGH' : (rawProbability !== null && rawProbability >= 0.4 ? 'MEDIUM' : 'LOW');

    // 3. Explanation
    const factors = generateExplanation(vector, riskLevel);

    return {
        id: `pred-${Math.round(gridLat * 1000)}_${Math.round(gridLon * 1000)}-${category.replace(/\s+/g, '_')}`,
        location: [gridLat, gridLon],
        category,
        riskScore,
        rawProbability: rawProbability !== null ? Number(rawProbability.toFixed(4)) : null,
        calibratedProbability: null,
        confidenceStatus: artifacts.metadata.status || 'LOW_CONFIDENCE',
        riskLevel,
        horizonDays: PREDICTION_CONFIG.HORIZON_DAYS,
        factors,
        modelVersion: artifacts.metadata.modelVersion,
        generatedAt: cutoff
    };
}

function getModelStatus() {
    const artifacts = loadModelArtifacts();
    if (!artifacts) {
        return { status: 'NOT_TRAINED' };
    }
    return artifacts.metadata;
}

module.exports = {
    predictGeographicRisk,
    getModelStatus,
    loadModelArtifacts
};
