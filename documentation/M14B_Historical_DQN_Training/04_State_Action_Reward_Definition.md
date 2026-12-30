# 04. Normalized State Space, Action Catalogue & Reward Formulation

- **State Schema (`state-hist-v2`, 16 continuous features in `[0, 1]`):** open backlog, prev-week arrivals, pair Train frequency, 4-week rolling demand, 12-week rolling demand, category share, 4-week peak recurrence, simulated backlog age, in-domain v2 surge probability, validated risk prior, worker capacity ratio, remaining budget ratio, department workload ratio, cyclical week sine/cosine, and normalized episode progress.
- **Versioned Municipal Action Catalogue (`action-hist-v2`, 7 discrete actions):**
  0. `MAINTAIN_BASELINE` (workers=1, cost=0, clearance=1.00x)
  1. `ASSIGN_EXTRA_WORKERS` (workers=3, cost=6000, boost=+3.5, clearance=1.45x)
  2. `PRIORITIZE_CATEGORY_TRIAGE` (workers=2, cost=3500, boost=+1.8, clearance=1.25x, sla=+0.24)
  3. `SCHEDULE_PREVENTIVE_MAINT` (workers=2, cost=5000, boost=+1.4, preventive_damping=0.26)
  4. `ALLOCATE_INSPECTION_CAPACITY` (workers=1, cost=1500, boost=+1.1, clearance=1.16x)
  5. `REALLOCATE_DEPT_RESOURCES` (workers=3, cost=4500, boost=+2.9, clearance=1.36x)
  6. `SCHEDULE_TARGETED_INTERVENTION` (workers=5, cost=12000, boost=+5.5, clearance=1.80x)
- **Non-Hackable Reward:** Prior standing backlog decrement can only count once when leaving the queue; budget cap (`36,000`) forces temporal pacing instead of constant heavy action `6`; unmasked constraint violations incur `-5.0` penalty.
