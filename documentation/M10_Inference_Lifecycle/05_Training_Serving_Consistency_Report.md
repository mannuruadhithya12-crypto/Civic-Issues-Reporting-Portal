# 05. Training-Serving Consistency & Feature Parity Report (M10.4)

- **Resolved Skew Defect (`DEF-M10-06`):** Independent inspection of `bbmp_ward_category_weekly.csv.gz` and `nyc_grid_category_weekly.csv.gz` proved offline growth features use `lag_1w / lag_2w` (when `lag_2w > 0`), whereas initial server defaults used `lag_1w - lag_2w`. Updated both `inference_service.py` and `runtimeFeaturePipeline.js`.
- **Gold Verification (`Koramangala | Solid Waste (Garbage) Related | 2025-10-06`):**
  - **Runtime Feature Pipeline Match:** All 12 engineered numeric/calendar features matched offline pandas CSV rows to `< 1e-3` (`growth_1w_vs_prev1w = 0.1429`).
  - **4-Layer Prediction Agreement (`T-M10-01` & `T-M10-02`):** Direct Python Joblib (`0.7809`) == Python HTTP Service == Node Router == Express `/api/predictions/validated-predict` (`< 1e-4` delta).
  - **NYC 250m Grid Gold Check:** Direct Python (`0.0408`) == Express `/api/predictions/validated-predict` (`PASS`).
