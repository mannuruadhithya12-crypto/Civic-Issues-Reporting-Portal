# 03. Benchmark Reproduction, Monthly Stability & Baseline Comparison

## 1. Frozen v1 Benchmark Reproduction Verification
| Model | Original Report Metric | Independent Audit Reproduction | Delta |
|---|---|---|---:|
| BBMP RF Surge Classifier | ROC-AUC 0.9241, F1 0.7622 | ROC-AUC 0.9241, F1 0.7622 (n=189,591) | 0.0000 |
| BBMP XGB Demand Regressor | MAE 1.5037, RMSE 4.9465 | MAE 1.5037, RMSE 4.9465 | 0.0000 |
| NYC XGB 250m Grid Risk | ROC-AUC 0.8550, PR-AUC 0.6401 | ROC-AUC 0.855, PR-AUC 0.6401 (n=255,000) | 0.0000 |
| NYC XGB SLA 72h Classifier | Closed ROC-AUC 0.9496, F1 0.7187 | Closed ROC-AUC 0.9496, F1 0.7187 | 0.0000 |
| NYC LinearSVC Intake Routing | Acc 0.9992, Macro-F1 0.9976 | Acc 0.9992, Macro-F1 0.9976 | 0.0000 |

## 2. Leak-Free v2 Comparison vs Simple Baselines (Held-Out Purged Test)
| Task | Model / Baseline | ROC-AUC | PR-AUC | Tuned/Eval F1 | Bal Acc | MAE / RMSE |
|---|---|---:|---:|---:|---:|---|
| BBMP Surge v2 (`n=135,360`) | **RF Calibrated v2** | **0.9253** | **0.8809** | **0.7925** | **0.8469** | — |
| BBMP Surge v2 | XGB Calibrated v2 | 0.9266 | 0.8829 | 0.7935 | 0.8457 | — |
| BBMP Surge v2 | Logistic Regression | 0.9168 | 0.8555 | 0.7743 | 0.8373 | — |
| BBMP Surge v2 | Persistence (`lag_1w>=2`) | — | — | 0.7565 | 0.8155 | — |
| BBMP Demand v2 | XGBRegressor vs Roll-4w Mean | — | — | — | — | XGB `1.6973` vs Roll-4 `1.7182` |
| NYC Grid v2 (`n=231,948`) | **XGB Calibrated v2** | **0.8535** | **0.6443** | **0.6004** | **0.7581** | — |
| NYC Grid v2 | RF Raw / Logistic Reg | 0.8483 / 0.8434 | 0.641 / 0.6308 | 0.593 / 0.5873 | 0.77 / 0.7711 | — |
| NYC SLA 72h v2 (`n=79,994`) | **XGB Calibrated v2** vs LogReg | **0.95** vs 0.9305 | **0.8014** vs 0.7492 | **0.7378** vs 0.6637 | **0.8498** vs 0.8631 | — |

## 3. BBMP Monthly Temporal Uncertainty Band & Regional NYC Disparity
- **BBMP Monthly Block F1 Mean:** `0.7572` (95% monthly interval: `[0.5391, 0.8154]`; Sep 2026 seasonal shift hit `0.4419` F1 before recovering in Oct–Nov).
- **BBMP Demand MAE note:** Rolling-4-week average beats XGB slightly on sparser categories (`Electrical` 2.9357 vs 3.1119, `Road Infrastructure` 0.6122 vs 0.6516, `Town Planning` 0.2455 vs 0.3043), documented honestly as a limitation.
- **NYC Borough Disparity:** High-density Manhattan (`PR-AUC 0.7152`) and Bronx (`PR-AUC 0.7034`) outperform low-density Staten Island (`PR-AUC 0.2552`, `F1 0.2973`).
