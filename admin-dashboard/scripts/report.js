'use strict';
/** Writes an aggregate report to .local/reports/. Nothing is sent anywhere. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildDashboard } = require('../lib/insights');
const { toCsv } = require('../lib/exportCsv');

async function main() {
  const live = (process.env.DATA_SOURCE || '').toLowerCase() === 'firestore';
  const users = live
    ? await require('../lib/firestoreSource').loadUsers({ salt: crypto.randomBytes(16).toString('hex') })
    : require('../lib/demoSource').loadDemoUsers();
  const data = buildDashboard(users, { k: Math.max(2, Number(process.env.K_ANONYMITY || 3)), aiAvailable: true, usdIls: Number(process.env.USD_ILS) || 3.7 });
  const dir = path.join(__dirname, '..', '.local', 'reports');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `report-${data.generatedFor}${live ? '' : '-demo'}.csv`);
  fs.writeFileSync(file, toCsv(data));
  console.log('Report written to', file);
}

main().catch((e) => { console.error('Report failed:', e.code || '', e.message); process.exit(1); });
