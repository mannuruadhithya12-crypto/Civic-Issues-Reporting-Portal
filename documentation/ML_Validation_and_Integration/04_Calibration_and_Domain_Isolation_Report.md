# 04. Probability Calibration & Geographic Domain Isolation

![Calibration Reliability Diagrams](Evaluation_Charts/01_Calibration_Reliability_Comparison.png)

## 1. Probability Calibration Improvements (Validation-Fitted Isotonic)
| Model | Raw Brier | Raw ECE | Calibrated Brier | Calibrated ECE | Val-Tuned Threshold |
|---|---:|---:|---:|---:|---:|
| `bbmp-ward-surge-v2` (RF) | 0.1193 | 0.11714 | 0.10015 | **0.02064** | 0.375 |
| `nyc-grid-risk-v2` (XGB) | 0.1506 | 0.20219 | 0.10087 | **0.0017** | 0.3 |
| `nyc-sla-72h-v2` (XGB) | 0.09712 | 0.09472 | 0.07156 | **0.0054** | 0.375 |

## 2. Abstention & Domain Router Safeguards (`modelRouterService.js`)
- **BBMP Ward Guard:** Rejects coordinate-only Bengaluru queries (`WARD_RESOLUTION_REQUIRED`) and abstains on unseen wards/low-support pairs (`OUT_OF_DOMAIN_WARD_OR_CATEGORY`).
- **NYC Spatial Bounding Box:** Enforces `[40.48..40.92, -74.26..-73.70]` and fails closed (`OUT_OF_GEOGRAPHIC_DOMAIN`) for Bengaluru, Mumbai, or any out-of-region query.
- **NYC Intake OOV & Margin Guard:** Checks TF-IDF non-zero tokens directly on `descriptor` (`min_nonzero_tfidf_tokens=1`) and decision margin `>= 0.15`; never allows `location_type` or `borough` tokens to mask an unknown descriptor.
