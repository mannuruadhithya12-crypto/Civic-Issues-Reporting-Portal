# 08. Controlled Isolated Simulation DQN Benchmark Report

> **Classification:** **`PROTOTYPE_ONLY — SIMULATION_TRAINED — NOT_PRODUCTION_APPROVED`** (`productionEligible = False`)

- **Random Seed:** `20261227` | **Train / Eval Split:** `86` / `50` scenarios (`150` episodes)
- **Measured Runtime:** `943 ms`
- **Replay Buffer Utilization:** `1.5%` (`150 / 10,000`) | **Final Epsilon:** `0.4715` | **Final Huber Loss:** `6.7162`
- **Reward Trajectory:** Initial 10-ep avg = `30.75` -> Final 10-ep avg = `29.42`
- **Saved Sandbox Artifact:** `server/ml/models/prototype_sim_dqn_v1` (`weightsSha256: f97a47aad00b9bbea5f727158eedef8fbb43ed73079a8f985afc9589b21881ff`)
- **Chart:** `Charts/M14_Simulation_DQN_Training_Chart.svg`

| Policy (Held-Out 60 Scenarios) | Scenarios | Mean Return | Invalid Action Rate | Constraint Violation Rate |
|---|---:|---:|---:|---:|
| `DQN_PROTOTYPE_SIMULATION` | 50 | **27.423** | 0 | 0 |
| `RULE_BASED_IMPACT_PER_COST_BASELINE` | 50 | **27.423** | 0 | 0 |
| `RANDOM_VALID_ACTION_BASELINE` | 50 | **26.757** | 0 | 0 |

*(These results verify algorithm execution mechanics in synthetic counterfactual simulation ONLY and provide zero proof of real municipal efficacy.)*
