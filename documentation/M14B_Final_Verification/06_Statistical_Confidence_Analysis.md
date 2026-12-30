# 06. Statistical Significance & Confidence Interval Analysis

*(Note: M14's synthetic single-step reward `27.423` is NOT directly comparable to M14B's 12-week constrained historical reward scale due to distinct horizon, cost penalty, and bounded backlog dynamics.)*

## Best Checkpoint Paired Episode Tests (Full 2,000 Holdout Episodes)
- **BBMP Double DQN vs Rule-Based:** Mean diff = **`+4.0738`**, 95% CI `[3.6106, 4.537]`, paired `t` p = `2.9008e-62`, Wilcoxon p = `6.3574e-59`, Cohen's `d = 0.3857` (**Statistically significant vs Rule-Based, Random, and HistFreq**).
- **NYC Double DQN vs Rule-Based:** Mean diff = **`+1.2341`**, 95% CI `[1.0076, 1.4605]`, paired `t` p = `5.8705e-26`, Wilcoxon p = `2.6758e-33`, Cohen's `d = 0.2389` (**Statistically significant vs baselines**).

## Honest Cross-Seed Comparison Among Deep RL Algorithms (n = 5 Seeds)
- **BBMP (`n=5` seeds):** Double DQN (`8.3916 ± 0.4726`) vs Standard DQN (`8.0679 ± 0.4871`), paired `t` p = **`0.4137`**; vs Dueling (`8.2079 ± 0.6296`), p = **`0.5732`**.
- **NYC (`n=5` seeds):** Double DQN (`14.7784 ± 0.0704`) vs Standard DQN (`14.7354 ± 0.1277`), paired `t` p = **`0.6502`**; vs Dueling (`14.6480 ± 0.1596`), p = **`0.3093`**.
- **Scientific Interpretation:** All three deep RL algorithms strongly outperform static, random, and heuristic baselines under historical budgets (`p < 1e-10`). However, across `n=5` seeds, **Double DQN's numerical lead over Standard DQN and Dueling Double DQN is small and NOT statistically significant at alpha=0.05** (`p > 0.05`); Double DQN is selected primarily for lowest NYC cross-seed variance (`std=0.0704`) and theoretical overestimation mitigation.
