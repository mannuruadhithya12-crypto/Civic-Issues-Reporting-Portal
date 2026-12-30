"""
server/ml/scripts/retrain_leak_free_v2.py
M4 Remediation: Leak-free, training-cutoff-only, purge-gapped, calibrated v2 model retraining.
NEVER overwrites frozen v1 baselines in 08_Trained_Models/*.joblib or server/ml/artifacts/metadata_v1.json.
Writes strictly to D:/CSP-V2/CivicConnect_Datasets/08_Trained_Models/v2/.
"""

import hashlib
import json
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import IsotonicRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, average_precision_score, balanced_accuracy_score,
    brier_score_loss, confusion_matrix, f1_score, matthews_corrcoef,
    mean_absolute_error, median_absolute_error, precision_score, r2_score,
    recall_score, roc_auc_score, root_mean_squared_error
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import OrdinalEncoder, StandardScaler
from sklearn.svm import LinearSVC
from xgboost import XGBClassifier, XGBRegressor

ROOT = r"D:\CSP-V2\CivicConnect_Datasets"
PROC = os.path.join(ROOT, "05_Processed_Datasets")
V2_DIR = os.path.join(ROOT, "08_Trained_Models", "v2")
os.makedirs(V2_DIR, exist_ok=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def ece_and_bins(y_true, y_prob, n_bins=10):
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    rows = []
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        m = (y_prob >= lo) & (y_prob <= hi) if i == n_bins - 1 else (y_prob >= lo) & (y_prob < hi)
        cnt = int(m.sum())
        if cnt > 0:
            mp = float(y_prob[m].mean())
            ep = float(y_true[m].mean())
            ece += (cnt / n) * abs(ep - mp)
            rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "count": cnt, "mean_pred": round(mp, 4), "emp_pos_rate": round(ep, 4)})
        else:
            rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "count": 0, "mean_pred": None, "emp_pos_rate": None})
    return round(float(ece), 5), rows


def eval_binary(y_true, y_prob, thresh=0.5):
    y_pred = (y_prob >= thresh).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    spec = tn / (tn + fp) if (tn + fp) > 0 else 0.0
    ece, bins = ece_and_bins(y_true, y_prob)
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
        "ece": ece,
        "tp": int(tp), "tn": int(tn), "fp": int(fp), "fn": int(fn),
        "calibration_bins": bins
    }


def fit_best_calibrator(y_val, p_val_raw, y_test, p_test_raw):
    eps = 1e-6
    pv = np.clip(p_val_raw, eps, 1 - eps)
    pt = np.clip(p_test_raw, eps, 1 - eps)
    lv = np.log(pv / (1 - pv)).reshape(-1, 1)
    lt = np.log(pt / (1 - pt)).reshape(-1, 1)

    sig = LogisticRegression(C=1.0, max_iter=200)
    sig.fit(lv, y_val)
    p_val_sig = sig.predict_proba(lv)[:, 1]
    p_test_sig = sig.predict_proba(lt)[:, 1]

    iso = IsotonicRegression(out_of_bounds="clip")
    iso.fit(p_val_raw, y_val)
    p_val_iso = iso.predict(p_val_raw)
    p_test_iso = iso.predict(p_test_raw)

    b_sig = brier_score_loss(y_val, p_val_sig)
    b_iso = brier_score_loss(y_val, p_val_iso)

    if b_iso <= b_sig:
        chosen_type = "isotonic"
        cal_obj = iso
        p_val_cal = p_val_iso
        p_test_cal = p_test_iso
    else:
        chosen_type = "sigmoid"
        cal_obj = sig
        p_val_cal = p_val_sig
        p_test_cal = p_test_sig

    best_th = 0.5
    best_vf1 = -1.0
    for th in np.linspace(0.25, 0.75, 21):
        f1v = f1_score(y_val, (p_val_cal >= th).astype(int), zero_division=0)
        if f1v > best_vf1:
            best_vf1 = f1v
            best_th = float(round(th, 3))

    return {
        "calibrator_type": chosen_type,
        "calibrator": cal_obj,
        "decision_threshold": best_th,
        "val_metrics_calibrated": eval_binary(y_val, p_val_cal, best_th),
        "test_metrics_raw": eval_binary(y_test, p_test_raw, 0.5),
        "test_metrics_calibrated_05": eval_binary(y_test, p_test_cal, 0.5),
        "test_metrics_calibrated_tuned": eval_binary(y_test, p_test_cal, best_th),
    }


