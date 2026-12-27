/**
 * server/services/modelRouterService.js
 * M6 & M10.5/M10.7/M10.11 Strict Geographic, Schema, Governance & Traceable Model Router.
 */

'use strict';

const modelRegistry = require('./modelRegistryService');
const { defaultClient } = require('./pythonInferenceClient');
const localPredictionService = require('./predictionService');
const { validateFeaturePayload } = require('./runtimeFeaturePipeline');
const { validateModelOutput, VALID_M10_STATUSES } = require('./outputValidatorService');
const { InferenceLifecycleTrace } = require('./inferenceTraceService');

const BLR_BBOX = { latMin: 12.75, latMax: 13.20, lonMin: 77.35, lonMax: 77.85 };
const NYC_BBOX = { latMin: 40.48, latMax: 40.92, lonMin: -74.26, lonMax: -73.70 };

function inBox(lat, lon, box) {
  return typeof lat === 'number' && typeof lon === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= box.latMin && lat <= box.latMax && lon >= box.lonMin && lon <= box.lonMax;
}

function buildStandardResponse({
  requestId = null,
  predictionAvailable = false,
  status = 'UNAVAILABLE',
  resultStatus = VALID_M10_STATUSES.MODEL_UNAVAILABLE,
  abstain = true,
  abstainReason = null,
  prediction = null,
  modelEntry = null,
  fallbackUsed = false,
  operationalMode = 'SHADOW_MODE',
  inferenceLatencyMs = null,
  extraNotes = [],
  traceSummary = null
}) {
  return {
    success: true,
    available: predictionAvailable,
    requestId,
    predictionAvailable,
    status,
    resultStatus,
    abstain,
    abstainReason,
    predictionMode: operationalMode,
    prediction,
    calibratedProbability: prediction?.calibratedProbability ?? null,
    rawProbability: prediction?.rawProbability ?? null,
    riskLevel: prediction?.riskLevel || 'UNKNOWN',
    confidenceStatus: modelEntry?.approvalStatus || resultStatus,
    threshold: prediction?.decisionThreshold ?? null,
    modelId: prediction?.modelId || modelEntry?.modelId || null,
    modelVersion: prediction?.modelVersion || modelEntry?.modelVersion || null,
    model: {
      id: prediction?.modelId || modelEntry?.modelId || null,
      version: prediction?.modelVersion || modelEntry?.modelVersion || null,
      approvalStatus: modelEntry?.approvalStatus || 'UNREGISTERED',
      productionEligible: Boolean(modelEntry?.productionEligible)
    },
    artifactChecksum: prediction?.artifactChecksum || modelEntry?.artifactChecksum || null,
    calibrationType: prediction?.calibratorType || null,
    dataSource: modelEntry?.dataSource || 'UNKNOWN',
    geographicScope: modelEntry?.geographicScope || 'UNSPECIFIED',
    fallbackUsed,
    uncertaintyNotes: extraNotes.length > 0 ? extraNotes : (modelEntry?.limitations || []),
    limitations: modelEntry?.limitations || [],
    operationalMode,
    inferenceLatencyMs,
    generatedAt: new Date().toISOString(),
    trace: traceSummary
  };
}

