# 02. Data Leakage, Temporal Purge & Sampling Representativeness Audit

## 1. Cross-Split Overlap Matrix (Exact Pair-Week & Timestamp Separation)
| Dataset | Train -> Val Exact Overlaps | Val -> Test Exact Overlaps | Train -> Test Exact Overlaps | v2 Purge Buffer |
|---|---:|---:|---:|---|
| BBMP Weekly Panel | 0 | 0 | 0 | >= 7 days (`2024-07-01..14`, `2025-07-01..13`, tail >= `2026-11-30` dropped) |
| NYC 250m Grid Panel | 0 (Year <=2023) | 0 (Year 2024) | 0 (Year 2025) | >= 7 days (`2024-01-08` Val start, `2025-01-06` Test start) |
| NYC SLA Cohort | 0 (<=2023) | 0 (2024) | 0 (2025) | Strict chronological year cutoff; agency prior fitted Train-only in v2 |

## 2. Entity Universe Survivorship Audit
- **BBMP (`bbmp_ward_category_weekly.csv.gz`):** Out of `3208` active ward-category pairs across 2020–2026, **`1328` (`41.4%`)** had `<10` incidents before `2024-07-01`. Restricting strictly to the `1880` pre-cutoff pairs yielded purged Test F1 `0.7925` (ROC-AUC `0.9253`).
- **NYC 250m Grid (`nyc_grid_category_weekly.csv.gz`):** Out of `5,000` sampled pairs, **`452` (`9.04%`)** had `<12` incidents by `2023-12-31`. Pre-cutoff v2 (`4548` pairs) yielded calibrated Test F1 `0.6004` (ROC-AUC `0.8535`, PR-AUC `0.6443`).

## 3. Feature Leakage Controls Enforced in v2
- `OrdinalEncoder` fitted **strictly on Train** with `handle_unknown="use_encoded_value", unknown_value=-1`.
- `StandardScaler` & SLA `agency_prior` computed **strictly on Train**.
- `IsotonicRegression` calibrators & optimal F1 thresholds fitted **strictly on Validation**.
- All lag/rolling features computed solely from prior ISO weeks (`t-1..t-12`); zero target-derived features.
