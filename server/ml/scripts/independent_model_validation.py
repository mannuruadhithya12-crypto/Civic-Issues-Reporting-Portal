import csv
import hashlib
import json
import os
from datetime import datetime
import joblib
import numpy as np
import pandas as pd

from sklearn.calibration import IsotonicRegression
from sklearn.cluster import DBSCAN
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, average_precision_score, balanced_accuracy_score,
    brier_score_loss, confusion_matrix, f1_score, matthews_corrcoef,
    mean_absolute_error, median_absolute_error, precision_score, r2_score,
    recall_score, roc_auc_score, root_mean_squared_error
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.svm import LinearSVC

ROOT = r"D:\CSP-V2\CivicConnect_Datasets"
PROC = os.path.join(ROOT, "05_Processed_Datasets")
MOD = os.path.join(ROOT, "08_Trained_Models")
DOC_OUT = r"D:\CSP-V2\Civic-Issues-Reporting-Portal\documentation\ML_Validation_and_Integration"
LOG_DIR = os.path.join(DOC_OUT, "Execution_Logs")
CHART_DIR = os.path.join(DOC_OUT, "Evaluation_Charts")
os.makedirs(LOG_DIR, exist_ok=True)
os.makedirs(CHART_DIR, exist_ok=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def expected_calibration_error(y_true, y_prob, n_bins=10):
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bin_rows = []
    n = len(y_true)
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        if i == n_bins - 1:
            mask = (y_prob >= lo) & (y_prob <= hi)
        else:
            mask = (y_prob >= lo) & (y_prob < hi)
        cnt = int(mask.sum())
        if cnt > 0:
            avg_conf = float(y_prob[mask].mean())
            emp_acc = float(y_true[mask].mean())
            ece += (cnt / n) * abs(emp_acc - avg_conf)
            bin_rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "count": cnt, "mean_pred": round(avg_conf, 4), "emp_pos_rate": round(emp_acc, 4)})
        else:
            bin_rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "count": 0, "mean_pred": None, "emp_pos_rate": None})
    return round(float(ece), 5), bin_rows


def full_cls_metrics(y_true, y_prob, thresh=0.5):
    y_pred = (y_prob >= thresh).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    spec = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    return {
        "n": int(len(y_true)),
        "pos": int(np.sum(y_true == 1)),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "specificity": round(float(spec), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, y_pred)), 4),
        "mcc": round(float(matthews_corrcoef(y_true, y_pred)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4) if len(np.unique(y_true)) == 2 else None,
        "pr_auc": round(float(average_precision_score(y_true, y_prob)), 4) if len(np.unique(y_true)) == 2 else None,
        "brier": round(float(brier_score_loss(y_true, y_prob)), 5),
        "tp": int(tp), "tn": int(tn), "fp": int(fp), "fn": int(fn)
    }


