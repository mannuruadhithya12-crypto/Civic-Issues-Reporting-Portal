# 02. Independent Dataset Integrity Audit

| Dataset | Source Records | Processed Weekly Rows | Train Split | Val Split | Holdout Split | Cached Holdout Eps | Unseen Units (2,000 / 1,500) | SHA-256 Verified |
|---|---:|---:|---|---|---|---:|---:|---|
| **BBMP** (`bbmp_ward_category_weekly.csv.gz`) | `1,316,505` | `745,590` | `349,262` (`<= 2024-06-24`) | `85,350` (`2024-07-15..2025-05-12`) | `135,360` (`>= 2025-07-14`) | `2,000` | `177 / 126` | `True` |
| **NYC** (`nyc_grid_category_weekly.csv.gz`) | `10,004,610` | `980,000` | `375,820` (`<= 2023-12-25`) | `208,335` (`2024-01-08..2024-12-02`) | `231,948` (`>= 2025-01-06`) | `2,000` | `203 / 144` | `True` |

- **NYC SLA Dataset (`nyc_sla_duration_clean.csv.gz`):** `298,329` rows (`3,243` right-censored). Train (`<=2023`) excluded `2` `<72h` uncertain open items and counted `1422` confirmed `>=72h` open breaches (`train_global_72h_breach_rate = 0.2498`).
- **BBMP Closure Timestamps:** `censoring_duration_used = False` — zero durations fabricated.
- **Cached vs. Evaluated Holdout Discrepancy Explanation:** `data_prep.py` deterministically sampled/capped `max_episodes = 2,000` for holdout testing (`test_episodes`), while `run_experiments.py` sliced `episodes[:1500]` to keep runtime bounded across 30 training runs (`75%` of cached holdout). Unseen unit share stayed balanced (`126/1500 = 8.4%` vs `177/2000 = 8.8%` BBMP; `144/1500 = 9.6%` vs `203/2000 = 10.2%` NYC). All 2,000 holdout episodes were independently audited in `M14B_Independent_Audit_Results.json`.
