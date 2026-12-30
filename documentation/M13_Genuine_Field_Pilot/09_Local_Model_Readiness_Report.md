# 09. KARE Geographic Domain Validation & Local Model Readiness

- **Bengaluru BBMP Model (`bbmp-ward-surge-v2`):** **`OUT_OF_GEOGRAPHIC_DOMAIN`** for KARE (`lat ~9.575, lon ~77.680`). Ward substitution is explicitly blocked by `server/services/modelRouterService.js`.
- **NYC Spatial Grid Model (`nyc-grid-risk-v2`) & NYC SLA Model (`nyc-sla-72h-v2`):** **`OUT_OF_GEOGRAPHIC_DOMAIN`** for KARE.
- **Local CivicConnect Random Forest (`civicconnect-rf-local-v1`):** Retains **`LOW_CONFIDENCE`** (`productionEligible = false`, `0` verified KARE samples currently).
- **Retraining Readiness Verdict:** **`INSUFFICIENT_DATA`** — achieving 30 single-day pilot reports on 30 Dec 2026 will establish initial field inventory, not 12+ weeks of chronological forecasting support.
