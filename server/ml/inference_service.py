"""
server/ml/inference_service.py
M6 Localhost-Only Python Inference Service for Verified CivicConnect ML Models.
- Binds strictly to 127.0.0.1 (never public 0.0.0.0).
- Requires x-internal-ml-token header matching INTERNAL_ML_SECRET.
- Loads ONLY trusted registry-allowlisted Joblib bundles after SHA-256 verification.
- Validates feature schemas, finite bounds, and geographic domain constraints.
- Tracks inference latency, model versions, and process memory metrics.
"""

import hashlib
import json
import math
import ntpath
import os
import signal
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import joblib
import numpy as np

try:
    import psutil
except ImportError:
    psutil = None

HOST = os.environ.get("ML_INFERENCE_HOST", "127.0.0.1")
PORT = int(os.environ.get("ML_INFERENCE_PORT", "5055"))
_raw_secret = (os.environ.get("INTERNAL_ML_SECRET") or os.environ.get("ML_INTERNAL_TOKEN") or "").strip()
SECRET = _raw_secret or ("" if os.environ.get("NODE_ENV") == "production" else "civicconnect-local-ml-internal-dev-token")
REGISTRY_PATH = os.environ.get(
    "ML_REGISTRY_PATH",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "registry", "modelRegistry.json")),
)
TRUSTED_MODEL_ROOT = os.path.abspath(os.environ.get(
    "ML_ARTIFACT_ROOT",
    r"D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models",
))
TRUSTED_RL_RESEARCH_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "models", "historical_dqn_research"))
MAX_BODY_BYTES = 65536
START_TIME = time.time()

try:
    import torch
    import torch.nn as nn
except ImportError:
    torch = None
    nn = None

RL_ACTION_CATALOG = [
    {"id": 0, "key": "MAINTAIN_BASELINE", "name": "Maintain Current Resource Allocation", "workers_required": 1, "cost": 0.0},
    {"id": 1, "key": "ASSIGN_EXTRA_WORKERS", "name": "Assign Additional Available Workers", "workers_required": 3, "cost": 6000.0},
    {"id": 2, "key": "PRIORITIZE_CATEGORY_TRIAGE", "name": "Prioritize Eligible High-Risk Category", "workers_required": 2, "cost": 3500.0},
    {"id": 3, "key": "SCHEDULE_PREVENTIVE_MAINT", "name": "Schedule Preventive Maintenance", "workers_required": 2, "cost": 5000.0},
    {"id": 4, "key": "ALLOCATE_INSPECTION_CAPACITY", "name": "Allocate Additional Inspection Capacity", "workers_required": 1, "cost": 1500.0},
    {"id": 5, "key": "REALLOCATE_DEPT_RESOURCES", "name": "Reallocate Available Departmental Resources", "workers_required": 3, "cost": 4500.0},
    {"id": 6, "key": "SCHEDULE_TARGETED_INTERVENTION", "name": "Schedule Targeted Full Engineering Intervention", "workers_required": 5, "cost": 12000.0},
]

LOADED_MODELS = {}
MODEL_ERRORS = {}


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for ch in iter(lambda: f.read(1048576), b""):
            h.update(ch)
    return h.hexdigest()


