"""
server/ml/scripts/build_model_registry.py
M5 Centralized Model Registry Builder.
Reads verified checksums & metrics from Frozen_Evidence_Manifest.json, v2_Evaluation_Results.json,
and server/ml/artifacts/metadata_v1.json (read-only) to construct server/ml/registry/modelRegistry.json
and mirror documentation/ML_Validation_and_Integration/09_Model_Registry.json.
"""

import hashlib
import json
import os
from datetime import datetime, timezone

BASE = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
DATASETS = r"D:\CSP-V2\CivicConnect_Datasets"
LOG_DIR = os.path.join(BASE, "documentation", "ML_Validation_and_Integration", "Execution_Logs")
DOC_OUT = os.path.join(BASE, "documentation", "ML_Validation_and_Integration", "09_Model_Registry.json")
REG_OUT = os.path.join(BASE, "server", "ml", "registry", "modelRegistry.json")


def sha256_file(path):
    if not os.path.exists(path):
        return None
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def main():
    with open(os.path.join(LOG_DIR, "Frozen_Evidence_Manifest.json"), encoding="utf-8") as f:
        frozen = json.load(f)["files"]
    with open(os.path.join(DATASETS, "08_Trained_Models", "v2", "v2_Evaluation_Results.json"), encoding="utf-8") as f:
        v2 = json.load(f)
    with open(os.path.join(BASE, "server", "ml", "artifacts", "metadata_v1.json"), encoding="utf-8") as f:
        local_meta = json.load(f)

    now = datetime.now(timezone.utc).isoformat()
    v1_bbmp = frozen[r"08_Trained_Models\bbmp_ward_demand_and_surge_bundle.joblib"]
    v1_nyc_grid = frozen[r"08_Trained_Models\nyc_250m_grid_risk_bundle.joblib"]
    v1_nyc_sla = frozen[r"08_Trained_Models\nyc_sla_and_duration_bundle.joblib"]
    v1_nyc_rt = frozen[r"08_Trained_Models\nyc_intake_routing_svc.joblib"]

    models = [
        # --- V2 LEAK-FREE CALIBRATED MODELS ---
        {
            "modelId": "bbmp-ward-surge-v2",
            "modelVersion": "2.0.0",
            "task": "Ward-level weekly complaint surge (>=2) & demand forecasting",
            "algorithm": "RandomForestClassifier (Calibrated Isotonic) + XGBRegressor",
            "dataSource": "PUBLIC_HISTORICAL_BBMP",
            "geographicScope": "Bengaluru BBMP (1,880 pre-cutoff ward-category pairs)",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "v2", "bbmp_ward_v2_bundle.joblib"),
            "artifactChecksum": v2["bbmp_v2"]["sha256"],
            "datasetFingerprint": v2["bbmp_v2"]["dataset_sha256"],
            "featureSchemaVersion": "bbmp_ward_v2",
            "predictionHorizon": "7 days (next ISO week)",
            "trainingTimestamp": v2["generated_at"],
            "validationTimestamp": v2["generated_at"],
            "rollbackTargetModelId": "bbmp-ward-surge-v1",
            "runtime": {"engine": "python_joblib", "enabled": True},
            "metrics": {
                "rf_roc_auc": v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["roc_auc"],
                "rf_pr_auc": v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["pr_auc"],
                "rf_f1_tuned": v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["f1"],
                "rf_balanced_accuracy": v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["balanced_accuracy"],
                "rf_ece_calibrated": v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_05"]["ece"],
                "xgb_reg_mae": v2["bbmp_v2"]["demand_regression"]["xgb_mae"],
                "roll4_baseline_mae": v2["bbmp_v2"]["demand_regression"]["roll4_baseline_mae"]
            },
            "limitations": [
                "Ward-level granularity only; cannot predict arbitrary GPS points or unmapped sub-ward locations.",
                "Restricted to 1,880 ward-category pairs with >=10 pre-2024-07-01 complaints.",
                "XGB regressor improves MAE over rolling-4w baseline modestly (1.6973 vs 1.7182); monitor seasonal shifts (Aug-Oct 2026).",
                "Trained on historical BBMP records; ineligible for autonomous production execution without real CivicConnect field observation."
            ],
            "approvalStatus": "SHADOW_MODE_ELIGIBLE",
            "productionEligible": False
        },
        {
            "modelId": "nyc-grid-risk-v2",
            "modelVersion": "2.0.0",
            "task": "250m spatial grid complaint surge risk (>=2 in 7d)",
            "algorithm": "XGBClassifier (Calibrated Isotonic)",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "New York City 250m Grids Only (Out-of-domain for Bengaluru)",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "v2", "nyc_grid_v2_bundle.joblib"),
            "artifactChecksum": v2["nyc_grid_v2"]["sha256"],
            "datasetFingerprint": v2["nyc_grid_v2"]["dataset_sha256"],
            "featureSchemaVersion": "nyc_grid_v2",
            "predictionHorizon": "7 days",
            "trainingTimestamp": v2["generated_at"],
            "validationTimestamp": v2["generated_at"],
            "rollbackTargetModelId": "nyc-grid-risk-v1",
            "runtime": {"engine": "python_joblib", "enabled": True},
            "metrics": {
                "xgb_roc_auc": v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["roc_auc"],
                "xgb_pr_auc": v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["pr_auc"],
                "xgb_f1_tuned": v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["f1"],
                "xgb_ece_calibrated": v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_05"]["ece"]
            },
            "limitations": [
                "Strictly valid within NYC bounding box [40.48..40.92, -74.26..-73.70]; NEVER valid for Bengaluru.",
                "Restricted to 4,548 pre-2024 grid-category pairs; regional accuracy drops in Staten Island (F1 0.2973 on v1 benchmark).",
                "Cross-city research & shadow spatial reference only."
            ],
            "approvalStatus": "RESEARCH_VALIDATED",
            "productionEligible": False
        },
        {
            "modelId": "nyc-sla-72h-v2",
            "modelVersion": "2.0.0",
            "task": "72-hour municipal closure-delay risk classification (Censoring-Aware)",
            "algorithm": "XGBClassifier (Calibrated Isotonic)",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "New York City Agencies Only (NOT Bengaluru statutory SLAs)",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "v2", "nyc_sla_v2_bundle.joblib"),
            "artifactChecksum": v2["nyc_sla_v2"]["sha256"],
            "datasetFingerprint": v2["nyc_sla_v2"]["dataset_sha256"],
            "featureSchemaVersion": "nyc_sla_v2",
            "predictionHorizon": "72 hours from intake",
            "trainingTimestamp": v2["generated_at"],
            "validationTimestamp": v2["generated_at"],
            "rollbackTargetModelId": "nyc-sla-72h-v1",
            "runtime": {"engine": "python_joblib", "enabled": True},
            "metrics": {
                "xgb_roc_auc": v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["roc_auc"],
                "xgb_pr_auc": v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["pr_auc"],
                "xgb_f1_tuned": v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["f1"],
                "xgb_ece_calibrated": v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_05"]["ece"]
            },
            "limitations": [
                "72h is a uniform empirical benchmark threshold, not every municipal statutory SLA.",
                "Ticket closure represents administrative closure, not verified field repair quality.",
                "Exact duration hour regressor permanently rejected (RMSE 782.23h heavy tail).",
                "Trained on NYC 311 data; out-of-domain for Bengaluru municipal SLA enforcement."
            ],
            "approvalStatus": "RESEARCH_VALIDATED",
            "productionEligible": False
        },
        {
            "modelId": "nyc-structured-routing-v2",
            "modelVersion": "2.0.0",
            "task": "Structured 311 intake descriptor-to-agency routing (with OOV/margin abstention)",
            "algorithm": "LinearSVC + Validation Margin Confidence Calibrator",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "NYC 311 Structured Taxonomy Only",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "v2", "nyc_routing_v2_structured.joblib"),
            "artifactChecksum": v2["nyc_routing_v2"]["sha256"],
            "datasetFingerprint": v2["nyc_routing_v2"]["dataset_sha256"],
            "featureSchemaVersion": "nyc_routing_v2",
            "predictionHorizon": "Instant intake triage",
            "trainingTimestamp": v2["generated_at"],
            "validationTimestamp": v2["generated_at"],
            "rollbackTargetModelId": "nyc-routing-svc-v1",
            "runtime": {"engine": "python_joblib", "enabled": True},
            "metrics": {
                "structured_test_accuracy": v2["nyc_routing_v2"]["test_accuracy"],
                "structured_test_macro_f1": v2["nyc_routing_v2"]["test_macro_f1"]
            },
            "limitations": [
                "Classified strictly as STRUCTURED_INTAKE_ROUTING (98.58% 1-to-1 descriptor taxonomy purity in M4 ablation).",
                "DO NOT claim 99.92% accuracy for arbitrary unstructured citizen complaints; unseen descriptors drop Macro-F1 to 0.8423.",
                "Enforces OOV token gate & decision margin abstention (<0.15)."
            ],
            "approvalStatus": "RESEARCH_VALIDATED",
            "productionEligible": False
        },
        # --- PRESERVED FROZEN V1 ARTIFACTS (DEMOTED FROM DEPLOYMENT DUE TO M4 AUDIT FINDINGS) ---
        {
            "modelId": "bbmp-ward-surge-v1",
            "modelVersion": "1.0.0-frozen",
            "task": "BBMP v1 Frozen Baseline (Superseded by v2)",
            "algorithm": "RandomForestClassifier / XGBRegressor",
            "dataSource": "PUBLIC_HISTORICAL_BBMP",
            "geographicScope": "Bengaluru BBMP (3,208 future-thresholded pairs)",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "bbmp_ward_demand_and_surge_bundle.joblib"),
            "artifactChecksum": v1_bbmp["sha256"],
            "datasetFingerprint": frozen[r"05_Processed_Datasets\bbmp_ward_category_weekly.csv.gz"]["sha256"],
            "featureSchemaVersion": "bbmp_ward_v1",
            "predictionHorizon": "7 days",
            "trainingTimestamp": "2026-12-26T00:00:00Z",
            "validationTimestamp": now,
            "runtime": {"engine": "python_joblib", "enabled": False},
            "metrics": {"roc_auc": 0.9241, "f1": 0.7622, "raw_ece": 0.13445},
            "limitations": ["41.4% of pairs selected using future test-era threshold >=20; raw probabilities uncalibrated (ECE 0.13445). Superseded by bbmp-ward-surge-v2."],
            "approvalStatus": "REQUIRES_RETRAINING",
            "productionEligible": False
        },
        {
            "modelId": "nyc-grid-risk-v1",
            "modelVersion": "1.0.0-frozen",
            "task": "NYC 250m Grid v1 Frozen Baseline (Superseded by v2)",
            "algorithm": "XGBClassifier",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "NYC 250m Grids",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "nyc_250m_grid_risk_bundle.joblib"),
            "artifactChecksum": v1_nyc_grid["sha256"],
            "datasetFingerprint": frozen[r"05_Processed_Datasets\nyc_grid_category_weekly.csv.gz"]["sha256"],
            "featureSchemaVersion": "nyc_grid_v1",
            "predictionHorizon": "7 days",
            "trainingTimestamp": "2026-12-26T00:00:00Z",
            "validationTimestamp": now,
            "runtime": {"engine": "python_joblib", "enabled": False},
            "metrics": {"roc_auc": 0.855, "pr_auc": 0.6401, "raw_ece": 0.20275},
            "limitations": ["9.04% future survivorship pairs; uncalibrated raw probabilities (ECE 0.20275). Superseded by nyc-grid-risk-v2."],
            "approvalStatus": "REQUIRES_RETRAINING",
            "productionEligible": False
        },
        {
            "modelId": "nyc-sla-72h-v1",
            "modelVersion": "1.0.0-frozen",
            "task": "NYC SLA & Exact Duration v1 Frozen Baseline",
            "algorithm": "XGBClassifier + XGBRegressor",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "NYC Agencies",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "nyc_sla_and_duration_bundle.joblib"),
            "artifactChecksum": v1_nyc_sla["sha256"],
            "datasetFingerprint": frozen[r"05_Processed_Datasets\nyc_sla_duration_clean.csv.gz"]["sha256"],
            "featureSchemaVersion": "nyc_sla_v1",
            "predictionHorizon": "72h / exact hours",
            "trainingTimestamp": "2026-12-26T00:00:00Z",
            "validationTimestamp": now,
            "runtime": {"engine": "python_joblib", "enabled": False},
            "metrics": {"xgb_roc_auc": 0.9496, "dur_mae_hours": 170.75, "dur_rmse_hours": 782.23},
            "limitations": ["Exact duration regressor rejected (RMSE 782.23h); Train agency prior & right-censoring remediated in nyc-sla-72h-v2."],
            "approvalStatus": "REQUIRES_RETRAINING",
            "productionEligible": False
        },
        {
            "modelId": "nyc-routing-svc-v1",
            "modelVersion": "1.0.0-frozen",
            "task": "NYC LinearSVC Intake Routing v1 Frozen Baseline",
            "algorithm": "LinearSVC",
            "dataSource": "PUBLIC_HISTORICAL_NYC311",
            "geographicScope": "NYC Structured Taxonomy",
            "artifactPath": os.path.join(DATASETS, "08_Trained_Models", "nyc_intake_routing_svc.joblib"),
            "artifactChecksum": v1_nyc_rt["sha256"],
            "datasetFingerprint": frozen[r"05_Processed_Datasets\nyc_intake_routing_clean.csv.gz"]["sha256"],
            "featureSchemaVersion": "nyc_routing_v1",
            "predictionHorizon": "Instant",
            "trainingTimestamp": "2026-12-26T00:00:00Z",
            "validationTimestamp": now,
            "runtime": {"engine": "python_joblib", "enabled": False},
            "metrics": {"accuracy": 0.9992, "macro_f1": 0.9976, "taxonomy_1to1_purity_pct": 98.58},
            "limitations": ["Replicates deterministic taxonomy mapping; lacks OOV/margin abstention added in nyc-structured-routing-v2."],
            "approvalStatus": "LOW_CONFIDENCE",
            "productionEligible": False
        },
        # --- EXISTING LOCAL CIVICCONNECT NODE MODELS (PRESERVED UNTOUCHED) ---
        {
            "modelId": "civicconnect-rf-local-v1",
            "modelVersion": local_meta.get("modelVersion", "1.0.0"),
            "task": "Local 250m grid risk prediction on CivicConnect local operational issues",
            "algorithm": "ml-random-forest (Node.js)",
            "dataSource": "CIVICCONNECT_LOCAL_PILOT",
            "geographicScope": "Local CivicConnect Pilot Database",
            "artifactPath": os.path.join(BASE, "server", "ml", "artifacts", "model_v1.json"),
            "artifactChecksum": sha256_file(os.path.join(BASE, "server", "ml", "artifacts", "model_v1.json")),
            "datasetFingerprint": "local_mongodb_154_windows",
            "featureSchemaVersion": "local_rf_v1",
            "predictionHorizon": "7 days",
            "trainingTimestamp": local_meta.get("trainedAt"),
            "validationTimestamp": local_meta.get("trainedAt"),
            "runtime": {"engine": "node_ml_random_forest", "enabled": True},
            "metrics": local_meta.get("metrics", {}),
            "limitations": [
                "Severe positive-class scarcity (5 positive windows total; 0 positive windows in chronological test split; F1=0.00).",
                "Preserved strictly as LOW_CONFIDENCE per M4/Task4 rules."
            ],
            "approvalStatus": local_meta.get("status", "LOW_CONFIDENCE"),
            "productionEligible": False
        },
        {
            "modelId": "civicconnect-dqn-v1",
            "modelVersion": "dqn-v1",
            "task": "Adaptive intervention action selection (Reinforcement Learning)",
            "algorithm": "TensorFlow.js Deep Q-Network",
            "dataSource": "LIVE_DATA_INTERVENTION_OUTCOMES",
            "geographicScope": "CivicConnect Approved Municipal Interventions",
            "artifactPath": None,
            "artifactChecksum": None,
            "datasetFingerprint": "eligible_transitions_0_of_50",
            "featureSchemaVersion": "state-v2",
            "predictionHorizon": "Post-intervention observation window",
            "trainingTimestamp": None,
            "validationTimestamp": now,
            "runtime": {"engine": "tfjs_dqn", "enabled": False},
            "metrics": {"eligibleTransitions": 0, "requiredMinimum": 50},
            "limitations": [
                "Production RL readiness gate requires >=50 genuine non-seeded, human-approved LIVE_DATA transitions.",
                "Currently 0/50 eligible transitions (INSUFFICIENT_DATA / NOT_TRAINED)."
            ],
            "approvalStatus": "NOT_APPLICABLE",
            "productionEligible": False
        }
    ]

    registry = {
        "schemaVersion": "2.0.0",
        "updatedAt": now,
        "auditTrail": [
            {
                "timestamp": now,
                "action": "M4_M5_INITIAL_REGISTRY_BOOTSTRAP",
                "actor": "ML_Validation_Auditor",
                "reason": "Registered frozen v1 baselines (remediation flagged), leak-free calibrated v2 bundles (SHADOW_MODE_ELIGIBLE / RESEARCH_VALIDATED), and preserved local RF LOW_CONFIDENCE + DQN 0/50 safety gates."
            }
        ],
        "models": models
    }

    os.makedirs(os.path.dirname(REG_OUT), exist_ok=True)
    with open(REG_OUT, "w", encoding="utf-8") as f:
        json.dump(registry, f, indent=2)
    with open(DOC_OUT, "w", encoding="utf-8") as f:
        json.dump(registry, f, indent=2)
    print(f"[M5] Built registry with {len(models)} models at {REG_OUT} and {DOC_OUT}")


if __name__ == "__main__":
    main()
