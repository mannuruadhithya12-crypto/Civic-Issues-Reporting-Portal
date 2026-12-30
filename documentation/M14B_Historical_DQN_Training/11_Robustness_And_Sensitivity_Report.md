# 11. Robustness & Sensitivity Stress-Test Report (Phase 10)

| City | Stress Scenario | Episodes | Best RL Reward | Rule-Based Reward | Delta (RL - Rule) | RL SLA % | Rule SLA % | Violations |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| BBMP | Nominal Holdout | 600 | 8.8988 | 4.903 | +3.9958 | 65.34% | 60.97% | 0.0 |
| BBMP | Demand Surge (+50%) | 600 | 1.2064 | -0.5088 | +1.7152 | 58.79% | 54.21% | 0.0 |
| BBMP | Worker Shortage (-40%) | 600 | 0.3447 | -3.8835 | +4.2282 | 60.61% | 56.74% | 0.0 |
| BBMP | Budget Crunch (-40%) | 600 | 3.9132 | -0.5294 | +4.4426 | 62.79% | 58.13% | 0.0 |
| BBMP | Peak Demand Quartile | 400 | -18.3668 | -25.9521 | +7.5853 | 53.41% | 46.07% | 0.0 |
| BBMP | Effectiveness Conservative (0.6x) | 600 | 2.504 | 1.3113 | +1.1927 | 61.08% | 58.28% | 0.0 |
| BBMP | Effectiveness Optimistic (1.4x) | 600 | 12.7153 | 6.8559 | +5.8594 | 69.23% | 63.1% | 0.0 |
| BBMP | Missing Input Features (20%) | 600 | 7.414 | 4.873 | +2.5410 | 63.93% | 60.7% | 0.0 |
| BBMP | Rare Categories Only | 18 | 11.7397 | 11.7876 | -0.0479 | 80.56% | 80.56% | 0.0 |
| BBMP | Unseen Wards/Grids Generalization | 177 | 3.1768 | -0.1734 | +3.3502 | 60.6% | 56.77% | 0.0 |
| BBMP | Cost-Sensitive Reward (2x cost) | 600 | 9.4101 | 4.5952 | +4.8149 | 65.34% | 60.97% | 0.0 |
| NYC | Nominal Holdout | 600 | 14.3315 | 13.6865 | +0.6450 | 84.33% | 84.27% | 0.0 |
| NYC | Demand Surge (+50%) | 600 | 13.4142 | 12.7464 | +0.6678 | 76.93% | 76.35% | 0.0 |
| NYC | Worker Shortage (-40%) | 600 | 11.8018 | 11.0397 | +0.7621 | 75.82% | 76.91% | 0.0 |
| NYC | Budget Crunch (-40%) | 600 | 13.6933 | 12.8875 | +0.8058 | 84.1% | 83.67% | 0.0 |
| NYC | Peak Demand Quartile | 400 | 17.5219 | 11.6884 | +5.8335 | 75.14% | 73.49% | 0.0 |
| NYC | Effectiveness Conservative (0.6x) | 600 | 13.5789 | 13.1526 | +0.4263 | 83.49% | 83.67% | 0.0 |
| NYC | Effectiveness Optimistic (1.4x) | 600 | 14.6568 | 13.9041 | +0.7527 | 84.86% | 84.58% | 0.0 |
| NYC | Missing Input Features (20%) | 600 | 13.9743 | 13.6179 | +0.3564 | 84.62% | 83.74% | 0.0 |
| NYC | Rare Categories Only | 291 | 13.3398 | 13.4712 | -0.1314 | 89.98% | 90.17% | 0.0 |
| NYC | Unseen Wards/Grids Generalization | 203 | 14.066 | 12.6809 | +1.3851 | 84.08% | 82.21% | 0.0 |
| NYC | Cost-Sensitive Reward (2x cost) | 600 | 15.1667 | 14.1025 | +1.0642 | 84.33% | 84.27% | 0.0 |
