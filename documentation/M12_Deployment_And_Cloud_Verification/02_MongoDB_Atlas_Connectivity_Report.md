# 02. MongoDB Atlas Connectivity Investigation Report

- **Observed Status:** **`BLOCKED_NXDOMAIN`**
- **Diagnostic Detail:** `External Atlas cluster host ac-2c7ubon-shard-00-00.atgvyw6.mongodb.net returns NXDOMAIN across public DNS (8.8.8.8)`
- **Verification Method:** Parsed `MONGO_URI` hostnames privately (zero credentials logged) and executed public DNS `nslookup` against `8.8.8.8` + TLS `mongoose.connect()` check (`serverSelectionTimeoutMS=5000`).
- **Root Cause:** Cluster hostname `atgvyw6.mongodb.net` (`ac-2c7ubon-shard-00-00..02`) returns **`Non-existent domain` (`NXDOMAIN`)** globally, indicating an externally paused, deleted, or expired Atlas project cluster.
- **Credentials & Provisioning Safety:** No plaintext credentials exposed; no paid clusters created automatically.
- **Required Human Action:** Sign in to `https://cloud.mongodb.com`, resume or create an M0 free-tier cluster (`ap-south-1`), configure dedicated `readWrite` DB user + IP allowlist (without permanent `0.0.0.0/0`), and update `MONGO_URI` locally in `server/.env` / hosting secret manager.
