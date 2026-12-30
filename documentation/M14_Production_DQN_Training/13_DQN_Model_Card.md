# 13. CivicConnect DQN Model Card

- **Model Family:** Masked Dense Q-Network (`7 -> 64 -> 64 -> 12`, Huber loss, hard target sync)
- **Production Model Status:** **`NOT_TRAINED` / `INSUFFICIENT_DATA`** (`0/50` genuine transitions)
- **Simulation Prototype Artifact:** `server/ml/models/prototype_sim_dqn_v1` (`PROTOTYPE_ONLY — SIMULATION_TRAINED — NOT_PRODUCTION_APPROVED`)
- **Production Eligible:** **`false`**
- **Autonomous Execution Allowed:** **`false`** (Advisory shadow mode requires explicit human review & approval)
- **Intended Constraints:** Category & resource availability masking strictly mandatory; out-of-distribution campus/rural KARE or unverified records prohibited.
