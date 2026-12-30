# 07. Hosting Architecture Feasibility & Resource Analysis

Measured local Python inference memory footprint (`GET /health` on `127.0.0.1:5055`): **`147.3` MB RSS** (with 4 loaded v2 Joblib bundles totaling `97.57 MB` on disk and ~7-8s cold start).

| Service Component | Required RAM | Free-Tier Reality | Recommended Target (Cost Approved Gate) |
|---|---|---|---|
| React Production Static SPA | ~30-64 MB (CDN/Nginx) | Feasible on Vercel / Netlify / Cloudflare Pages Free | Static CDN or `client/Dockerfile` Nginx (`128M` limit) |
| Express Backend API | ~150-260 MB | Feasible on Render Free (512 MB) **ONLY with external Python ML disabled/remote** | Node 24 container (`512M` limit) |
| Python ML Inference Service | **~580-620 MB RSS baseline (peak >800 MB)** | **Infeasible on 512 MB free tiers (OOM risk)** | Dedicated >=`1.5 GB` private VM/container (`civicconnect_internal` bridge) or graceful disabled fallback |
| MongoDB Atlas | M0 Shared (512 MB storage) | Free tier sufficient for operational schema (`issues`/`users`, keeping 11.3M ML datasets external) | M0 Free Tier (`ap-south-1`, explicit IP allowlist) |
