# 02. Chronological Data Partitioning & Anti-Leakage Preprocessing Report

- **BBMP Partitioning (Reusing Leak-Free v2 Cutoff):**
  - Pre-cutoff universe strictly defined on `week_start <= 2024-06-30` (`1,880` pairs `>=10` complaints; `19` unseen wards isolated purely for holdout stress testing).
  - Train rows (`<= 2024-06-30`, seen wards): `349,262` -> `5,000` contiguous 12-week episodes.
  - Validation rows (`2024-07-15 .. 2025-06-29`, 14d purge gap): `85,350` -> `1,500` episodes.
  - Holdout Test rows (`2025-07-14 .. 2026-11-23`, 14d purge gap): `135,360` -> `2,000` episodes (`177` unseen ward episodes).
- **NYC Partitioning (2022–2023 Train / 2024 Val / 2025 Holdout):**
  - Pre-cutoff universe strictly defined on `year <= 2023` (`4,548` pairs `>=12` complaints; `356` unseen grids isolated).
  - Train (`<= 2023-12-25`): `375,820` -> `5,000` episodes.
  - Validation (`2024-01-08 .. 2024-12-23`): `208,335` -> `1,500` episodes.
  - Holdout (`2025-01-06 .. 2025-12-22`): `231,948` -> `2,000` episodes (`203` unseen grid episodes).
- **Censoring-Aware NYC SLA Estimation (Train Split Only):** Excluded `2` ambiguous open complaints `<72h`, confirmed `1422` open breaches `>=72h`, yielding Train global 72h breach prior `0.2498`. BBMP omits duration timestamps (`censoring_duration_used = False`); zero closure timestamps were fabricated.