async function routePrediction(input = {}, client = defaultClient) {
  const {
    task = 'surge_risk',
    city = 'BENGALURU',
    ward = null,
    lat = null,
    lon = null,
    category = null,
    agency = null,
    borough = null,
    location_type = null,
    descriptor = null,
    freeText = null,
    features = {},
    actorRole = 'admin',
    requireStrictSchema = false
  } = input;

  const trace = new InferenceLifecycleTrace({ requestId: input.requestId, task, actorRole });
  const tStart = Date.now();
  const normCity = String(city || '').trim().toUpperCase();

  const finalizeAndBuild = (payload, entry = null) => {
    const outVal = validateModelOutput(payload, entry);
    trace.outputValidationStatus = outVal.valid ? 'VALID' : `REJECTED:${outVal.errors.join(';')}`;
    if (!outVal.valid) {
      payload = {
        ...payload,
        predictionAvailable: false,
        abstain: true,
        abstainReason: `OUTPUT_CONTRACT_VIOLATION: ${outVal.errors.join('; ')}`,
        status: 'MODEL_UNAVAILABLE',
        prediction: null,
        calibratedProbability: null,
        rawProbability: null
      };
    }
    const finalResStatus = outVal.resultStatus;
    const summary = trace.finalize(finalResStatus);
    return buildStandardResponse({
      requestId: trace.requestId,
      resultStatus: finalResStatus,
      modelEntry: entry,
      traceSummary: summary,
      ...payload
    });
  };

  trace.recordStage('inputValidation', 'PASS', Date.now() - tStart, { city: normCity, task });

  // 1. Block rejected exact duration hours
  if (task === 'exact_duration_hours') {
    trace.recordStage('geoDomainCheck', 'REJECTED_CAPABILITY', 0, { reason: 'DURATION_REGRESSOR_REJECTED' });
    return finalizeAndBuild({
      predictionAvailable: false,
      status: 'REJECTED_CAPABILITY',
      abstain: true,
      abstainReason: 'DURATION_REGRESSOR_REJECTED_HIGH_TAIL_ERROR',
      operationalMode: 'NOT_APPLICABLE',
      extraNotes: ['Exact closure-hour regression (RMSE 782.23h) was audited and rejected in M4. Use binary 72h SLA breach risk instead.']
    });
  }

  // 2. Block arbitrary free-text routing on NYC structured intake classifier
  if (task === 'department_routing') {
    const entry = modelRegistry.getModelById('nyc-structured-routing-v2');
    trace.selectedModelId = 'nyc-structured-routing-v2';
    trace.selectedModelVersion = entry?.modelVersion || null;
    trace.dataSource = entry?.dataSource || null;
    trace.featureSchemaVersion = entry?.featureSchemaVersion || null;

    if (normCity !== 'NYC' || freeText || !descriptor) {
      trace.recordStage('geoDomainCheck', 'OUT_OF_DOMAIN', 0);
      return finalizeAndBuild({
        predictionAvailable: false,
        status: 'NOT_APPLICABLE',
        abstain: true,
        abstainReason: freeText
          ? 'STRUCTURED_INTAKE_ROUTING_CANNOT_PROCESS_ARBITRARY_FREE_TEXT'
          : 'REQUIRES_NYC_STRUCTURED_DESCRIPTOR',
        operationalMode: 'RESEARCH_REFERENCE_ONLY',
        extraNotes: ['M4 ablation proved 98.58% descriptor->agency taxonomy lookup; not valid for free-text Bengaluru citizen complaints.']
      }, entry);
    }

    if (!entry || entry.approvalStatus === 'DEACTIVATED') {
      trace.registryDecision = 'DEACTIVATED';
      return finalizeAndBuild({ predictionAvailable: false, status: 'DEACTIVATED', abstain: true }, entry);
    }
    trace.registryDecision = entry.approvalStatus;
    const tInf = Date.now();
    const resp = await client.predict('nyc-structured-routing-v2', { descriptor, location_type, borough });
    trace.inferenceStatus = resp.status;
    trace.recordStage('pythonInference', resp.status, Date.now() - tInf);
    if (!resp.available) {
      return finalizeAndBuild({
        predictionAvailable: false,
        status: resp.status === 'INVALID_REQUEST' ? 'INVALID_REQUEST' : (String(resp.reason).includes('TIMEOUT') ? 'TIMEOUT' : resp.status),
        abstain: true,
        abstainReason: resp.reason
      }, entry);
    }
    return finalizeAndBuild({
      predictionAvailable: !resp.prediction.abstain,
      status: resp.prediction.abstain ? 'ABSTAINED' : 'OK',
      abstain: Boolean(resp.prediction.abstain),
      abstainReason: resp.prediction.abstainReason || null,
      prediction: resp.prediction,
      operationalMode: 'SHADOW_MODE',
      inferenceLatencyMs: resp.prediction.inferenceLatencyMs || resp.roundTripLatencyMs
    }, entry);
  }

  // 3. NYC 72h SLA Breach Risk
  if (task === 'sla_72h_breach') {
    const entry = modelRegistry.getModelById('nyc-sla-72h-v2');
    trace.selectedModelId = 'nyc-sla-72h-v2';
    trace.selectedModelVersion = entry?.modelVersion || null;
    trace.dataSource = entry?.dataSource || null;
    trace.featureSchemaVersion = entry?.featureSchemaVersion || null;

    if (normCity !== 'NYC') {
      trace.recordStage('geoDomainCheck', 'OUT_OF_GEOGRAPHIC_DOMAIN', 0);
      return finalizeAndBuild({
        predictionAvailable: false,
        status: 'OUT_OF_GEOGRAPHIC_DOMAIN',
        abstain: true,
        abstainReason: 'NYC_SLA_MODEL_CANNOT_PREDICT_NON_NYC_SLA',
        operationalMode: 'NOT_APPLICABLE'
      }, entry);
    }
    if (!entry || entry.approvalStatus === 'DEACTIVATED') {
      trace.registryDecision = 'DEACTIVATED';
      return finalizeAndBuild({ predictionAvailable: false, status: 'DEACTIVATED', abstain: true }, entry);
    }
    const check = modelRegistry.verifyArtifactIntegrity('nyc-sla-72h-v2');
    if (!check.valid) {
      trace.registryDecision = check.status;
      return finalizeAndBuild({ predictionAvailable: false, status: 'MODEL_UNAVAILABLE', abstain: true, abstainReason: check.reason }, entry);
    }
    trace.registryDecision = entry.approvalStatus;

    if (requireStrictSchema) {
      const sv = validateFeaturePayload('nyc-sla-72h-v2', features);
      if (!sv.valid) {
        trace.recordStage('schemaValidation', 'FAILED', 0, { errors: sv.errors });
        return finalizeAndBuild({ predictionAvailable: false, status: 'FEATURE_SCHEMA_MISMATCH', abstain: true, abstainReason: sv.errors.join('; ') }, entry);
      }
    }

    const tInf = Date.now();
    const resp = await client.predict('nyc-sla-72h-v2', { ...features, category, agency, borough, location_type });
    trace.inferenceStatus = resp.status;
    trace.recordStage('pythonInference', resp.status, Date.now() - tInf);
    if (!resp.available) {
      return finalizeAndBuild({
        predictionAvailable: false,
        status: String(resp.reason).includes('TIMEOUT') ? 'TIMEOUT' : resp.status,
        abstain: true,
        abstainReason: resp.reason
      }, entry);
    }
    return finalizeAndBuild({
      predictionAvailable: !resp.prediction.abstain,
      status: resp.prediction.abstain ? 'ABSTAINED' : 'OK',
      abstain: Boolean(resp.prediction.abstain),
      abstainReason: resp.prediction.abstainReason || null,
      prediction: resp.prediction,
      operationalMode: 'SHADOW_MODE',
      inferenceLatencyMs: resp.prediction.inferenceLatencyMs || resp.roundTripLatencyMs
    }, entry);
  }

  // 4. Bengaluru Ward-Level Surge/Demand OR Local Fallback
  if (normCity === 'BENGALURU' || normCity === 'BBMP' || (lat !== null && lon !== null && inBox(Number(lat), Number(lon), BLR_BBOX))) {
    if (!ward) {
      if (task === 'local_civicconnect_rf' && lat !== null && lon !== null && category) {
        const entry = modelRegistry.getModelById('civicconnect-rf-local-v1');
        trace.selectedModelId = 'civicconnect-rf-local-v1';
        trace.selectedModelVersion = entry?.modelVersion || null;
        trace.dataSource = entry?.dataSource || null;
        trace.featureSchemaVersion = entry?.featureSchemaVersion || null;
        trace.registryDecision = entry?.approvalStatus || 'LOW_CONFIDENCE';

        const localPred = await localPredictionService.predictGeographicRisk(Number(lat), Number(lon), category);
        trace.inferenceStatus = localPred.status === 'NOT_TRAINED' ? 'UNAVAILABLE' : 'LOW_CONFIDENCE';
        return finalizeAndBuild({
          predictionAvailable: localPred.status !== 'NOT_TRAINED',
          status: entry?.approvalStatus || 'LOW_CONFIDENCE',
          abstain: localPred.status === 'NOT_TRAINED',
          prediction: localPred.status === 'NOT_TRAINED' ? null : localPred,
          fallbackUsed: true,
          operationalMode: 'LOW_CONFIDENCE_LOCAL_FALLBACK'
        }, entry);
      }

      const bbmpEntry = modelRegistry.getModelById('bbmp-ward-surge-v2');
      trace.selectedModelId = 'bbmp-ward-surge-v2';
      trace.recordStage('geoDomainCheck', 'WARD_RESOLUTION_REQUIRED', 0);
      return finalizeAndBuild({
        predictionAvailable: false,
        status: 'WARD_RESOLUTION_REQUIRED',
        abstain: true,
        abstainReason: 'BBMP_MODEL_IS_WARD_LEVEL_CANNOT_EXTRAPOLATE_TO_COORDINATES',
        extraNotes: ['BBMP surge/demand model requires an administrative ward identifier; arbitrary lat/lon grid extrapolation is prohibited.']
      }, bbmpEntry);
    }

    const modelId = 'bbmp-ward-surge-v2';
    const entry = modelRegistry.getModelById(modelId);
    trace.selectedModelId = modelId;
    trace.selectedModelVersion = entry?.modelVersion || null;
    trace.dataSource = entry?.dataSource || null;
    trace.featureSchemaVersion = entry?.featureSchemaVersion || null;

    if (!entry || entry.approvalStatus === 'DEACTIVATED') {
      trace.registryDecision = 'DEACTIVATED';
      return finalizeAndBuild({ predictionAvailable: false, status: 'DEACTIVATED', abstain: true }, entry);
    }
    const check = modelRegistry.verifyArtifactIntegrity(modelId);
    if (!check.valid) {
      trace.registryDecision = check.status;
      return finalizeAndBuild({ predictionAvailable: false, status: 'MODEL_UNAVAILABLE', abstain: true, abstainReason: check.reason }, entry);
    }
    trace.registryDecision = entry.approvalStatus;

    if (requireStrictSchema) {
      const sv = validateFeaturePayload(modelId, features);
      if (!sv.valid) {
        trace.recordStage('schemaValidation', 'FAILED', 0, { errors: sv.errors });
        return finalizeAndBuild({ predictionAvailable: false, status: 'FEATURE_SCHEMA_MISMATCH', abstain: true, abstainReason: sv.errors.join('; ') }, entry);
      }
    }

    const tInf = Date.now();
    const resp = await client.predict(modelId, { ...features, ward, category });
    trace.inferenceStatus = resp.status;
    trace.recordStage('pythonInference', resp.status, Date.now() - tInf);
    if (!resp.available) {
      return finalizeAndBuild({
        predictionAvailable: false,
        status: String(resp.reason).includes('TIMEOUT') ? 'TIMEOUT' : resp.status,
        abstain: true,
        abstainReason: resp.reason
      }, entry);
    }
    return finalizeAndBuild({
      predictionAvailable: !resp.prediction.abstain,
      status: resp.prediction.abstain ? 'ABSTAINED' : 'OK',
      abstain: Boolean(resp.prediction.abstain),
      abstainReason: resp.prediction.abstainReason || null,
      prediction: resp.prediction,
      operationalMode: 'SHADOW_MODE',
      inferenceLatencyMs: resp.prediction.inferenceLatencyMs || resp.roundTripLatencyMs
    }, entry);
  }

  // 5. NYC 250m Spatial Grid Risk
  if (normCity === 'NYC' || (lat !== null && lon !== null && inBox(Number(lat), Number(lon), NYC_BBOX))) {
    const modelId = 'nyc-grid-risk-v2';
    const entry = modelRegistry.getModelById(modelId);
    trace.selectedModelId = modelId;
    trace.selectedModelVersion = entry?.modelVersion || null;
    trace.dataSource = entry?.dataSource || null;
    trace.featureSchemaVersion = entry?.featureSchemaVersion || null;

    if (lat === null || lon === null || !inBox(Number(lat), Number(lon), NYC_BBOX)) {
      trace.recordStage('geoDomainCheck', 'OUT_OF_GEOGRAPHIC_DOMAIN', 0);
      return finalizeAndBuild({
        predictionAvailable: false,
        status: 'OUT_OF_GEOGRAPHIC_DOMAIN',
        abstain: true,
        abstainReason: 'COORDINATES_OUTSIDE_NYC_BOUNDING_BOX'
      }, entry);
    }
    if (!entry || entry.approvalStatus === 'DEACTIVATED') {
      trace.registryDecision = 'DEACTIVATED';
      return finalizeAndBuild({ predictionAvailable: false, status: 'DEACTIVATED', abstain: true }, entry);
    }
    const check = modelRegistry.verifyArtifactIntegrity(modelId);
    if (!check.valid) {
      trace.registryDecision = check.status;
      return finalizeAndBuild({ predictionAvailable: false, status: 'MODEL_UNAVAILABLE', abstain: true, abstainReason: check.reason }, entry);
    }
    trace.registryDecision = entry.approvalStatus;

    if (requireStrictSchema) {
      const sv = validateFeaturePayload(modelId, { lat: Number(lat), lon: Number(lon), ...features });
      if (!sv.valid) {
        trace.recordStage('schemaValidation', 'FAILED', 0, { errors: sv.errors });
        return finalizeAndBuild({ predictionAvailable: false, status: 'FEATURE_SCHEMA_MISMATCH', abstain: true, abstainReason: sv.errors.join('; ') }, entry);
      }
    }

    const tInf = Date.now();
    const resp = await client.predict(modelId, { ...features, lat: Number(lat), lon: Number(lon), borough, category });
    trace.inferenceStatus = resp.status;
    trace.recordStage('pythonInference', resp.status, Date.now() - tInf);
    if (!resp.available) {
      return finalizeAndBuild({
        predictionAvailable: false,
        status: String(resp.reason).includes('TIMEOUT') ? 'TIMEOUT' : resp.status,
        abstain: true,
        abstainReason: resp.reason
      }, entry);
    }
    return finalizeAndBuild({
      predictionAvailable: !resp.prediction.abstain,
      status: resp.prediction.abstain ? 'ABSTAINED' : 'OK',
      abstain: Boolean(resp.prediction.abstain),
      abstainReason: resp.prediction.abstainReason || null,
      prediction: resp.prediction,
      operationalMode: 'SHADOW_MODE',
      inferenceLatencyMs: resp.prediction.inferenceLatencyMs || resp.roundTripLatencyMs
    }, entry);
  }

  // 6. Any other region fails closed honestly
  trace.recordStage('geoDomainCheck', 'OUT_OF_GEOGRAPHIC_DOMAIN', 0);
  return finalizeAndBuild({
    predictionAvailable: false,
    status: 'OUT_OF_GEOGRAPHIC_DOMAIN',
    abstain: true,
    abstainReason: `UNSUPPORTED_CITY_OR_REGION_${normCity || 'UNKNOWN'}`,
    extraNotes: ['CivicConnect validated spatial/ward models cover only BBMP Bengaluru wards and NYC 250m grid benchmark zones.']
  });
}

module.exports = {
  routePrediction,
  BLR_BBOX,
  NYC_BBOX
};
