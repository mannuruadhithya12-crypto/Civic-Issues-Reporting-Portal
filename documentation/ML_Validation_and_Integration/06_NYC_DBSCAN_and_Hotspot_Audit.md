# 06. NYC Spatial Persistence & DBSCAN Sensitivity Audit

![NYC Hotspot Capture Curve](Evaluation_Charts/03_NYC_Hotspot_Capture_Curve.png)

- **Ranked Universe:** `11,151` unique 250m NYC grids ranked strictly by **2022–2024 historical counts** (zero 2025 leakage) evaluated on `2,635,448` 2025 incidents:
  - Top 1% (`111` grids): `12.37%` captured (PAI `12.37x`)
  - Top 5% (`557` grids): `27.28%` captured (PAI `5.46x`)
  - Top 10% (`1115` grids): `39.78%` captured (PAI `3.98x`)
  - Top 20% (`2230` grids): `58.6%` captured (PAI `2.93x`)
- **DBSCAN Haversine Sensitivity (15,000 top grids, `min_samples=5`):**
  - `eps=250m`: `0` clusters, `100.0%` noise (grid centroids spaced ~250m–350m cannot link cleanly at 250m)
  - `eps=500m`: **`13` clusters, `0.77%` noise** (matches frozen benchmark report cleanly)
  - `eps=750m`: `5` clusters, `0.18%` noise (over-merges Manhattan/Brooklyn corridors)
- Bengaluru remains strictly ward-level due to missing raw GPS coordinates in the public BBMP dump.
