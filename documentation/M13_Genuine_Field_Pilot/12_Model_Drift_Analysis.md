# 12. Historical Training vs. Local KARE Pilot Distribution Comparison

- **Baseline Training Domains:**
  - Bengaluru BBMP (`1,316,505` unique complaints; urban municipal ward granularity).
  - NYC 311 (`10,004,610` complaints; high-density 250m grid & city agency taxonomy).
- **Local KARE Pilot Support:** `0` verified complaints (`INSUFFICIENT_DATA`).
- **Comparative Assessment:** Campus maintenance reporting differs structurally in spatial density, administrative taxonomy, and reporting cadence from citywide BBMP/NYC 311 feeds. Quantitative drift statistics (PSI / KS / class shift) remain **`UNDEFINED`** until genuine post-pilot observation weeks accumulate; `productionEligible` stays **`false`** for all `len=10` registered models.
