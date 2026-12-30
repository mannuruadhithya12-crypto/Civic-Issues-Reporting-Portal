# 12. Random Forest Predictive Intelligence Evaluation Report

**Project:** CivicConnect — AI-Powered Civic Issue Reporting and Municipal Intelligence Platform  
**Audit Date:** 2026-12-26  
**Modules Audited:** `server/config/prediction.js`, `server/ml/datasetBuilder.js`, `server/services/featureEngineeringService.js`, `server/ml/train.js`, `server/ml/evaluate.js`, `server/services/predictionService.js`  
**Current Model Status:** **`LOW_CONFIDENCE`** (Preserved Honestly — Not Production-Ready)

---

## 1. Executive Summary

An end-to-end validation of the Random Forest geospatial hotspot risk pipeline (`RandomForestClassifier`, 50 trees, 15 point-in-time spatial-temporal features, 7-day prediction horizon over 250 m grid clusters) was conducted without fabricating positive labels, oversampling prior to chronological splitting, or altering ground truth.

1. **Temporal Leakage Prevention Verified:**  
   `generateFeatures(gridLat, gridLon, category, cutoffDate)` in `server/services/featureEngineeringService.js` strictly enforces `createdAt <= cutoffDate` (up to 90 days lookback) and evaluates `resolvedAt`/`closedAt > cutoffDate` for point-in-time open backlog counts, while future target labels in `datasetBuilder.js` count issues in `(currentCutoff, currentCutoff + 7 days]`. No future label information leaks into input vectors.
2. **Root Cause of Zero F1 Score (`F1 = 0.00`):**  
   Across real/demo fallback incident history (`76` Bengaluru civic complaints spanning `2026-10-30` to `2026-12-25`), generating 7-day sliding windows yields severe class imbalance: only **`5` positive windows** (`targetCount >= 2` same-category complaints within 250 m in 7 days) out of **`154` windows** (`3.25%` positive prevalence in current window alignment; `163` samples with `5` positives in the persisted `metadata_v1.json` snapshot from earlier window bounds).
   - In the persisted `metadata_v1.json` 80/20 split (`130` train / `33` test), all `5` positive windows fell into the earlier `130`-sample training fold, leaving **`0` test positives** (`tp: 0, tn: 33, fp: 0, fn: 0`). Precision, Recall, and F1 on test positives were zero/undefined, while naive Accuracy read `1.0000` only because all 33 holdout windows were negative.
   - Across additional **expanding chronological rolling-window folds** (50%, 65%, and 80% cutoffs on the current 154-sample dataset where `posTe` = 2, 2, and 1 respectively), the unweighted Random Forest predicted `0` for every test window (`tp: 0`), achieving `Specificity = 1.0000`, `Recall = 0.0000`, `F1 = 0.0000`, and **`Balanced Accuracy = 0.5000`** (chance-level discrimination), underperforming a simple `categoryIssuesLast7Days > 0` heuristic baseline (`Balanced Accuracy = 0.6367`, `0.6346`, `0.8833`).
3. **Evaluation Module Improvements Applied (`evaluate.js` & `train.js`):**  
   `server/ml/evaluate.js` now computes `specificity`, `balancedAccuracy`, `positiveSupport`, and `negativeSupport` (returning `null` rather than misleading zeroes when a class has zero support), and `server/ml/train.js` now records multi-fold `rollingValidation` and enforces `LOW_CONFIDENCE` whenever `positiveSupport === 0`, `rf.f1 <= baseline.f1`, or `balancedAccuracy <= 0.55`.

---

## 2. Pipeline & Configuration Inspection

| Component | File Reference | Verified Behavior / Configuration |
|---|---|---|
| **Prediction Config** | `server/config/prediction.js` | `HORIZON_DAYS: 7`, `GRID_SIZE_METERS: 250`, `TARGET_ACTIVITY_THRESHOLD: 2`, `TRAIN_SPLIT_RATIO: 0.8`, `MIN_TOTAL_SAMPLES: 20`, `MIN_POSITIVE_SAMPLES: 5`, `MIN_NEGATIVE_SAMPLES: 5`. |
| **Grid & Target Builder** | `server/ml/datasetBuilder.js` | Anchors unique 3-decimal `(gridLat, gridLon)` centers from records with valid coordinates; steps `currentCutoff` by 7 days starting `minDate + 30 days` up to `maxDate - 7 days`. Target `y = 1` iff same-category issues within `250 m` over next 7 days $\ge 2$. |
| **Feature Vector (15-D)** | `server/services/featureEngineeringService.js` | Strictly pre-cutoff context within `500 m` (`GRID_SIZE_METERS * 2`): `nearbyIssueCount`, `nearbyCategoryCount`, `issuesLast7Days`, `issuesLast30Days`, `issuesLast60Days`, `issuesLast90Days`, `categoryIssuesLast7Days`, `categoryIssuesLast30Days`, `recentGrowth`, `highSeverityCount`, `criticalSeverityCount`, `openIssuesAtCutoff`, `slaBreachesBeforeCutoff`, `dayOfWeek`, `month`. |
| **Classifier & Split** | `server/ml/train.js` | Strict chronological sort (`oldest -> newest`), 80/20 split, `RandomForestClassifier({ seed: 42, maxFeatures: 0.8, replacement: true, nEstimators: 50 })`. |
| **Confidence Gate** | `server/ml/train.js` | Forces `status = "LOW_CONFIDENCE"` when holdout positives are absent, F1 fails to exceed baseline `< 0.5`, or `balancedAccuracy <= 0.55`. |
| **Inference Service** | `server/services/predictionService.js` | Surfaces artifact `metadata.status` openly (`LOW_CONFIDENCE` / `NOT_TRAINED`); never claims production confidence or alters model output. |

