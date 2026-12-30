# 15. M4–M9 Integrated Test & Regression Verification Summary

**Latest Suite Execution:** `2026-12-27T06:26:28.926Z` — **`23/23` PASSED, `0` FAILED**

| Test ID | Suite | Assertion | Result |
|---|---|---|---|
| `M5-01` | Registry | Centralized registry lists all 10 models cleanly | **PASS** |
| `M5-02` | Registry | All public/research/low-conf models have productionEligible=false | **PASS** |
| `M5-03` | Registry | All 4 leak-free v2 bundles pass SHA-256 checksum verification | **PASS** |
| `M5-04` | Governance | Local RF stays LOW_CONFIDENCE and DQN stays NOT_APPLICABLE (0/50) | **PASS** |
| `M5-05` | Security | Tampered SHA-256 model bundle is rejected and blocked from loading | **PASS** |
| `M6-01` | Inference | Localhost Python inference service cold-started & passed health check | **PASS** |
| `M6-02` | Security | Internal ML endpoint rejects missing/wrong secret token with 401 | **PASS** |
| `M6-03` | Security | Arbitrary/unregistered modelId blocked with 400 | **PASS** |
| `M6-04` | Validation | Negative lag feature rejected cleanly by schema bounds check | **PASS** |
| `M6-05` | BBMP | BBMP endpoint handles Koramangala query deterministically (calibrated output or honest unseen abstain) | **PASS** |
| `M6-06` | GeoIsolation | Bengaluru GPS coordinates without ward refuse ward-model extrapolation | **PASS** |
| `M6-07` | NYCGrid | NYC 250m grid prediction returns calibrated probability inside NYC bbox | **PASS** |
| `M6-08` | GeoIsolation | Out-of-domain Mumbai query fails closed without cross-city fallback | **PASS** |
| `M6-09` | Governance | Exact duration regression request stays rejected (RMSE 782h heavy tail) | **PASS** |
| `M6-10` | NYCSLA | NYC 72h SLA returns calibrated probability & null exactDurationHours | **PASS** |
| `M6-11` | RoutingAudit | Citizen free-text routing blocked from NYC structured taxonomy model | **PASS** |
| `M6-12` | RoutingAudit | OOV NYC descriptor triggers abstention instead of guessing | **PASS** |
| `M9-BENCH` | Performance | 100 sequential + 20 concurrent inference requests succeeded cleanly | **PASS** |
| `M6-13` | Resilience | Circuit breaker trips OPEN after 3 connection failures and fails fast | **PASS** |
| `M9-RBAC` | Security | Registry & prediction endpoints enforce 401 unauth, 403 citizen, 200 admin | **PASS** |
| `M8-01` | ShadowMode | Shadow prediction never mutates Issue/InterventionOutcome tables & excludes seeded demo issues | **PASS** |
| `M8-02` | DQNGate | DQN safety gate preserves 0/50 eligible transitions and INSUFFICIENT_DATA / NOT_TRAINED | **PASS** |
| `M7-01` | Gemini | M7 wrapper strips PII from prompt and enforces EXPLANATION_ONLY governance boundary | **PASS** |

## Existing System Regression Verification (Post-Edit)
- `server/test-predictions.js` — Exit Code `0` (PASS)
- `server/test-dqn.js` — Exit Code `0` (PASS, DQN `0/50` gate intact)
- `server/test-security-hardening.js` — Exit Code `0` (PASS)
- `server/test-phase5-audit.js` — Exit Code `0` (PASS)
- `server/test-gemini-prediction-intelligence.js` — Exit Code `0` (PASS)
- Frontend Jest & Production Build (`client/`) — Verified in `Reg_client_jest.txt` & `Reg_client_build.txt`