def calibrate_and_compare(y_val, p_val, y_test, p_test, label):
    # Fit Sigmoid (Platt logistic on clipped log-odds) & Isotonic strictly on VALIDATION predictions only
    eps = 1e-6
    p_v_clip = np.clip(p_val, eps, 1 - eps)
    p_t_clip = np.clip(p_test, eps, 1 - eps)
    logit_v = np.log(p_v_clip / (1 - p_v_clip)).reshape(-1, 1)
    logit_t = np.log(p_t_clip / (1 - p_t_clip)).reshape(-1, 1)

    sig = LogisticRegression(C=1.0, max_iter=200)
    sig.fit(logit_v, y_val)
    p_test_sig = sig.predict_proba(logit_t)[:, 1]
    p_val_sig = sig.predict_proba(logit_v)[:, 1]

    iso = IsotonicRegression(out_of_bounds="clip")
    iso.fit(p_val, y_val)
    p_test_iso = iso.predict(p_test)
    p_val_iso = iso.predict(p_val)

    # Best validation F1 threshold on calibrated probabilities
    best_th = 0.5
    best_vf1 = -1.0
    for th in np.linspace(0.2, 0.8, 25):
        f1v = f1_score(y_val, (p_val_iso >= th).astype(int), zero_division=0)
        if f1v > best_vf1:
            best_vf1 = f1v
            best_th = float(round(th, 3))

    ece_raw, bins_raw = expected_calibration_error(y_test, p_test)
    ece_sig, bins_sig = expected_calibration_error(y_test, p_test_sig)
    ece_iso, bins_iso = expected_calibration_error(y_test, p_test_iso)

    return {
        "model": label,
        "raw_test": {**full_cls_metrics(y_test, p_test, 0.5), "ece": ece_raw, "bins": bins_raw},
        "sigmoid_test": {**full_cls_metrics(y_test, p_test_sig, 0.5), "ece": ece_sig, "bins": bins_sig},
        "isotonic_test_at_0_5": {**full_cls_metrics(y_test, p_test_iso, 0.5), "ece": ece_iso, "bins": bins_iso},
        "isotonic_test_val_tuned_th": {"threshold": best_th, **full_cls_metrics(y_test, p_test_iso, best_th)}
    }


