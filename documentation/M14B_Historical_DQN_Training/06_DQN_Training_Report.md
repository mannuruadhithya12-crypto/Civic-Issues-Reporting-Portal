# 06. Standard DQN Multi-Seed Training Report

- **Hardware Runtime:** Python `3.14.6`, `2.13.0+cpu` (`device=cpu`, `5` parallel seed workers). Note: System GPU `RTX 4060 8GB` is present; Python 3.14 runtime uses CPU wheel for compact `16->128->128->7` MLP throughput.

## BBMP Results (Pilot HP: `lr=0.0003`, `gamma=0.96`, `batch=64`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `8.0679 ± 0.4871` (Rule-Based: `4.7078`)
- **Best Seed (`404`) Holdout Reward:** `8.0779 ± 1.0001` | Backlog Reduction: `94.32%` | SLA: `65.2%` | Mean Cost: `17163.0` | Total 5-Seed Wall Time: `935.58s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 12.9035 | 8.3499 | 13.6862 | 0.19013 | 8.6257 ± 1.0627 | 187.45 |
| 101 | 12.9143 | 7.6587 | 14.1794 | 0.17905 | 8.5034 ± 1.0452 | 190.0 |
| 202 | 12.5405 | 7.1504 | 13.105 | 0.20062 | 7.2644 ± 1.1413 | 184.82 |
| 303 | 12.7261 | 7.9647 | 14.2108 | 0.18922 | 7.8682 ± 1.1182 | 187.28 |
| 404 | 13.3359 | 7.8378 | 14.1335 | 0.20427 | 8.0779 ± 1.0001 | 186.03 |

## NYC Results (Pilot HP: `lr=0.001`, `gamma=0.98`, `batch=128`, `1,200 eps x 5 seeds`)
- **Cross-Seed Holdout Mean Reward:** `14.7354 ± 0.1277` (Rule-Based: `13.7469`)
- **Best Seed (`404`) Holdout Reward:** `14.7922 ± 0.2157` | Backlog Reduction: `98.96%` | SLA: `83.58%` | Mean Cost: `4929.33` | Total 5-Seed Wall Time: `550.98s`

| Seed | Val Reward | Initial 100-Ep | Final 100-Ep | Final Huber Loss | Holdout Mean ± CI95 | Runtime (s) |
|---:|---:|---:|---:|---:|---:|---:|
| 42 | 14.1889 | 8.4787 | 14.7407 | 0.21995 | 14.7655 ± 0.2423 | 110.39 |
| 101 | 14.1869 | 8.9973 | 14.8274 | 0.23031 | 14.8789 ± 0.2049 | 111.61 |
| 202 | 14.2714 | 8.835 | 14.3816 | 0.24708 | 14.7433 ± 0.2304 | 109.33 |
| 303 | 14.117 | 8.8363 | 14.3202 | 0.21999 | 14.4973 ± 0.2316 | 109.32 |
| 404 | 14.2983 | 8.5609 | 14.49 | 0.23559 | 14.7922 ± 0.2157 | 110.33 |
