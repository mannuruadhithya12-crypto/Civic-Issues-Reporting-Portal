# 08. Target Deployment Architecture Specification

- **Public Ingress (`civicconnect_edge`):** Nginx (`client/nginx.conf`, non-root `:8080`) serves the static React SPA and reverse-proxies `/api/*` and `/uploads/*` to Express (`api:5000`) with `X-Forwarded-For` configured (`TRUST_PROXY_HOPS=1`).
- **Private ML Network (`civicconnect_internal`, `internal: true`):** `ml-inference` publishes zero host ports; Express communicates exclusively via `ML_INFERENCE_URL` + `x-internal-ml-token`.
- **External Data / AI Services:** MongoDB Atlas TLS connection (fail-fast in production) and backend-only Google Gemini API (`gemini-2.5-flash`).
- **Diagrams:** Saved in `Architecture_Diagrams/civicconnect_deployment_architecture.mmd` and `.svg`.
