# 10. Read-Only Shadow Mode & Horizon Lifecycle Verification (M10.12)

- **Zero Side Effects (`T-M10-25`):** Shadow predictions never create assignments, alter official issue priorities, close complaints, or generate RL transitions.
- **Horizon-Elapsed Guard:** `evaluatePendingShadowOutcomes(refNow)` retains `PENDING_OUTCOME` until `createdAt + horizonDays` has elapsed.
- **Honest Insufficiency (`T-M10-27`):** After horizon elapses with `0` genuine `GENUINE_OPERATIONAL` observations (`SEEDED_DEMO`, `AUTOMATED_TEST`, and `PublicHistoricalIncident` excluded), status transitions to `INSUFFICIENT_DATA` (`realWorldAgreementRate: null`).
