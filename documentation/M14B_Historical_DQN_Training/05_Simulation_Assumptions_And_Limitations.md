# 05. Simulation Assumptions, Limitations & Anti-Overclaiming Boundaries

1. **Counterfactual Action Effects:** Because historical BBMP and NYC logs do not record which CivicConnect discrete action was executed, action clearance multipliers (`1.00x..1.80x`) and preventive surge damping (`0..0.26`) represent parameterized engineering assumptions tested across `0.6x..1.4x` effectiveness sweeps.
2. **BBMP Timestamp Absence:** Bengaluru BBMP logs lack closure duration timestamps; BBMP base timely clearance (`0.65`) is constant rather than survival-estimated.
3. **Simulated vs. Genuine Field Production Gate:** Offline simulation metrics prove policy convergence under historical demand sequences only. They DO NOT establish real municipal efficacy and remain blocked from production auto-execution (`productionEligible = false`, `0/50` real transitions).
