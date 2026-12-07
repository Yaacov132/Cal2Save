'use strict';
/**
 * Product / business insights and filtering on top of metrics.js.
 * Money is in integer agorot. Data the app does not collect is reported in `unavailable`,
 * never estimated.
 */
const { computeDashboard, toDay } = require('./metrics');
const { aiSummary, userAi } = require('./aiUsage');

const DAY_MS = 86400000;
const diff = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / DAY_MS);
const addDays = (day, n) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const CHURN_DAYS = 14;

const FEATURES = [
  ['goals', 'יעדי חיסכון'], ['trips', 'נסיעות'], ['shifts', 'משמרות (עבודה שעתית)'], ['paymentCards', 'כרטיסי תשלום'],
  ['loans', 'משכנתא / הלוואות'], ['portfolio', 'שווי נקי / תיק'], ['wishlist', 'רשימת השהיה'], ['advisorLink', 'קישור ליועץ'],
];

const AI_MISSING = { area: 'שימוש ועלות AI', missing: 'רישום השימוש בפונקציות ה-AI לא זמין.' };

const UNAVAILABLE = [
  { area: 'סוג מכשיר (iPhone / Android / מחשב)', missing: 'האפליקציה לא שומרת פלטפורמה. צריך לשמור שדה כמו lastPlatform בכל כניסה ולעדכן את firestore.rules.' },
  { area: 'חלוקה לבסיסי / מתקדם', missing: 'כרגע קיימת תוכנית אחת בלבד (cal2save_monthly).' },
  { area: 'התראות על עומס שגיאות ועלות AI חריגה', missing: 'אין איסוף שגיאות ואין התראה על עלות AI.' },
];

/** Latest day (<= today) on which the user logged in or has a transaction. */
function lastActivity(u, today) {
  let last = toDay(u.lastLoginAt);
  if (last && last > today) last = today;
  for (const t of u.transactions) if (t.date && t.date <= today && (!last || t.date > last)) last = t.date;
  return last;
}

/** Per signup month: share of users still active at least N days after signing up. */
function retention(users, today, months = 6) {
  const cohorts = new Map();
  for (const u of users) {
    const created = toDay(u.createdAt);
    if (!created) continue;
    const key = created.slice(0, 7);
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key).push({ created, last: lastActivity(u, today) });
  }
  return [...cohorts.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, months).map(([month, list]) => {
    const row = { month, users: list.length };
    for (const n of [7, 30, 90]) {
      const eligible = list.filter((x) => diff(x.created, today) >= n + 7); // give a week to come back before judging
      row[`d${n}`] = pct(eligible.filter((x) => x.last && diff(x.created, x.last) >= n).length, eligible.length);
    }
    return row;
  });
}

/** Each step is counted independently, as a share of all registered users. */
function funnel(users) {
  const steps = [
    ['נרשמו', () => true],
    ['מילאו "נעים להכיר"', (u) => u.onboarded === true],
    ['הוסיפו תנועה ראשונה', (u) => u.transactions.length > 0],
    ['הגדירו יעד חיסכון', (u) => Boolean(u.features && u.features.goals)],
  ];
  return steps.map(([name, fn]) => {
    const count = users.filter(fn).length;
    return { name, count, pct: pct(count, users.length) };
  });
}

function churn(users, today) {
  const atRisk = users.filter((u) => { const d = toDay(u.lastLoginAt); return d && diff(d, today) >= CHURN_DAYS; }).length;
  return { days: CHURN_DAYS, atRisk, pct: pct(atRisk, users.length) };
}

function featureUsage(users) {
  return FEATURES.map(([key, name]) => {
    const count = users.filter((u) => u.features && u.features[key]).length;
    return { key, name, count, pct: pct(count, users.length) };
  }).sort((a, b) => b.count - a.count);
}

function subscriptions(users, today) {
  const subs = users.map((u) => u.subscription).filter(Boolean);
  const statusCounts = {};
  for (const s of subs) statusCounts[s.status || 'unknown'] = (statusCounts[s.status || 'unknown'] || 0) + 1;
  const paying = subs.filter((s) => s.status === 'active' && s.amountAgorot > 0 && (!s.periodEnd || s.periodEnd >= today));
  const finished = users.filter((u) => u.paid || (u.subscription && u.subscription.trialEndsAt && u.subscription.trialEndsAt < today));
  const converted = finished.filter((u) => u.paid).length;
  return {
    withRecord: subs.length,
    statusCounts,
    payingUsers: paying.length,
    mrrIls: paying.reduce((a, s) => a + s.amountAgorot, 0) / 100,
    trialsFinished: finished.length,
    converted,
    conversionPct: pct(converted, finished.length),
    autoRenewOff: paying.filter((s) => s.autoRenew === false).length,
  };
}