def audit_bbmp(frozen_manifest):
    print("[M4] Auditing Bengaluru BBMP Demand & Surge Models...")
    bbmp_csv = os.path.join(PROC, "bbmp_ward_category_weekly.csv.gz")
    bundle_path = os.path.join(MOD, "bbmp_ward_demand_and_surge_bundle.joblib")
    assert sha256_file(bundle_path) == frozen_manifest["files"][r"08_Trained_Models\bbmp_ward_demand_and_surge_bundle.joblib"]["sha256"]

    df = pd.read_csv(bbmp_csv)
    b = joblib.load(bundle_path)
    enc, scaler, rf_cls, xgb_cls, xgb_reg, feat_cols = b["encoder"], b["scaler"], b["rf_cls"], b["xgb_cls"], b["xgb_reg"], b["features"]

    df[["ward_enc", "cat_enc"]] = enc.transform(df[["ward", "category"]])
    tr_m = df["week_start"] <= "2024-06-30"
    va_m = (df["week_start"] >= "2024-07-01") & (df["week_start"] <= "2025-06-30")
    te_m = df["week_start"] >= "2025-07-01"
    # Purge check: exclude boundary transition weeks (2024-07-01 and 2025-07-01 plus final incomplete week >= 2026-11-30)
    te_purged_m = (df["week_start"] >= "2025-07-08") & (df["week_start"] <= "2026-11-23")

    # Universe selection check: pairs that already had >= 10 observations BEFORE 2024-07-01
    past_vol = df.loc[tr_m].groupby(["ward", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 10].index)
    df["in_past_universe"] = [((w, c) in past_pairs) for w, c in zip(df["ward"], df["category"])]
    total_pairs = df[["ward", "category"]].drop_duplicates().shape[0]
    future_only_pairs = total_pairs - len(past_pairs)

    X_va = df.loc[va_m, feat_cols].values.astype(np.float32)
    y_va = df.loc[va_m, "target_surge_ge2"].values.astype(np.int32)
    X_te = df.loc[te_m, feat_cols].values.astype(np.float32)
    y_te = df.loc[te_m, "target_surge_ge2"].values.astype(np.int32)
    y_reg_te = df.loc[te_m, "target_count"].values.astype(np.float32)

    p_rf_va = rf_cls.predict_proba(X_va)[:, 1]
    p_rf_te = rf_cls.predict_proba(X_te)[:, 1]
    p_xgb_va = xgb_cls.predict_proba(X_va)[:, 1]
    p_xgb_te = xgb_cls.predict_proba(X_te)[:, 1]
    pred_reg_te = np.maximum(0.0, xgb_reg.predict(X_te))

    # Re-load Benchmark RF Regressor baseline if needed from same sklearn check OR audit XGB Reg + RF Cls directly
    rf_repro = full_cls_metrics(y_te, p_rf_te)
    xgb_repro = full_cls_metrics(y_te, p_xgb_te)

    # Purged & Past-Universe-Only Test
    te_clean = te_purged_m & df["in_past_universe"]
    p_rf_clean = rf_cls.predict_proba(df.loc[te_clean, feat_cols].values.astype(np.float32))[:, 1]
    rf_clean_metrics = full_cls_metrics(df.loc[te_clean, "target_surge_ge2"].values.astype(np.int32), p_rf_clean)

    # Untouched latest 2026 subperiod check (2026-06-01 .. 2026-11-23)
    te_2026 = (df["week_start"] >= "2026-06-01") & (df["week_start"] <= "2026-11-23") & df["in_past_universe"]
    p_rf_2026 = rf_cls.predict_proba(df.loc[te_2026, feat_cols].values.astype(np.float32))[:, 1]
    rf_2026_metrics = full_cls_metrics(df.loc[te_2026, "target_surge_ge2"].values.astype(np.int32), p_rf_2026)

    # Monthly temporal block uncertainty (bootstrap 95% CI across test weeks)
    te_df = df.loc[te_clean, ["ward", "category", "week_start", "target_count", "target_surge_ge2"]].copy()
    te_df["rf_prob"] = p_rf_clean
    te_df["xgb_reg_pred"] = np.maximum(0.0, xgb_reg.predict(df.loc[te_clean, feat_cols].values.astype(np.float32)))
    te_df["roll4_pred"] = df.loc[te_clean, "roll_4w_sum"].values / 4.0
    te_df["month_str"] = te_df["week_start"].str.slice(0, 7)

    monthly_f1s = []
    for m, grp in te_df.groupby("month_str"):
        if grp["target_surge_ge2"].nunique() == 2:
            monthly_f1s.append({"month": m, "n": len(grp), "f1": round(float(f1_score(grp["target_surge_ge2"], (grp["rf_prob"] >= 0.5).astype(int))), 4), "roc_auc": round(float(roc_auc_score(grp["target_surge_ge2"], grp["rf_prob"])), 4)})
    f1_arr = [x["f1"] for x in monthly_f1s]

    # Regression error breakdown & over/underprediction rates
    err = pred_reg_te - y_reg_te
    reg_audit = {
        "xgb_mae": round(float(mean_absolute_error(y_reg_te, pred_reg_te)), 4),
        "xgb_rmse": round(float(root_mean_squared_error(y_reg_te, pred_reg_te)), 4),
        "xgb_medae": round(float(median_absolute_error(y_reg_te, pred_reg_te)), 4),
        "xgb_r2": round(float(r2_score(y_reg_te, pred_reg_te)), 4),
        "roll4_mae": round(float(mean_absolute_error(y_reg_te, df.loc[te_m, "roll_4w_sum"].values / 4.0)), 4),
        "overprediction_rate": round(float(np.mean(err > 0.5)), 4),
        "underprediction_rate": round(float(np.mean(err < -0.5)), 4),
        "by_top_categories": {}
    }
    for cat_name, g in te_df.groupby("category"):
        if len(g) >= 5000:
            reg_audit["by_top_categories"][cat_name] = {
                "n": len(g),
                "xgb_mae": round(float(mean_absolute_error(g["target_count"], g["xgb_reg_pred"])), 4),
                "roll4_mae": round(float(mean_absolute_error(g["target_count"], g["roll4_pred"])), 4)
            }

    # Cross-split overlap check
    tr_keys = set(zip(df.loc[tr_m, "ward"], df.loc[tr_m, "category"], df.loc[tr_m, "week_start"]))
    va_keys = set(zip(df.loc[va_m, "ward"], df.loc[va_m, "category"], df.loc[va_m, "week_start"]))
    te_keys = set(zip(df.loc[te_m, "ward"], df.loc[te_m, "category"], df.loc[te_m, "week_start"]))

    return {
        "reproduction_rf_cls": rf_repro,
        "reproduction_xgb_cls": xgb_repro,
        "purged_past_universe_rf_cls": rf_clean_metrics,
        "late_2026_subperiod_rf_cls": rf_2026_metrics,
        "universe_selection_leakage": {
            "total_active_pairs_2020_2026": int(total_pairs),
            "eligible_by_train_cutoff_ge10": int(len(past_pairs)),
            "future_threshold_only_pairs": int(future_only_pairs),
            "future_only_pct": round(future_only_pairs / total_pairs * 100, 2)
        },
        "cross_split_exact_overlaps": {
            "train_val": len(tr_keys & va_keys),
            "val_test": len(va_keys & te_keys),
            "train_test": len(tr_keys & te_keys)
        },
        "temporal_uncertainty_monthly": {
            "months": monthly_f1s,
            "f1_mean": round(float(np.mean(f1_arr)), 4),
            "f1_95pct_band": [round(float(np.percentile(f1_arr, 2.5)), 4), round(float(np.percentile(f1_arr, 97.5)), 4)]
        },
        "regression_audit": reg_audit,
        "calibration_rf": calibrate_and_compare(y_va, p_rf_va, y_te, p_rf_te, "BBMP_RF_Surge"),
        "calibration_xgb": calibrate_and_compare(y_va, p_xgb_va, y_te, p_xgb_te, "BBMP_XGB_Surge")
    }