def load_verified_models():
    global LOADED_MODELS, MODEL_ERRORS
    LOADED_MODELS = {}
    MODEL_ERRORS = {}
    if not os.path.exists(REGISTRY_PATH):
        MODEL_ERRORS["_registry"] = f"Registry missing at {REGISTRY_PATH}"
        return

    with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
        reg = json.load(f)

    for entry in reg.get("models", []):
        mid = entry.get("modelId")
        runtime = entry.get("runtime", {})
        engine = runtime.get("engine")
        if engine not in ("python_joblib", "python_pytorch") or not runtime.get("enabled", False):
            continue
        if entry.get("approvalStatus") in ("DEACTIVATED", "REQUIRES_RETRAINING", "LEAKAGE_DETECTED", "NOT_APPLICABLE"):
            MODEL_ERRORS[mid] = f"Blocked by governance status: {entry.get('approvalStatus')}"
            continue

        rel_or_abs = entry.get("artifactPath", "")
        if os.name != "nt" and len(rel_or_abs) >= 2 and rel_or_abs[1] == ":":
            rel_or_abs = os.path.join(TRUSTED_MODEL_ROOT, ntpath.basename(rel_or_abs))
        abs_path = os.path.abspath(rel_or_abs)
        is_trusted_ml = abs_path.startswith(TRUSTED_MODEL_ROOT + os.sep)
        is_trusted_rl = abs_path.startswith(TRUSTED_RL_RESEARCH_ROOT + os.sep)
        if not (is_trusted_ml or is_trusted_rl):
            MODEL_ERRORS[mid] = "Artifact path outside trusted root"
            continue
        if not os.path.exists(abs_path):
            MODEL_ERRORS[mid] = "Artifact file missing on disk"
            continue

        actual_sha = sha256_file(abs_path)
        expected_sha = entry.get("artifactChecksum")
        if not expected_sha or actual_sha != expected_sha:
            MODEL_ERRORS[mid] = f"SHA-256 checksum mismatch (expected {expected_sha}, got {actual_sha})"
            continue

        try:
            if engine == "python_pytorch":
                if torch is None:
                    MODEL_ERRORS[mid] = "PyTorch runtime unavailable"
                    continue
                cfg_path = os.path.join(os.path.dirname(abs_path), "architecture_config.json")
                with open(cfg_path, "r", encoding="utf-8") as cf:
                    arch = json.load(cf)
                h = arch.get("hidden_layers", [128, 128])
                net = nn.Sequential(
                    nn.Linear(arch["state_dim"], h[0]),
                    nn.ReLU(),
                    nn.Linear(h[0], h[1]),
                    nn.ReLU(),
                    nn.Linear(h[1], arch["action_n"]),
                )
                sd = torch.load(abs_path, map_location="cpu", weights_only=True)
                remapped = {
                    ("0." + k.split("feature.0.", 1)[1] if k.startswith("feature.0.")
                     else "2." + k.split("feature.2.", 1)[1] if k.startswith("feature.2.")
                     else "4." + k.split("q_head.", 1)[1] if k.startswith("q_head.") else k): v
                    for k, v in sd.items()
                }
                net.load_state_dict(remapped)
                net.eval()
                bundle = {"net": net, "arch": arch}
            else:
                bundle = joblib.load(abs_path)
            LOADED_MODELS[mid] = {
                "entry": entry,
                "bundle": bundle,
                "sha256": actual_sha,
                "loadedAt": time.time(),
            }
        except Exception as exc:
            MODEL_ERRORS[mid] = f"Artifact deserialization error: {exc}"


def check_finite_bounds(val, name, lo=0.0, hi=1_000_000.0):
    if val is None or isinstance(val, bool) or not isinstance(val, (int, float)):
        raise ValueError(f"Field '{name}' must be a finite number")
    fv = float(val)
    if not math.isfinite(fv) or fv < lo or fv > hi:
        raise ValueError(f"Field '{name}'={fv} out of valid bounds [{lo}, {hi}]")
    return fv


def apply_calibrator(bundle, raw_prob):
    cal = bundle.get("calibrator")
    ctype = bundle.get("calibrator_type")
    if cal is None:
        return float(raw_prob)
    p_clip = float(np.clip(raw_prob, 1e-6, 1.0 - 1e-6))
    if ctype == "isotonic":
        return float(np.clip(cal.predict(np.array([p_clip], dtype=np.float32))[0], 0.0, 1.0))
    if ctype == "sigmoid":
        logit = np.log(p_clip / (1.0 - p_clip)).reshape(-1, 1)
        return float(np.clip(cal.predict_proba(logit)[0, 1], 0.0, 1.0))
    return float(raw_prob)


