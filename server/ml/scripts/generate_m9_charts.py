"""
server/ml/scripts/generate_m9_charts.py
Generates clean, high-resolution evaluation charts using Pillow (PIL) strictly from
observed Independent_Validation_Audit.json and v2_Evaluation_Results.json data.
Zero fabricated metrics.
"""

import json
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"D:\CSP-V2\Civic-Issues-Reporting-Portal"
DOC = os.path.join(BASE, "documentation", "ML_Validation_and_Integration")
CHART_DIR = os.path.join(DOC, "Evaluation_Charts")
LOG_DIR = os.path.join(DOC, "Execution_Logs")
V2_JSON = r"D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\v2\v2_Evaluation_Results.json"
AUDIT_JSON = os.path.join(LOG_DIR, "Independent_Validation_Audit.json")
os.makedirs(CHART_DIR, exist_ok=True)


def get_font(size=16, bold=False):
    candidates = [
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def new_canvas(title, subtitle, w=1280, h=760):
    img = Image.new("RGB", (w, h), "#FFFFFF")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 74], fill="#0F172A")
    d.text((32, 16), title, fill="#FFFFFF", font=get_font(22, True))
    d.text((32, 46), subtitle, fill="#CBD5E1", font=get_font(14, False))
    d.rectangle([0, h - 32, w, h], fill="#F8FAFC")
    d.text((32, h - 24), "CivicConnect M4-M9 Empirical Validation | Generated directly from verified JSON logs", fill="#64748B", font=get_font(12))
    return img, d