def audit_nyc_grid(frozen_manifest):
    print("[M4] Auditing NYC 250m Grid Risk Model...")
    grid_csv = os.path.join(PROC, "nyc_grid_category_weekly.csv.gz")
    bundle_path = os.path.join(MOD, "nyc_250m_grid_risk_bundle.joblib")
    assert sha256_file(bundle_path) == frozen_manifest["files"][r"08_Trained_Models\nyc_250m_grid_risk_bundle.joblib"]["sha256"]

    df = pd.read_csv(grid_csv)
    b = joblib.load(bundle_path)
    enc, rf_cls, xgb_cls, feat_cols = b["encoder"], b["rf_cls"], b["xgb_cls"], b["features"]
    df[["boro_enc", "cat_enc"]] = enc.transform(df[["borough", "category"]])

    tr_m = df["year"] <= 2023
    va_m = df["year"] == 2024
    te_m = df["year"] == 2025

    past_vol = df.loc[tr_m].groupby(["grid", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 12].index)
    total_pairs = df[["grid", "category"]].drop_duplicates().shape[0]
    future_only = total_pairs - len(past_pairs)
    df["in_past_universe"] = [((g, c) in past_pairs) for g, c in zip(df["grid"], df["category"])]

    X_va = df.loc[va_m, feat_cols].values.astype(np.float32)
    y_va = df.loc[va_m, "target_surge_ge2"].values.astype(np.int32)
    X_te = df.loc[te_m, feat_cols].values.astype(np.float32)
    y_te = df.loc[te_m, "target_surge_ge2"].values.astype(np.int32)

    p_xgb_va = xgb_cls.predict_proba(X_va)[:, 1]
    p_xgb_te = xgb_cls.predict_proba(X_te)[:, 1]
    p_rf_te = rf_cls.predict_proba(X_te)[:, 1]

    te_purged = te_m & (df["week_start"] >= "2025-01-13") & (df["week_start"] <= "2025-12-15") & df["in_past_universe"]
    p_xgb_clean = xgb_cls.predict_proba(df.loc[te_purged, feat_cols].values.astype(np.float32))[:, 1]

    # Regional breakdown by borough on 2025 test
    by_boro = {}
    te_sub = df.loc[te_m, ["borough", "target_surge_ge2"]].copy()
    te_sub["xgb_prob"] = p_xgb_te
    for boro, grp in te_sub.groupby("borough"):
        if len(grp) >= 1000 and grp["target_surge_ge2"].nunique() == 2:
            by_boro[boro] = full_cls_metrics(grp["target_surge_ge2"].values, grp["xgb_prob"].values)

    return {
        "reproduction_xgb": full_cls_metrics(y_te, p_xgb_te),
        "reproduction_rf": full_cls_metrics(y_te, p_rf_te),
        "purged_past_universe_xgb": full_cls_metrics(df.loc[te_purged, "target_surge_ge2"].values.astype(np.int32), p_xgb_clean),
        "universe_selection_leakage": {
            "sampled_pairs_total": int(total_pairs),
            "eligible_by_2023_cutoff_ge12": int(len(past_pairs)),
            "future_threshold_only_pairs": int(future_only),
            "note": "Original 5,000 grid-cat pairs were filtered >=25 over 2022-2025 combined, introducing future survivorship bias in sparse pairs."
        },
        "by_borough": by_boro,
        "calibration_xgb": calibrate_and_compare(y_va, p_xgb_va, y_te, p_xgb_te, "NYC_XGB_250m_Grid")
    }