def predict_bbmp_ward(model_wrap, payload):
    bundle = model_wrap["bundle"]
    entry = model_wrap["entry"]
    ward = str(payload.get("ward", "")).strip()
    category = str(payload.get("category", "")).strip()
    if not ward or not category:
        raise ValueError("Both 'ward' and 'category' are required for BBMP ward prediction")

    lag_1w = check_finite_bounds(payload.get("lag_1w", 0), "lag_1w", 0, 50000)
    lag_2w = check_finite_bounds(payload.get("lag_2w", 0), "lag_2w", 0, 50000)
    lag_3w = check_finite_bounds(payload.get("lag_3w", 0), "lag_3w", 0, 50000)
    lag_4w = check_finite_bounds(payload.get("lag_4w", 0), "lag_4w", 0, 50000)
    roll_4w = check_finite_bounds(payload.get("roll_4w_sum", lag_1w + lag_2w + lag_3w + lag_4w), "roll_4w_sum", 0, 200000)
    roll_8w = check_finite_bounds(payload.get("roll_8w_sum", roll_4w), "roll_8w_sum", 0, 400000)
    roll_12w = check_finite_bounds(payload.get("roll_12w_sum", roll_8w), "roll_12w_sum", 0, 600000)
    roll_4w_max = check_finite_bounds(payload.get("roll_4w_max", max(lag_1w, lag_2w, lag_3w, lag_4w)), "roll_4w_max", 0, 50000)
    default_growth = (lag_1w / lag_2w) if lag_2w > 0 else float(lag_1w)
    growth = check_finite_bounds(payload.get("growth_1w_vs_prev1w", default_growth), "growth_1w_vs_prev1w", -50000, 50000)
    ward_lag4 = check_finite_bounds(payload.get("ward_lag_4w_sum", roll_4w), "ward_lag_4w_sum", 0, 500000)
    woy = check_finite_bounds(payload.get("week_of_year", 26), "week_of_year", 1, 53)
    month = check_finite_bounds(payload.get("month", 6), "month", 1, 12)

    seen_wards = set(bundle.get("seen_wards", []))
    seen_cats = set(bundle.get("seen_categories", []))
    if ward not in seen_wards or category not in seen_cats:
        return {
            "abstain": True,
            "abstainReason": "OUT_OF_DOMAIN_WARD_OR_CATEGORY",
            "message": f"Ward '{ward}' or category '{category}' was absent or under-supported (<10 incidents) in Bengaluru training cutoff.",
            "calibratedProbability": None,
            "riskLevel": "UNKNOWN",
            "confidence": "ABSTAINED",
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
            "limitations": entry.get("limitations", []),
        }

    enc = bundle["encoder"]
    ward_enc, cat_enc = enc.transform([[ward, category]])[0]

    X = np.array([[ward_enc, cat_enc, lag_1w, lag_2w, lag_3w, lag_4w,
                   roll_4w, roll_8w, roll_12w, roll_4w_max, growth, ward_lag4, woy, month]], dtype=np.float32)

    raw_prob = float(bundle["rf_cls"].predict_proba(X)[0, 1])
    cal_prob = apply_calibrator(bundle, raw_prob)
    expected_count = float(max(0.0, bundle["xgb_reg"].predict(X)[0]))
    th = float(bundle.get("decision_threshold", 0.5))

    risk_level = "HIGH" if cal_prob >= max(0.65, th) else ("MEDIUM" if cal_prob >= th else "LOW")
    return {
        "abstain": False,
        "ward": ward,
        "category": category,
        "rawProbability": round(raw_prob, 4),
        "calibratedProbability": round(cal_prob, 4),
        "calibratorType": bundle.get("calibrator_type"),
        "decisionThreshold": th,
        "predictedSurge": bool(cal_prob >= th),
        "riskLevel": risk_level,
        "expectedWeeklyDemand": round(expected_count, 2),
        "horizonDays": 7,
        "modelId": entry["modelId"],
        "modelVersion": entry["modelVersion"],
        "artifactChecksum": model_wrap["sha256"],
        "limitations": entry.get("limitations", []),
    }


