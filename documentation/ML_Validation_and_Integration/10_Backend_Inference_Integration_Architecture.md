# 10. Backend ML Registry, Inference Service & Geo-Isolation Architecture

```mermaid
flowchart TD
    A[Authenticated Admin API Client] --> B[Express /api/predictions/* RBAC: auth + admin]
    B --> C[modelRouterService: Strict Geo/City/Task Guard]
    B --> D[modelRegistryService: SHA-256 + Approval + Rollback]
    C -->|Allowed City & Schema| E[pythonInferenceClient: Timeout + Concurrency 8/32 + Circuit Breaker]
    E -->|http://127.0.0.1:5055 + x-internal-ml-token| F[Python ThreadingHTTPServer inference_service.py]
    F -->|Verified Allowlist + SHA-256 Match| G[Calibrated v2 Joblib Bundles]
    C -->|Out-of-Domain / FreeText / ExactHour| H[Fail-Closed ABSTAIN / REJECTED_CAPABILITY]
    B --> I[shadowModeService: Read-Only ShadowPredictionLog]
    B --> J[M7 Gemini explainValidatedModelOutput Zero-PII]
```

- **Isolation Guarantees:** Python server binds only to `127.0.0.1`, refuses requests without matching `x-internal-ml-token`, validates model SHA-256 checksums against `server/ml/registry/modelRegistry.json`, enforces finite feature bounds, and protects Node via concurrency queuing + 3-failure circuit breaker.
