"""
server/ml/rl_research/data_prep.py
Strict chronological Train / Validation / Holdout data loader and feature builder
for Bengaluru BBMP and NYC 311 historical RL research environments.
- Preserves exact v2 leak-free chronological splits and pre-cutoff entity selection.
- Fits all normalization/scaling statistics and NYC censoring-aware SLA survival strictly on Train.
- Scores in-domain v2 calibrated surge probability from <= t-1 lag features ONLY (never target_count).
"""

import hashlib
import json
import os
from typing import Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd

DATASETS_ROOT = r"D:\CSP-V2\CivicConnect_Datasets"
PROC_DIR = os.path.join(DATASETS_ROOT, "05_Processed_Datasets")
V2_DIR = os.path.join(DATASETS_ROOT, "08_Trained_Models", "v2")

CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_cache")
os.makedirs(CACHE_DIR, exist_ok=True)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def _apply_calibrator(bundle: dict, probs: np.ndarray) -> np.ndarray:
    cal = bundle.get("calibrator")
    ctype = bundle.get("calibrator_type")
    if cal is None:
        return np.clip(probs, 0.0, 1.0)
    clipped = np.clip(probs, 1e-6, 1.0 - 1e-6)
    if ctype == "isotonic":
        return np.clip(cal.predict(clipped), 0.0, 1.0)
    if ctype == "sigmoid":
        logits = np.log(clipped / (1.0 - clipped)).reshape(-1, 1)
        return np.clip(cal.predict_proba(logits)[:, 1], 0.0, 1.0)
    return np.clip(probs, 0.0, 1.0)


def _extract_episodes_from_df(
    df: pd.DataFrame,
    group_cols: List[str],
    feature_cols_map: Dict[str, str],
    horizon: int = 12,
    stride: int = 6,
    min_mean_weekly: float = 0.25,
    max_episodes: int = 6000,
    seed: int = 42,
) -> List[Dict]:
    """Slice chronologically sorted weekly rows into contiguous horizon-week episodes per ward/grid-category pair."""
    df_sorted = df.sort_values(group_cols + ["week_start"]).reset_index(drop=True)

    episodes: List[Dict] = []
    for key, grp in df_sorted.groupby(group_cols, sort=False):
        if len(grp) < horizon:
            continue
        arr_target = grp["target_count"].to_numpy(dtype=np.float32)
        if float(arr_target.mean()) < min_mean_weekly:
            # Keep some low-activity episodes too (30% chance) so agent learns restraint on quiet pairs
            pass

        lag1 = grp[feature_cols_map["lag_1w"]].to_numpy(dtype=np.float32)
        r4 = grp[feature_cols_map["roll_4w_sum"]].to_numpy(dtype=np.float32)
        r12 = grp[feature_cols_map["roll_12w_sum"]].to_numpy(dtype=np.float32)
        rmax = grp[feature_cols_map["roll_4w_max"]].to_numpy(dtype=np.float32)
        growth = grp[feature_cols_map["growth"]].to_numpy(dtype=np.float32)
        woy = grp["week_of_year"].to_numpy(dtype=np.int32)
        pred_surge = grp["pred_surge_prob"].to_numpy(dtype=np.float32)
        risk_prior = grp["risk_prior"].to_numpy(dtype=np.float32)
        hist_freq = grp["hist_freq"].to_numpy(dtype=np.float32)
        cat_share = grp["cat_share"].to_numpy(dtype=np.float32)
        unit_scale = grp["unit_scale"].to_numpy(dtype=np.float32)
        weeks = grp["week_start"].to_numpy()
        unit_name = str(key[0])
        cat_name = str(key[1])
        is_unseen = bool(grp["is_unseen_unit"].iloc[0]) if "is_unseen_unit" in grp.columns else False

        for start in range(0, len(grp) - horizon + 1, stride):
            end = start + horizon
            ep_arrivals = arr_target[start:end]
            # Avoid thousands of completely dead 0-0-0-0 episodes drowning signal, keep modest zero-demand sample
            if float(ep_arrivals.sum()) == 0.0 and ((start + len(episodes)) % 5 != 0):
                continue
            episodes.append({
                "unit": unit_name,
                "category": cat_name,
                "is_unseen_unit": is_unseen,
                "start_week": str(weeks[start]),
                "end_week": str(weeks[end - 1]),
                "lag_1w": lag1[start:end],
                "roll_4w_sum": r4[start:end],
                "roll_12w_sum": r12[start:end],
                "roll_4w_max": rmax[start:end],
                "growth": growth[start:end],
                "week_of_year": woy[start:end],
                "pred_surge_prob": pred_surge[start:end],
                "risk_prior": risk_prior[start:end],
                "hist_freq": float(hist_freq[start]),
                "cat_share": float(cat_share[start]),
                "unit_scale": float(unit_scale[start]),
                "arrivals": ep_arrivals,
            })

    rng = np.random.default_rng(seed)
    if len(episodes) > max_episodes:
        idx = rng.choice(len(episodes), size=max_episodes, replace=False)
        idx.sort()
        episodes = [episodes[i] for i in idx]
    return episodes