def compute_bounds(X, cols):
    return {
        col: {
            "min": round(float(np.min(X[:, i])), 4),
            "p99": round(float(np.percentile(X[:, i], 99)), 4),
            "max": round(float(np.max(X[:, i])), 4)
        }
        for i, col in enumerate(cols)
    }


def retrain_bbmp_v2():
    print("[v2] Training Bengaluru BBMP Leak-Free Calibrated v2 Bundle...")
    csv_path = os.path.join(PROC, "bbmp_ward_category_weekly.csv.gz")
    df = pd.read_csv(csv_path)

    # Strict training-cutoff universe: pairs with >= 10 reports strictly before 2024-07-01
    tr_raw = df["week_start"] <= "2024-06-30"
    past_vol = df.loc[tr_raw].groupby(["ward", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 10].index)
    df = df[[((w, c) in past_pairs) for w, c in zip(df["ward"], df["category"])]].copy()

    # Purge gaps (>= 7d buffer at splits) + exclude incomplete tail >= 2026-11-30
    tr_m = df["week_start"] <= "2024-06-30"
    va_m = (df["week_start"] >= "2024-07-15") & (df["week_start"] <= "2025-06-29")
    te_m = (df["week_start"] >= "2025-07-14") & (df["week_start"] <= "2026-11-23")

    assert set(df.loc[tr_m, "week_start"]).isdisjoint(set(df.loc[va_m, "week_start"]))
    assert set(df.loc[va_m, "week_start"]).isdisjoint(set(df.loc[te_m, "week_start"]))

    enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
    enc.fit(df.loc[tr_m, ["ward", "category"]])
    df[["ward_enc", "cat_enc"]] = enc.transform(df[["ward", "category"]])

    feat_cols = [
        "ward_enc", "cat_enc", "lag_1w", "lag_2w", "lag_3w", "lag_4w",
        "roll_4w_sum", "roll_8w_sum", "roll_12w_sum", "roll_4w_max",
        "growth_1w_vs_prev1w", "ward_lag_4w_sum", "week_of_year", "month"
    ]

    X_tr = df.loc[tr_m, feat_cols].values.astype(np.float32)
    y_tr = df.loc[tr_m, "target_surge_ge2"].values.astype(np.int32)
    y_tr_reg = df.loc[tr_m, "target_count"].values.astype(np.float32)

    X_va = df.loc[va_m, feat_cols].values.astype(np.float32)
    y_va = df.loc[va_m, "target_surge_ge2"].values.astype(np.int32)

    X_te = df.loc[te_m, feat_cols].values.astype(np.float32)
    y_te = df.loc[te_m, "target_surge_ge2"].values.astype(np.int32)
    y_te_reg = df.loc[te_m, "target_count"].values.astype(np.float32)

    # 1. Random Forest Classifier
    rf = RandomForestClassifier(
        n_estimators=120, max_depth=16, min_samples_leaf=5,
        class_weight="balanced_subsample", n_jobs=-1, random_state=42
    )
    rf.fit(X_tr, y_tr)
    rf_cal = fit_best_calibrator(y_va, rf.predict_proba(X_va)[:, 1], y_te, rf.predict_proba(X_te)[:, 1])

    # 2. XGBoost Classifier
    scale_pos = float((y_tr == 0).sum() / max(1, (y_tr == 1).sum()))
    xgb = XGBClassifier(
        n_estimators=220, max_depth=6, learning_rate=0.06, subsample=0.85,
        colsample_bytree=0.85, scale_pos_weight=scale_pos, tree_method="hist",
        n_jobs=-1, random_state=42, eval_metric="logloss"
    )
    xgb.fit(X_tr, y_tr)
    xgb_cal = fit_best_calibrator(y_va, xgb.predict_proba(X_va)[:, 1], y_te, xgb.predict_proba(X_te)[:, 1])

    # 3. Logistic Regression baseline (scaled on Train only)
    scaler = StandardScaler().fit(X_tr)
    lr = LogisticRegression(class_weight="balanced", max_iter=300, random_state=42).fit(scaler.transform(X_tr), y_tr)
    p_lr_te = lr.predict_proba(scaler.transform(X_te))[:, 1]
    lr_te_metrics = eval_binary(y_te, p_lr_te, 0.5)

    # 4. Persistence & Rolling-4w baselines
    persist_pred = (df.loc[te_m, "lag_1w"].values >= 2).astype(int)
    persist_f1 = round(float(f1_score(y_te, persist_pred, zero_division=0)), 4)
    persist_bal = round(float(balanced_accuracy_score(y_te, persist_pred)), 4)

    # 5. XGB Regressor
    xgb_reg = XGBRegressor(
        n_estimators=220, max_depth=6, learning_rate=0.06, subsample=0.85,
        colsample_bytree=0.85, tree_method="hist", n_jobs=-1, random_state=42
    )
    xgb_reg.fit(X_tr, y_tr_reg)
    pred_reg = np.maximum(0.0, xgb_reg.predict(X_te))
    roll4_pred = (df.loc[te_m, "roll_4w_sum"].values / 4.0)

    bundle = {
        "model_id": "bbmp-ward-surge-v2",
        "version": "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "encoder": enc,
        "scaler": scaler,
        "rf_cls": rf,
        "xgb_cls": xgb,
        "xgb_reg": xgb_reg,
        "calibrator_type": rf_cal["calibrator_type"],
        "calibrator": rf_cal["calibrator"],
        "decision_threshold": rf_cal["decision_threshold"],
        "features": feat_cols,
        "seen_wards": sorted(df.loc[tr_m, "ward"].unique().tolist()),
        "seen_categories": sorted(df.loc[tr_m, "category"].unique().tolist()),
        "feature_bounds": compute_bounds(X_tr, feat_cols),
        "geographic_scope": "Bengaluru BBMP (Ward-Level Only)",
        "domain_notes": "Valid only for known BBMP administrative wards with >=10 pre-cutoff historical reports; cannot predict arbitrary GPS coordinates."
    }
    out_path = os.path.join(V2_DIR, "bbmp_ward_v2_bundle.joblib")
    joblib.dump(bundle, out_path, compress=3)

    return {
        "artifact": "bbmp_ward_v2_bundle.joblib",
        "sha256": sha256_file(out_path),
        "dataset_sha256": sha256_file(csv_path),
        "eligible_pairs_train_cutoff": len(past_pairs),
        "splits": {"train": int(tr_m.sum()), "val": int(va_m.sum()), "test": int(te_m.sum())},
        "rf_cls": {k: v for k, v in rf_cal.items() if k != "calibrator"},
        "xgb_cls": {k: v for k, v in xgb_cal.items() if k != "calibrator"},
        "logistic_reg_test": lr_te_metrics,
        "persistence_baseline": {"f1": persist_f1, "balanced_accuracy": persist_bal},
        "demand_regression": {
            "xgb_mae": round(float(mean_absolute_error(y_te_reg, pred_reg)), 4),
            "xgb_rmse": round(float(root_mean_squared_error(y_te_reg, pred_reg)), 4),
            "xgb_r2": round(float(r2_score(y_te_reg, pred_reg)), 4),
            "roll4_baseline_mae": round(float(mean_absolute_error(y_te_reg, roll4_pred)), 4),
            "roll4_baseline_rmse": round(float(root_mean_squared_error(y_te_reg, roll4_pred)), 4)
        }
    }


