"""
server/ml/scripts/extract_training_serving_gold.py
Extracts real archived historical observations and direct Python bundle predictions
for M10.4 Training-Serving Consistency Verification across BBMP & NYC v2 models.
"""
import json
import os
import joblib
import numpy as np
import pandas as pd

OUT_DIR = r"D:\CSP-V2\Civic-Issues-Reporting-Portal\documentation\M10_Inference_Lifecycle\Inference_Traces"
os.makedirs(OUT_DIR, exist_ok=True)


def extract():
    # 1. BBMP archived weekly slice: Koramangala | Solid Waste (Garbage) Related | 2025-10-06
    df_b = pd.read_csv(r"D:\CSP-V2\CivicConnect_Datasets\05_Processed_Datasets\bbmp_ward_category_weekly.csv.gz")
    df_b = df_b.sort_values("week_start")
    sub_b = df_b[(df_b["ward"] == "Koramangala") & (df_b["category"] == "Solid Waste (Garbage) Related")]
    row_b = sub_b[sub_b["week_start"] == "2025-10-06"].iloc[0]

    # Collect raw timestamps matching the prior 12 weekly buckets [t-12w..t-1w]
    prev12 = sub_b[sub_b["week_start"] < "2025-10-06"].tail(12)
    pair_dates = []
    for _, r in prev12.iterrows():
        pair_dates.extend([f"{r['week_start']}T12:00:00Z"] * int(r["target_count"]))

    ward_4w_rows = df_b[(df_b["ward"] == "Koramangala") & (df_b["week_start"] < "2025-10-06") & (df_b["week_start"] >= "2025-09-08")]
    ward_dates = []
    for _, r in ward_4w_rows.iterrows():
        ward_dates.extend([f"{r['week_start']}T12:00:00Z"] * int(r["target_count"]))

    bb = joblib.load(r"D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\v2\bbmp_ward_v2_bundle.joblib")
    we, ce = bb["encoder"].transform([[row_b["ward"], row_b["category"]]])[0]
    Xb = np.array([[we, ce, row_b["lag_1w"], row_b["lag_2w"], row_b["lag_3w"], row_b["lag_4w"],
                    row_b["roll_4w_sum"], row_b["roll_8w_sum"], row_b["roll_12w_sum"], row_b["roll_4w_max"],
                    row_b["growth_1w_vs_prev1w"], row_b["ward_lag_4w_sum"], row_b["week_of_year"], row_b["month"]]], dtype=np.float32)
    b_raw = float(bb["rf_cls"].predict_proba(Xb)[0, 1])
    b_cal = float(np.clip(bb["calibrator"].predict(np.array([np.clip(b_raw, 1e-6, 1 - 1e-6)], dtype=np.float32))[0], 0, 1))

    # 2. NYC Grid archived slice
    df_g = pd.read_csv(r"D:\CSP-V2\CivicConnect_Datasets\05_Processed_Datasets\nyc_grid_category_weekly.csv.gz")
    row_g = df_g[(df_g["year"] == 2025) & (df_g["borough"] == "MANHATTAN") & (df_g["cat_lag1w"] >= 2)].iloc[0]
    gb = joblib.load(r"D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\v2\nyc_grid_v2_bundle.joblib")
    be, gce = gb["encoder"].transform([[row_g["borough"], row_g["category"]]])[0]
    Xg = np.array([[row_g["lat"], row_g["lon"], be, gce, row_g["grid_total_lag1w"], row_g["grid_total_lag4w"],
                    row_g["grid_total_lag12w"], row_g["cat_lag1w"], row_g["cat_lag2w"], row_g["cat_lag4w"],
                    row_g["cat_roll4w_sum"], row_g["cat_roll12w_sum"], row_g["cat_roll4w_max"],
                    row_g["recent_growth"], row_g["week_of_year"], row_g["month"]]], dtype=np.float32)
    g_raw = float(gb["xgb_cls"].predict_proba(Xg)[0, 1])
    g_cal = float(np.clip(gb["calibrator"].predict(np.array([np.clip(g_raw, 1e-6, 1 - 1e-6)], dtype=np.float32))[0], 0, 1))

    out = {
        "bbmp_gold": {
            "ward": str(row_b["ward"]),
            "category": str(row_b["category"]),
            "week_start": str(row_b["week_start"]),
            "pair_event_dates": pair_dates,
            "ward_4w_event_dates": ward_dates,
            "offline_features": {
                "lag_1w": int(row_b["lag_1w"]), "lag_2w": int(row_b["lag_2w"]),
                "lag_3w": int(row_b["lag_3w"]), "lag_4w": int(row_b["lag_4w"]),
                "roll_4w_sum": int(row_b["roll_4w_sum"]), "roll_8w_sum": int(row_b["roll_8w_sum"]),
                "roll_12w_sum": int(row_b["roll_12w_sum"]), "roll_4w_max": int(row_b["roll_4w_max"]),
                "growth_1w_vs_prev1w": round(float(row_b["growth_1w_vs_prev1w"]), 4),
                "ward_lag_4w_sum": int(row_b["ward_lag_4w_sum"]),
                "week_of_year": int(row_b["week_of_year"]), "month": int(row_b["month"])
            },
            "direct_python_raw": round(b_raw, 4),
            "direct_python_cal": round(b_cal, 4)
        },
        "nyc_grid_gold": {
            "grid": str(row_g["grid"]),
            "lat": float(row_g["lat"]), "lon": float(row_g["lon"]),
            "borough": str(row_g["borough"]), "category": str(row_g["category"]),
            "week_start": str(row_g["week_start"]),
            "offline_features": {
                "grid_total_lag1w": int(row_g["grid_total_lag1w"]),
                "grid_total_lag4w": int(row_g["grid_total_lag4w"]),
                "grid_total_lag12w": int(row_g["grid_total_lag12w"]),
                "cat_lag1w": int(row_g["cat_lag1w"]),
                "cat_lag2w": int(row_g["cat_lag2w"]),
                "cat_lag4w": int(row_g["cat_lag4w"]),
                "cat_roll4w_sum": int(row_g["cat_roll4w_sum"]),
                "cat_roll12w_sum": int(row_g["cat_roll12w_sum"]),
                "cat_roll4w_max": int(row_g["cat_roll4w_max"]),
                "recent_growth": round(float(row_g["recent_growth"]), 4),
                "week_of_year": int(row_g["week_of_year"]), "month": int(row_g["month"])
            },
            "direct_python_raw": round(g_raw, 4),
            "direct_python_cal": round(g_cal, 4)
        }
    }
    p = os.path.join(OUT_DIR, "Training_Serving_Gold_Reference.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print("[M10.4] Extracted Gold Reference:", p)
    print("BBMP Direct Cal:", b_cal, "NYC Direct Cal:", g_cal)


if __name__ == "__main__":
    extract()
