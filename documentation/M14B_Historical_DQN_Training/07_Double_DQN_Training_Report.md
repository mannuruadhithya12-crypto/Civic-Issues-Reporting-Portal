# 07. Double DQN & Dueling Double DQN Training Report

- **Hardware Runtime:** Python `3.14.6`, `2.13.0+cpu` (`device=cpu`, `5` parallel seed workers). Note: System GPU `RTX 4060 8GB` is present; Python 3.14 runtime uses CPU wheel for compact `16->128->128->7` MLP throughput.

## BBMP Results (Pilot HP: `lr=0.0003`, `gamma=0.96`, `batch=64`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `8.3916 ± 0.4726` (Rule-Based: `4.7078`)
- **Best Seed (`42`) Holdout Reward:** `8.8 ± 1.0752` | Backlog Reduction: `95.25%` | SLA: `65.5%` | Mean Cost: `16139.67` | Total 5-Seed Wall Time: `764.43s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 13.2165 | 8.3549 | 13.5794 | 0.19449 | 8.8 ± 1.0752 | 153.72 |
| 101 | 12.9756 | 7.6587 | 14.0948 | 0.17814 | 8.4491 ± 1.0446 | 155.04 |
| 202 | 13.1886 | 7.1545 | 13.1657 | 0.18556 | 8.9926 ± 1.0308 | 151.04 |
| 303 | 12.5572 | 7.9609 | 14.0406 | 0.19943 | 7.7675 ± 1.0671 | 152.49 |
| 404 | 12.7123 | 7.8378 | 14.2291 | 0.19739 | 7.9487 ± 1.0019 | 152.14 |

## NYC Results (Pilot HP: `lr=0.001`, `gamma=0.98`, `batch=128`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `14.7784 ± 0.0704` (Rule-Based: `13.7469`)
- **Best Seed (`202`) Holdout Reward:** `14.7658 ± 0.2233` | Backlog Reduction: `98.91%` | SLA: `83.72%` | Mean Cost: `5241.33` | Total 5-Seed Wall Time: `383.22s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 14.1585 | 8.4901 | 14.7423 | 0.21875 | 14.6586 ± 0.2372 | 77.37 |
| 101 | 14.1603 | 9.2015 | 14.2755 | 0.21597 | 14.7799 ± 0.2186 | 78.94 |
| 202 | 14.3012 | 8.8477 | 14.2644 | 0.25981 | 14.7658 ± 0.2233 | 75.64 |
| 303 | 14.2356 | 8.8386 | 14.4294 | 0.21864 | 14.8728 ± 0.2286 | 74.71 |
| 404 | 14.1889 | 8.5609 | 14.3564 | 0.23495 | 14.8148 ± 0.2014 | 76.56 |


# Dueling Double DQN Appendix

- **Hardware Runtime:** Python `3.14.6`, `2.13.0+cpu` (`device=cpu`, `5` parallel seed workers). Note: System GPU `RTX 4060 8GB` is present; Python 3.14 runtime uses CPU wheel for compact `16->128->128->7` MLP throughput.

## BBMP Results (Pilot HP: `lr=0.0003`, `gamma=0.96`, `batch=64`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `8.2079 ± 0.6296` (Rule-Based: `4.7078`)
- **Best Seed (`42`) Holdout Reward:** `9.4064 ± 1.027` | Backlog Reduction: `95.0%` | SLA: `64.15%` | Mean Cost: `15276.0` | Total 5-Seed Wall Time: `962.04s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 13.592 | 8.8044 | 13.779 | 0.18461 | 9.4064 ± 1.027 | 191.53 |
| 101 | 12.4276 | 7.5357 | 14.2482 | 0.19177 | 7.6602 ± 1.0934 | 194.9 |
| 202 | 13.1607 | 7.3044 | 13.2463 | 0.19767 | 8.0357 ± 1.1107 | 189.75 |
| 303 | 12.8229 | 7.9219 | 14.1983 | 0.18604 | 7.7431 ± 1.1124 | 193.3 |
| 404 | 12.7987 | 7.37 | 14.2181 | 0.20299 | 8.1941 ± 1.0591 | 192.56 |

## NYC Results (Pilot HP: `lr=0.001`, `gamma=0.98`, `batch=128`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `14.648 ± 0.1596` (Rule-Based: `13.7469`)
- **Best Seed (`101`) Holdout Reward:** `14.6504 ± 0.2212` | Backlog Reduction: `99.32%` | SLA: `86.92%` | Mean Cost: `8375.33` | Total 5-Seed Wall Time: `465.98s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 14.2044 | 8.5683 | 14.6933 | 0.21673 | 14.8175 ± 0.2462 | 93.62 |
| 101 | 14.2394 | 9.3265 | 14.6286 | 0.21106 | 14.6504 ± 0.2212 | 94.3 |
| 202 | 14.0723 | 8.9273 | 14.6651 | 0.24334 | 14.7846 ± 0.2156 | 92.88 |
| 303 | 13.9479 | 8.4245 | 14.1305 | 0.22956 | 14.3666 ± 0.2132 | 92.37 |
| 404 | 14.1397 | 8.6369 | 14.0996 | 0.24873 | 14.6207 ± 0.2349 | 92.81 |
