# 10. Python ML Inference Deployment & Governance Report

- **Live Loopback Verification (`127.0.0.1:5055`):** `status = OK`, `memoryRssMb = 147.3 MB`, `pythonVersion = 3.14.6`, checksum-verified loaded bundles = `bbmp-ward-surge-v2`, `nyc-grid-risk-v2`, `nyc-sla-72h-v2`, `nyc-structured-routing-v2`.
- **Internal Auth (`M12-ML-SEC-01`):** Bad/missing `x-internal-ml-token` strictly rejected with **`HTTP 401`**. Production fallback dev token disabled when `NODE_ENV=production`.
- **Circuit Breaker & Timeout (`M12-ML-RESIL-01`):** Unreachable endpoint triggers `UNAVAILABLE` and trips circuit breaker (`CLOSED` -> `OPEN`), preserving Express availability.
- **Governance Restrictions Preserved (`modelRegistry.json`):** `totalModels = 10`, `productionEligible = false` across all models; DQN remains blocked at `0/50` (`INSUFFICIENT_DATA`).
