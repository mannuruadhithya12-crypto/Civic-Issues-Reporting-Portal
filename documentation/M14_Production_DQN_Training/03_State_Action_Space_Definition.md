# 03. State Vector (`state-v1`) and Masked Action Space (`action-v1`) Specification

- **State Dimension:** `7` pre-action continuous features clipped to `[0, 1]`:
  1. `priorityScore` `[0..100]` (required)
  2. `riskScore` `[0..100]` (required)
  3. `slaRisk` `[0..100]`
  4. `openIssues` `[0..50]`
  5. `recurringCount` `[0..10]`
  6. `hotspotLevel` `[0..10]`
  7. `departmentWorkload` `[0..100]`
- **Action Dimension (`ACTION_CATALOG`):** `12` discrete deterministic intervention types.
- **Masking Rule:** `generateActionMask(category, availableResources)` masks out incompatible categories (`mask[i] = 0`) and unaffordable worker/vehicle/budget/hour actions before argmax (`mask == 0` shifted by `-1e9` in batch Bellman targets and excluded cleanly in `selectAction`).
