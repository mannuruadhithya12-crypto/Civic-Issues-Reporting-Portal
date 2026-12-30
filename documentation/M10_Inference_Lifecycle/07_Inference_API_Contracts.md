# 07. Verified Inference, Diagnostics & Governance API Contracts

All prediction routes under `/api/predictions/*` require `auth` + `admin` RBAC:
- `POST /api/predictions/validated-predict` -> Standardized M6/M10 envelope (`success`, `available`, `requestId`, `predictionMode`, `dataSource`, `model`, `prediction`, `calibratedProbability`, `riskLevel`, `confidenceStatus`, `resultStatus`, `trace`, `generatedAt`, `limitations`).
- `POST /api/predictions/validated-explain` -> Adds grounded M7 Gemini narrative + `claimsSanitized` + `governanceBoundary`.
- `GET /api/predictions/registry`, `POST /api/predictions/registry/:id/deactivate`, `POST /api/predictions/registry/:id/rollback`.
- `GET /api/predictions/inference/health` -> Localhost Python health + RSS memory + circuit breaker state.
- `GET /api/predictions/diagnostics/traces` -> Sanitized correlation `requestId` stage traces.
- `GET /api/predictions/provenance` -> Explicit `Issue` & `PublicHistoricalIncident` provenance counts.
- `GET /api/predictions/shadow-summary` & `POST /api/predictions/shadow-evaluate` -> Shadow audit & horizon-gated checks.
