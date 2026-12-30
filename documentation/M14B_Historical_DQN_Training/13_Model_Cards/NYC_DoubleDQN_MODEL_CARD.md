# Model Card — NYC_DoubleDQN

- **Model ID:** `hist-nyc_doubledqn-v1`
- **Algorithm:** `DOUBLE_DQN`
- **Domain Scope:** `NYC` (`NYC 250m Grids`)
- **Training Source:** `HISTORICAL_DATA_DRIVEN_SIMULATION`
- **Production Eligible:** `false` (Research & Read-Only Shadow Evaluation ONLY; never satisfies >=50 genuine municipal transition gate)
- **Best Validation Episode:** `900` (Seed `202`)
- **Cross-Seed Holdout Mean Reward (5 seeds):** `14.7784 ± 0.0704`
- **Best-Seed Holdout Reward:** `14.7658 ± 0.2233` (Rule-Based: `13.7469`)
- **Holdout Backlog Reduction:** `98.91%` | **Holdout SLA Compliance:** `83.72%`
- **Invalid Action / Violation Rate:** `0.0` / `0.0`
