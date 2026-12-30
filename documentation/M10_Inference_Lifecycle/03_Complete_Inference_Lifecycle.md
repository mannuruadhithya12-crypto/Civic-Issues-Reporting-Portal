# 03. Complete 18-Stage Inference Lifecycle Verification

Every M10 validated inference call executes cleanly through observable stages tracked under a shared `requestId` (`m10-*`):
1. Express `auth` + `admin` RBAC gate (`401`/`403` enforcement).
2. `InferenceLifecycleTrace` initialization & request input parsing.
3. Explicit MongoDB provenance verification (`provenanceService.js`).
4. Pre-cutoff historical window selection (`createdAt < weekStartMondayUtc`).
5. Production-compatible `runtimeFeaturePipeline.js` generation.
6. Strict `validateFeaturePayload` schema/bounds check (`FEATURE_SCHEMA_MISMATCH` on invalid/missing keys).
7. Geographic & domain isolation guard (`modelRouterService.js`: BLR bbox/wards vs NYC bbox/agencies).
8. Registry lookup & governance approval check (`modelRegistryService.js`: SHA-256 checksum & `DEACTIVATED` gate).
9. Localhost `pythonInferenceClient.js` HTTP POST to `127.0.0.1:5055` with `x-internal-ml-token`, timeout, concurrency (`8/32`), and 3-failure circuit breaker.
10. Python Joblib execution using serialized `OrdinalEncoder` & `IsotonicRegression` calibrator.
11. Strict `outputValidatorService.js` contract check (rejects `NaN`, `Infinity`, `p not in [0,1]`).
12. Confidence & domain abstention checks (`OUT_OF_DOMAIN`, `ABSTAINED`, `LOW_CONFIDENCE`).
13. Optional Gemini grounded narrative (`explainValidatedModelOutput` with PII stripping & claim redaction; deterministic fallback on unavailable/timeout).
14. Standardized JSON envelope returned with correlation `requestId` & stage latencies.
15. Read-only `ShadowPredictionLog` audit persistence (`SHADOW_MODE` non-mutating).