def retrain_nyc_grid_v2():
    print("[v2] Training NYC 250m Grid Risk Leak-Free Calibrated v2 Bundle...")
    csv_path = os.path.join(PROC, "nyc_grid_category_weekly.csv.gz")
    df = pd.read_csv(csv_path)

    tr_raw = df["year"] <= 2023
    past_vol = df.loc[tr_raw].groupby(["grid", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 12].index)
    df = df[[((g, c) in past_pairs) for g, c in zip(df["grid"], df["category"])]].copy()

    tr_m = df["week_start"] <= "2023-12-25"
    va_m = (df["week_start"] >= "2024-01-08") & (df["week_start"] <= "2024-12-23")
    te_m = (df["week_start"] >= "2025-01-06") & (df["week_start"] <= "2025-12-22")

    enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
    enc.fit(df.loc[tr_m, ["borough", "category"]])
    df[["boro_enc", "cat_enc"]] = enc.transform(df[["borough", "category"]])

    feat_cols = [
        "lat", "lon", "boro_enc", "cat_enc", "grid_total_lag1w", "grid_total_lag4w",
        "grid_total_lag12w", "cat_lag1w", "cat_lag2w", "cat_lag4w", "cat_roll4w_sum",
        "cat_roll12w_sum", "cat_roll4w_max", "recent_growth", "week_of_year", "month"
    ]

    X_tr = df.loc[tr_m, feat_cols].values.astype(np.float32)
    y_tr = df.loc[tr_m, "target_surge_ge2"].values.astype(np.int32)
    X_va = df.loc[va_m, feat_cols].values.astype(np.float32)
    y_va = df.loc[va_m, "target_surge_ge2"].values.astype(np.int32)
    X_te = df.loc[te_m, feat_cols].values.astype(np.float32)
    y_te = df.loc[te_m, "target_surge_ge2"].values.astype(np.int32)

    scale_pos = float((y_tr == 0).sum() / max(1, (y_tr == 1).sum()))
    xgb = XGBClassifier(
        n_estimators=220, max_depth=6, learning_rate=0.06, subsample=0.85,
        colsample_bytree=0.85, scale_pos_weight=scale_pos, tree_method="hist",
        n_jobs=-1, random_state=42, eval_metric="logloss"
    )
    xgb.fit(X_tr, y_tr)
    xgb_cal = fit_best_calibrator(y_va, xgb.predict_proba(X_va)[:, 1], y_te, xgb.predict_proba(X_te)[:, 1])

    rf = RandomForestClassifier(
        n_estimators=100, max_depth=16, min_samples_leaf=5,
        class_weight="balanced_subsample", n_jobs=-1, random_state=42
    )
    rf.fit(X_tr, y_tr)
    rf_te_metrics = eval_binary(y_te, rf.predict_proba(X_te)[:, 1], 0.5)

    scaler = StandardScaler().fit(X_tr)
    lr = LogisticRegression(class_weight="balanced", max_iter=300, random_state=42).fit(scaler.transform(X_tr), y_tr)
    lr_te_metrics = eval_binary(y_te, lr.predict_proba(scaler.transform(X_te))[:, 1], 0.5)

    bundle = {
        "model_id": "nyc-grid-risk-v2",
        "version": "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "encoder": enc,
        "scaler": scaler,
        "xgb_cls": xgb,
        "rf_cls": rf,
        "calibrator_type": xgb_cal["calibrator_type"],
        "calibrator": xgb_cal["calibrator"],
        "decision_threshold": xgb_cal["decision_threshold"],
        "features": feat_cols,
        "seen_boroughs": sorted(df.loc[tr_m, "borough"].dropna().unique().tolist()),
        "seen_categories": sorted(df.loc[tr_m, "category"].dropna().unique().tolist()),
        "geo_bbox": {"lat_min": 40.48, "lat_max": 40.92, "lon_min": -74.26, "lon_max": -73.70},
        "feature_bounds": compute_bounds(X_tr, feat_cols),
        "geographic_scope": "New York City (250m Grid Only — NOT valid for Bengaluru)",
    }
    out_path = os.path.join(V2_DIR, "nyc_grid_v2_bundle.joblib")
    joblib.dump(bundle, out_path, compress=3)

    return {
        "artifact": "nyc_grid_v2_bundle.joblib",
        "sha256": sha256_file(out_path),
        "dataset_sha256": sha256_file(csv_path),
        "eligible_pairs_train_cutoff": len(past_pairs),
        "splits": {"train": int(tr_m.sum()), "val": int(va_m.sum()), "test": int(te_m.sum())},
        "xgb_cls": {k: v for k, v in xgb_cal.items() if k != "calibrator"},
        "rf_cls_raw_test": rf_te_metrics,
        "logistic_reg_raw_test": lr_te_metrics
    }