def draw_calibration_chart(audit, v2):
    img, d = new_canvas(
        "Probability Calibration Reliability Diagrams (Raw Uncalibrated vs Validation-Fit Isotonic)",
        "Comparing Empirical Positive Frequency vs Mean Predicted Probability across 10 Decile Bins"
    )
    panels = [
        ("BBMP RF Surge v2", v2["bbmp_v2"]["rf_cls"]["test_metrics_raw"], v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_05"]),
        ("NYC 250m Grid XGB v2", v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_raw"], v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_05"]),
        ("NYC 72h SLA XGB v2", v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_raw"], v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_05"]),
    ]
    pw, ph = 360, 440
    top = 135
    for idx, (label, raw, cal) in enumerate(panels):
        x0 = 55 + idx * 405
        y0 = top
        # Plot box
        d.rectangle([x0, y0, x0 + pw, y0 + ph], outline="#CBD5E1", width=2)
        d.text((x0 + 10, y0 - 34), label, fill="#0F172A", font=get_font(17, True))
        d.text((x0 + 10, y0 - 16), f"Raw ECE={raw['ece']:.4f} | Cal ECE={cal['ece']:.4f}", fill="#475569", font=get_font(13))

        # Grid & perfect diagonal
        for t in [0.2, 0.4, 0.6, 0.8]:
            gx = x0 + int(t * pw)
            gy = y0 + ph - int(t * ph)
            d.line([(gx, y0), (gx, y0 + ph)], fill="#E2E8F0", width=1)
            d.line([(x0, gy), (x0 + pw, gy)], fill="#E2E8F0", width=1)
            d.text((gx - 12, y0 + ph + 6), f"{t:.1f}", fill="#64748B", font=get_font(11))
            d.text((x0 - 28, gy - 7), f"{t:.1f}", fill="#64748B", font=get_font(11))
        d.line([(x0, y0 + ph), (x0 + pw, y0)], fill="#94A3B8", width=2)

        def plot_series(bins, color):
            pts = []
            for b in bins:
                if b["mean_pred"] is not None and b["emp_pos_rate"] is not None and b["count"] >= 25:
                    px = x0 + int(b["mean_pred"] * pw)
                    py = y0 + ph - int(b["emp_pos_rate"] * ph)
                    pts.append((px, py))
            if len(pts) >= 2:
                d.line(pts, fill=color, width=3)
            for px, py in pts:
                d.ellipse([px - 4, py - 4, px + 4, py + 4], fill=color)

        plot_series(raw["calibration_bins"], "#DC2626")
        plot_series(cal["calibration_bins"], "#059669")
        d.text((x0 + pw // 2 - 65, y0 + ph + 28), "Mean Predicted Prob", fill="#334155", font=get_font(13))

    # Legend
    ly = 640
    d.rectangle([55, ly, 1225, ly + 56], fill="#F8FAFC", outline="#E2E8F0")
    d.line([(85, ly + 28), (130, ly + 28)], fill="#94A3B8", width=3)
    d.text((140, ly + 19), "Perfect Calibration (y=x)", fill="#334155", font=get_font(14))
    d.line([(390, ly + 28), (435, ly + 28)], fill="#DC2626", width=4)
    d.text((445, ly + 19), "Uncalibrated Raw Output (Overconfident)", fill="#991B1B", font=get_font(14, True))
    d.line([(800, ly + 28), (845, ly + 28)], fill="#059669", width=4)
    d.text((855, ly + 19), "Isotonic Calibrated (Val-Only Fit)", fill="#065F46", font=get_font(14, True))
    img.save(os.path.join(CHART_DIR, "01_Calibration_Reliability_Comparison.png"))


def draw_model_metrics_chart(v2):
    img, d = new_canvas(
        "Validated Leak-Free v2 Models: Held-Out Test Performance Summary",
        "All models trained strictly on pre-cutoff cohorts with 7-day purge gaps & Validation-only calibration"
    )
    items = [
        ("BBMP Ward Surge v2 (RF)", [
            ("ROC-AUC", v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["roc_auc"], "#2563EB"),
            ("PR-AUC", v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["pr_auc"], "#7C3AED"),
            ("Bal Acc", v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["balanced_accuracy"], "#059669"),
            ("Tuned F1", v2["bbmp_v2"]["rf_cls"]["test_metrics_calibrated_tuned"]["f1"], "#D97706"),
        ]),
        ("NYC 250m Grid Risk v2 (XGB)", [
            ("ROC-AUC", v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["roc_auc"], "#2563EB"),
            ("PR-AUC", v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["pr_auc"], "#7C3AED"),
            ("Bal Acc", v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["balanced_accuracy"], "#059669"),
            ("Tuned F1", v2["nyc_grid_v2"]["xgb_cls"]["test_metrics_calibrated_tuned"]["f1"], "#D97706"),
        ]),
        ("NYC 72h SLA v2 (Censor-Aware XGB)", [
            ("ROC-AUC", v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["roc_auc"], "#2563EB"),
            ("PR-AUC", v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["pr_auc"], "#7C3AED"),
            ("Bal Acc", v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["balanced_accuracy"], "#059669"),
            ("Tuned F1", v2["nyc_sla_v2"]["xgb_sla"]["test_metrics_calibrated_tuned"]["f1"], "#D97706"),
        ]),
    ]
    x_bar = 310
    max_w = 820
    y = 115
    for model_name, metrics in items:
        d.text((40, y), model_name, fill="#0F172A", font=get_font(17, True))
        y += 30
        for mname, val, col in metrics:
            bw = int(val * max_w)
            d.text((55, y + 4), mname, fill="#334155", font=get_font(14))
            d.rectangle([x_bar, y, x_bar + max_w, y + 24], fill="#F1F5F9", outline="#E2E8F0")
            d.rectangle([x_bar, y, x_bar + bw, y + 24], fill=col)
            d.text((x_bar + bw + 10, y + 4), f"{val:.4f}", fill="#0F172A", font=get_font(14, True))
            y += 34
        y += 28
    img.save(os.path.join(CHART_DIR, "02_Model_Metrics_Comparison.png"))


def draw_hotspot_capture_chart(audit):
    img, d = new_canvas(
        "NYC 250m Spatial Persistence: Historical Top-K Grids Capturing 2025 Incidents",
        f"Ranked strictly by 2022-2024 historical counts | Total 2025 Test Universe: {audit['nyc_hotspot_audit']['total_2025_incidents']:,} complaints across {audit['nyc_hotspot_audit']['universe_grids']:,} grids"
    )
    cap = audit["nyc_hotspot_audit"]["capture"]
    pts_x = [0, 1, 5, 10, 20]
    pts_y = [0.0, cap["top_1pct"]["pct_captured"], cap["top_5pct"]["pct_captured"], cap["top_10pct"]["pct_captured"], cap["top_20pct"]["pct_captured"]]
    pais = [None, cap["top_1pct"]["pai"], cap["top_5pct"]["pai"], cap["top_10pct"]["pai"], cap["top_20pct"]["pai"]]

    x0, y0, pw, ph = 120, 130, 1040, 490
    d.rectangle([x0, y0, x0 + pw, y0 + ph], outline="#CBD5E1", width=2)
    for gx_pct in [5, 10, 15, 20]:
        px = x0 + int((gx_pct / 22.0) * pw)
        d.line([(px, y0), (px, y0 + ph)], fill="#E2E8F0", width=1)
        d.text((px - 12, y0 + ph + 10), f"{gx_pct}%", fill="#475569", font=get_font(13))
    for gy_pct in [10, 20, 30, 40, 50, 60]:
        py = y0 + ph - int((gy_pct / 65.0) * ph)
        d.line([(x0, py), (x0 + pw, py)], fill="#E2E8F0", width=1)
        d.text((x0 - 45, py - 8), f"{gy_pct}%", fill="#475569", font=get_font(13))

    # Uniform baseline (20% area -> 20% hits)
    rx0, ry0 = x0, y0 + ph
    rx1, ry1 = x0 + int((20.0 / 22.0) * pw), y0 + ph - int((20.0 / 65.0) * ph)
    d.line([(rx0, ry0), (rx1, ry1)], fill="#94A3B8", width=3)
    d.text((rx1 - 240, ry1 - 24), "Random Spatial Baseline (PAI = 1.0x)", fill="#64748B", font=get_font(13))

    screen_pts = [(x0 + int((px / 22.0) * pw), y0 + ph - int((py / 65.0) * ph)) for px, py in zip(pts_x, pts_y)]
    d.line(screen_pts, fill="#2563EB", width=4)
    for i, (sx, sy) in enumerate(screen_pts):
        if i == 0:
            continue
        d.ellipse([sx - 6, sy - 6, sx + 6, sy + 6], fill="#1D4ED8")
        d.text((sx - 30, sy - 38), f"Top {pts_x[i]}%: {pts_y[i]}% (PAI {pais[i]}x)", fill="#0F172A", font=get_font(13, True))

    d.text((x0 + pw // 2 - 140, y0 + ph + 45), "% of Historical NYC 250m Grids Selected", fill="#0F172A", font=get_font(15, True))
    img.save(os.path.join(CHART_DIR, "03_NYC_Hotspot_Capture_Curve.png"))


def draw_routing_ablation_chart(audit):
    img, d = new_canvas(
        "M4 LinearSVC Department Routing Leakage & Feature Ablation Audit",
        "Proving 99.92% accuracy replicates NYC 311's 1-to-1 structured descriptor taxonomy rather than free-text generalization"
    )
    abl = audit["nyc_routing_audit"]["ablations"]
    rows = [
        ("3. Full Structured Intake (Baseline)", abl["3_full_structured_intake"]["acc"], abl["3_full_structured_intake"]["macro_f1"], "#2563EB"),
        ("1. Descriptor Column Alone", abl["1_descriptor_only"]["acc"], abl["1_descriptor_only"]["macro_f1"], "#2563EB"),
        ("4. Agency Terms Scrubbed", abl["4_agency_vocab_scrubbed_descriptor"]["acc"], abl["4_agency_vocab_scrubbed_descriptor"]["macro_f1"], "#059669"),
        ("5. Unseen Descriptors Held Out", abl["5_unseen_descriptor_groups_heldout"]["acc"], abl["5_unseen_descriptor_groups_heldout"]["macro_f1"], "#D97706"),
        ("2. Location Type Alone", abl["2_location_type_only"]["acc"], abl["2_location_type_only"]["macro_f1"], "#7C3AED"),
        ("6. Borough + Time Metadata Only", abl["6_borough_time_metadata_only"]["acc"], abl["6_borough_time_metadata_only"]["macro_f1"], "#DC2626"),
    ]
    x_bar, max_w, y = 370, 740, 125
    for name, acc, mf1, col in rows:
        d.text((40, y + 6), name, fill="#0F172A", font=get_font(15, True))
        # Accuracy bar
        d.rectangle([x_bar, y, x_bar + max_w, y + 20], fill="#F1F5F9")
        d.rectangle([x_bar, y, x_bar + int(acc * max_w), y + 20], fill=col)
        d.text((x_bar + int(acc * max_w) + 8, y + 1), f"Acc {acc:.4f}", fill="#0F172A", font=get_font(13, True))
        # Macro F1 bar
        d.rectangle([x_bar, y + 24, x_bar + max_w, y + 42], fill="#F8FAFC")
        d.rectangle([x_bar, y + 24, x_bar + int(mf1 * max_w), y + 42], fill="#64748B")
        d.text((x_bar + int(mf1 * max_w) + 8, y + 24), f"Macro-F1 {mf1:.4f}", fill="#475569", font=get_font(12))
        y += 88
    img.save(os.path.join(CHART_DIR, "04_LinearSVC_Routing_Ablation.png"))


def main():
    with open(AUDIT_JSON, encoding="utf-8") as f:
        audit = json.load(f)
    with open(V2_JSON, encoding="utf-8") as f:
        v2 = json.load(f)
    draw_calibration_chart(audit, v2)
    draw_model_metrics_chart(v2)
    draw_hotspot_capture_chart(audit)
    draw_routing_ablation_chart(audit)
    print("[M9] Generated 4 evaluation PNG charts cleanly in", CHART_DIR)


if __name__ == "__main__":
    main()
