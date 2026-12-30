# 06. Model Routing & Domain Restrictions (M10.5)

- `bbmp-ward-surge-v2`: Accepts valid Bengaluru administrative wards (` Koramangala`, etc.); rejects GPS-only coordinate extrapolation (`WARD_RESOLUTION_REQUIRED`) and unseen wards/categories (`ABSTAINED`). Remains `SHADOW_MODE_ELIGIBLE` (`productionEligible: false`).
- `nyc-grid-risk-v2`: Accepts only NYC bounding box coordinates `[40.48..40.92, -74.26..-73.70]` & NYC categories; fails closed on Bengaluru/Chennai/Mumbai (`OUT_OF_DOMAIN`). Remains `RESEARCH_VALIDATED` (`productionEligible: false`).
- `nyc-sla-72h-v2`: Scoped to NYC 311 agencies under uniform 72h empirical threshold; exact closure-hour regressor stays permanently disabled (`MODEL_NOT_APPROVED`).
- `nyc-structured-routing-v2`: Scoped as `STRUCTURED_INTAKE_ROUTING`; refuses free-text citizen complaints (`NOT_APPLICABLE`) and abstains on OOV descriptors (`ABSTAINED`).
- `civicconnect-rf-local-v1` & `civicconnect-dqn-v1`: Preserved honestly as `LOW_CONFIDENCE` and `INSUFFICIENT_DATA` (`0/50`).