def retrain_nyc_sla_v2():
    print("[v2] Training NYC Censoring-Aware Calibrated 72h SLA v2 Bundle (Exact Duration Regression Rejected)...")
    csv_path = os.path.join(PROC, "nyc_sla_duration_clean.csv.gz")
    df = pd.read_csv(csv_path)

    cutoff_max = pd.to_datetime(df["created_date"]).max()
    created_dt = pd.to_datetime(df["created_date"])
    open_age_h = (cutoff_max - created_dt).dt.total_seconds() / 3600.0

    # Keep all closed complaints AND confirmed >72h open breaches; drop only <72h right-censored unknowns
    uncertain_mask = (df["is_censored"] == 1) & (open_age_h < 72.0)
    confirmed_open_mask = (df["is_censored"] == 1) & (open_age_h >= 72.0)
    clean_df = df[~uncertain_mask].copy()
    clean_df.loc[confirmed_open_mask[~uncertain_mask], "sla_breach_72h"] = 1

    tr_m = clean_df["year"] <= 2023
    va_m = clean_df["year"] == 2024
    te_m = clean_df["year"] == 2025

    cat_cols = ["category", "agency", "borough", "location_type"]
    clean_df[cat_cols] = clean_df[cat_cols].fillna("UNKNOWN")

    enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
    enc.fit(clean_df.loc[tr_m, cat_cols])
    clean_df[["c_enc", "a_enc", "b_enc", "l_enc"]] = enc.transform(clean_df[cat_cols])

    # Strictly compute agency prior from Train split only
    global_prior = float(clean_df.loc[tr_m, "sla_breach_72h"].mean())
    agency_prior = clean_df.loc[tr_m].groupby("agency")["sla_breach_72h"].mean().to_dict()
    clean_df["agency_prior_breach"] = clean_df["agency"].map(agency_prior).fillna(global_prior).astype(np.float32)

    fcols = ["c_enc", "a_enc", "b_enc", "l_enc", "month", "day_of_week", "hour_of_day", "agency_prior_breach"]
    X_tr = clean_df.loc[tr_m, fcols].values.astype(np.float32)
    y_tr = clean_df.loc[tr_m, "sla_breach_72h"].values.astype(np.int32)
    X_va = clean_df.loc[va_m, fcols].values.astype(np.float32)
    y_va = clean_df.loc[va_m, "sla_breach_72h"].values.astype(np.int32)
    X_te = clean_df.loc[te_m, fcols].values.astype(np.float32)
    y_te = clean_df.loc[te_m, "sla_breach_72h"].values.astype(np.int32)

    scale_pos = float((y_tr == 0).sum() / max(1, (y_tr == 1).sum()))
    xgb_sla = XGBClassifier(
        n_estimators=220, max_depth=6, learning_rate=0.06, subsample=0.85,
        colsample_bytree=0.85, scale_pos_weight=scale_pos, tree_method="hist",
        n_jobs=-1, random_state=42, eval_metric="logloss"
    )
    xgb_sla.fit(X_tr, y_tr)
    sla_cal = fit_best_calibrator(y_va, xgb_sla.predict_proba(X_va)[:, 1], y_te, xgb_sla.predict_proba(X_te)[:, 1])

    lr = LogisticRegression(class_weight="balanced", max_iter=300, random_state=42)
    scaler = StandardScaler().fit(X_tr)
    lr.fit(scaler.transform(X_tr), y_tr)
    lr_te = eval_binary(y_te, lr.predict_proba(scaler.transform(X_te))[:, 1], 0.5)

    bundle = {
        "model_id": "nyc-sla-72h-v2",
        "version": "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "encoder": enc,
        "xgb_sla": xgb_sla,
        "agency_prior": agency_prior,
        "global_prior": global_prior,
        "calibrator_type": sla_cal["calibrator_type"],
        "calibrator": sla_cal["calibrator"],
        "decision_threshold": sla_cal["decision_threshold"],
        "features": fcols,
        "duration_regressor_rejected": True,
        "seen_categories": sorted(clean_df.loc[tr_m, "category"].unique().tolist()),
        "seen_agencies": sorted(clean_df.loc[tr_m, "agency"].unique().tolist()),
        "seen_boroughs": sorted(clean_df.loc[tr_m, "borough"].unique().tolist()),
        "geographic_scope": "New York City Agencies Only (72h benchmark threshold)"
    }
    out_path = os.path.join(V2_DIR, "nyc_sla_v2_bundle.joblib")
    joblib.dump(bundle, out_path, compress=3)

    return {
        "artifact": "nyc_sla_v2_bundle.joblib",
        "sha256": sha256_file(out_path),
        "dataset_sha256": sha256_file(csv_path),
        "excluded_uncertain_lt72h": int(uncertain_mask.sum()),
        "included_confirmed_open_gt72h": int(confirmed_open_mask.sum()),
        "splits": {"train": int(tr_m.sum()), "val": int(va_m.sum()), "test": int(te_m.sum())},
        "xgb_sla": {k: v for k, v in sla_cal.items() if k != "calibrator"},
        "logistic_reg_raw_test": lr_te,
        "duration_regression_status": "NOT_APPLICABLE / REJECTED (RMSE 782h heavy tail)"
    }


