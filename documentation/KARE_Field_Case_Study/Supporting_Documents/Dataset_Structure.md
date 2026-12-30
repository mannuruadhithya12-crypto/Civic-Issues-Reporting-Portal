# Supporting Document 6 — Dataset Structure & Database Schema Overview

## 1. MongoDB Collection Inventory
Verified against live isolated database instance (`test` via `mongodb://127.0.0.1:27018/`, captured `2026-12-26T09:43:46Z`). Total active collections: **27**.

| Collection | Record Count | Primary Mongoose Model | Purpose |
|---|---:|---|---|
| `issues` | 76 | `Issue` (`server/models/Issue.js`) | Civic issue reports, lifecycle status, GeoJSON coordinates, SLA & timeline |
| `users` | 14 | `User` (`server/models/User.js`) | Citizens (7), Workers (6), Administrators (1) with bcrypt password hashes |
| `publichistoricalincidents` | 50 | `PublicHistoricalIncident` (`server/models/PublicHistoricalIncident.js`) | Standardized historical municipal 311 records isolated from live operational issues |
| `notifications` | 51 | `Notification` | Citizen, Worker, and Admin alert inbox records |
| `auditlogs` | 79 | `AuditLog` | Administrative and configuration audit trail entries |
| `interventionoutcomes` | 2 | `InterventionOutcome` (`server/models/InterventionOutcome.js`) | State-Action-Reward-NextState intervention records for Sprint 7 & 8 |
| `adaptivepolicies` | 4 | `AdaptivePolicy` | Governance-tracked adaptive decision policies |
| `rltrainingruns` | 2 | `RLTrainingRun` | Historical DQN training attempts & gate/run metadata |
| `rlmodels` | 0 | `RLModel` | Persisted TensorFlow.js DQN model registry (empty; insufficient transitions) |
| `airequestevents` | 82 | `AIRequestEvent` | Token, latency, and status telemetry for Gemini calls |
| `aiauditlogs` | 12 | `AIAuditLog` | Sanitized governance audit logs for AI subsystems |
| `aiusagerecords` | 6 | `AIUsageRecord` | Aggregated AI usage ledgers |
| `aimodelversions` | 3 | `AIModelVersion` | Registered Gemini/ML model descriptors |
| `aipromptversions` | 8 | `AIPromptVersion` | Prompt template governance versions |
| `analystconversations` | 9 | `AnalystConversation` | Admin AI Analyst persisted conversation threads |
| `workeraiconversations` | 9 | `WorkerAIConversation` | Worker AI Field Assistant threads |
| `citizenaiconversations` | 1 | `CitizenAIConversation` | Citizen AI Assistant threads |
| `reports` | 5 | `Report` | Generated administrative analytics report metadata |
| `faqs` | 8 | `FAQ` | Help & Support knowledge base entries |
| `announcements` | 2 | `Announcement` | Municipal notice records |
| `campaigns` | 2 | `Campaign` | Operational intervention campaign metadata |
| `systemsettings` | 1 | `SystemSettings` | Global SLA, optimization defaults, RL floor (`50`), and support contact config |

---

## 2. Core Schema Definitions & Relationships

### A. `Issue` (`server/models/Issue.js`)
- **Primary Fields**:
  - `title` (`String`, required), `description` (`String`, required)
  - `location` (`String`, required — human-readable address), `locationName` (`String`)
  - `coordinates`: GeoJSON `{ type: "Point", coordinates: [longitude, latitude] }` with **`2dsphere` geospatial index** (`coordinates_2dsphere`)
  - `department` (`String`, enum of municipal categories/departments), `priority` (`low | normal | high | urgent`)
  - `status` (`reported | verified | assigned | in_progress | resolved | closed | reopened | rejected`)
  - `sla`: `{ targetHours: Number, dueAt: Date, breachedAt: Date, isBreached: Boolean }`
  - `images`: `[String]` (before evidence paths), `resolutionProof`: `String`, `resolutionNotes`: `String`
  - `isDemo`: `Boolean`
- **Relationships**:
  - `createdBy` -> `ObjectId` ref `User`
  - `assignedTo`, `assignedBy`, `verifiedBy`, `resolvedBy`, `closedBy` -> `ObjectId` ref `User`
- **Compound Indexes**: `(createdBy, createdAt)`, `(assignedTo, status)`, `(status, createdAt)`, `(department, status, createdAt)`, `(coordinates: "2dsphere")`.

### B. `InterventionOutcome` (`server/models/InterventionOutcome.js`)
- **Primary Fields**: `targetArea`, `category`, `department`, `interventionType`, `resources` (`workers`, `vehicles`, `hours`, `cost`, `availabilityStatus`), `beforeMetrics` (7 pre-action features), `afterMetrics` (7 post-evaluation features), `reward` (`value`, `riskReduction`, `slaImprovement`, `issueReduction`, `recurrenceReduction`, `resourceEfficiency`), `status` (`RECOMMENDED | APPROVED | EXECUTED | EVALUATED | CANCELLED`), `evaluationSource` (`LIVE_DATA | MANUAL_ADMIN_ENTRY | SIMULATION`), `trainingEligible` (`Boolean`).
- **Relationships**: `issueId` -> `ObjectId` ref `Issue`, `campaignId` -> `ObjectId` ref `Campaign`, `approvedBy` / `executedBy` -> `ObjectId` ref `User`.

### C. `PublicHistoricalIncident` (`server/models/PublicHistoricalIncident.js`)
- **Primary Fields**: `sourceName`, `sourceDataset`, `sourceRecordId`, `reportedAt`, `closedAt`, `category`, `sourceCategory`, `categoryMappingStatus` (`MAPPED | UNKNOWN`), `department`, `departmentMappingStatus` (`MAPPED | UNKNOWN`), `latitude`, `longitude`, `locationText`, `description`.
- **Uniqueness Index**: `(sourceName, sourceDataset, sourceRecordId)` unique compound index preventing duplicate ingestion.

---

## 3. Anonymized Sample Record (Verified from `issues` Collection — Zero PII)
Captured directly from the isolated test/seed database (`_id: 6b2f8c28860cdf7d51462e5e`):
```json
{
  "title": "Potholes near MG Road Junction, Ward 112",
  "location": "MG Road Junction, Ward 112",
  "department": "Potholes",
  "status": "reported",
  "priority": "low",
  "sla": {
    "targetHours": 168,
    "dueAt": "2026-12-19T09:43:04.350Z",
    "isBreached": true
  },
  "isDemo": false,
  "createdAt": "2026-12-12T09:43:04.350Z"
}
```
> **Note**: While `isDemo` is `false` in the local MemoryDB instance, all 76 baseline issues and 50 historical incidents were populated by `server/seedDatabase.js` for demonstration and isolated verification. They do **not** represent authentic citizen field submissions from production.
