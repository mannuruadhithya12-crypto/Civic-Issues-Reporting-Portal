# 05. Database Migration Report — M15.4
**Status: PARTIALLY_VERIFIED (read-only local provenance/schema checks); cloud migration NOT_EXECUTED; fresh full backup BLOCKED pending explicit approval.**
- Live inspection: 12/27/2026 08:43:59.
- Source: already-running local loopback MongoDB 8.2.6, WiredTiger; MongoMemoryServer-managed process using the configured persistent app data directory. No source process was started/stopped, no writes, no indexes created/dropped, no source records changed.
- Two non-system databases: local test has 28 collections, 547 documents in aggregate. Local mernDB has 9 empty collections. The app's current local development fallback is not a verified cloud or production service.
- Evidence: API_Evidence/M15_Local_Migration_Dry_Run_Aggregate.json; SHA-256 6B5C89A77A16CF2BBE30B0672782D289DE7D03CFBEA391BBB7A19CC5C995A136. Server-side aggregate counts only, no raw rows, IDs, emails, locations, secrets or consent documents in evidence.

## Counts: local test database, no approved cloud uploads

| Collection | Count |
|---|---:|
| adaptivepolicies | 4 |
| aiauditlogs | 18 |
| aiincidents | 0 |
| aimodelversions | 3 |
| aipromptversions | 8 |
| aiqualityevents | 0 |
| airequestevents | 107 |
| aisecurityevents | 0 |
| aiusagerecords | 12 |
| analystconversations | 13 |
| announcements | 2 |
| auditlogs | 140 |
| campaigns | 2 |
| citizenaiconversations | 4 |
| decisionrecords | 0 |
| faqs | 8 |
| interventionoutcomes | 3 |
| issues | 76 |
| notifications | 62 |
| publichistoricalincidents | 50 |
| reports | 5 |
| rlmodels | 0 |
| rltrainingruns | 2 |
| shadowpredictionlogs | 1 |
| supporttickets | 0 |
| systemsettings | 1 |
| users | 14 |
| workeraiconversations | 12 |

## Provenance and migration decision
| Source category | Observed | Authorized for import |
|---|---:|---:|
| GENUINE_OPERATIONAL-labelled, awaiting authorized human verification | 1 | 0 |
| UNVERIFIED_LEGACY (excluded; prior M13 records characterized as seed/demo, but no explicit provenance label) | 75 | 0 |
| Explicit SEEDED_DEMO | 0 | 0 |
| Explicit AUTOMATED_TEST / SIMULATION in issue collection | 0 | 0 |
| PublicHistoricalIncident (separate collection) | 50 | 0 |
| Users | 14 | 0 |
| Intervention outcomes | 3 | 0 |
| RL model documents | 0 | 0 |
| RL training runs | 2 | 0 |

There are 76 issues total; all contain required fields/valid status and 76 valid coordinate pairs per query, but that does not establish authenticity. The only labelled genuine issue is pending human verification (0 accepted verified observations). Seven of 14 users match the previous script's known-seed-account set; seven other users lack individual migration approval; no explicit demo marker is present on users. No accounts or password hashes should be transferred from local development. Counts for AI logs, support/notification, shadow, announcements, FAQs and settings are inventories only; no collection is automatically authorized. A clean staging deployment should initialize schema/indexes from existing models, use private new staging credentials, and only apply individually reviewed configuration. No public historical/raw dataset, simulation, consent or private user records qualify.

## Schema/index and document relationship dry run
All 9 expected index checks pass in both local databases: unique user email, issue coordinates 2dsphere, issue status+createdAt and assignedTo+status, notification user+createdAt and user+read+createdAt, audit createdAt, shadow modelId, historical composite unique. This is read-only introspection of actual indexes, not a rebuilt index claim.
- Duplicate normalized emails: 0.
- Invalid issue status: 0; missing/blank required issue-field check: 0.
- Orphan createdBy/assignedTo/verifiedBy references and notification-user links: 0.
- Intervention issue references: 2 orphaned. Two intervention documents carry trainingEligible=true, EVALUATED and live-source metadata, but both fail genuine issue linkage. **0/50 genuine eligible transitions; production DQN remains INSUFFICIENT_DATA.** Do not transfer or relabel them.
- The supplied server/scripts/migrationDryRun.js calls syncIndexes() on six model collections; despite its read-only label, this may mutate source indexes. It was deliberately NOT_EXECUTED against existing data. Its fallback eligibility also admits unlabelled legacy issues. Fresh dry run used independent native-driver aggregate checks, explicit provenance and no record writes.

## Local backup and restore limitations
Two existing redacted backup manifests under server/data/backups matched their actual payload SHA-256 (verified by hashing bytes, not exposing rows):
- 07:28 UTC manifest: 0 records; empty 106-byte payload.
- 07:29 UTC manifest: 223 records; 221,827 bytes; issues 76, users 14, settings 1, auditlogs 131, shadow logs 1. The backup utility redacts user-password/reset fields; do not treat it as restorable authentication or a full database backup. Current auditlogs count is 140, so snapshot is stale as of live inspection.
- Backups are Git-ignored and no files under server/data/backups are tracked as inspected. They may still contain PII and must remain local/private. No transfer or cloud upload performed.
- Fresh all-document private backup: **BLOCKED** by safety review because it would copy secret-bearing credentials/personal records. An explicit owner-approved full private local backup scope is required; no workaround was attempted. No full backup or recovery test claimed for M15. Earlier M12 isolated WiredTiger restart/restore tests are archived evidence only, not a cloud persistence result. A point-in-time snapshot or free-standing backup/restore should be taken in an approved maintenance context, verified, and kept local; existing DB remains unchanged.

## Destination and post-migration gates
No target cloud migration, no approved record transfer and no target database write occurred in this audit. Before cloud activation: restore/provision authorized ₹0 database, enforce least-privileged database user and restricted network access, verify fresh local backup and private approved migration whitelist, initialize clean staging schema, check destination counts/relationships/indexes/authentication, use clearly tagged isolated test fixtures only, verify read/write and restart persistence/backup recovery, clean fixtures safely. Do not bypass production eligibility or DQN gates.