def retrain_routing_v2():
    print("[v2] Training Scoped Structured-Intake Routing v2 Bundle (with OOV Abstention & Confidence Margin)...")
    csv_path = os.path.join(PROC, "nyc_intake_routing_clean.csv.gz")
    df = pd.read_csv(csv_path)
    df["descriptor_clean"] = df["descriptor"].fillna("NONE").astype(str)
    df["loc_clean"] = df["location_type"].fillna("UNSPECIFIED").astype(str)
    df["boro_clean"] = df["borough"].fillna("UNSPECIFIED").astype(str)
    df["text_full"] = df["descriptor_clean"] + " | loc=" + df["loc_clean"] + " | boro=" + df["boro_clean"]

    tr_m = df["year"] <= 2023
    va_m = df["year"] == 2024
    te_m = df["year"] == 2025

    top_agencies = sorted(df.loc[tr_m, "agency"].value_counts().head(10).index.tolist())
    df = df[df["agency"].isin(top_agencies)].copy()
    tr_m = df["year"] <= 2023
    va_m = df["year"] == 2024
    te_m = df["year"] == 2025

    vec = TfidfVectorizer(ngram_range=(1, 2), max_features=20_000, sublinear_tf=True)
    X_tr = vec.fit_transform(df.loc[tr_m, "text_full"])
    X_va = vec.transform(df.loc[va_m, "text_full"])
    X_te = vec.transform(df.loc[te_m, "text_full"])

    clf = LinearSVC(class_weight="balanced", dual=False, tol=1e-3, max_iter=500, random_state=42)
    clf.fit(X_tr, df.loc[tr_m, "agency"])

    # Confidence calibration via softmax-margin logistic regression fit on Val decision margins
    va_scores = clf.decision_function(X_va)
    va_top1 = np.max(va_scores, axis=1)
    va_sorted = np.sort(va_scores, axis=1)
    va_margin = (va_sorted[:, -1] - va_sorted[:, -2]).reshape(-1, 1)
    va_correct = (clf.predict(X_va) == df.loc[va_m, "agency"].values).astype(int)

    conf_cal = LogisticRegression(max_iter=200).fit(va_margin, va_correct) if len(np.unique(va_correct)) == 2 else None

    te_pred = clf.predict(X_te)
    te_acc = round(float(accuracy_score(df.loc[te_m, "agency"], te_pred)), 4)
    te_mf1 = round(float(f1_score(df.loc[te_m, "agency"], te_pred, average="macro", zero_division=0)), 4)

    bundle = {
        "model_id": "nyc-structured-routing-v2",
        "version": "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "vectorizer": vec,
        "classifier": clf,
        "confidence_calibrator": conf_cal,
        "agencies": top_agencies,
        "min_nonzero_tfidf_tokens": 1,
        "min_margin_for_confident_route": 0.15,
        "classification": "STRUCTURED_INTAKE_ROUTING",
        "geographic_scope": "NYC 311 Taxonomy Only — DO NOT use for free-text citizen triage in Bengaluru"
    }
    out_path = os.path.join(V2_DIR, "nyc_routing_v2_structured.joblib")
    joblib.dump(bundle, out_path, compress=3)

    return {
        "artifact": "nyc_routing_v2_structured.joblib",
        "sha256": sha256_file(out_path),
        "dataset_sha256": sha256_file(csv_path),
        "splits": {"train": int(tr_m.sum()), "val": int(va_m.sum()), "test": int(te_m.sum())},
        "test_accuracy": te_acc,
        "test_macro_f1": te_mf1,
        "classification": "STRUCTURED_INTAKE_ROUTING (Shadow/Research Taxonomy Reference Only)"
    }


