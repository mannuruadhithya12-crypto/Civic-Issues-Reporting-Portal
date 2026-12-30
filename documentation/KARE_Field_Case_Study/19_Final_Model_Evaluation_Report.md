# 19. Final Model Evaluation Report (Predictive Intelligence & DQN RL)

**Project:** CivicConnect — AI-Powered Civic Issue Reporting and Municipal Intelligence Platform  
**Evaluation Date:** 2026-12-26  
**Random Forest Model Status:** **`LOW_CONFIDENCE`** *(Unchanged Honestly — Severe Minority Class Scarcity)*  
**Production DQN RL Model Status:** **`NOT_TRAINED`** (`INSUFFICIENT_DATA` — `0 / 50` Eligible Live Transitions; `NOT_EXECUTED`)

---

## 1. Phase F3 — Predictive Modeling Architecture & Multi-Model Empirical Comparison

### 1.1 Architecture Inspected
- **Target Label (`server/config/prediction.js` & `ml/datasetBuilder.js`):** Binary target `y = 1` iff at least `2` issues of the same category occur within `GRID_SIZE_METERS = 250 m` over the next `HORIZON_DAYS = 7` days `(cutoff, cutoff + 7d]`.
- **Feature Engineering (`server/services/featureEngineeringService.js`):** Strictly point-in-time `15`-feature vector within `500 m` prior to `cutoffDate` (`nearbyIssueCount`, `nearbyCategoryCount`, `issuesLast7Days/30/60/90`, `categoryIssuesLast7/30`, `recentGrowth`, `highSeverityCount`, `criticalSeverityCount`, `openIssuesAtCutoff`, `slaBreachesBeforeCutoff`, `dayOfWeek`, `month`). Zero future leakage confirmed.
- **Installed Dataset Ground Truth (`test` Local Fallback DB):** `76` seeded Bengaluru civic issues (`createdBy: admin@civic.gov`, spanning `2026-10-30` to `2026-12-25`) generated **`154` valid grid-time windows (`5` positive = `3.25%`, `149` negative = `96.75%`)**. *(Note: Earlier `metadata_v1.json` snapshot built `163` windows with `5` positives, leaving `0` test positives in its 80/20 split.)*

### 1.2 Chronological Expanding-Window Benchmark (Strict Post-Split Normalization, Zero Synthetic Data)

Five lightweight models supported by existing packages (`ml-random-forest`, `ml-matrix`/JS math) were evaluated across three strict chronological splits (`50%`, `65%`, `80%`) on the `154`-window dataset:

| Fold (Train / Test) | Model | TP | TN | FP | FN | Precision | Recall | F1 | Balanced Acc. | PR-AUC |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **50/50** (`77` [3 pos] / `77` [2 pos]) | Historical-Freq Heuristic (`catLast7 > 0`) | 1 | 58 | 17 | 1 | 0.0556 | 0.5000 | 0.1000 | 0.6367 | 0.0551 |
| **50/50** | Weighted Logistic Regression (L2, post-split Z) | 2 | 68 | 7 | 0 | **0.2222** | **1.0000** | **0.3636** | **0.9533** | **0.4167** |
| **50/50** | Random Forest (`ml-random-forest`, 50 trees) | 0 | 75 | 0 | 2 | 0.0000 | 0.0000 | **0.0000** | **0.5000** | 0.3250 |
| **50/50** | Decision Stump (`issuesLast30Days >= 2`) | 2 | 58 | 17 | 0 | 0.1053 | 1.0000 | 0.1905 | 0.8867 | 0.2250 |
| **50/50** | Majority Zero Baseline | 0 | 75 | 0 | 2 | 0.0000 | 0.0000 | 0.0000 | 0.5000 | N/A |
| **65/35** (`100` [3 pos] / `54` [2 pos]) | Historical-Freq Heuristic (`catLast7 > 0`) | 1 | 40 | 12 | 1 | 0.0769 | 0.5000 | 0.1333 | 0.6346 | 0.0935 |
| **65/35** | Weighted Logistic Regression | 2 | 48 | 4 | 0 | **0.3333** | **1.0000** | **0.5000** | **0.9615** | 0.5833 |
| **65/35** | Random Forest (50 trees) | 0 | 52 | 0 | 2 | 0.0000 | 0.0000 | **0.0000** | **0.5000** | 0.5000 |
| **65/35** | Decision Stump (`issuesLast30Days >= 2`) | 2 | 43 | 9 | 0 | 0.1818 | 1.0000 | 0.3077 | 0.9135 | **0.6429** |
| **80/20** (`123` [4 pos] / `31` [1 pos]) | Historical-Freq Heuristic (`catLast7 > 0`) | 1 | 24 | 6 | 0 | 0.1429 | 1.0000 | 0.2500 | 0.9000 | 0.2500 |
| **80/20** | Weighted Logistic Regression | 1 | 28 | 2 | 0 | **0.3333** | **1.0000** | **0.5000** | **0.9667** | 0.5000 |
| **80/20** | Random Forest (50 trees) | 0 | 30 | 0 | 1 | 0.0000 | 0.0000 | **0.0000** | **0.5000** | 0.5000 |
| **80/20** | Decision Stump (`issuesLast30Days >= 2`) | 1 | 24 | 6 | 0 | 0.1429 | 1.0000 | 0.2500 | 0.9000 | **1.0000** |

