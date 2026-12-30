# 08. Formal Model Acceptance Decision Matrix

![Model Metrics Comparison](Evaluation_Charts/02_Model_Metrics_Comparison.png)

| Model ID | Version | Data Source | Approval Status | Production Eligible |
|---|---|---|---|---|
| `bbmp-ward-surge-v2` | `2.0.0` | PUBLIC_HISTORICAL_BBMP | `SHADOW_MODE_ELIGIBLE` | `False` |
| `nyc-grid-risk-v2` | `2.0.0` | PUBLIC_HISTORICAL_NYC311 | `RESEARCH_VALIDATED` | `False` |
| `nyc-sla-72h-v2` | `2.0.0` | PUBLIC_HISTORICAL_NYC311 | `RESEARCH_VALIDATED` | `False` |
| `nyc-structured-routing-v2` | `2.0.0` | PUBLIC_HISTORICAL_NYC311 | `RESEARCH_VALIDATED` | `False` |
| `bbmp-ward-surge-v1` | `1.0.0-frozen` | PUBLIC_HISTORICAL_BBMP | `REQUIRES_RETRAINING` | `False` |
| `nyc-grid-risk-v1` | `1.0.0-frozen` | PUBLIC_HISTORICAL_NYC311 | `REQUIRES_RETRAINING` | `False` |
| `nyc-sla-72h-v1` | `1.0.0-frozen` | PUBLIC_HISTORICAL_NYC311 | `REQUIRES_RETRAINING` | `False` |
| `nyc-routing-svc-v1` | `1.0.0-frozen` | PUBLIC_HISTORICAL_NYC311 | `LOW_CONFIDENCE` | `False` |
| `civicconnect-rf-local-v1` | `1.0.0` | CIVICCONNECT_LOCAL_PILOT | `LOW_CONFIDENCE` | `False` |
| `civicconnect-dqn-v1` | `dqn-v1` | LIVE_DATA_INTERVENTION_OUTCOMES | `NOT_APPLICABLE` | `False` |

**Gate Policy:** Public historical datasets support research validation and read-only shadow benchmarking (`SHADOW_MODE_ELIGIBLE` / `RESEARCH_VALIDATED`), never automatic production promotion without verified local field outcomes (`>=30` non-seeded records) or `>=50` genuine RL transitions.
