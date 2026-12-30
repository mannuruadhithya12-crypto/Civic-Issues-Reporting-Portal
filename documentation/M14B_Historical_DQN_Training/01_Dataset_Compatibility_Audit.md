# 01. Historical Dataset Compatibility & Provenance Audit

## Inspected Verified Datasets (`D:\CSP-V2\CivicConnect_Datasets`)
- **BBMP Complete Grievances:** `1,316,505` unique records -> processed weekly (`bbmp_ward_category_weekly.csv.gz`): `745,590` rows (`2020-05-04 .. 2026-11-30`), `468` wards, `25` categories, `1,880` pre-cutoff pairs.
- **NYC 311 Historical Requests:** `10,004,610` verified records -> processed weekly (`nyc_grid_category_weekly.csv.gz`): `980,000` rows (`2022-03-28 .. 2025-12-22`), `3,859` grids, `9` categories, `4,548` pre-cutoff pairs.
- **NYC SLA Duration (`nyc_sla_duration_clean.csv.gz`):** `298,329` rows (`3,243` right-censored).

## Strict Epistemic Classification
| Variable / Quantity | Provenance Classification | Genuine Field Trajectory? |
|---|---|---|
| Weekly arrivals (`lag_1w..roll_12w`), category, ward/grid, ISO week | `REAL_HISTORICAL_OBSERVATION` | Exogenous historical arrival stream |
| Censoring-aware Train NYC 72h SLA priors & closed medians | `REAL_HISTORICAL_OBSERVATION` | Survival-adjusted benchmark statistics |
| v2 RF/XGB surge probability from lag `<= t-1` features | `REAL_HISTORICAL_OBSERVATION` | Pre-cutoff calibrated ML input |
| Selected resource allocation / preventive action `a_t` | `SIMULATED_ACTION` | Counterfactual policy choice |
| Capacity boost, preventive damping, SLA improvement | `SIMULATED_INTERVENTION_EFFECT` | Explicitly parameterized assumption |
| Backlog clearance, overload penalty, cumulative return | `SIMULATED_REWARD` | Deterministic research simulator objective |

**Hard Governance Boundary:** Historical ticket closures do **not** establish causal municipal intervention outcomes. Simulated trajectories NEVER count toward CivicConnect's `>=50` genuine intervention threshold.
