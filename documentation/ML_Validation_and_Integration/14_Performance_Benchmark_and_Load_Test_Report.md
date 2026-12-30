# 14. Inference Service Performance & Load Benchmark Report (M9)

Measured on isolated localhost execution (`127.0.0.1:5059`, `test-m4-m9-integration.js` at `2026-12-27T06:26:28.926Z`):

| Benchmark Metric | Measured Value |
|---|---:|
| Python Inference Cold Start (4 calibrated Joblib v2 bundles + SHA-256 verification) | `7929 ms` |
| Python Process Idle RSS Memory | `577.5 MB` |
| Python Process Warm RSS Memory (post 120 requests) | `591.6 MB` |
| 100 Sequential Warm Predictions Total Wall Time | `5168 ms` (`19.35 req/s`) |
| Latency Min / P50 / P95 / Max | `15.22 ms` / **`47.12 ms`** / **`79.98 ms`** / `90.28 ms` |
| 20 Concurrent Async Predictions Total Wall Time | `365 ms` (`allSucceeded=True`) |
