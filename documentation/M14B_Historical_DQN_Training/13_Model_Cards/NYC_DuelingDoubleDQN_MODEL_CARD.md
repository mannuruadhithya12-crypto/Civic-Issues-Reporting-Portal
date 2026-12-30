# Model Card — NYC_DuelingDoubleDQN

- **Model ID:** `hist-nyc_duelingdoubledqn-v1`
- **Algorithm:** `DUELING_DOUBLE_DQN`
- **Domain Scope:** `NYC` (`NYC 250m Grids`)
- **Training Source:** `HISTORICAL_DATA_DRIVEN_SIMULATION`
- **Production Eligible:** `false` (Research & Read-Only Shadow Evaluation ONLY; never satisfies >=50 genuine municipal transition gate)
- **Best Validation Episode:** `300` (Seed `101`)
- **Cross-Seed Holdout Mean Reward (5 seeds):** `14.648 ± 0.1596`
- **Best-Seed Holdout Reward:** `14.6504 ± 0.2212` (Rule-Based: `13.7469`)
- **Holdout Backlog Reduction:** `99.32%` | **Holdout SLA Compliance:** `86.92%`
- **Invalid Action / Violation Rate:** `0.0` / `0.0`
