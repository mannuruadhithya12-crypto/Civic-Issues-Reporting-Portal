# 10. Independent Chronological Holdout Evaluation Report (Phase 9)

All agents were evaluated identically across `1,500` untouched holdout test trajectories (`BBMP >= 2025-07-14`, `NYC 2025`):

- **BBMP Best Agent:** `DOUBLE_DQN` — Cross-seed Holdout Mean Reward **`8.3916`** vs Rule-Based **`4.7078`**, Random Valid **`-1.019`**, and Historical Frequency **`-4.3337`**.
- **NYC Best Agent:** `DOUBLE_DQN` — Cross-seed Holdout Mean Reward **`14.7784`** vs Rule-Based **`13.7469`**, Random Valid **`8.0453`**, and Historical Frequency **`12.1298`**.
- **Constraint & Safety Probe:** Action masking yielded **`0.0` invalid action rate** and **`0.0` constraint violation rate** on holdout evaluation; active unmasked violation probe returned reward `-3.5300000000000002` (`flagged=True`).
- **Comparison vs. M14 Baseline:** Progressed from M14's 150-episode synthetic run (`27.423`, tied with Rule-Based `27.423`) to multi-step 12-week budget-constrained historical sequences exceeding Rule-Based, Historical-Frequency, and Random baselines across both independent cities over `5` random seeds.
