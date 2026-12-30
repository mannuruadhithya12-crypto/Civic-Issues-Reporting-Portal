# 18. Deployment and recovery runbook

**Interim evidence, 27 December 2026**  
**Verdict:** Preparation verified; cloud actions pending

1. Verify Cluster0 actual availability and scoped civicconnect_staging_app readWrite on civicconnect_staging only, Cluster0 restriction. Existing broad role unchanged. Add only approved exact network/egress entries, never all IPs.
2. Confirm actual provider Free price and quota before Create. Render native Node single service from https://github.com/mannuruadhithya12-crypto/Civic-Issues-Reporting-Portal/tree/m15-academic-staging, commit a21ca239d85dd959715a9c4f511a1b34ccbd9cfd. No paid instances, disks, trial, card or billing.
3. Build npm ci --prefix client && npm run build --prefix client && npm ci --prefix server --omit=dev; CI=true, REACT_APP_API_URL=/api. Start cd server && npm start. Configure provider PORT, exact HTTPS CORS origin, validated proxy count, production mode, seed/fallback/forced memory/demo auth false, private high-entropy JWT/internal token, approved Atlas URI securely, Gemini disabled. No model weights or source datasets.
4. Verify actual health/live/ready and DB connection without MemoryServer fallback. Initialize clean staging, no private source migration authorized; verify required indexes and controlled demo fixture writes/readback. Fresh private full backup only with appropriate approval. Test restart persistence safely.
5. Run real cloud browser role, seven viewport, security, performance and masked screenshots. Report media/reset/import and hosted ML/Gemini unavailable. No production AI/DQN approval.
6. If failure, record redacted logs, check actual quota/network; do not bypass restrictions. Preserve original DB/source; no destructive migration. Roll back only an independently verified recovery point after authorization. Recheck account charges.

Current stop: browser runtime unavailable; scoped Atlas user owner-reported, no independent readback, no actual public URL.
