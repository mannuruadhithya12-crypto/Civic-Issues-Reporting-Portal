# 01. M4 Independent Model Validation Report

**Audit Timestamp:** 2026-12-27T11:40:44.407126  
**Evidence Frozen Timestamp:** 2026-12-27T11:38:49.588642  
**Git Commit:** `c84fd37acb84ab82265530e80ac63ae7398763` (branch `main`)  
**Runtime Versions:** Python `3.14.6`, Node `v24.18.1`, scikit-learn `1.9.0`, XGBoost `3.4.1`, joblib `1.5.3`

## 1. Executive Summary
An independent audit (`server/ml/scripts/independent_model_validation.py`) loaded every frozen v1 `.joblib` model bundle after SHA-256 verification against `Frozen_Evidence_Manifest.json`, reproduced all previously reported test benchmarks with **0.0000 discrepancy**, audited temporal boundaries, universe-selection cutoffs, spatial persistence, closure-delay right-censoring, and feature leakage across 6 LinearSVC ablations, and trained leak-free calibrated **v2** artifacts (`D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\v2\`).

## 2. Key Audit Discoveries
1. **Future Universe-Selection Survivorship Bias (`41.4%` BBMP / `9.04%` NYC):** Original entity filters (`>=20` total for BBMP; `>=25` total for NYC) aggregated complaints across 2020–2026/2025 including Val/Test windows. Remediated in `v2` via strict pre-cutoff counts (`>=10` before `2024-07-01` for BBMP -> `1,880` pairs; `>=12` before `2024-01-01` for NYC -> `4,548` pairs) plus 7-day purge gaps.
2. **Severe Raw Probability Overconfidence:** Frozen v1 classifiers exhibited high calibration error (BBMP RF raw ECE `0.13445`, NYC XGB Grid raw ECE `0.20275`, NYC SLA XGB raw ECE `0.09823`). Fitting Isotonic calibration strictly on Validation outputs reduced v2 Test ECE to `0.02064` (BBMP RF), `0.0017` (NYC Grid), and `0.0054` (NYC SLA).
3. **Exact SLA Duration Regressor Rejected:** While binary 72h breach classification achieved ROC-AUC `0.9496` (and `0.9494` censoring-aware), exact hour regression suffered `MAE = 170.75h`, `RMSE = 782.23h` (heavy tail vs Median AE `2.83h`) and was formally rejected.
4. **99.92% LinearSVC Routing Scoped as Taxonomy Lookup (`98.58%` Purity):** In training data (`494` unique descriptors), **`98.58%` map 1-to-1 to a single agency**. Holding out 25% of unseen descriptors dropped Macro-F1 from `0.9976` to `0.8423`. Classified strictly as **`STRUCTURED_INTAKE_ROUTING`**.
5. **Governance & RL Gates Preserved Untouched:** Local CivicConnect Random Forest remains `LOW_CONFIDENCE` (`0` positive test cases, F1 `0.00`), and Production DQN remains `NOT_TRAINED` / `INSUFFICIENT_DATA` (`0/50` eligible transitions).