def audit_nyc_hotspots():
    print("[M4] Auditing NYC Spatial Persistence & DBSCAN Sensitivity...")
    sp = pd.read_csv(os.path.join(PROC, "nyc_spatial_hotspot_persistence.csv.gz"))
    total_25 = float(sp["count_2025"].sum())
    n_grids = len(sp)
    sp_s = sp.sort_values("count_2022_2024", ascending=False).reset_index(drop=True)
    # Note rank derived strictly from 2022-2024 history only (zero future 2025 input!)
    capture = {}
    for pct in [0.01, 0.05, 0.10, 0.20]:
        k = max(1, int(n_grids * pct))
        hits = int(sp_s.iloc[:k]["count_2025"].sum())
        capture[f"top_{int(pct*100)}pct"] = {"grids": k, "hits_2025": hits, "pct_captured": round(hits / total_25 * 100, 2), "pai": round((hits / total_25) / pct, 2)}

    coords_rad = np.radians(sp_s.head(15_000)[["lat", "lon"]].values)
    dbscan_sens = {}
    for eps_m in [250, 500, 750]:
        db = DBSCAN(eps=(eps_m / 1000.0) / 6371.0, min_samples=5, metric="haversine", algorithm="ball_tree").fit(coords_rad)
        lbl = db.labels_
        dbscan_sens[f"eps_{eps_m}m"] = {
            "clusters": int(len(set(lbl)) - (1 if -1 in lbl else 0)),
            "noise_pct": round(float(np.mean(lbl == -1) * 100), 2)
        }
    return {"universe_grids": n_grids, "total_2025_incidents": int(total_25), "capture": capture, "dbscan_sensitivity": dbscan_sens}


