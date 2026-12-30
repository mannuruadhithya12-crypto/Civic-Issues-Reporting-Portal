/**
 * Read-Only Migration Pre-Flight Audit & Safe Selective Export Utility (Phase F1)
 *
 * Inspects local collections, separates seeded demo issues/records from genuine operational records,
 * verifies schema indexes, and writes an authorized selective export bundle (without password hashes
 * unless INCLUDE_PASSWORDS=true, and without synthetic/seeded demo records).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

require('../models/Issue');
require('../models/User');
require('../models/PublicHistoricalIncident');
require('../models/InterventionOutcome');

const SOURCE_URI = process.env.SOURCE_MONGO_URI || 'mongodb://127.0.0.1:27018/test';

async function runAuditAndExport() {
  const backupDir = path.join(__dirname, '..', 'data', 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  await mongoose.connect(SOURCE_URI, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;

  const users = await db.collection('users').find({}).toArray();
  const issues = await db.collection('issues').find({}).toArray();
  const publicHist = await db.collection('publichistoricalincidents').find({}).toArray();
  const outcomes = await db.collection('interventionoutcomes').find({}).toArray();
  const settings = await db.collection('systemsettings').find({}).toArray();

  // Identify seeded demonstration admin creator so seeded issues are never promoted as genuine citizen complaints
  const seedAdmin = users.find((u) => u.email === 'admin@civic.gov');
  const seedEmails = new Set([
    'admin@civic.gov',
    'mannuruadhithya12@gmail.com',
    'ar1@gmail.com',
    'worker@civic.gov',
    'worker.anil@civic.gov',
    'worker.priya@civic.gov',
    'worker.suresh@civic.gov'
  ]);

  const genuineIssues = issues.filter((issue) => {
    if (issue.isDemo === true) return false;
    if (seedAdmin && String(issue.createdBy) === String(seedAdmin._id)) return false;
    return true;
  });

  const seededIssuesCount = issues.length - genuineIssues.length;
  const nonSeedUsers = users.filter((u) => !u.isDemo && !seedEmails.has(u.email));

  const issueIndexes = await db.collection('issues').indexes();
  const userIndexes = await db.collection('users').indexes();
  const histIndexes = await db.collection('publichistoricalincidents').indexes();

  const summary = {
    auditedAt: new Date().toISOString(),
    sourceType: SOURCE_URI.startsWith('mongodb://127.0.0.1') ? 'LOCAL_MEMORY_FALLBACK' : 'CONFIGURED_SOURCE',
    counts: {
      totalUsers: users.length,
      nonSeedRegisteredUsers: nonSeedUsers.length,
      seededBaselineUsers: users.length - nonSeedUsers.length,
      totalIssues: issues.length,
      genuineOperationalIssues: genuineIssues.length,
      seededDemoIssuesExcluded: seededIssuesCount,
      publicHistoricalIncidentsSeparate: publicHist.length,
      interventionOutcomes: outcomes.length,
      systemSettings: settings.length
    },
    indexesVerified: {
      issuesHas2dsphere: issueIndexes.some((idx) => idx.key?.coordinates === '2dsphere'),
      usersEmailUnique: userIndexes.some((idx) => idx.key?.email === 1 && idx.unique === true),
      historicalUniqueKey: histIndexes.some((idx) => idx.unique === true)
    }
  };

  const outFile = path.join(backupDir, `preflight-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  const payload = {
    summary,
    genuineOperationalIssues: genuineIssues,
    nonSeedUsersRedacted: nonSeedUsers.map(({ password, resetPasswordToken, ...safe }) => safe),
    systemSettings: settings
  };

  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2));
  console.log('=== CIVICCONNECT F1 MIGRATION PRE-FLIGHT AUDIT ===');
  console.log(JSON.stringify(summary, null, 2));
  console.log('Backup written safely (non-committed dir):', path.basename(outFile));

  await mongoose.disconnect();
}

runAuditAndExport()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration pre-flight error:', err.message);
    process.exit(1);
  });
