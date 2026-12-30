# M15.3 Secure environment configuration audit

Observed 2026-12-27T14:24:46+05:30; original local .env inspected via redacted classification before deployment preparation. No secret/URI/token printed or original credentials overwritten. Private backup verified. **PARTIALLY_VERIFIED**: local fail-fast and private restricted staging rehearsal verified; hosted secret injection not evidenced by this workstream.

| Key | Observed local configuration (sanitized) | Required restricted staging cloud condition |
|---|---|---|
| MONGO_URI | standard mongodb:// configured, not Atlas SRV; values withheld | dedicated Atlas staging URI, least privilege; secret injection only |
| NODE_ENV | absent | production |
| PORT | 5000 | provider assigned PORT |
| JWT_SECRET | configured, length gate passed; entropy not verified | high-entropy injected secret |
| GEMINI_API_KEY | configured, provider/quota not verified | omit until no-charge quota and scope verified |
| GEMINI_ENABLED | true in existing .env | false for restricted demo |
| CORS_ORIGIN | absent | exact approved HTTPS origin; no wildcard |
| ML_INFERENCE_URL | absent | private loopback unavailable if service not deployed; no public ML |
| INTERNAL_ML_SECRET | absent | strong securely injected secret, no default |
| ML_ARTIFACT_ROOT | absent | not mounted or copied in restricted demo |
| SEED_DEMO_DATA | absent | false |
| FORCE_MEMORY_DB | absent | false |
| ALLOW_MEMORY_DB_FALLBACK | absent | false |
| TRUST_PROXY_HOPS | absent | provider-specific integer validated; local direct test 0, never boolean true |
| ENABLE_DEMO_MODE | absent | false, no bypass |
| ALLOW_DEMO_AUTH | not authorized | false |

## Secret exclusion
.env ignored; only two .env.example tracked. .gitignore excludes dependencies, known temp DB/backups/uploads, .env variants, builds/logs; .dockerignore excludes many data/output directories. Untracked private documentation is not entirely excluded by arbitrary Git add, so no full-tree upload. Text secret-shape scan found four candidate files (prior MongoDB report masked/no unmasked credential; setup note and two Gemini test fixture files with unverified shapes; none matched loaded actual Gemini/MongoDB config). All excluded from staged candidate. Verified 298-file tree has zero candidate hits; not a guarantee of arbitrary historical secret absence. Never publish private backups.

## Fail-fast and controlled degradation
Source validateEnv/connectDB rejects missing production MONGO_URI, weak JWT, forced memory/fallback or demo seeding true, CORS wildcard. GEMINI_ENABLED=false and absent credential disables provider; static health does not make paid calls. Production readiness depends only on DB; inference fail-closed optional. Local isolated run used random secrets and temporary MongoDB URI as explicit primary, not Atlas, never real source DB. Original app/config unchanged.

Restricted staging forces non-operational complaints, blocks media/uploads and dataset import before storage, disables password reset (existing development route logs reset token without delivery), omits raw issue-body and request-query logs. Actual cloud HTTPS and provider secret injection require separate verification. No full-capability claim where deliberate restrictions apply.
