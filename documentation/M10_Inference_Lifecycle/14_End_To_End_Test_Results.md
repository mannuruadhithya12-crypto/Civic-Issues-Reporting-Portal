# 14. M10 Complete Lifecycle & Regression Test Results

**M10 Suite (`server/test-m10-inference-lifecycle.js`):** **`30/30` PASSED, `0` FAILED** (`2026-12-27T06:45:09.744Z`)

| Test ID | Verification Class | Scenario | Status |
|---|---|---|---|
| `T-M10-01` | `REAL_ARTIFACT` | Compatible NYC/BBMP historical inference passes 4-layer consistency cleanly | **PASS** |
| `T-M10-02` | `REAL_ARTIFACT` | Shadow-mode BBMP & NYC 250m predictions match direct offline artifacts cleanly | **PASS** |
| `T-M10-03` | `REAL_ARTIFACT` | Missing historical operational records return honest zero/empty dataset state | **PASS** |
| `T-M10-04` | `REAL_ARTIFACT` | Insufficient genuine observations (<20 samples) preserves INSUFFICIENT_DATA | **PASS** |
| `T-M10-05` | `REAL_ARTIFACT` | Negative lag feature rejected cleanly by runtime validation | **PASS** |
| `T-M10-06` | `REAL_ARTIFACT` | Incomplete/mismatched feature schema caught before inference | **PASS** |
| `T-M10-07` | `REAL_ARTIFACT` | Runtime UTC ISO-week binning & growth ratio match offline pandas features to <1e-3 | **PASS** |
| `T-M10-08` | `REAL_ARTIFACT` | Unsupported category triggers explicit model abstention | **PASS** |
| `T-M10-09` | `REAL_ARTIFACT` | Unsupported geographic region fails closed as OUT_OF_DOMAIN | **PASS** |
| `T-M10-10` | `REAL_ARTIFACT` | NYC grid & SLA models refuse Bengaluru coordinates/queries explicitly | **PASS** |
| `T-M10-11` | `REAL_ARTIFACT` | Rejected exact-duration capability returns MODEL_NOT_APPROVED cleanly | **PASS** |
| `T-M10-12` | `FAULT_INJECTION` | Missing model artifact file on disk cleanly marked unavailable at startup | **PASS** |
| `T-M10-13` | `FAULT_INJECTION` | Invalid SHA-256 model checksum blocked cleanly from loading | **PASS** |
| `T-M10-14` | `MOCKED_FAULT_PATH` | Unavailable Python service degrades gracefully to MODEL_UNAVAILABLE without crashing | **PASS** |
| `T-M10-15` | `MOCKED_FAULT_PATH` | Python inference timeout returns TIMEOUT cleanly without hanging Express | **PASS** |
| `T-M10-16` | `UNIT_CONTRACT` | Invalid/NaN inference output rejected by outputValidatorService | **PASS** |
| `T-M10-17` | `REAL_ARTIFACT` | Classification abstention propagated with status=ABSTAINED | **PASS** |
| `T-M10-18` | `UNIT_CONTRACT` | Out-of-bounds calibrated probability (>1.0) rejected cleanly | **PASS** |
| `T-M10-19` | `MOCKED_FAULT_PATH` | Gemini unavailable preserves numeric model output with deterministic fallback | **PASS** |
| `T-M10-20` | `MOCKED_FAULT_PATH` | Gemini timeout degrades safely and preserves numeric prediction | **PASS** |
| `T-M10-21` | `MOCKED_GEMINI` | Unsupported Gemini claims (production-approved, cross-city, auto-dispatch) sanitized cleanly | **PASS** |
| `T-M10-22` | `UNIT_CACHE` | Changed model output invalidates stale cached explanation cleanly | **PASS** |
| `T-M10-30` | `UNIT_CACHE` | Identical output reuses cache while version bump invalidates cleanly | **PASS** |
| `T-M10-23` | `SECURITY` | Unauthenticated prediction request blocked with HTTP 401 | **PASS** |
| `T-M10-24` | `SECURITY` | Non-admin blocked from trace diagnostics (403); admin succeeds (200) | **PASS** |
| `T-M10-25` | `GOVERNANCE` | Shadow mode causes zero mutations to InterventionOutcome & enforces horizon-elapsed check | **PASS** |
| `T-M10-26` | `PROVENANCE` | Seeded demo & automated test fixtures excluded from genuine operational counts | **PASS** |
| `T-M10-27` | `PROVENANCE` | Public historical archive isolated separately from operational Issues | **PASS** |
| `T-M10-28` | `GOVERNANCE` | DQN safety gate blocked at 0/50 eligible transitions (INSUFFICIENT_DATA) | **PASS** |
| `T-M10-29` | `API_COMPAT` | Existing prediction overview & registry endpoints remain backward compatible | **PASS** |
