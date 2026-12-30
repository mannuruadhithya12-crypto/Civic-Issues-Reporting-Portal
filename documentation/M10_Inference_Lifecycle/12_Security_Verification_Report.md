# 12. Security, RBAC & Secret Isolation Report

- Localhost binding strictly limited to `127.0.0.1:5055` (`x-internal-ml-token` auth verified; `401` on wrong/missing secret).
- Path traversal / arbitrary `.pkl`/`.joblib` execution blocked via strict allowlist + SHA-256 checksum enforcement (`T-M10-12`, `T-M10-13`).
- Citizen & unauthenticated requests blocked (`403` / `401`) across all `/api/predictions/*` routes & `/diagnostics/traces` (`T-M10-23`, `T-M10-24`, live `:5000` check).
- Gemini zero-PII prompt filtering & unsupported claim sanitization verified (`T-M10-21`).