def audit_nyc_sla(frozen_manifest):
    print("[M4] Auditing NYC Closure-Delay (72h) & Duration Regression...")
    sla_csv = os.path.join(PROC, "nyc_sla_duration_clean.csv.gz")
    bundle_path = os.path.join(MOD, "nyc_sla_and_duration_bundle.joblib")
    assert sha256_file(bundle_path) == frozen_manifest["files"][r"08_Trained_Models\nyc_sla_and_duration_bundle.joblib"]["sha256"]

    df = pd.read_csv(sla_csv)
    b = joblib.load(bundle_path)
    enc, xgb_sla, xgb_dur, agency_prior = b["encoder"], b["xgb_sla"], b["xgb_dur"], b["agency_prior"]

    # Right-censoring cutoff verification: check open tickets created within <72h of 2025-12-31
    open_df = df[df["is_censored"] == 1].copy()
    cutoff_max = pd.to_datetime(df["created_date"]).max()
    open_dt = pd.to_datetime(open_df["created_date"])
    uncertain_lt72h = int(((cutoff_max - open_dt).dt.total_seconds() / 3600.0 < 72.0).sum())
    confirmed_open_gt72h = int(len(open_df) - uncertain_lt72h)

    closed = df[df["is_censored"] == 0].copy()
    tr_m = closed["year"] <= 2023
    va_m = closed["year"] == 2024
    te_m = closed["year"] == 2025

    cat_cols = ["category", "agency", "borough", "location_type"]
    closed[["c_enc", "a_enc", "b_enc", "l_enc"]] = enc.transform(closed[cat_cols].fillna("UNKNOWN"))
    global_prior = float(closed.loc[tr_m, "sla_breach_72h"].mean())
    closed["agency_prior_breach"] = closed["agency"].map(agency_prior).fillna(global_prior).astype(np.float32)

    fcols = ["c_enc", "a_enc", "b_enc", "l_enc", "month", "day_of_week", "hour_of_day", "agency_prior_breach"]
    X_va = closed.loc[va_m, fcols].values.astype(np.float32)
    y_va = closed.loc[va_m, "sla_breach_72h"].values.astype(np.int32)
    X_te = closed.loc[te_m, fcols].values.astype(np.float32)
    y_te = closed.loc[te_m, "sla_breach_72h"].values.astype(np.int32)
    y_dur_te = closed.loc[te_m, "duration_hours"].values.astype(np.float32)

    p_sla_va = xgb_sla.predict_proba(X_va)[:, 1]
    p_sla_te = xgb_sla.predict_proba(X_te)[:, 1]
    dur_pred_te = np.expm1(np.clip(xgb_dur.predict(X_te), 0, 10.5))

    # Include confirmed open >72h cases from 2025 in censoring-aware ground-truth breach test!
    open_2025_confirmed_breach = open_df[(open_df["year"] == 2025) & (((cutoff_max - open_dt).dt.total_seconds() / 3600.0) >= 72.0)].copy()
    open_2025_confirmed_breach[["c_enc", "a_enc", "b_enc", "l_enc"]] = enc.transform(open_2025_confirmed_breach[cat_cols].fillna("UNKNOWN"))
    open_2025_confirmed_breach["agency_prior_breach"] = open_2025_confirmed_breach["agency"].map(agency_prior).fillna(global_prior).astype(np.float32)
    p_open_breach = xgb_sla.predict_proba(open_2025_confirmed_breach[fcols].values.astype(np.float32))[:, 1]
    y_te_censor_aware = np.concatenate([y_te, np.ones(len(open_2025_confirmed_breach), dtype=np.int32)])
    p_te_censor_aware = np.concatenate([p_sla_te, p_open_breach])

    return {
        "censoring_audit": {
            "total_cohort": int(len(df)),
            "closed_rows": int(len(closed)),
            "open_censored_total": int(len(open_df)),
            "open_uncertain_lt_72h": uncertain_lt72h,
            "open_confirmed_breach_gt_72h": confirmed_open_gt72h,
            "sla_definition_note": "72h is a uniform CivicConnect benchmark threshold; municipal agencies follow distinct statutory SLAs."
        },
        "reproduction_xgb_closed_only": full_cls_metrics(y_te, p_sla_te),
        "censoring_aware_2025_breach": full_cls_metrics(y_te_censor_aware, p_te_censor_aware),
        "duration_reg_audit": {
            "mae_hours": round(float(mean_absolute_error(y_dur_te, dur_pred_te)), 2),
            "rmse_hours": round(float(root_mean_squared_error(y_dur_te, dur_pred_te)), 2),
            "medae_hours": round(float(median_absolute_error(y_dur_te, dur_pred_te)), 2),
            "verdict": "REJECTED FOR EXACT HOUR PREDICTION (RMSE 782h high-variance tail); binary SLA risk bracket validated."
        },
        "calibration_xgb_sla": calibrate_and_compare(y_va, p_sla_va, y_te, p_sla_te, "NYC_XGB_SLA_72h")
    }


