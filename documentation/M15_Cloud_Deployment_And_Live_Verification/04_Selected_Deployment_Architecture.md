# M15.5 — Selected Deployment Architecture (proposal)
**Date:** 27 December 2026. **Readiness:** PARTIALLY_VERIFIED (provider capabilities and local source reviewed); no cloud services created or verified in this research step.

## Recommended topology
- One Render Free native Node web service in Singapore, serving existing CRA build and Express application together (same HTTPS origin).
- MongoDB Atlas Free, restore existing cluster if feasible at zero cost; otherwise provision a new Free cluster only after account/project and price/authentication confirmation. Prefer India region when the actual Free cluster chooser exposes it; if not, Singapore. Do not use paid Flex/M10. Staging records only unless provenance and migration explicitly approved.
- No hosted Python inference; no public Python endpoint. Keep optional local research/shadow-mode inference available offline. Production AI features remain constrained by original governance: productionEligible=false, SHADOW_MODE_READ_ONLY, LOW_CONFIDENCE where applicable, DQN INSUFFICIENT_DATA, simulation-only PROTOTYPE_ONLY. No fabricated signals or fallback predictions.
- Gemini initially disabled. If free-tier status and applicable data sharing settings are confirmed and user consent covers test prompts, bounded staged synthetic requests only; no participant records, private complaints or raw uploads. Never enable billing to make AI work.

```text
Browser (Citizen / Administrator / Worker)
        | HTTPS, single verified origin
        v
Render Free Node Web Service (Singapore, academic staging)
  React build / SPA fallback + existing Express /api
  disposable /uploads only, fail-fast readiness
        | TLS MongoDB driver / scoped database account
        | Atlas allowlist: selected Render regional CIDRs only
        v
MongoDB Atlas Free (existing restored or newly authorized, preferably India)
  staging collections + indexes; no public historical corpus or consent records
        |
        +-- verified private local backup/restore workflow

Python ML (local only, internal token unchanged) -- no cloud endpoint
Gemini (disabled until verified free and approved) -- optional controlled testing
```

## Existing repository fit, confirmed from source
- server/package.json start script is node index.js; client/package.json build is react-scripts build.
- server/index.js serves ../client/build using express.static and an SPA fallback, excluding /api and /uploads. client/src/services/api.js defaults baseURL to /api when REACT_APP_API_URL is absent; if set, appends /api unless already ending there.
- WorkerDashboard.js and MyTasks.js resolve relative stored media URLs as same-origin. Unified hosting avoids a broken media origin or a new proxy implementation.
- Existing Axios timeout is 30s, less than the published approximate Render free cold-start time; test user recovery after idle, do not promise all first requests survive.
- Existing disk-based multer uploads (server/index.js, middleware/upload.js, routes/users.js and routes/support.js) are ephemeral on Render Free. /uploads is mounted as static path. Do not expose private historic uploads to a public service. Demonstrate only disposable labelled staging image upload and explicitly report that file durability after restarts is BLOCKED. DB persistence is distinct from file persistence. Do not introduce a storage dependency or redesign the existing implementation.

## Suggested build/start (verify before deployment)
Repository root context, with audited lockfiles and clean deployment branch:
```sh
npm ci --prefix client --include=dev && npm run build --prefix client && npm ci --prefix server --omit=dev
npm start --prefix server
```
Verify frontend build and server runtime deps on Linux CI. If build tooling/runtime cannot respect these commands, correct based on actual tracked lockfiles and scripts only after backup. Let provider set PORT (default Render 10000), confirm bind 0.0.0.0. Use /api/health/live and /api/health/ready evidence; if provider health probe chooses one route use readiness (once validated against expected status/uptime). Don't change code to fabricate health status.
No REACT_APP_API_URL needed with same-origin; CORS_ORIGIN still set to actual exact HTTPS public origin. If a split frontend is necessary, use Cloudflare Pages static with direct-navigation SPA fallback, exact backend origin and separately verified /uploads routing; do not assume it works. Separate frontend/backend on Render is another candidate only if same-origin cannot be deployed.

## Secure Atlas / environment conditions
- Atlas Free accepts project IP/CIDR allowlist entries. The Render service's Connect -> Outbound tab lists permissible regional ranges, shared by all services in that region. Use only those current explicit ranges, not all addresses. For local backup/migration, add user-authorized temporary narrow address only as needed, remove after use. Region ranges are not tenant-exclusive; least-privilege DB user and TLS required. Dedicated egress/private Atlas endpoints unavailable within this free architecture.
- Production environmental values set privately (no secret values in repo/logs): NODE_ENV=production, SEED_DEMO_DATA=false, FORCE_MEMORY_DB=false, ALLOW_MEMORY_DB_FALLBACK=false, ENABLE_DEMO_MODE=false for genuine runtime; CORS_ORIGIN exact origin; MONGO_URI from device/account; JWT_SECRET random high-entropy >=32 chars; INTERNAL_ML_SECRET random high-entropy (do not expose ML); TRUST_PROXY_HOPS explicit after actual proxy chain/spoofing verification; no boolean true; ensure relevant optional ML service URL remains fail-closed, not a phantom service. GEMINI_ENABLED=false pending authorized live verification. Existing app validation and gates must remain intact.
- Inspect original private backup and migration provenance before cloud import. If source is memory DB demo/test fallback, do not promote it. Use isolated labelled staging fixture namespace/records; cleanup only verified temporary fixtures after E2E. Never upload raw BBMP/NYC corpora, user personal details, real consent or model artifacts for local shadow inference. Free Atlas has 512MB incl indexes, so validate size before any approved import.
- Zero-cost guard: verify no card and actual Free services, adequate unused quotas, no extra paid add-ons or auto-recharge/trial. Render free web service uses shared 750h, 5GB egress, 500 build minutes. If no card, quota exhaustion suspends service/builds; if a card exists, verify spending protection or ask before proceeding, never change payment settings or enable billed usage. Keep usage moderate; no artificial keep-alive to defeat free sleep.

## Required verification and limitations
Public URL(s) not yet assigned. Expected cost ₹0, not yet a verified billing outcome. Verify genuine database connection, scoped auth, indexes, API/live/ready health, persistence after restart, route guard/auth, photo upload behavior, role isolation, layout and latency at actual cloud host. If a suitable free service cannot run within 512 MB (including backend), mark blocked, do not silently switch plans. Staging is not production and cloud routing cannot certify durable public photos, full-scale model inference or DQN readiness.
Official references: see 03_Cloud_Hosting_Comparison.md.

