# 06. Database Indexes & Storage Persistence Verification

- **Restart Persistence Test (`M12-PERSIST-01`):** Inserted tagged probe record into isolated WiredTiger `mongod` (`v8.2.6`) instance, terminated process cleanly, relaunched `mongod` on identical `dbPath`, verified record survived restart, executed status update (`reported` -> `verified`), and removed only the probe fixture.
- **Added Index Coverage:** Added compound `{ user: 1, createdAt: -1 }` and `{ user: 1, read: 1, createdAt: -1 }` indexes to `server/models/Notification.js`.
- **Atlas Staging Persistence:** **BLOCKED** pending cloud Atlas cluster restoration (`NXDOMAIN`).

| Verified Index Check | Verified |
|---|---|
| `usersEmailUnique` | **`True`** |
| `issuesGeo2dsphere` | **`True`** |
| `issuesStatusCreated` | **`True`** |
| `issuesAssignedStatus` | **`True`** |
| `notificationsUserCreated` | **`True`** |
| `notificationsUserReadCreated` | **`True`** |
| `auditLogsCreated` | **`True`** |
| `shadowLogsModelId` | **`True`** |
| `historicalCompositeUnique` | **`True`** |
