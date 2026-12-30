# 11. M15 Real-World Intervention Evaluation & Production Readiness Audit

- **Production RL Status:** **`BLOCKED / NOT_READY_FOR_PRODUCTION_RL`** (`0 / 50` genuine evaluated operational transitions).
- **Audited Lifecycle (`RECOMMENDED -> APPROVED -> EXECUTED -> EVALUATED`):**
  - Human approval strictly gated before execution (`400` if skipped).
  - Pre-execution `beforeMetrics` hardened in `interventionController.createIntervention()` to reject missing live metrics (`HTTP 400`) instead of silently writing placeholder `50/50/50` under `LIVE_DATA`.
  - Post-execution `afterMetrics` throws `UNAVAILABLE_AFTER_METRICS` (`HTTP 400`) if missing rather than fabricating positive outcome deltas.
  - `trainingEligible = true` requires ALL gates: linked issue `isDemo !== true && provenance === 'GENUINE_OPERATIONAL'`, known `ACTION_CATALOG` action, elapsed `>= RL_MIN_OBSERVATION_HOURS` (`1h` default minimum; longer municipal window recommended for M15 field trials), valid finite `LIVE_DATA` before/after snapshots, and `extractRealTransitions()` excludes `SIMULATION` & `MANUAL_ADMIN_ENTRY`.
- **Gate Governance Beyond 50 Transitions:** Reaching `50` transitions does NOT auto-enable `productionEligible = true`. Production training still requires passing `rlDataQualityService` diversity/leakage/duplicate thresholds, statistical effect validation, confounding review, and explicit human administrator sign-off.
