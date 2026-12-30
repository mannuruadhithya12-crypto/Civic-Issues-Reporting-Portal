# 04. Intervention Reward Function & Anti-Gaming Validation

- **Implemented Formula (`interventionController.js`):**
  - `riskReduction = beforeMetrics.riskScore - afterMetrics.riskScore`
  - `slaImprovement = beforeMetrics.slaRisk - afterMetrics.slaRisk`
  - `issueReduction = beforeMetrics.openIssues - afterMetrics.openIssues`
  - `reward.value = riskReduction + slaImprovement + issueReduction`
  - Logged companion signals: `recurrenceReduction`, `resourceEfficiency = 100 - (cost / 200)`
- **M14 Hardening Applied:**
  - Closed silent fake-improvement `catch` fallback when post-intervention measurements fail (`UNAVAILABLE_AFTER_METRICS` HTTP `400`).
  - Blocked `trainingEligible = true` unless linked `Issue` has `provenance = GENUINE_OPERATIONAL`, `isDemo !== true`, valid `ACTION_CATALOG` type, finite reward delta, and observation window elapsed (`delayHours >= RL_MIN_OBSERVATION_HOURS`).
- **Known Limitations:** `reward.value` sums multi-scale points directly without normalizing cost penalty inside `value`, and single-step (`done=true`) telemetry cannot isolate exogenous seasonal recovery from causal action effect.