### 1.3 Scientific Conclusion & Public Historical Dataset Caveats
- **Why Unweighted Random Forest Scores `F1 = 0.00`:** Default `0.50` majority voting predicts `0` on every test window when minority prevalence is only `3.25%`, making accuracy (`96.3%–97.4%`) identical to the trivial zero-rate dummy while yielding `Balanced Accuracy = 0.5000`.
- **Why `LOW_CONFIDENCE` Remains Mandatory:** Even though post-split class-weighted Logistic Regression reached `F1 = 0.3636–0.5000` (`Balanced Accuracy = 0.95–0.97`), each chronological test fold contained only **`1–2` positive observations**, derived from seeded demonstration clusters rather than real citizen intake. Statistical power is insufficient to promote any predictor to `READY`.
- **Public Historical Data Exclusion:** The `50` records in `publichistoricalincidents` (`MUNICIPAL-311-HISTORICAL-2026`, `2026-07-16` to `2026-10-03`) are synthetic seeded historical fixtures (`City Open Data Portal`) without real-world pilot ground truth and remain strictly segregated.
- **Required Collection Plan:** Collect `>= 6–12 months` of continuous verified complaints in the live pilot zone (`>= 1,000+` georeferenced records, producing `>= 50` genuine positive chronological grid-windows with `>= 15` positives in holdout).

---

## 2. Phase F4 — Production DQN Reinforcement Learning Validation

| Readiness Criterion | Configured Minimum (`config/reinforcementLearning.js`) | Current Measured Value (`09_Database_Statistics.json`) | Gate Status |
|---|---:|---:|---|
| Genuine Eligible Transitions (`LIVE_DATA`) | `50` | **`0`** | **`FAIL (INSUFFICIENT_DATA)`** |
| Unique Valid Action Types | `2` | **`0`** | **`FAIL`** |
| Positive / Negative Rewards | `>= 5` pos / `>= 2` neg | **`0` / `0`** | **`FAIL`** |
| Category & Department Diversity | `>= 2` cat / `>= 2` dept | **`0` / `0`** | **`FAIL`** |
| Temporal Coverage | `>= 7` days | **`0` days** | **`FAIL`** |
| Feature Leakage & Critical Nulls | `false` / `0` | **`false` / `0`** | **`PASS`** |

- **Status Preserved:** `Production Model: NOT_TRAINED` | `Readiness: INSUFFICIENT_DATA` | `Production Training Execution: NOT_EXECUTED` (`POST /api/admin/rl/train` rejects cleanly with `HTTP 400`). No simulation or historical record has been converted to `LIVE_DATA`.

---

## 3. Approved Offline Training Extension — Public BBMP & NYC 311 Corpora (`2026-12-27`)

Following explicit user approval, all **applicable** offline models were trained on city-separated, PII-stripped historical datasets archived in `D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\Offline_Model_Training_Report.md` (without touching CivicConnect's live database or in-app `metadata_v1.json`):
- **Track 1A (Bengaluru BBMP Weekly Ward-Category Surge `>= 2` | Holdout `>= 2025-07-01`, `n = 189,591`, `59,314` positives):** `RandomForest_Balanced` reached **`ROC-AUC = 0.9241`**, **`PR-AUC = 0.8700`**, **`Balanced Accuracy = 0.8425`**, `F1 = 0.7622`; `XGBoost_Balanced` reached **`ROC-AUC = 0.9230`**, **`PR-AUC = 0.8676`**, **`F1 = 0.7620`** (`RandomForest_Regressor R² = 0.6266, MAE = 1.5046`).
- **Track 1B (NYC 311 `250 m` Grid 7-Day Risk | Holdout `2025`, `n = 255,000`, `44,196` positives):** `XGBoost_Balanced` achieved **`ROC-AUC = 0.8550`**, **`PR-AUC = 0.6401`**, **`Balanced Accuracy = 0.7814`**, beating Heuristic Baseline (`ROC-AUC = 0.7591, PR-AUC = 0.4539`).
- **Track 2 (NYC Spatial Persistence):** Historical Top-5% grids (`557 / 11,151`) captured **`27.28%` (`718,823`)** of held-out `2025` GPS incidents (`PAI = 5.46x`).
- **Track 3 (NYC Resolution SLA `> 72 h` | Holdout `2025`, `n = 78,948`):** `RandomForest_Balanced` achieved **`PR-AUC = 0.7911`**, **`Balanced Accuracy = 0.8869`**, `F1 = 0.7216`; `XGBoost_Balanced` achieved **`ROC-AUC = 0.9496`**, **`PR-AUC = 0.7911`**.
- **Track 4 (NYC Leak-Free Intake Routing | `10` Agencies, Holdout `n = 67,355`):** `LinearSVC_Balanced` reached **`Accuracy = 0.9992`**, **`Macro-F1 = 0.9976`** on structured descriptor + location metadata.
- **Unchanged Non-Applicable Tracks:** `DQN RL` remains **`NOT_TRAINED (0/50)`**, `Priority/Severity` remains **`NOT_READY`**, and `BBMP Spatial/SLA` remains **`NOT_APPLICABLE`**.
