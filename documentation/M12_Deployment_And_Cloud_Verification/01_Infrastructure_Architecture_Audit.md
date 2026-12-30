# 01. Infrastructure & Repository Deployment Architecture Audit

- **Git Commit:** `c84fd37acb84ab8226553a40e80ac63ae7398763` (`main`)
- **Runtime Matrix:** Node.js `v24.18.1`, Python `3.14.6`, React `19.2.0` (`react-scripts 5.0.1`), Express `5.1.0`, Mongoose `9.0.0`, MongoDB `8.2.6` (local WiredTiger engine via cached binary), Docker CLI `NOT_INSTALLED_ON_HOST`.
- **Active Ports:** React Frontend `3000` (dev) / `8080` (Nginx container), Express API `5000`, Python ML Inference `5055` (`127.0.0.1` loopback / Docker private network).

| Component | Entry / Config | Dependencies | Deployment Blockers Identified |
|---|---|---|---|
| React SPA | `client/package.json`, `client/nginx.conf` | Axios, Leaflet, Chart.js | None (`CI=true` build exit 0) |
| Express API | `server/index.js`, `server/config/validateEnv.js` | Mongoose, Helmet, JWT, `@google/genai` | External MongoDB Atlas `NXDOMAIN` |
| Python ML | `server/ml/inference_service.py`, `requirements.txt` | joblib `1.5.3`, sklearn `1.9.0`, xgboost `3.4.1` | Measured RSS `147.3` MB exceeds 512 MB free containers |
| Model Registry | `server/ml/registry/modelRegistry.json` | 4 v2 `.joblib` artifacts (`97.57 MB` total) | Artifacts stored outside git (`D:\CSP-V2\CivicConnect_Datasets\08_Trained_Models\v2`) |
