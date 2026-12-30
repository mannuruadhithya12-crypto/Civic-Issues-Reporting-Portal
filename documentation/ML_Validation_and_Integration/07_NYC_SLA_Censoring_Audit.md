# 07. NYC Closure-Delay (72h SLA) & Right-Censoring Audit

- **Total Cohort Audited:** `298,329` records (`295,086` closed + `3,243` open at observation cutoff).
- **Censoring Audit:**
  - Open tickets with age `<72h` at cutoff (ambiguous): **`11`** -> Excluded in `nyc-sla-72h-v2` so ambiguous cases never receive fabricated labels.
  - Open tickets with age `>=72h` (confirmed breach despite still open): **`3,232`** -> Included cleanly as true breach positives in `v2` (`1,046` in 2025 Test; censoring-aware `n=79,994`).
- **Binary 72h Classification (`nyc-sla-72h-v2`):** Test ROC-AUC **`0.95`**, PR-AUC **`0.8014`**, Calibrated F1 **`0.7378`**, ECE **`0.0054`**.
- **Exact Duration Regression Rejected:** v1 duration regressor (`MAE 170.75h`, `RMSE 782.23h`, `MedAE 2.83h`) is disabled in `v2` (`duration_regressor_rejected: true`).
