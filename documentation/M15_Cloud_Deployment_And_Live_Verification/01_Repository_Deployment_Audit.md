# M15.1 Repository and deployment audit

Recorded 2026-12-27T14:24:46+05:30. Verdict: **PARTIALLY_VERIFIED (private local deployment rehearsal passed; cloud publish not executed in this workstream).**

## Project identity and dependency audit
- Working repository: D:/CSP-V2/Civic-Issues-Reporting-Portal, branch main, HEAD c84fd37acb84ab8226553a40e80ac63ae7398763.
- Initial status before M15 evidence: 96 modified tracked status entries, 93 untracked status entries (directory grouping). Current working source is not represented by earlier G5 HEAD alone. Do not deploy that HEAD as M14.
- Origin repository: mannuruadhithya12-crypto/Civic-Issues-Reporting-Portal. No credentials recorded. No push, visibility change, stash/reset/rewrite.
- Node v24.18.1; npm 12.0.2; Python 3.14.6; Git 2.55.0.windows.3. D: initially 124,995,231,744 bytes free. Existing client/server node_modules available; both package-lock.json present. Client CRA react-scripts 5.0.1, React 19.x; Express 5.x, Mongoose 9.x, TensorFlow.js 4.22.x, Google GenAI 2.32.0. Python inference pins in server/ml/requirements.txt; container Python 3.12.
- Compose, three Dockerfiles, nginx.conf, .dockerignore/.gitignore and CI inspected. Docker CLI unavailable; images, networking, resource limits and restart testing NOT_EXECUTED. No Docker installed.
- M12/M13/M14 documentation inspected; prior verdicts are not cloud proof. M14 reports 0/50 genuine DQN transitions; production training NOT_EXECUTED. Registry 2.0.0 lists 10 models, all productionEligible=false. Artifacts not uploaded/modified.
- CI workflow has frontend/backend checks, secret scanning and Compose validation; not executed in CI. Static review identified Compose interpolation requires INTERNAL_ML_SECRET and CI compose step does not provide it; CI scanner may also match fixture-shaped strings.

## Verified private backup
%LOCALAPPDATA%/CivicConnect/M15_Private_Backups/20261227_141114, kept outside repository. 394 copied source/config files SHA-256 verified; 399 hash-only excluded records/docs/artifacts; copied 4,955,777 bytes and Git bundle 6,167,465 bytes. Bundle verify passed. Private backup includes sensitive configuration for user-local recovery only and must never be uploaded. No raw corpus or participant consent documents copied.

## Candidate deployment closure
- Independent local snapshot: %LOCALAPPDATA%/CivicConnect/M15_Deployment_Snapshot/20261227_141525, branch m15-academic-staging, commit a21ca239d85dd959715a9c4f511a1b34ccbd9cfd, parent c84fd37acb84ab8226553a40e80ac63ae7398763. Preserved parent history, no push or cloud publish.
- Exact allowlist: 298 source/config/lock/registry metadata files (3,591,369 bytes), actual tree verified, zero secret-shape hits in candidate. Excluded private .env, documents/evidence, data, backups, uploads, consent records, raw corpora, trained weights, default demo seeder, test fixtures. Registry kept to preserve governance; cloud paths deliberately have no artifacts.
- Static relative require traversal 0 unresolved paths; dev-only seed excluded; local runtime verified. Existing working source unchanged. Only deployment snapshot files server/index.js, server/controllers/issueController.js, server/controllers/adminLiveOperationsController.js differ from working source.
- Root GET / passes to existing SPA when CRA build exists. Existing visual design unchanged.
- Field-only bounded in-memory multipart permits existing text-only wizard; rejects any file before route disk storage. Media /uploads 404; dataset-import all methods 403. Forgot/reset password 403 until secure mail delivery. Removed raw issue-body logs and request-query strings from logs. Citizen/admin staging issues forced isDemo=true, provenance=SEEDED_DEMO. These are explicit safety impairments, not feature claims.
- Build: npm ci --prefix client && npm run build --prefix client && npm ci --prefix server --omit=dev ; build environment CI=true, REACT_APP_API_URL=/api. Start cd server && npm start. Cwd server required by older relative upload paths. Fresh hosted npm ci/runtime not verified. Local strict candidate build against existing installed dependencies exit 0 (74.3s), index generated.
- Execution_Logs contains exact manifest and deployment-only diff. Local private snapshot includes local dependency junctions and ignored build outputs for rehearsal: publish only verified Git tree, never entire directory.

## Fresh local validation
12/12 commands returned exit 0 on private source copy, provider disabled, isolated DB fixtures and protected original paths. Frontend 7 suites / 35 tests passed; strict build passed. Security hardening 9/9; security and duplicates 21/21; M10 30/30; M12 8/8 (Atlas NOT_CONFIGURED in sanitized rehearsal); M13 11/11; M14 7/7. DQN/adaptive/intervention/lifecycle processes exited 0 (no unsupported assertion count claimed). See M15_Local_Regression_Summary.json.

Final restricted candidate production-mode rehearsal 20/20 passed: root/SPA, liveness/readiness, unauthorized admin, CORS, text-only complaint and admin-created operation non-operational, upload/media/import/reset denials, two disposable demo records, zero regular media files written. Initial guard harness counted empty uploads/temp directory as file; verified zero regular files, corrected metric and reran. Isolated fixture DB discarded. Cloud-like absent-artifact test uses disposable registry override; original artifacts and registry unchanged. DB ready, Python unavailable, Gemini not configured, 10 registry models, 0 verified artifacts in cloud-like simulation, 0 production eligible, SHADOW_MODE_READ_ONLY and autonomous execution false. No external provider/geocoding calls. Evidence JSON/CSV included; not Atlas or cloud proof.

## Remaining limits
Actual provider account configuration, Atlas secure restricted network, cloud deployment, browser/responsive checks, real cloud latency and operational performance require separate evidence. Free ephemeral media limitation deliberately disabled; no genuine personal data/participant complaints permitted on this academic demonstration.