/** Last 7 days compared with the weekly average of the 4 weeks before. */
function alerts(users, today) {
  const inRange = (d, from, to) => Boolean(d) && d > from && d <= to;
  const week = addDays(today, -7);
  const base = addDays(today, -35);
  const checks = [
    ['הרשמות', users.map((u) => toDay(u.createdAt)), 3],
    ['תנועות', users.flatMap((u) => u.transactions.map((t) => t.date)), 10],
  ];
  const out = [];
  for (const [name, days, minBaseline] of checks) {
    const current = days.filter((d) => inRange(d, week, today)).length;
    const average = days.filter((d) => inRange(d, base, week)).length / 4;
    if (average < minBaseline) continue; // too little data to call anything unusual
    const baseline = Math.round(average * 10) / 10;
    if (current < average * 0.5) out.push({ level: 'warn', text: `ירידה ב${name}: ${current} ב-7 הימים האחרונים, לעומת ממוצע שבועי של ${baseline} לפני כן.` });
    else if (current > average * 3) out.push({ level: 'info', text: `קפיצה ב${name}: ${current} ב-7 הימים האחרונים, לעומת ממוצע שבועי של ${baseline} לפני כן.` });
  }
  const pastDue = users.filter((u) => u.subscription && u.subscription.status === 'past_due').length;
  if (pastDue) out.push({ level: 'warn', text: `${pastDue} מנויים עם חיוב שנכשל.` });
  const c = churn(users, today);
  if (users.length >= 5 && c.pct > 50) out.push({ level: 'warn', text: `${c.pct}% מהמשתמשים לא נכנסו ${c.days} ימים או יותר.` });
  return out;
}

const PROFILE_FILTERS = ['ageRange', 'region'];

function applyFilters(users, f) {
  return users.filter((u) => {
    const created = toDay(u.createdAt);
    if (f.from && (!created || created < f.from)) return false;
    if (f.to && (!created || created > f.to)) return false;
    if (f.plan && (u.plan || 'free') !== f.plan) return false;
    return PROFILE_FILTERS.every((key) => !f[key] || Boolean(u.profile && u.profile.consentInsights === true && u.profile[key] === f[key]));
  });
}

/** Keeps only well-formed filter values taken from a query string. */
function parseFilters(params) {
  const f = {};
  for (const key of ['from', 'to']) {
    const v = params.get(key);
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) f[key] = v;
  }
  for (const key of ['plan', ...PROFILE_FILTERS]) {
    const v = params.get(key);
    if (v) f[key] = v.slice(0, 60);
  }
  return f;
}

function filterOptions(users) {
  const uniq = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
  const consenting = users.filter((u) => u.profile && u.profile.consentInsights === true);
  return {
    plan: uniq(users.map((u) => u.plan || 'free')),
    ageRange: uniq(consenting.map((u) => u.profile.ageRange)),
    region: uniq(consenting.map((u) => u.profile.region)),
  };
}

/**
 * Filtering by a profile attribute never lists individual users (it would reveal each one's
 * age/region next to their email), and shows nothing at all for a group smaller than k.
 */
function buildDashboard(allUsers, { today = new Date().toISOString().slice(0, 10), k = 3, filters = {}, aiAvailable = false, usdIls } = {}) {
  const profileFiltered = PROFILE_FILTERS.some((key) => filters[key]);
  let users = applyFilters(allUsers, filters);
  const suppressed = profileFiltered && users.length < k;
  if (suppressed) users = [];
  const data = computeDashboard(users, { today, k });
  if (profileFiltered) {
    data.users = [];
    data.otherMerchants = null; // not broken down by age/region
  }
  if (aiAvailable) {
    const byPid = new Map(users.map((u) => [u.pid, userAi(u.ai || [])]));
    const rate = usdIls || 3.7;
    for (const row of data.users) {
      const a = byPid.get(row.pid);
      row.aiCalls = a.calls;
      row.aiCostIls = Math.round(a.costUsd * rate * 100) / 100;
    }
  }
  return Object.assign(data, {
    filters,
    filterOptions: filterOptions(allUsers),
    suppressed,
    usersHidden: profileFiltered,
    retention: retention(users, today),
    funnel: funnel(users),
    churn: churn(users, today),
    features: featureUsage(users),
    subscriptions: subscriptions(users, today),
    alerts: alerts(users, today),
    ai: aiSummary(users, { available: aiAvailable, usdIls }),
    unavailable: aiAvailable ? UNAVAILABLE : [AI_MISSING, ...UNAVAILABLE],
  });
}

module.exports = { buildDashboard, retention, funnel, churn, featureUsage, subscriptions, alerts, applyFilters, parseFilters, lastActivity };
