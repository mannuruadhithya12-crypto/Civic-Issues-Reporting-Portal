/**
 * server/scripts/backupAndRestore.js
 * M12.11 Authorized Backup & Isolated Staging Restore Verification Utility.
 * - Creates timestamped JSON collection snapshots with SHA-256 checksum manifests.
 * - Redacts password hashes and secret fields unless staging-authorized.
 * - Tests full restoration strictly inside an isolated staging/MemoryServer DB (NEVER production).
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const localCachedBinary = path.join(__dirname, '..', 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

const BACKUP_ROOT = path.join(__dirname, '..', 'data', 'backups');

function sha256Str(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

async function createAuthorizedBackup(sourceUri, options = {}) {
  const backupDir = options.backupDir || BACKUP_ROOT;
  fs.mkdirSync(backupDir, { recursive: true });

  const conn = await mongoose.createConnection(sourceUri, { serverSelectionTimeoutMS: 5000 }).asPromise();
  try {
    const db = conn.db;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const collectionsToExport = ['issues', 'users', 'systemsettings', 'auditlogs', 'shadowpredictionlogs'];
    const snapshot = {};
    const counts = {};

    for (const colName of collectionsToExport) {
      const exists = await db.listCollections({ name: colName }).hasNext();
      if (!exists) {
        snapshot[colName] = [];
        counts[colName] = 0;
        continue;
      }
      let docs = await db.collection(colName).find({}).toArray();
      if (colName === 'users') {
        docs = docs.map(({ password, resetPasswordToken, resetPasswordExpires, ...safe }) => ({
          ...safe,
          passwordRedacted: true
        }));
      }
      snapshot[colName] = docs;
      counts[colName] = docs.length;
    }

    const payloadJson = JSON.stringify(snapshot, null, 2);
    const payloadHash = sha256Str(payloadJson);
    const dataFile = path.join(backupDir, `civicconnect-backup-${timestamp}.json`);
    const manifestFile = path.join(backupDir, `civicconnect-backup-${timestamp}.manifest.json`);

    fs.writeFileSync(dataFile, payloadJson, 'utf8');
    const manifest = {
      backupId: `bk-${timestamp}`,
      createdAt: new Date().toISOString(),
      sourceRedacted: sourceUri.includes('127.0.0.1') ? 'LOCAL_SOURCE' : 'EXTERNAL_SOURCE',
      collections: counts,
      totalDocuments: Object.values(counts).reduce((a, b) => a + b, 0),
      dataFileName: path.basename(dataFile),
      sha256: payloadHash,
      retentionDaysRecommended: 30,
      credentialsRedacted: true
    };
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), 'utf8');
    return { dataFile, manifestFile, manifest };
  } finally {
    await conn.close();
  }
}

async function verifyRestoreIntoIsolatedStaging(dataFile, manifestFile) {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const rawPayload = fs.readFileSync(dataFile, 'utf8');
  const actualSha = sha256Str(rawPayload);
  if (actualSha !== manifest.sha256) {
    throw new Error(`Backup checksum verification failed: expected ${manifest.sha256}, got ${actualSha}`);
  }

  const snapshot = JSON.parse(rawPayload);
  const stagingServer = await MongoMemoryServer.create({ instance: { dbName: 'civicconnect_staging_restore' } });
  const conn = await mongoose.createConnection(stagingServer.getUri()).asPromise();

  try {
    const db = conn.db;
    const restoredCounts = {};
    for (const [colName, docs] of Object.entries(snapshot)) {
      if (docs.length > 0) {
        await db.collection(colName).insertMany(docs);
      }
      restoredCounts[colName] = await db.collection(colName).countDocuments();
      if (restoredCounts[colName] !== manifest.collections[colName]) {
        throw new Error(`Restore count mismatch on ${colName}: expected ${manifest.collections[colName]}, got ${restoredCounts[colName]}`);
      }
    }
    return {
      verified: true,
      checksumMatched: true,
      stagingTarget: 'ISOLATED_MEMORY_STAGING_DB',
      restoredCounts,
      verifiedAt: new Date().toISOString()
    };
  } finally {
    await conn.close();
    await stagingServer.stop({ doCleanup: true });
  }
}

if (require.main === module) {
  const source = process.env.SOURCE_MONGO_URI || 'mongodb://127.0.0.1:27018/test';
  (async () => {
    const bk = await createAuthorizedBackup(source);
    const rv = await verifyRestoreIntoIsolatedStaging(bk.dataFile, bk.manifestFile);
    console.log('=== M12 BACKUP & STAGING RESTORE VERIFICATION ===');
    console.log(JSON.stringify({ manifest: bk.manifest, restoreVerification: rv }, null, 2));
  })().catch((err) => {
    console.error('Backup/Restore verification failed:', err.message);
    process.exit(1);
  });
}

module.exports = { createAuthorizedBackup, verifyRestoreIntoIsolatedStaging };
