# 07. Backend Integration & Security Test Verification Summary

| Regression Suite | Executed | Passed | Failed | Key Verified Controls |
|---|---:|---:|---:|---|
| `test-m14b-research-verification.js` | 7 | 7 | 0 | `hist-*-double-dqn-v1` registry governance, 401/403/200 RBAC, bad input 400, domain abstention, 0-budget mask, 503 daemon failure, zero DB writes |
| `test-m14-dqn-validation.js` | 7 | 7 | 0 | `0/50` & `49/50` production DQN block, lifecycle invalid transition 400, source isolation, action masking |
| `test-m10-inference-lifecycle.js` | 30 | 30 | 0 | 4-layer consistency, missing file/tampered SHA-256 startup block, timeout/Gemini degradation, provenance isolation |
| `test-security-hardening.js` | 9 | 9 | 0 | `validateEnv` production secret enforcement, Helmet CSP, JWT tampering, RBAC, spoofed XFF HTTP 429 throttle |
| **Total Verified Suite Count** | **53** | **53** | **0** | **100% pass after all Phase 4 & 7 code hardening fixes** |
