# 03. Historical Data-Driven RL Environment Architecture (`hist-env-v2`)

- **Implementation:** [historical_env.py](file:///D:/CSP-V2/Civic-Issues-Reporting-Portal/server/ml/rl_research/historical_env.py)
- **Domain Separation:** Separate BBMP Ward Environment (v2 RF Bengaluru surge probability, zero NYC leakage) and NYC 250m Grid Environment (v2 XGB grid risk + Train NYC censoring-aware SLA survival).
- **Causal Decision Sequencing:** At week `t`, `state(t)` contains ONLY lagged historical observations (`<= t-1`), backlog carried from `t-1`, and current remaining budget/workers. Real historical arrivals `arrivals[t]` are revealed **only after** action `a_t` is selected and resource constraints are checked.
- **Horizon & Resource Budget:** `12` consecutive weeks per episode, `36,000` budget units (nominal), `6` weekly worker capacity units with heavy-shift fatigue carryover.
