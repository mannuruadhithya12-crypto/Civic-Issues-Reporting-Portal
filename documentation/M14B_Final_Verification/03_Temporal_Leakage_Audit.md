# 03. Temporal Leakage & Causal Sequencing Audit

1. **Zero Split Overlap:** Verified `train_end_max < val_start_min` and `val_end_max < test_start_min` in both BBMP (`2024-06-24 < 2024-07-15 .. 2025-05-12 < 2025-07-14`) and NYC (`2023-12-25 < 2024-01-08 .. 2024-12-02 < 2025-01-06`).
2. **Pre-Action State Isolation:** `HistoricalCivicEnv._build_obs()` reads strictly `lag_1w`, `roll_4w_sum`, `roll_12w_sum`, `roll_4w_max`, `growth`, `pred_surge_prob` (computed from lag features only), `risk_prior`, `week_of_year`, plus simulated `open_backlog`, `backlog_age`, `worker_reserve`, `remaining_budget`, and `step_idx`. `ep['arrivals'][t]` is revealed **only inside `step(a)` after action selection**.
3. **Train-Only Preprocessing:** Unseen wards (`19`) and unseen grids (`356`) were excluded from Train mean/percentile/SLA computations (`tr_seen_m = tr_m & ~is_unseen_unit`), eliminating spatial target memorization.
