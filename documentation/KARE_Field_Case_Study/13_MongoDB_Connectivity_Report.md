# 13. MongoDB Atlas Connectivity Investigation Report

**Project:** CivicConnect — AI-Powered Civic Issue Reporting and Municipal Intelligence Platform  
**Audit Date:** 2026-12-26  
**Environment:** Windows (Node.js + Mongoose + `mongodb-memory-server`)  
**Connectivity Verdict:** **ATLAS_UNAVAILABLE (`NXDOMAIN`) — Local Persistent Memory-DB Fallback Active; Automated Tests Isolated via Ephemeral `MongoMemoryServer`**

---

## 1. Executive Summary

During integration testing and server startup diagnostics, attempts to connect to the configured cloud MongoDB Atlas cluster failed with DNS resolution errors (`NXDOMAIN` / `ENOTFOUND`). A systematic audit of environment configuration, DNS SRV and shard A/AAAA resolution across multiple public resolvers, and server initialization logic confirmed that:

1. **Root Cause Is External Cluster Deprovisioning / Suspension, Not Local SRV Filtering:**  
   Even after configuring the connection string with the standard multi-host `mongodb://` seedlist format (explicitly listing all three shard hostnames rather than `mongodb+srv://`), every shard hostname AND the SRV record still return **`Non-existent domain` (`NXDOMAIN`)** across three independent DNS resolvers (local network DNS `10.25.233.8`, Google Public DNS `8.8.8.8`, and Cloudflare Public DNS `1.1.1.1`).
2. **Backend Startup Resilience Works as Designed:**  
   In `server/index.js` (`connectDB`), primary connection failure times out cleanly after `2000 ms` (`serverSelectionTimeoutMS: 2000`) and starts a local fallback `MongoMemoryServer` bound to `127.0.0.1:27018` (`dbPath: server/data/temp_mongo_db`), seeding baseline accounts and operational civic fixtures automatically so development and demonstration continue uninterrupted.
3. **Zero Security Exposure & Zero Infrastructure Alteration:**  
   All connection strings, usernames, passwords, and secrets remain redacted. No cloud clusters were created or deleted, and all automated test suites remain isolated in ephemeral `MongoMemoryServer` instances.

---

## 2. Diagnostic Verification Matrix

| Check Category | Target / Source Inspected | Observed Finding | Classification |
|---|---|---|---|
| **Environment Config** | `server/.env` & `server/config/validateEnv.js` | `MONGO_URI` configured with `mongodb://***:***@/ac-2c7ubon-shard-00-00..02.atgvyw6.mongodb.net:27017...`; `FORCE_MEMORY_DB` not set; `validateEnv()` passes cleanly. | Verified (Redacted) |
| **DNS SRV Lookup (ISP / LAN)** | `nslookup -type=SRV _mongodb._tcp.cluster0.atgvyw6.mongodb.net` (`10.25.233.8`) | `*** UnKnown can't find _mongodb._tcp.cluster0.atgvyw6.mongodb.net: Non-existent domain` | `NXDOMAIN` |
| **DNS A/AAAA Lookup (Google `8.8.8.8`)** | `nslookup cluster0.atgvyw6.mongodb.net 8.8.8.8` | `*** dns.google can't find cluster0.atgvyw6.mongodb.net: Non-existent domain` | `NXDOMAIN` |
| **DNS Shard Hostnames (Cloudflare `1.1.1.1`)** | `ac-2c7ubon-shard-00-00/01/02.atgvyw6.mongodb.net` | All three shard hostnames returned `*** one.one.one.one can't find ...: Non-existent domain` | `NXDOMAIN` |
| **Backend Primary Connect** | `server/index.js` lines 113–123 | `mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2000 })` throws DNS/server-selection error and triggers clean fallback. | Fallback Activated |
| **Local Fallback Instance** | `MongoMemoryServer` on `127.0.0.1:27018` | Persistent local `mongod` instance operational; read-only health check succeeded with zero data corruption. | Operational (Dev/Demo Fallback) |
| **Isolated Test DB Suite** | Ephemeral `MongoMemoryServer.create()` | Used by backend Jest/unit/integration/migrated legacy tests without touching live/production or daemon storage. | `VERIFIED_OPERATIONAL` |

---

## 3. Root-Cause Analysis

- An `NXDOMAIN` response from authoritative/recursive global resolvers (`8.8.8.8` and `1.1.1.1`) for all three individual Atlas shard FQDNs (`ac-2c7ubon-shard-00-00.atgvyw6.mongodb.net`, `00-01`, `00-02`) proves that the DNS zone records for cluster identifier `atgvyw6.mongodb.net` are **no longer published on MongoDB Atlas DNS servers**.
- Typically on MongoDB Atlas M0/free-tier deployments, this occurs when a cluster is **paused, deleted after project expiration, or archived due to inactivity**, or when a new cluster was provisioned under a different hostname without updating `.env`.
- Because Atlas project credentials and cloud control-plane access are not stored in the repository (nor should they be), automated agents cannot recover or recreate the remote cluster without project-owner authentication in the MongoDB Atlas console.

---

## 4. Safe Reconnection Procedure (For Project Team)

To restore cloud MongoDB Atlas persistence for CivicConnect without altering application code:

1. **Inspect Cluster State in Atlas Control Plane:**
   - Sign in to https://cloud.mongodb.com under the team's Atlas project.
   - Check **Database Deployments**:
     - If an existing cluster is **Paused**, click **Resume** and wait 2–5 minutes for DNS records to propagate.
     - If the previous cluster was **Terminated**, create an M0 Sandbox cluster in a nearby region (e.g., `ap-south-1` / Mumbai).
2. **Verify Network Access (IP Allowlist):**
   - Navigate to **Security → Network Access** and ensure the host public IP (or temporary development CIDR during college evaluation) is permitted.
3. **Verify Database Credentials:**
   - Navigate to **Security → Database Access** and confirm a least-privilege database user (`readWrite` on the CivicConnect database only) with URL-encoded special characters if applicable.
4. **Update `server/.env` Securely (Local Only — Never Commit):**
   - Copy the driver connection string from **Connect → Drivers → Node.js** and update `MONGO_URI=` in `server/.env`.
   - Ensure `.env` stays listed in `.gitignore`.
5. **Run a Read-Only Connectivity Verification:**
   - Start the server (`node server/index.js`) and confirm the startup log prints:  
     `MongoDB connected directly to primary URI`
   - Run a read-only `GET /` health check and confirm `database.status === "connected"`.
6. **Keep Automated Testing Isolated:**
   - Never set `USE_ATLAS_URI=true` when executing destructive or synthetic unit/integration tests; leave tests bound to ephemeral `MongoMemoryServer`.

---

## 5. Impact Assessment on Project Deliverables

- **Application Features & UI/UX:** Unaffected locally; all Citizen, Worker, Admin, Gemini, Optimization, Random Forest, and RL safety-gate modules run cleanly against the persistent local fallback database during offline/local verification.
- **Data Integrity & Production Safety:** No production Atlas database could be modified or contaminated because the cluster is unreachable (`NXDOMAIN`), and all test scripts enforce isolated `MongoMemoryServer` execution.
- **Honest Status:** Live cloud Atlas persistence remains **BLOCKED (`NXDOMAIN` — cluster deprovisioned/paused externally)** until updated connection details are supplied by the project owner.
