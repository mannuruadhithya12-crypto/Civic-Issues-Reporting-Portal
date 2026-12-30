# 11. Admin Prediction API Contracts & Security Controls

All routes under `/api/predictions` require valid JWT `auth` and `admin` middleware (`401`/`403` enforced):
- `GET /api/predictions/registry` — Returns versioned M5 registry summary, live SHA-256 verification status, staleness (`>180d`), limitations, and governance audit trail.
- `POST /api/predictions/registry/:modelId/deactivate` & `.../rollback` — Governance deactivation/rollback logged to `AuditLog` and registry audit trail.
- `GET /api/predictions/inference/health` — Returns localhost Python service status (`200 OK` / `503 UNAVAILABLE`), RSS memory, verified model flags, and Node circuit breaker state.
- `POST /api/predictions/validated-predict` — Invokes `modelRouterService` and logs read-only `ShadowPredictionLog`. Standardized fields: `predictionAvailable`, `status`, `abstain`, `abstainReason`, `calibratedProbability`, `rawProbability`, `riskLevel`, `threshold`, `modelId`, `modelVersion`, `artifactChecksum`, `calibrationType`, `dataSource`, `geographicScope`, `fallbackUsed`, `uncertaintyNotes`, `limitations`, `operationalMode`, `inferenceLatencyMs`.
- `POST /api/predictions/validated-explain` — Attaches M7 Gemini narrative strictly bounded to verified prediction JSON with zero PII.
- `GET /api/predictions/shadow-summary` — Returns shadow counts, seeded-issue exclusion counts, and preserved DQN `0/50` `INSUFFICIENT_DATA` gate.
