# 12. Model Registry & Read-Only Shadow Integration Report

- **Saved Research Artifacts (`server/ml/models/historical_dqn_research/`):** `BBMP_DQN`, `BBMP_DoubleDQN`, `BBMP_DuelingDoubleDQN`, `NYC_DQN`, `NYC_DoubleDQN`, `NYC_DuelingDoubleDQN` (preserving untouched `prototype_sim_dqn_v1`).
- **Registered Research Models in `server/ml/registry/modelRegistry.json`:**
  - `hist-bbmp-double-dqn-v1` (`modelType: DOUBLE_DQN`, `trainingSource: HISTORICAL_DATA_DRIVEN_SIMULATION`, `approvalStatus: RESEARCH_VALIDATED`, `productionEligible: false`, `executionAllowed: false`)
  - `hist-nyc-double-dqn-v1` (`modelType: DOUBLE_DQN`, `trainingSource: HISTORICAL_DATA_DRIVEN_SIMULATION`, `approvalStatus: RESEARCH_VALIDATED`, `productionEligible: false`, `executionAllowed: false`)
- **Production Safety Preserved:** `civicconnect-dqn-v1` remains at `0/50` eligible genuine transitions (`INSUFFICIENT_DATA`).
