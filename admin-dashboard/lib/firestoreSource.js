'use strict';
/**
 * Read-only loader from the live Firebase project via the Admin SDK.
 *
 * - Uses only get()/getAll()/listUsers(). No write call exists in this file.
 * - Credentials come from GOOGLE_APPLICATION_CREDENTIALS (a key file kept OUTSIDE the repo).
 *   Recommended: a dedicated service account with only roles/datastore.viewer and
 *   roles/firebaseauth.viewer, so it is technically unable to write.
 * - Each user is immediately reduced to the minimal record metrics.js needs.
 *   uid is replaced by a salted HMAC pseudonym; email is kept (owner's decision);
 *   name, phone, note, card fields are never copied out of the raw snapshot. Merchant is
 *   copied only for expenses in the "אחר" category (owner's decision, 2026-11-30).
 */
const crypto = require('crypto');
const { toDay } = require('./metrics');
const { loadAiUsage } = require('./aiUsage');

let app = null;

function init() {
  if (app) return app;
  // Lazy require so demo mode works without firebase-admin installed.
  const admin = require('firebase-admin');
  app = admin.apps[0] || admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || 'cal2save' });
  return app;
}

function pseudonym(uid, salt) {
  return crypto.createHmac('sha256', salt).update(uid).digest('hex').slice(0, 10);
}

function toAgorot(amount) {
  const n = Number(amount);
  return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : 0;
}

const hasItems = (v) => Array.isArray(v) && v.length > 0;

function minimalTx(t) {
  const out = {
    amountAgorot: toAgorot(t.amount),
    type: t.type === 'income' ? 'income' : 'expense',
    category: typeof t.category === 'string' ? t.category.slice(0, 60) : '',
    date: typeof t.date === 'string' ? t.date.slice(0, 10) : null,
    source: typeof t.source === 'string' ? t.source : 'manual',
  };
  // Merchant name is kept only for uncategorized spending, for the aggregate "inside אחר" list.
  if (out.category === 'אחר' && out.type === 'expense') out.merchant = typeof t.merchant === 'string' ? t.merchant.slice(0, 60) : '';
  return out;
}

async function listAuthUsers(auth) {
  const map = new Map();
  let pageToken;
  do {
    const res = await auth.listUsers(1000, pageToken);
    for (const u of res.users) map.set(u.uid, { lastSignInTime: u.metadata.lastSignInTime || null, email: u.email || null });
    pageToken = res.pageToken;
  } while (pageToken);
  return map;
}