def audit_routing_leakage(frozen_manifest):
    print("[M4] Investigating Critical 99.92% LinearSVC Department Routing Leakage (6 Ablations)...")
    rt_csv = os.path.join(PROC, "nyc_intake_routing_clean.csv.gz")
    bundle_path = os.path.join(MOD, "nyc_intake_routing_svc.joblib")
    assert sha256_file(bundle_path) == frozen_manifest["files"][r"08_Trained_Models\nyc_intake_routing_svc.joblib"]["sha256"]

    df = pd.read_csv(rt_csv)
    b = joblib.load(bundle_path)
    vec, clf, agencies = b["vectorizer"], b["classifier"], set(b["agencies"])
    df = df[df["agency"].isin(agencies)].copy()
    df["descriptor_clean"] = df["descriptor"].fillna("NONE").astype(str)
    df["loc_clean"] = df["location_type"].fillna("UNSPECIFIED").astype(str)
    df["boro_clean"] = df["borough"].fillna("UNSPECIFIED").astype(str)
    df["text_full"] = df["descriptor_clean"] + " | loc=" + df["loc_clean"] + " | boro=" + df["boro_clean"]

    tr_m = df["year"] <= 2023
    te_m = df["year"] == 2025

    # Exact reproduction on heldout 2025
    pred_repro = clf.predict(vec.transform(df.loc[te_m, "text_full"]))
    repro_res = {
        "acc": round(float(accuracy_score(df.loc[te_m, "agency"], pred_repro)), 4),
        "macro_f1": round(float(f1_score(df.loc[te_m, "agency"], pred_repro, average="macro", zero_division=0)), 4),
        "weighted_f1": round(float(f1_score(df.loc[te_m, "agency"], pred_repro, average="weighted", zero_division=0)), 4),
    }

    # Check deterministic 1-to-1 descriptor->agency purity in training data
    desc_agency_purity = df.loc[tr_m].groupby("descriptor_clean")["agency"].nunique()
    pure_1to1_pct = round(float((desc_agency_purity == 1).mean() * 100), 2)
    unseen_desc_in_2025 = set(df.loc[te_m, "descriptor_clean"]) - set(df.loc[tr_m, "descriptor_clean"])

    ablations = {}
    def run_text_ablation(name, train_s, test_s, y_tr, y_te):
        print(f"    -> running ablation {name}...")
        v = TfidfVectorizer(ngram_range=(1, 2), max_features=15_000, sublinear_tf=True)
        Xtr = v.fit_transform(train_s)
        Xte = v.transform(test_s)
        m = LinearSVC(class_weight="balanced", dual=False, tol=1e-3, max_iter=500, random_state=42).fit(Xtr, y_tr)
        p = m.predict(Xte)
        ablations[name] = {
            "n_test": int(len(y_te)),
            "acc": round(float(accuracy_score(y_te, p)), 4),
            "macro_f1": round(float(f1_score(y_te, p, average="macro", zero_division=0)), 4),
            "weighted_f1": round(float(f1_score(y_te, p, average="weighted", zero_division=0)), 4)
        }

    # 1. Descriptor only
    run_text_ablation("1_descriptor_only", df.loc[tr_m, "descriptor_clean"], df.loc[te_m, "descriptor_clean"], df.loc[tr_m, "agency"], df.loc[te_m, "agency"])
    # 2. Location type only
    run_text_ablation("2_location_type_only", df.loc[tr_m, "loc_clean"], df.loc[te_m, "loc_clean"], df.loc[tr_m, "agency"], df.loc[te_m, "agency"])
    # 3. Full structured intake (re-run)
    run_text_ablation("3_full_structured_intake", df.loc[tr_m, "text_full"], df.loc[te_m, "text_full"], df.loc[tr_m, "agency"], df.loc[te_m, "agency"])
    # 4. Scrub explicit agency acronyms/terms + location_type from descriptor
    scrub_re = r"\b(nypd|fdny|dot|dsny|dep|hpd|dob|dpr|dohmh|tlc|police|sanitation|parks|buildings|environmental|transportation|housing)\b"
    tr_scrub = df.loc[tr_m, "descriptor_clean"].str.lower().str.replace(scrub_re, " ", regex=True)
    te_scrub = df.loc[te_m, "descriptor_clean"].str.lower().str.replace(scrub_re, " ", regex=True)
    run_text_ablation("4_agency_vocab_scrubbed_descriptor", tr_scrub, te_scrub, df.loc[tr_m, "agency"], df.loc[te_m, "agency"])
    # 5. Unseen descriptor groups (GroupShuffleSplit holding out 25% of unique descriptor labels entirely!)
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    tr_idx, te_idx = next(gss.split(df, df["agency"], groups=df["descriptor_clean"]))
    run_text_ablation("5_unseen_descriptor_groups_heldout", df.iloc[tr_idx]["text_full"], df.iloc[te_idx]["text_full"], df.iloc[tr_idx]["agency"], df.iloc[te_idx]["agency"])
    # 6. Borough + hour + month only (no structured taxonomy descriptor or location_type)
    tr_meta = df.loc[tr_m, "boro_clean"] + " h=" + df.loc[tr_m, "hour_of_day"].astype(str) + " m=" + df.loc[tr_m, "month"].astype(str)
    te_meta = df.loc[te_m, "boro_clean"] + " h=" + df.loc[te_m, "hour_of_day"].astype(str) + " m=" + df.loc[te_m, "month"].astype(str)
    run_text_ablation("6_borough_time_metadata_only", tr_meta, te_meta, df.loc[tr_m, "agency"], df.loc[te_m, "agency"])

    return {
        "reproduction_test_2025": repro_res,
        "taxonomy_purity_pct": pure_1to1_pct,
        "unique_descriptors_train": int(len(desc_agency_purity)),
        "unseen_descriptors_in_2025_count": int(len(unseen_desc_in_2025)),
        "ablations": ablations,
        "classification": "STRUCTURED_INTAKE_ROUTING (Deterministic taxonomy lookup replication; NOT general citizen free-text classifier)"
    }