---

## 3. Observed Empirical Evaluation Results (Read-Only Diagnostic)

### 3.1 Persisted Artifact Baseline (`server/ml/artifacts/metadata_v1.json`, `2026-12-26T10:57:17.815Z`)

| Split / Metric | Random Forest (80/20 Holdout) | Naive Heuristic Baseline (`categoryIssuesLast7Days > 0`) |
|---|---|---|
| Total Samples | 163 (5 positive, 158 negative — 3.07% positive) | 163 |
| Training Samples / Test Samples | 130 / 33 | 130 / 33 |
| Positives in Test Fold | **0** (`tp: 0, tn: 33, fp: 0, fn: 0`) | **0** (`tp: 0, tn: 28, fp: 5, fn: 0`) |
| Accuracy (Misleading under 100% negative fold) | 1.0000 | 0.8485 |
| Precision / Recall / F1 | **0.00 / 0.00 / 0.00** (no positive support in test set) | 0.00 / 0.00 / 0.00 |
| Assigned Status | **`LOW_CONFIDENCE`** | Baseline Reference |

### 3.2 Expanding-Window Chronological Cross-Validation (Live DB Read-Only Run, `2026-12-26T11:25:46Z`)

Dataset built from current 76 coordinate-validated issues (`2026-10-30` to `2026-12-25`): **`154` total samples (`5` positive, `149` negative — `3.25%` positive rate)**.  
All 5 positive windows occurred in `(Water leakage, [12.975, 77.593])`, `(Potholes, [12.973, 77.596])`, and `(Streetlight failures, [12.970, 77.598])` across cutoffs `2026-11-29` through `2026-12-13`.

| Chronological Fold | Train ($n$, Pos) | Test ($n$, Pos) | Model | TP | TN | FP | FN | Precision | Recall | F1 | Specificity | Balanced Acc. |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Fold 1 (50% / 50%)** | 77 (3 pos) | 77 (2 pos) | Random Forest | 0 | 75 | 0 | 2 | 0.0000 | 0.0000 | **0.0000** | 1.0000 | **0.5000** |
| **Fold 1 (50% / 50%)** | 77 (3 pos) | 77 (2 pos) | Heuristic (`catLast7Days > 0`) | 1 | 58 | 17 | 1 | 0.0556 | 0.5000 | 0.1000 | 0.7733 | 0.6367 |
| **Fold 2 (65% / 35%)** | 100 (3 pos) | 54 (2 pos) | Random Forest | 0 | 52 | 0 | 2 | 0.0000 | 0.0000 | **0.0000** | 1.0000 | **0.5000** |
| **Fold 2 (65% / 35%)** | 100 (3 pos) | 54 (2 pos) | Heuristic (`catLast7Days > 0`) | 1 | 40 | 12 | 1 | 0.0769 | 0.5000 | 0.1333 | 0.7692 | 0.6346 |
| **Fold 3 (80% / 20%)** | 123 (4 pos) | 31 (1 pos) | Random Forest | 0 | 30 | 0 | 1 | 0.0000 | 0.0000 | **0.0000** | 1.0000 | **0.5000** |
| **Fold 3 (80% / 20%)** | 123 (4 pos) | 31 (1 pos) | Heuristic (`catLast7Days > 0`) | 1 | 23 | 7 | 0 | 0.1250 | 1.0000 | 0.2222 | 0.7667 | 0.8833 |

---

## 4. Scientific Appropriateness & Limitations

1. **Why Accuracy Alone Must Never Validate This Model:**  
   Even with genuine test positives in Folds 1–3, predicting negative for every window still produces `96.3%–97.4%` accuracy. **Balanced Accuracy (`0.5000`)** and **F1 (`0.0000`)** accurately expose zero minor-class sensitivity.
2. **Label Granularity vs. Historical Volume:**  
   With 76 total complaints spread across 9 categories and dozens of 250 m spatial grid cells over ~56 days, requiring $\ge 2$ complaints of the *exact same category* within a single 250 m grid within a single 7-day window produces too few minority examples (5 total) for decision-tree splits to overcome default 0.50 vote thresholding.
3. **Why Synthetic / Oversampled Fixes Were Rejected:**  
   Synthesizing positive incidents or applying SMOTE before the chronological split would constitute temporal data leakage and artificial metric inflation. Retaining `LOW_CONFIDENCE` preserves scientific honesty.

---

## 5. Genuine Data Requirements for Future Production Readiness

To achieve reliable, statistically valid spatial risk classification without synthetic inflation:

1. **Continuous Real Incident Collection Horizon:** Minimum **6–12 months** of continuous verified municipal reporting (`>= 1,000+` georeferenced complaints across peak and non-peak seasonal cycles).
2. **Minimum Positive Class Support:** At least **`50+` genuine positive chronological grid-windows** overall, including **`>= 15` verified positive windows inside the most recent chronological holdout window** (`20%` tail).
3. **Probability Calibration & Class-Weighted Splitting (Future Phase):** Once sufficient positive volume exists, apply post-split training-fold class weighting (`class_weight` / decision-threshold tuning inside validation folds only, never touching test labels) while reporting **PR-AUC, F1, Recall, Specificity, and Balanced Accuracy** together.
