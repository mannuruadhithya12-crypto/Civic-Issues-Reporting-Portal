# 04. Database Collection & Provenance Classification Report

Audited local persistent database (`127.0.0.1:27018/test`) via read-only `migrationDryRun.js`:

| Collection / Segment | Total Count | Eligibility for Production Promotion | Provenance Guard |
|---|---:|---|---|
| Users (`users`) | 14 | Eligible non-seed: **7**, Excluded seeded: **7** | `isDemo` + seeded account list |
| Civic Issues (`issues`) | 76 | Genuine operational: **0** | `provenance !== 'SEEDED_DEMO'/'AUTOMATED_TEST'/'SIMULATION'` |
| Seeded / Demo Issues Excluded | 76 | **Excluded (0 promoted)** | Demo creator + `isDemo` + `provenance` |
| Public Historical Incidents | 50 | **Kept Separate** (11.3M training CSVs remain external) | `PublicHistoricalIncident` collection |
| Notifications / Audit / Shadow | 61 / 131 / 1 | Audited separately | Schema provenance preserved |