async function loadUsers({ salt }) {
  const a = init();
  const admin = require('firebase-admin');
  const db = admin.firestore(a);

  const userSnap = await db.collection('users')
    .select('email', 'createdAt', 'lastLoginAt', 'subscriptionStatus', 'isAdvisor', 'advisorLink')
    .get();

  let authUsers = new Map();
  try { authUsers = await listAuthUsers(admin.auth(a)); } catch (e) {
    console.warn('[admin-dashboard] Auth listUsers unavailable, using Firestore users fields only:', e.code || e.message);
  }

  const uids = userSnap.docs.map((d) => d.id);
  const finRefs = uids.map((uid) => db.doc(`users/${uid}/data/finances`));
  const profRefs = uids.map((uid) => db.doc(`users/${uid}/data/customerProfile`));

  const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  const finances = [];
  for (const part of chunk(finRefs, 100)) finances.push(...(part.length ? await db.getAll(...part, { fieldMask: ['transactions', 'goals', 'trips', 'shifts', 'paymentCards'] }) : []));
  const profiles = [];
  for (const part of chunk(profRefs, 100)) profiles.push(...(part.length ? await db.getAll(...part, { fieldMask: ['ageRange', 'region', 'occupation', 'consentInsights', 'completedAt'] }) : []));

  // Existence checks only: nothing but "has content" is kept from these documents.
  const extra = async (name, fieldMask) => {
    const out = [];
    for (const part of chunk(uids.map((uid) => db.doc(`users/${uid}/data/${name}`)), 100)) out.push(...await db.getAll(...part, { fieldMask }));
    return out.map((s) => (s.exists ? s.data() : null));
  };
  const wishlists = await extra('wishlist', ['items']);
  const portfolios = await extra('portfolio', ['positions', 'snapshots', 'deposits']);
  const mortgages = await extra('mortgage', ['isDemo', 'loanTitle', 'tracks']);

  // cardToken and other payment fields are never selected.
  const subSnap = await db.collection('subscriptions').select('status', 'autoRenew', 'lastPaymentAmount', 'currentPeriodEnd', 'trialEndsAt').get();
  const subs = new Map(subSnap.docs.map((d) => [d.id, d.data()]));
  const orderSnap = await db.collection('subscription_orders').where('status', '==', 'completed').select('uid').get();
  const paid = new Set(orderSnap.docs.map((d) => d.get('uid')));

  const aiByUid = await loadAiUsage(db);

  // Counts only, so a missing or unmatched usage record can be diagnosed from the logs.
  const known = new Set(uids);
  let events = 0;
  let unmatched = 0;
  for (const [uid, list] of aiByUid) { events += list.length; if (!known.has(uid)) unmatched += list.length; }
  console.log('ai usage events (30d):', events, 'without a users document:', unmatched);

  return userSnap.docs.map((doc, i) => {
    const u = doc.data();
    const finData = finances[i] && finances[i].exists ? finances[i].data() : {};
    const fin = finData.transactions;
    const sub = subs.get(doc.id);
    const mortgage = mortgages[i];
    const prof = profiles[i] && profiles[i].exists ? profiles[i].data() : null;
    const authUser = authUsers.get(doc.id);
    const authLogin = authUser && authUser.lastSignInTime;
    const fsLogin = typeof u.lastLoginAt === 'string' ? u.lastLoginAt : null;
    const lastLoginAt = [authLogin ? new Date(authLogin).toISOString() : null, fsLogin].filter(Boolean).sort().pop() || null;
    return {
      pid: pseudonym(doc.id, salt),
      email: (authUser && authUser.email) || u.email || null,
      createdAt: u.createdAt || null,
      lastLoginAt,
      plan: u.isAdvisor ? 'advisor' : ((sub && sub.status) || u.subscriptionStatus || 'free'),
      onboarded: Boolean(prof && prof.completedAt),
      features: {
        goals: hasItems(finData.goals),
        trips: hasItems(finData.trips),
        shifts: hasItems(finData.shifts),
        paymentCards: hasItems(finData.paymentCards),
        wishlist: hasItems(wishlists[i] && wishlists[i].items),
        portfolio: Boolean(portfolios[i] && ['positions', 'snapshots', 'deposits'].some((f) => hasItems(portfolios[i][f]))),
        loans: Boolean(mortgage && mortgage.isDemo !== true && (mortgage.loanTitle || hasItems(mortgage.tracks))),
        advisorLink: Boolean(u.advisorLink && u.advisorLink.active !== false),
      },
      subscription: sub ? {
        status: sub.status || null,
        autoRenew: sub.autoRenew !== false,
        amountAgorot: toAgorot(sub.lastPaymentAmount),
        periodEnd: toDay(sub.currentPeriodEnd),
        trialEndsAt: toDay(sub.trialEndsAt),
      } : null,
      paid: paid.has(doc.id),
      ai: aiByUid.get(doc.id) || [],
      profile: prof ? {
        ageRange: prof.ageRange || null,
        region: prof.region || null,
        occupation: prof.occupation || null,
        consentInsights: prof.consentInsights === true,
      } : null,
      transactions: Array.isArray(fin) ? fin.map(minimalTx) : [],
    };
  });
}

module.exports = { loadUsers, pseudonym, minimalTx, init };
