# 08. Gemini Grounded Explanation & Guardrail Report (M10.8)

- **Zero PII Exposure:** `explainValidatedModelOutput` whitelists only `city`, `ward`, `borough`, `category`, `agency`, `task`.
- **Unsupported Claim Redaction (`T-M10-21`):** Automated filter redacts prohibited phrases (`production-approved`, cross-city conflation, `automatically assigned` / `dispatched crews`).
- **Graceful Degradation (`T-M10-19` & `T-M10-20`):** When Gemini is disabled or times out, validated numeric probabilities remain preserved intact alongside a grounded deterministic narrative (`fallbackUsed: true`).
- **Versioned Cache Invalidation (`T-M10-22` & `T-M10-30`):** Cache key hashes `modelName + modelId + modelVersion + calibratedProbability + rawProbability + riskLevel + abstain + sanitizedContext`.
- **Telemetry Defect Fixed (`DEF-M10-09`):** Fixed invalid module ID `'G5_M7_VALIDATED_MODEL_EXPLAINER'` -> `'G5_PREDICTIVE_INTELLIGENCE'` so telemetry records without dropping events.
