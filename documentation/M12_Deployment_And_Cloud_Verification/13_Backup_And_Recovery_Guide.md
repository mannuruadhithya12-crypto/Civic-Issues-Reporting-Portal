# 13. Backup, Integrity Manifest & Recovery Verification Guide

- **Atlas M0 Note:** Native automated cloud snapshots are unavailable on free M0 Atlas tiers; logical application backup via `server/scripts/backupAndRestore.js` provides timestamped JSON snapshots with SHA-256 checksum manifests.
- **Verified Backup & Isolated Restore Run (`M12_Backup_Restore_Log.txt`):**
  - Backup ID: `bk-2026-12-27T07-29-24-704Z`
  - Exported Collections (`credentialsRedacted=True`): `{"issues": 76, "users": 14, "systemsettings": 1, "auditlogs": 131, "shadowpredictionlogs": 1}` (`totalDocuments=223`)
  - SHA-256 Integrity Check: `833df0d22bb8b351590f813725c9295646132f100ee111b1a9a9f9452557cbee` (`checksumMatched=True`)
  - Isolated Staging Restore Verification: `True` (`restoredCounts={"issues": 76, "users": 14, "systemsettings": 1, "auditlogs": 131, "shadowpredictionlogs": 1}`) — never modifies production database.
