# 04. Database Provenance & Separation Audit (M10.3)

- **Schema Upgrade (`server/models/Issue.js`):** Added explicit `provenance` enum (`GENUINE_OPERATIONAL`, `SEEDED_DEMO`, `AUTOMATED_TEST`, `SIMULATION`).
- **Central Guard (`server/services/provenanceService.js`):** All ML feature extraction (`featureEngineeringService.js`), local RF training (`ml/datasetBuilder.js`), overview counts (`predictionController.js`), and shadow outcome checks (`shadowModeService.js`) filter via `buildGenuineOperationalFilter()`.
- **Observed Live Development DB Provenance Snapshot:**
```json
{
  "generatedAt": "2026-12-27T06:46:32.787Z",
  "genuineOperational": 0,
  "seededDemo": 0,
  "automatedTest": 0,
  "simulation": 0,
  "unverifiedLegacy": 76,
  "publicHistorical": 50,
  "totalIssuesCollection": 76
}
```
- Notice `76` existing pre-M10 demo cluster issues are isolated (`unverifiedLegacy` / `seededDemo`), `PublicHistoricalIncident` stays strictly isolated from operational queries, and future seeding explicitly stamps `provenance: 'SEEDED_DEMO', isDemo: true`.
