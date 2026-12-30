# 12. Service Health & Infrastructure Monitoring Verification

- **Liveness Probe (`GET /api/health/live`):** Returns **`HTTP 200`** (`status: UP`) without database or Gemini calls.
- **Readiness Probe (`GET /api/health` and `GET /api/health/ready`):** Separates critical DB readiness (`required: true`, `ready: True`) from optional AI/ML components:
  - Python Inference: `available=True`, `circuitState=CLOSED`
  - Model Registry: `checksumVerifiedCount=9`, `productionEligibleCount=0`
  - Gemini Static Config: `status=READY`, `model=gemini-2.5-flash` (non-billable, zero network quota consumed per health probe)
  - Shadow Mode: `mode=SHADOW_MODE_READ_ONLY`