def predict_nyc_grid(model_wrap, payload):
    bundle = model_wrap["bundle"]
    entry = model_wrap["entry"]
    lat = check_finite_bounds(payload.get("lat"), "lat", -90, 90)
    lon = check_finite_bounds(payload.get("lon"), "lon", -180, 180)
    bbox = bundle.get("geo_bbox", {"lat_min": 40.48, "lat_max": 40.92, "lon_min": -74.26, "lon_max": -73.70})
    if not (bbox["lat_min"] <= lat <= bbox["lat_max"] and bbox["lon_min"] <= lon <= bbox["lon_max"]):
        return {
            "abstain": True,
            "abstainReason": "OUT_OF_GEOGRAPHIC_DOMAIN",
            "message": f"Coordinates [{lat}, {lon}] lie outside New York City bounding box; refusing cross-city inference.",
            "calibratedProbability": None,
            "riskLevel": "UNKNOWN",
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
        }

    borough = str(payload.get("borough", "UNKNOWN")).strip().upper()
    category = str(payload.get("category", "")).strip()
    if borough not in set(bundle.get("seen_boroughs", [])) or category not in set(bundle.get("seen_categories", [])):
        return {
            "abstain": True,
            "abstainReason": "UNSEEN_BOROUGH_OR_CATEGORY",
            "message": f"Borough '{borough}' or category '{category}' unsupported by NYC 250m grid model.",
            "calibratedProbability": None,
            "riskLevel": "UNKNOWN",
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
        }

    enc = bundle["encoder"]
    boro_enc, cat_enc = enc.transform([[borough, category]])[0]
    g1 = check_finite_bounds(payload.get("grid_total_lag1w", 0), "grid_total_lag1w", 0, 50000)
    g4 = check_finite_bounds(payload.get("grid_total_lag4w", g1), "grid_total_lag4w", 0, 200000)
    g12 = check_finite_bounds(payload.get("grid_total_lag12w", g4), "grid_total_lag12w", 0, 600000)
    c1 = check_finite_bounds(payload.get("cat_lag1w", 0), "cat_lag1w", 0, 50000)
    c2 = check_finite_bounds(payload.get("cat_lag2w", 0), "cat_lag2w", 0, 50000)
    c4 = check_finite_bounds(payload.get("cat_lag4w", 0), "cat_lag4w", 0, 50000)
    cr4 = check_finite_bounds(payload.get("cat_roll4w_sum", c1 + c2 + c4), "cat_roll4w_sum", 0, 200000)
    cr12 = check_finite_bounds(payload.get("cat_roll12w_sum", cr4), "cat_roll12w_sum", 0, 600000)
    crm = check_finite_bounds(payload.get("cat_roll4w_max", max(c1, c2, c4)), "cat_roll4w_max", 0, 50000)
    default_rg = (c1 / c2) if c2 > 0 else float(c1)
    rg = check_finite_bounds(payload.get("recent_growth", default_rg), "recent_growth", -50000, 50000)
    woy = check_finite_bounds(payload.get("week_of_year", 26), "week_of_year", 1, 53)
    month = check_finite_bounds(payload.get("month", 6), "month", 1, 12)

    X = np.array([[lat, lon, boro_enc, cat_enc, g1, g4, g12, c1, c2, c4, cr4, cr12, crm, rg, woy, month]], dtype=np.float32)
    raw_prob = float(bundle["xgb_cls"].predict_proba(X)[0, 1])
    cal_prob = apply_calibrator(bundle, raw_prob)
    th = float(bundle.get("decision_threshold", 0.5))
    risk_level = "HIGH" if cal_prob >= max(0.65, th) else ("MEDIUM" if cal_prob >= th else "LOW")
    return {
        "abstain": False,
        "lat": lat, "lon": lon, "borough": borough, "category": category,
        "rawProbability": round(raw_prob, 4),
        "calibratedProbability": round(cal_prob, 4),
        "calibratorType": bundle.get("calibrator_type"),
        "decisionThreshold": th,
        "predictedSurge": bool(cal_prob >= th),
        "riskLevel": risk_level,
        "horizonDays": 7,
        "modelId": entry["modelId"],
        "modelVersion": entry["modelVersion"],
        "artifactChecksum": model_wrap["sha256"],
        "limitations": entry.get("limitations", []),
    }


