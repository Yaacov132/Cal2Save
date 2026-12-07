'use strict';
/**
 * Cloud Function entry point for the hosted dashboard (codebase "admin", separate from the app).
 * Runs as a service account that can only READ Firestore and Auth.
 */
const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const nodemailer = require('nodemailer');
const { sendWeeklyReport } = require('./lib/weeklyReport');
const admin = require('firebase-admin');
const { createHandler } = require('./lib/hostedApi');
const { loadUsers } = require('./lib/firestoreSource');

const salt = crypto.randomBytes(32).toString('hex');

function app() {
  return admin.apps[0] || admin.initializeApp();
}

const handler = createHandler({
  verifyIdToken: (t) => admin.auth(app()).verifyIdToken(t, true),
  // Sign-in allowlist: the owner plus ADMIN_EMAILS (comma separated). The weekly report still goes to ADMIN_EMAIL only.
  adminEmail: () => [process.env.ADMIN_EMAIL, process.env.ADMIN_EMAILS].filter(Boolean).join(','),
  k: Math.max(2, Number(process.env.K_ANONYMITY || 3)),
  usdIls: Number(process.env.USD_ILS) || 3.7,
  loadData: async () => ({ users: await loadUsers({ salt }), aiAvailable: true }),
});

// The weekly report needs the Secret Manager API and the ADMIN_SMTP_PASSWORD secret.
// It is only defined when ENABLE_WEEKLY_REPORT=1 (in .env), so the dashboard can deploy without it.
if (process.env.ENABLE_WEEKLY_REPORT === '1') {
const smtpPassword = defineSecret('ADMIN_SMTP_PASSWORD');

// Sunday 08:00 Israel time. Gmail app password of the owner's own account; sends to that account only.
exports.adminWeeklyReport = onSchedule({
  schedule: '0 8 * * 0',
  timeZone: 'Asia/Jerusalem',
  region: 'europe-west1',
  serviceAccount: 'admin-dashboard-readonly@cal2save.iam.gserviceaccount.com',
  secrets: [smtpPassword],
  maxInstances: 1,
  memory: '512MiB',
  timeoutSeconds: 120,
  retryCount: 0,
}, async () => {
  app();
  await sendWeeklyReport({
    adminEmail: process.env.ADMIN_EMAIL,
    password: smtpPassword.value(),
    loadUsers: () => loadUsers({ salt }),
    createTransport: nodemailer.createTransport,
    k: Math.max(2, Number(process.env.K_ANONYMITY || 3)),
    usdIls: Number(process.env.USD_ILS) || 3.7,
  });
  console.log('weekly report sent');
});
}

exports.adminApi = onRequest({
  region: 'europe-west1',
  serviceAccount: 'admin-dashboard-readonly@cal2save.iam.gserviceaccount.com',
  maxInstances: 1,
  memory: '512MiB',
  timeoutSeconds: 120,
  invoker: 'public', // required for the Hosting rewrite; access is enforced in the handler
}, handler);
