# 03. Secure Environment Configuration & Production Fail-Fast Audit

- Hardened `server/config/validateEnv.js` and `server/index.js` so `NODE_ENV=production` strictly **rejects**:
  - Missing `MONGO_URI`, `FORCE_MEMORY_DB=true`, `ALLOW_MEMORY_DB_FALLBACK=true`, or `SEED_DEMO_DATA=true`.
  - Short (<32 chars), default, or missing `JWT_SECRET`.
  - Boolean `TRUST_PROXY_HOPS=true` (requires integer `0..5`).
  - Wildcard `CORS_ORIGIN=*` (authenticated CORS origins must be explicit `http:`/`https:` URLs).
  - Weak or dev-placeholder `INTERNAL_ML_SECRET` / `ML_INTERNAL_TOKEN` (`<16` chars or `'civicconnect-local-ml-internal-dev-token'`) and invalid `ML_INFERENCE_URL` schemes.
- **Subprocess Fail-Fast Verified:** Spawning `node server/index.js` with `NODE_ENV=production` and missing or unreachable `MONGO_URI` exited non-zero (`M12-FAILFAST-01`, `M12-FAILFAST-02`) without silently starting `MongoMemoryServer` or seeding demo fixtures.
- Updated templates safely: `server/.env.example` and `client/.env.example` contain zero real keys or credentials.
