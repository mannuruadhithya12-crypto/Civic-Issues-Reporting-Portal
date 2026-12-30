/**
 * server/scripts/runPilotAudit.js
 * M13.5 Read-Only Snapshot Script.
 * Connects read-only to the configured or local persistent database and writes
 * documentation/M13_Genuine_Field_Pilot/Evaluation_Evidence/M13_Pilot_Audit_Snapshot.json.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { auditLocalPilotDataset } = require('../services/pilotAuditService');

async function main() {
  const targetUri = process.env.PILOT_MONGO_URI || 'mongodb://127.0.0.1:27018/test';
  const outPath = path.resolve(
    __dirname, '..', '..', 'documentation', 'M13_Genuine_Field_Pilot', 'Evaluation_Evidence', 'M13_Pilot_Audit_Snapshot.json'
  );

  await mongoose.connect(targetUri, { serverSelectionTimeoutMS: 5000 });
  try {
    const audit = await auditLocalPilotDataset();
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(audit, null, 2), 'utf8');
    console.log('=== M13 READ-ONLY PILOT AUDIT SNAPSHOT ===');
    console.log(JSON.stringify({
      verifiedDistinctCount: audit.verifiedDistinctCount,
      pendingVerificationCount: audit.pendingVerificationCount,
      excludedCount: audit.excludedCount,
      milestoneTarget: audit.milestoneTarget,
      featureStatus: audit.featureAvailability.status,
      dqnTransitions: `${audit.interventionAndDqn.eligibleGenuineTransitions}/${audit.interventionAndDqn.requiredMinimumTransitions}`,
      snapshotPath: outPath
    }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('M13 Pilot Audit error:', err.message);
  process.exit(1);
});