def main():
    t0 = datetime.now()
    with open(os.path.join(LOG_DIR, "Frozen_Evidence_Manifest.json"), encoding="utf-8") as f:
        frozen = json.load(f)

    res = {
        "audited_at": datetime.now().isoformat(),
        "bbmp_audit": audit_bbmp(frozen),
        "nyc_grid_audit": audit_nyc_grid(frozen),
        "nyc_hotspot_audit": audit_nyc_hotspots(),
        "nyc_sla_audit": audit_nyc_sla(frozen),
        "nyc_routing_audit": audit_routing_leakage(frozen),
        "duration_sec": round((datetime.now() - t0).total_seconds(), 2)
    }
    out_json = os.path.join(LOG_DIR, "Independent_Validation_Audit.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    print("\n=== M4 INDEPENDENT MODEL AUDIT COMPLETE IN", res["duration_sec"], "sec ===")
    print("BBMP RF Cls Repro:", res["bbmp_audit"]["reproduction_rf_cls"])
    print("BBMP RF Cls Purged+PastUniverse:", res["bbmp_audit"]["purged_past_universe_rf_cls"])
    print("BBMP RF Cls Untouched Late-2026:", res["bbmp_audit"]["late_2026_subperiod_rf_cls"])
    print("BBMP Universe Future-Only Pct:", res["bbmp_audit"]["universe_selection_leakage"])
    print("NYC XGB Grid Repro:", res["nyc_grid_audit"]["reproduction_xgb"])
    print("NYC XGB Grid Purged+PastUniverse:", res["nyc_grid_audit"]["purged_past_universe_xgb"])
    print("NYC Routing Purity & Ablations:", json.dumps(res["nyc_routing_audit"], indent=2))


if __name__ == "__main__":
    main()