def prepare_bbmp_data(force_rebuild: bool = False) -> Dict:
    cache_path = os.path.join(CACHE_DIR, "bbmp_rl_data_v2.joblib")
    if os.path.exists(cache_path) and not force_rebuild:
        return joblib.load(cache_path)

    csv_path = os.path.join(PROC_DIR, "bbmp_ward_category_weekly.csv.gz")
    bundle_path = os.path.join(V2_DIR, "bbmp_ward_v2_bundle.joblib")
    df = pd.read_csv(csv_path)
    bundle = joblib.load(bundle_path)

    # Pre-2024-07-01 cutoff pairs (strictly matching leak-free v2) + holdout unseen wards for robustness test
    tr_raw = df["week_start"] <= "2024-06-30"
    past_vol = df.loc[tr_raw].groupby(["ward", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 10].index)
    df = df[[((w, c) in past_pairs) for w, c in zip(df["ward"], df["category"])]].copy()

    tr_m = df["week_start"] <= "2024-06-30"
    va_m = (df["week_start"] >= "2024-07-15") & (df["week_start"] <= "2025-06-29")
    te_m = (df["week_start"] >= "2025-07-14") & (df["week_start"] <= "2026-11-23")

    # Reserve 10% of wards strictly in test for unseen-ward generalization eval
    all_wards = sorted(df.loc[tr_m, "ward"].unique().tolist())
    rng = np.random.default_rng(42)
    unseen_wards = set(rng.choice(all_wards, size=max(10, len(all_wards) // 10), replace=False).tolist())
    df["is_unseen_unit"] = df["ward"].isin(unseen_wards)

    # Fit v2 encoder & score in-domain calibrated surge prob using strictly lag features
    enc = bundle["encoder"]
    df[["ward_enc", "cat_enc"]] = enc.transform(df[["ward", "category"]])
    feat_cols = bundle["features"]
    X_all = df[feat_cols].to_numpy(dtype=np.float32)
    raw_probs = bundle["rf_cls"].predict_proba(X_all)[:, 1]
    df["pred_surge_prob"] = _apply_calibrator(bundle, raw_probs).astype(np.float32)

    # Compute Train-split ONLY pair statistics (excluding holdout unseen wards from train normalization)
    tr_seen_m = tr_m & (~df["is_unseen_unit"])
    pair_mean = df.loc[tr_seen_m].groupby(["ward", "category"])["target_count"].mean().to_dict()
    ward_tot = df.loc[tr_seen_m].groupby("ward")["target_count"].sum().to_dict()
    pair_tot = df.loc[tr_seen_m].groupby(["ward", "category"])["target_count"].sum().to_dict()
    global_mean = float(df.loc[tr_seen_m, "target_count"].mean())
    p95_weekly = float(max(4.0, np.percentile(df.loc[tr_seen_m, "target_count"], 95)))
    cat_rarity = df.loc[tr_seen_m].groupby("category")["target_count"].sum()
    rare_cutoff = float(cat_rarity.quantile(0.25))
    rare_cats = set(cat_rarity[cat_rarity <= rare_cutoff].index.tolist())

    df["hist_freq"] = [float(pair_mean.get((w, c), global_mean)) for w, c in zip(df["ward"], df["category"])]
    df["cat_share"] = [float(pair_tot.get((w, c), 0.0) / max(1.0, ward_tot.get(w, 1.0))) for w, c in zip(df["ward"], df["category"])]
    df["unit_scale"] = np.maximum(2.0, df["hist_freq"].values * 1.35)
    df["risk_prior"] = np.clip(0.65 * df["pred_surge_prob"].values + 0.35 * np.minimum(1.0, df["hist_freq"].values / p95_weekly), 0.0, 1.0)

    fmap = {
        "lag_1w": "lag_1w",
        "roll_4w_sum": "roll_4w_sum",
        "roll_12w_sum": "roll_12w_sum",
        "roll_4w_max": "roll_4w_max",
        "growth": "growth_1w_vs_prev1w",
    }

    train_eps = _extract_episodes_from_df(df.loc[tr_seen_m], ["ward", "category"], fmap, horizon=12, stride=8, max_episodes=5000, seed=42)
    val_eps = _extract_episodes_from_df(df.loc[va_m & (~df["is_unseen_unit"])], ["ward", "category"], fmap, horizon=12, stride=8, max_episodes=1500, seed=43)
    test_eps = _extract_episodes_from_df(df.loc[te_m], ["ward", "category"], fmap, horizon=12, stride=8, max_episodes=2000, seed=44)

    payload = {
        "city": "BBMP",
        "dataset_path": csv_path,
        "dataset_sha256": sha256_file(csv_path),
        "v2_model_sha256": sha256_file(bundle_path),
        "split_counts": {
            "train_rows": int(tr_seen_m.sum()),
            "val_rows": int((va_m & (~df["is_unseen_unit"])).sum()),
            "test_rows": int(te_m.sum()),
            "train_episodes": len(train_eps),
            "val_episodes": len(val_eps),
            "test_episodes": len(test_eps),
            "unseen_ward_test_episodes": sum(1 for e in test_eps if e["is_unseen_unit"]),
        },
        "train_stats": {
            "global_mean_weekly": round(global_mean, 4),
            "p95_weekly": round(p95_weekly, 4),
            "eligible_pairs": len(past_pairs),
            "unseen_wards_reserved": len(unseen_wards),
            "rare_categories": sorted(list(rare_cats)),
            "censoring_duration_used": False,
            "note": "BBMP dataset lacks closure timestamps; demand clearance uses Train-split volume scaling without fabricated durations."
        },
        "train_episodes": train_eps,
        "val_episodes": val_eps,
        "test_episodes": test_eps,
    }
    joblib.dump(payload, cache_path, compress=3)
    return payload


def prepare_nyc_data(force_rebuild: bool = False) -> Dict:
    cache_path = os.path.join(CACHE_DIR, "nyc_rl_data_v2.joblib")
    if os.path.exists(cache_path) and not force_rebuild:
        return joblib.load(cache_path)

    grid_path = os.path.join(PROC_DIR, "nyc_grid_category_weekly.csv.gz")
    sla_path = os.path.join(PROC_DIR, "nyc_sla_duration_clean.csv.gz")
    grid_bundle_path = os.path.join(V2_DIR, "nyc_grid_v2_bundle.joblib")

    df = pd.read_csv(grid_path)
    sla_df = pd.read_csv(sla_path)
    bundle = joblib.load(grid_bundle_path)

    # Censoring-aware SLA & duration estimation strictly on NYC Train split (year <= 2023)
    sla_tr = sla_df[sla_df["year"] <= 2023].copy()
    max_tr_dt = pd.to_datetime(sla_tr["created_date"]).max()
    created_tr = pd.to_datetime(sla_tr["created_date"])
    open_age_h = (max_tr_dt - created_tr).dt.total_seconds() / 3600.0
    uncertain = (sla_tr["is_censored"] == 1) & (open_age_h < 72.0)
    confirmed_gt72 = (sla_tr["is_censored"] == 1) & (open_age_h >= 72.0)
    sla_clean_tr = sla_tr[~uncertain].copy()
    sla_clean_tr.loc[confirmed_gt72[~uncertain], "sla_breach_72h"] = 1

    global_sla_breach = float(sla_clean_tr["sla_breach_72h"].mean())
    cat_sla_breach = sla_clean_tr.groupby("category")["sla_breach_72h"].mean().to_dict()
    cat_median_hours = sla_clean_tr.loc[sla_clean_tr["is_censored"] == 0].groupby("category")["duration_hours"].median().to_dict()

    # Exact leak-free v2 pre-2024 grid-category universe
    tr_raw = df["year"] <= 2023
    past_vol = df.loc[tr_raw].groupby(["grid", "category"])["target_count"].sum()
    past_pairs = set(past_vol[past_vol >= 12].index)
    df = df[[((g, c) in past_pairs) for g, c in zip(df["grid"], df["category"])]].copy()

    tr_m = df["week_start"] <= "2023-12-25"
    va_m = (df["week_start"] >= "2024-01-08") & (df["week_start"] <= "2024-12-23")
    te_m = (df["week_start"] >= "2025-01-06") & (df["week_start"] <= "2025-12-22")

    all_grids = sorted(df.loc[tr_m, "grid"].unique().tolist())
    rng = np.random.default_rng(42)
    unseen_grids = set(rng.choice(all_grids, size=max(20, len(all_grids) // 10), replace=False).tolist())
    df["is_unseen_unit"] = df["grid"].isin(unseen_grids)

    enc = bundle["encoder"]
    df[["boro_enc", "cat_enc"]] = enc.transform(df[["borough", "category"]])
    X_all = df[bundle["features"]].to_numpy(dtype=np.float32)
    raw_probs = bundle["xgb_cls"].predict_proba(X_all)[:, 1]
    df["pred_surge_prob"] = _apply_calibrator(bundle, raw_probs).astype(np.float32)

    tr_seen_m = tr_m & (~df["is_unseen_unit"])
    pair_mean = df.loc[tr_seen_m].groupby(["grid", "category"])["target_count"].mean().to_dict()
    grid_tot = df.loc[tr_seen_m].groupby("grid")["target_count"].sum().to_dict()
    pair_tot = df.loc[tr_seen_m].groupby(["grid", "category"])["target_count"].sum().to_dict()
    global_mean = float(df.loc[tr_seen_m, "target_count"].mean())
    p95_weekly = float(max(3.0, np.percentile(df.loc[tr_seen_m, "target_count"], 95)))
    cat_rarity = df.loc[tr_seen_m].groupby("category")["target_count"].sum()
    rare_cutoff = float(cat_rarity.quantile(0.25))
    rare_cats = set(cat_rarity[cat_rarity <= rare_cutoff].index.tolist())

    df["hist_freq"] = [float(pair_mean.get((g, c), global_mean)) for g, c in zip(df["grid"], df["category"])]
    df["cat_share"] = [float(pair_tot.get((g, c), 0.0) / max(1.0, grid_tot.get(g, 1.0))) for g, c in zip(df["grid"], df["category"])]
    df["unit_scale"] = np.maximum(2.0, df["hist_freq"].values * 1.35)
    sla_priors = np.array([float(cat_sla_breach.get(c, global_sla_breach)) for c in df["category"]], dtype=np.float32)
    df["risk_prior"] = np.clip(0.55 * df["pred_surge_prob"].values + 0.45 * sla_priors, 0.0, 1.0)

    fmap = {
        "lag_1w": "cat_lag1w",
        "roll_4w_sum": "cat_roll4w_sum",
        "roll_12w_sum": "cat_roll12w_sum",
        "roll_4w_max": "cat_roll4w_max",
        "growth": "recent_growth",
    }

    train_eps = _extract_episodes_from_df(df.loc[tr_seen_m], ["grid", "category"], fmap, horizon=12, stride=8, max_episodes=5000, seed=42)
    val_eps = _extract_episodes_from_df(df.loc[va_m & (~df["is_unseen_unit"])], ["grid", "category"], fmap, horizon=12, stride=6, max_episodes=1500, seed=43)
    test_eps = _extract_episodes_from_df(df.loc[te_m], ["grid", "category"], fmap, horizon=12, stride=6, max_episodes=2000, seed=44)

    payload = {
        "city": "NYC",
        "dataset_path": grid_path,
        "sla_dataset_path": sla_path,
        "dataset_sha256": sha256_file(grid_path),
        "sla_dataset_sha256": sha256_file(sla_path),
        "v2_model_sha256": sha256_file(grid_bundle_path),
        "split_counts": {
            "train_rows": int(tr_seen_m.sum()),
            "val_rows": int((va_m & (~df["is_unseen_unit"])).sum()),
            "test_rows": int(te_m.sum()),
            "train_episodes": len(train_eps),
            "val_episodes": len(val_eps),
            "test_episodes": len(test_eps),
            "unseen_grid_test_episodes": sum(1 for e in test_eps if e["is_unseen_unit"]),
        },
        "train_stats": {
            "global_mean_weekly": round(global_mean, 4),
            "p95_weekly": round(p95_weekly, 4),
            "eligible_pairs": len(past_pairs),
            "unseen_grids_reserved": len(unseen_grids),
            "rare_categories": sorted(list(rare_cats)),
            "censoring_duration_used": True,
            "train_censoring_excluded_lt72h": int(uncertain.sum()),
            "train_confirmed_open_ge72h": int(confirmed_gt72.sum()),
            "train_global_72h_breach_rate": round(global_sla_breach, 4),
            "category_72h_breach_rate": {k: round(float(v), 4) for k, v in cat_sla_breach.items()},
            "category_closed_median_hours": {k: round(float(v), 2) for k, v in cat_median_hours.items()},
        },
        "train_episodes": train_eps,
        "val_episodes": val_eps,
        "test_episodes": test_eps,
    }
    joblib.dump(payload, cache_path, compress=3)
    return payload