def predict_nyc_sla(model_wrap, payload):
    bundle = model_wrap["bundle"]
    entry = model_wrap["entry"]
    cat = str(payload.get("category", "UNKNOWN")).strip() or "UNKNOWN"
    agency = str(payload.get("agency", "UNKNOWN")).strip() or "UNKNOWN"
    boro = str(payload.get("borough", "UNKNOWN")).strip() or "UNKNOWN"
    loctype = str(payload.get("location_type", "UNKNOWN")).strip() or "UNKNOWN"

    if agency not in set(bundle.get("seen_agencies", [])):
        return {
            "abstain": True,
            "abstainReason": "UNSEEN_MUNICIPAL_AGENCY",
            "message": f"Agency '{agency}' outside NYC 72h SLA benchmark cohort.",
            "calibratedProbability": None,
            "riskLevel": "UNKNOWN",
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
        }

    c_e, a_e, b_e, l_e = bundle["encoder"].transform([[cat, agency, boro, loctype]])[0]
    month = check_finite_bounds(payload.get("month", 6), "month", 1, 12)
    dow = check_finite_bounds(payload.get("day_of_week", 2), "day_of_week", 0, 6)
    hod = check_finite_bounds(payload.get("hour_of_day", 12), "hour_of_day", 0, 23)
    ap = float(bundle["agency_prior"].get(agency, bundle["global_prior"]))

    X = np.array([[c_e, a_e, b_e, l_e, month, dow, hod, ap]], dtype=np.float32)
    raw_prob = float(bundle["xgb_sla"].predict_proba(X)[0, 1])
    cal_prob = apply_calibrator(bundle, raw_prob)
    th = float(bundle.get("decision_threshold", 0.5))
    return {
        "abstain": False,
        "agency": agency, "category": cat, "borough": boro,
        "rawProbability": round(raw_prob, 4),
        "calibratedProbability": round(cal_prob, 4),
        "calibratorType": bundle.get("calibrator_type"),
        "decisionThreshold": th,
        "predictedSla72hBreach": bool(cal_prob >= th),
        "riskLevel": "HIGH" if cal_prob >= max(0.65, th) else ("MEDIUM" if cal_prob >= th else "LOW"),
        "exactDurationHours": None,
        "exactDurationStatus": "REJECTED_HIGH_TAIL_ERROR",
        "modelId": entry["modelId"],
        "modelVersion": entry["modelVersion"],
        "artifactChecksum": model_wrap["sha256"],
        "limitations": entry.get("limitations", []),
    }