def main():
    t0 = datetime.now(timezone.utc)
    res = {
        "generated_at": t0.isoformat(),
        "bbmp_v2": retrain_bbmp_v2(),
        "nyc_grid_v2": retrain_nyc_grid_v2(),
        "nyc_sla_v2": retrain_nyc_sla_v2(),
        "nyc_routing_v2": retrain_routing_v2(),
    }
    res["duration_sec"] = round((datetime.now(timezone.utc) - t0).total_seconds(), 2)
    out_json = os.path.join(V2_DIR, "v2_Evaluation_Results.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    print(f"=== M4 LEAK-FREE v2 RETRAINING COMPLETE IN {res['duration_sec']}s ===")
    print("BBMP RF v2 Test Tuned F1/ROC-AUC/ECE:", res["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["f1"], res["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["roc_auc"], res["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_05"]["ece"])
    print("NYC Grid XGB v2 Test Tuned F1/ROC-AUC/ECE:", res["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["f1"], res["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["roc_auc"], res["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_05"]["ece"])
    print("NYC SLA XGB v2 Test Tuned F1/ROC-AUC/ECE:", res["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["f1"], res["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["roc_auc"], res["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_05"]["ece"])
    print("NYC Routing v2 Acc/Macro-F1:", res["nyc_routing_v2"]["test_accuracy"], res["nyc_routing_v2"]["test_macro_f1"])


if __name__ == "__main__":
    main()
