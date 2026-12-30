# 14. CI/CD Pipeline & Release Gate Verification

- **Pipeline File:** `.github/workflows/ci-cd.yml`
- **Jobs Configured:**
  1. `frontend-verify`: `npm ci`, Jest (`CI=true npx react-scripts test --watchAll=false`), strict build (`CI=true npm run build`).
  2. `backend-ml-security-verify`: Node `npm ci`, Python `requirements.txt`, `py_compile`, registry validation, security/lifecycle/DQN suites in isolated `MongoMemoryServer`.
  3. `secret-and-container-config-audit`: Rejects committed `.env` or secret patterns, validates `docker compose config -q`.
  4. `release-approval-gate`: Manual `workflow_dispatch` + GitHub `environment: production-approval` gate preventing automatic unapproved deployments.