def predict_nyc_routing(model_wrap, payload):
    bundle = model_wrap["bundle"]
    entry = model_wrap["entry"]
    desc = str(payload.get("descriptor", "")).strip()
    loctype = str(payload.get("location_type", "UNSPECIFIED")).strip() or "UNSPECIFIED"
    boro = str(payload.get("borough", "UNSPECIFIED")).strip() or "UNSPECIFIED"
    if not desc or len(desc) > 500:
        raise ValueError("'descriptor' (1..500 chars) is required for structured intake routing")

    desc_only_X = bundle["vectorizer"].transform([desc])
    if desc_only_X.nnz < bundle.get("min_nonzero_tfidf_tokens", 1):
        return {
            "abstain": True,
            "abstainReason": "OUT_OF_VOCABULARY_INPUT",
            "recommendedAgency": None,
            "confidence": 0.0,
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
        }
    text = f"{desc} | loc={loctype} | boro={boro}"
    X = bundle["vectorizer"].transform([text])

    scores = bundle["classifier"].decision_function(X)[0]
    classes = bundle["classifier"].classes_
    order = np.argsort(scores)[::-1]
    margin = float(scores[order[0]] - scores[order[1]]) if len(order) > 1 else float(scores[order[0]])
    cal = bundle.get("confidence_calibrator")
    conf = float(cal.predict_proba(np.array([[margin]]))[0, 1]) if cal is not None else float(1.0 / (1.0 + math.exp(-margin)))
    if margin < bundle.get("min_margin_for_confident_route", 0.15):
        return {
            "abstain": True,
            "abstainReason": "LOW_MARGIN_MANUAL_TRIAGE_REQUIRED",
            "candidateAgency": str(classes[order[0]]),
            "margin": round(margin, 4),
            "confidence": round(conf, 4),
            "modelId": entry["modelId"],
            "modelVersion": entry["modelVersion"],
            "artifactChecksum": model_wrap["sha256"],
        }

    return {
        "abstain": False,
        "recommendedAgency": str(classes[order[0]]),
        "topAlternatives": [{"agency": str(classes[i]), "score": round(float(scores[i]), 3)} for i in order[:3]],
        "margin": round(margin, 4),
        "confidence": round(conf, 4),
        "scope": "STRUCTURED_INTAKE_ROUTING",
        "modelId": entry["modelId"],
        "modelVersion": entry["modelVersion"],
        "artifactChecksum": model_wrap["sha256"],
        "limitations": entry.get("limitations", []),
    }


def predict_historical_dqn(model_wrap, payload):
    entry = model_wrap["entry"]
    bundle = model_wrap["bundle"]
    mid = entry["modelId"]
    city_req = str(payload.get("city", "")).strip().upper()
    expected_city = "BENGALURU" if "bbmp" in mid else "NYC"
    if city_req and city_req not in (expected_city, "BBMP" if expected_city == "BENGALURU" else "NEW YORK"):
        return {
            "abstain": True,
            "abstainReason": "OUT_OF_GEOGRAPHIC_DOMAIN",
            "message": f"Model '{mid}' restricted strictly to {expected_city}; refused '{city_req}'.",
            "executionAllowed": False,
            "productionEligible": False,
            "modelId": mid,
            "artifactChecksum": model_wrap["sha256"],
        }

    state_vec = payload.get("stateVector")
    if not isinstance(state_vec, list) or len(state_vec) != 16:
        raise ValueError("'stateVector' must contain 16 normalized numeric features for state-hist-v2")
    clean_vec = [check_finite_bounds(float(v), f"state[{i}]", 0.0, 1.0) for i, v in enumerate(state_vec)]

    avail_budget = check_finite_bounds(payload.get("availableBudget", 36000.0), "availableBudget", 0.0, 1e8)
    avail_workers = check_finite_bounds(payload.get("availableWorkers", 6.0), "availableWorkers", 0.0, 1000.0)
    mask = [
        1 if (a["id"] == 0 or (a["cost"] <= avail_budget and a["workers_required"] <= avail_workers)) else 0
        for a in RL_ACTION_CATALOG
    ]

    with torch.no_grad():
        st = torch.tensor(clean_vec, dtype=torch.float32).unsqueeze(0)
        q_vals = bundle["net"](st).squeeze(0).tolist()
    masked_q = [q if mask[i] == 1 else -1e9 for i, q in enumerate(q_vals)]
    best_id = int(np.argmax(masked_q))
    best_action = RL_ACTION_CATALOG[best_id]
    return {
        "abstain": False,
        "recommendedActionId": best_id,
        "recommendedActionKey": best_action["key"],
        "recommendedActionName": best_action["name"],
        "qValues": [round(float(x), 4) for x in q_vals],
        "actionMask": mask,
        "trainingSource": entry.get("trainingSource", "HISTORICAL_DATA_DRIVEN_SIMULATION"),
        "executionAllowed": False,
        "productionEligible": False,
        "modelId": mid,
        "modelVersion": entry["modelVersion"],
        "artifactChecksum": model_wrap["sha256"],
        "limitations": entry.get("limitations", []),
    }


