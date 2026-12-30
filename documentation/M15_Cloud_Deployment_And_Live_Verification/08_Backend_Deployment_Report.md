# 08. Backend cloud deployment

**Interim evidence, 27 December 2026**  
**Verdict:** PARTIALLY_VERIFIED locally; cloud NOT_EXECUTED

Approved source-only staging branch: https://github.com/mannuruadhithya12-crypto/Civic-Issues-Reporting-Portal/tree/m15-academic-staging
Commit: a21ca239d85dd959715a9c4f511a1b34ccbd9cfd, remote independently read back; original main remains c84fd37acb84ab8226553a40e80ac63ae7398763, no force push.
Selected plan: one Render Free native Node service, same-origin CRA and Express. Signed-in Hobby workspace no card and zero pending charges; browser runtime failed before service provisioning. No public backend URL and no cloud environment secrets or Atlas DB connection configured/verified.

Build proposed: npm ci --prefix client && npm run build --prefix client && npm ci --prefix server --omit=dev. Build env CI=true, REACT_APP_API_URL=/api. Start: cd server && npm start. Provider assigns PORT; exact HTTPS CORS origin, secure high-entropy secrets and validated proxy topology required. Local final production-config rehearsal 20/20; health DB connected 200, optional Python/Gemini unavailable, source governance preserved. No real provider requests.
Uploads, media retrieval, dataset import and reset disabled in restricted staging; all staged issues non-operational. Actual cloud health, restart, network/TLS, deployment logs and performance NOT_EXECUTED.
