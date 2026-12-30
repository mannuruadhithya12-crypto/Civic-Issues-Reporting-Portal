# 01. M11.1 Baseline Architecture Audit & Environment Checkpoint

**Audit Date:** 2026-12-27  
**Git Commit:** `c84fd37acb84ab8226553a40e80ac63ae7398763` (`main`)  
**Runtimes:** Node `v24.18.1`, Python `3.14.6` (`python-docx 1.2.0`, `Pillow 12.3.0`)  
**Frontend:** `react 19.2.0`, `react-router-dom 7.9.6`, `react-scripts 5.0.1`, `leaflet 1.9.4`, `chart.js 4.5.1`  
**Backend:** `express 5.1.0`, `mongoose 9.0.0`, `@google/genai 2.32.0`, `mongodb-memory-server 11.3.0`, `@tensorflow/tfjs 4.22.0`

## Baseline Running Stack (Local Verified Services)
- Frontend Dev Server: `http://localhost:3000` (`react-scripts start`)
- Express REST Backend: `http://localhost:5000` (with MongoDB Memory Server `127.0.0.1:27018` fallback — Atlas unreachable locally)
- Internal Python ML Inference Service: `http://127.0.0.1:5055` (`bbmp-ward-surge-v2`, `nyc-grid-risk-v2`, `nyc-sla-72h-v2`, `nyc-structured-routing-v2`)

## Unresolved Open Items Entering M11
1. Chrome DevTools MCP failure (`ENOENT: DevToolsActivePort`) -> Replacing with isolated Playwright Chromium harness.
2. Strict CI frontend build (`CI=true npm run build`) failing with 11 remaining ESLint warnings across 10 files.
3. Citizen Home (`DEF-018`) horizontal overflow previously measured at `1024px` (`1122px`), `768px` (`854px`), and `390px` (`854px`).
4. Fresh post-M10 visual & interactive screenshots across Citizen, Admin, Worker, AI workflows, and all 7 responsive viewports.
5. Complete post-fix regression verification and KARE Word report deliverables.
