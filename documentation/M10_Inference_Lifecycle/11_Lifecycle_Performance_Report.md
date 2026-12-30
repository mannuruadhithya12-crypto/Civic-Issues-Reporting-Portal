# 11. Complete Lifecycle Performance & Resilience Benchmark (M10.15)

Measured end-to-end against real Joblib models + isolated `MongoMemoryServer` Express server (`2026-12-27T06:45:09.744Z`):
- **Python Inference Cold Start:** `7058 ms`
- **Python Crash -> Respawn Recovery:** `5661 ms` (`restartPredictionOk: True`)
- **Peak Python RSS Memory:** `579.7 MB`
- **Full Express Prediction-Only (`n=60`, Auth + Schema + Router + Python + Shadow Log):** `P50 = 168 ms`, `P95 = 217 ms`, `P99 = 276 ms`, `Max = 276 ms`
- **Full Express Prediction + Live Gemini (`n=15`):** `P50 = 159 ms` (cached), `P95 = 3125 ms` (live Gemini Flash cloud generation ~2.7–3.1s)