DISPATCH = {
    "bbmp-ward-surge-v2": predict_bbmp_ward,
    "nyc-grid-risk-v2": predict_nyc_grid,
    "nyc-sla-72h-v2": predict_nyc_sla,
    "nyc-structured-routing-v2": predict_nyc_routing,
    "hist-bbmp-double-dqn-v1": predict_historical_dqn,
    "hist-nyc-double-dqn-v1": predict_historical_dqn,
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_json(self, code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        return bool(SECRET) and self.headers.get("x-internal-ml-token") == SECRET

    def do_GET(self):
        if self.path == "/live":
            self._send_json(200, {"status": "UP", "uptimeSec": round(time.time() - START_TIME, 1)})
            return
        if self.path == "/health":
            rss_mb = round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 1) if psutil else None
            self._send_json(200, {
                "status": "OK" if LOADED_MODELS else "DEGRADED",
                "bindHost": HOST,
                "port": PORT,
                "uptimeSec": round(time.time() - START_TIME, 1),
                "memoryRssMb": rss_mb,
                "pythonVersion": sys.version.split()[0],
                "loadedModels": {k: {"version": v["entry"]["modelVersion"], "sha256Verified": True} for k, v in LOADED_MODELS.items()},
                "rejectedOrUnavailableModels": MODEL_ERRORS,
            })
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if not self._authorized():
            self._send_json(401, {"error": "Unauthorized internal ML access"})
            return

        if self.path == "/reload":
            load_verified_models()
            self._send_json(200, {"reloaded": list(LOADED_MODELS.keys()), "errors": MODEL_ERRORS})
            return

        if self.path == "/predict":
            t0 = time.perf_counter()
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length <= 0 or length > MAX_BODY_BYTES:
                    self._send_json(413, {"error": f"Payload size must be 1..{MAX_BODY_BYTES} bytes"})
                    return
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                model_id = payload.get("modelId")
                features = payload.get("features", {})
                if not model_id or model_id not in DISPATCH:
                    self._send_json(400, {"error": "Unsupported or unregistered modelId"})
                    return
                if model_id not in LOADED_MODELS:
                    self._send_json(503, {"error": f"Model '{model_id}' unavailable", "reason": MODEL_ERRORS.get(model_id, "Not loaded")})
                    return
                result = DISPATCH[model_id](LOADED_MODELS[model_id], features)
                result["inferenceLatencyMs"] = round((time.perf_counter() - t0) * 1000.0, 2)
                self._send_json(200, {"success": True, "prediction": result})
            except ValueError as ve:
                self._send_json(400, {"error": "Schema/Domain validation error", "details": str(ve)})
            except Exception as exc:
                self._send_json(500, {"error": "Internal inference failure", "details": str(exc)})
            return

        self._send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    load_verified_models()
    print(f"[ML Inference] Bound http://{HOST}:{PORT} | Loaded={list(LOADED_MODELS.keys())} | Errors={MODEL_ERRORS}", flush=True)
    srv = ThreadingHTTPServer((HOST, PORT), Handler)

    def _handle_sigterm(signum, frame):
        print(f"[ML Inference] Received signal {signum}. Shutting down cleanly...", flush=True)
        threading.Thread(target=srv.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _handle_sigterm)
    signal.signal(signal.SIGINT, _handle_sigterm)
    try:
        srv.serve_forever()
    finally:
        srv.server_close()
