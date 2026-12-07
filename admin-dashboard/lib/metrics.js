'use strict';
/**
 * Pure metric calculations for the Cal2Save admin dashboard.
 *
 * Input: array of "user records" already minimized by the loader:
 *   { pid, email, createdAt, lastLoginAt, plan, profile: {ageRange, region, occupation, consentInsights} | null,
 *     transactions: [{ amountAgorot, type, category, date: 'YYYY-MM-DD', source }] }
 *
 * Privacy rules enforced here (see claude-skills-staging/admin-dashboard/SKILL.md section 5):
 *  - No uid / name / phone ever reaches this module or its output (pid is a salted HMAC).
 *    Email is included in the per-user rows only (owner's decision, 2026-11-30).
 *  - Per-user rows contain counts and category NAMES only, never amounts.
 *  - Any aggregate that includes money, and any segment breakdown,
 *    is shown only when it covers at least K users (k-anonymity). Otherwise `null`.
 *
 * Money is handled in integer agorot to avoid float drift (financial-calculations skill).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function toDay(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value.toDate === 'function') return value.toDate().toISOString().slice(0, 10);
  return null;
}

function dayDiff(fromDay, toDayStr) {
  return Math.floor((Date.parse(toDayStr) - Date.parse(fromDay)) / DAY_MS);
}

function addDays(day, n) {
  return new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
}

function mean(nums) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Top N category names for one user, by number of expense transactions. Names only. */
function topCategoriesForUser(transactions, n = 3) {
  const counts = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense' || !t.category) continue;
    counts.set(t.category, (counts.get(t.category) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'))
    .slice(0, n)
    .map(([name]) => name);
}

/**
 * Average monthly expense / income per active user, over the last 90 days.
 * "Active" = at least one transaction in the window. Returned in whole shekels, or null under K.
 */
function monthlyMoneyAverages(users, today, k) {
  const from = addDays(today, -90);
  const perUser = [];
  for (const u of users) {
    let exp = 0;
    let inc = 0;
    let any = false;
    for (const t of u.transactions) {
      if (!t.date || t.date <= from || t.date > today) continue;
      any = true;
      if (t.type === 'expense') exp += t.amountAgorot;
      else if (t.type === 'income') inc += t.amountAgorot;
    }
    if (any) perUser.push({ exp, inc });
  }
  if (perUser.length < k) return { usersInWindow: perUser.length, avgMonthlyExpense: null, avgMonthlyIncome: null, avgSavingsRatePct: null };
  const expMonthly = perUser.map((p) => p.exp / 3);
  const incMonthly = perUser.map((p) => p.inc / 3);
  const rates = perUser.filter((p) => p.inc > 0).map((p) => ((p.inc - p.exp) / p.inc) * 100);
  return {
    usersInWindow: perUser.length,
    avgMonthlyExpense: Math.round(mean(expMonthly) / 100),
    medianMonthlyExpense: Math.round(median(expMonthly) / 100),
    avgMonthlyIncome: Math.round(mean(incMonthly) / 100),
    avgSavingsRatePct: rates.length >= k ? round1(median(rates)) : null,
  };
}

/**
 * Share of total expense per category across all users. Every category is listed by name
 * (owner's decision, 2026-11-30): no k-anonymity merge here.
 */
function categoryBreakdown(users, today, days = 90) {
  const from = addDays(today, -days);
  let total = 0;
  const byCat = new Map(); // name -> { agorot, users:Set, count }
  const activeUsers = new Set();
  users.forEach((u, idx) => {
    for (const t of u.transactions) {
      if (t.type !== 'expense' || !t.category || !t.date || t.date <= from || t.date > today) continue;
      const c = byCat.get(t.category) || { agorot: 0, users: new Set(), count: 0 };
      c.agorot += t.amountAgorot;
      c.count += 1;
      c.users.add(idx);
      byCat.set(t.category, c);
      activeUsers.add(idx);
      total += t.amountAgorot;
    }
  });
  if (total === 0) return { rows: [] };
  return {
    rows: [...byCat.entries()]
      .sort((a, b) => b[1].agorot - a[1].agorot)
      .map(([name, c]) => ({
        name,
        sharePct: round1((c.agorot / total) * 100),
        usersPct: round1((c.users.size / activeUsers.size) * 100),
        txCount: c.count,
      })),
  };
}

/** Merchants behind the "אחר" category, across all users. Aggregate only, never per user. */
function otherMerchants(users, today, days = 90, limit = 30) {
  const from = addDays(today, -days);
  const byKey = new Map(); // normalized name -> { name, count, users:Set }
  let total = 0;
  let unnamed = 0;
  users.forEach((u, idx) => {
    for (const t of u.transactions) {
      if (t.type !== 'expense' || t.category !== 'אחר' || !t.date || t.date <= from || t.date > today) continue;
      total += 1;
      const name = String(t.merchant || '').trim().replace(/\s+/g, ' ');
      if (!name) { unnamed += 1; continue; }
      const key = name.toLowerCase();
      const m = byKey.get(key) || { name, count: 0, users: new Set() };
      m.count += 1;
      m.users.add(idx);
      byKey.set(key, m);
    }
  });
  const rows = [...byKey.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'he'))
    .slice(0, limit)
    .map((m) => ({ name: m.name, txCount: m.count, sharePct: round1((m.count / total) * 100), users: m.users.size }));
  return { total, unnamed, distinct: byKey.size, rows };
}

function countBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const key = keyFn(it);
    m.set(key, (m.get(key) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ key, count }));
}

/** Segment averages from customerProfile, only for users who gave consentInsights, only groups >= K. */
function segments(users, today, k, field) {
  const groups = new Map();
  for (const u of users) {
    if (!u.profile || u.profile.consentInsights !== true) continue;
    const key = u.profile[field];
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(u);
  }
  const rows = [];
  let hiddenGroups = 0;
  for (const [key, members] of groups) {
    if (members.length < k) { hiddenGroups += 1; continue; }
    const money = monthlyMoneyAverages(members, today, k);
    rows.push({
      key,
      users: members.length,
      avgTxPerUser: round1(mean(members.map((m) => m.transactions.length))),
      avgMonthlyExpense: money.avgMonthlyExpense,
    });
  }
  rows.sort((a, b) => b.users - a.users);
  return { rows, hiddenGroups };
}

function computeDashboard(users, { today = new Date().toISOString().slice(0, 10), k = 20 } = {}) {
  const loginDays = users.map((u) => toDay(u.lastLoginAt));
  const active = (d) => loginDays.filter((ld) => ld && dayDiff(ld, today) < d).length;
  const txCounts = users.map((u) => u.transactions.length);
  const from30 = addDays(today, -30);

  // Signups per week, last 12 weeks (oldest first)
  const signupsByWeek = [];
  for (let w = 11; w >= 0; w--) {
    const end = addDays(today, -7 * w);
    const start = addDays(end, -7);
    signupsByWeek.push({
      weekStart: addDays(start, 1),
      count: users.filter((u) => { const d = toDay(u.createdAt); return d && d > start && d <= end; }).length,
    });
  }

  const loginBuckets = [
    { key: 'היום', max: 1 }, { key: '2–7 ימים', max: 7 }, { key: '8–30 ימים', max: 30 },
    { key: '31–90 ימים', max: 90 }, { key: 'מעל 90 ימים', max: Infinity },
  ];
  const loginRecency = loginBuckets.map((b) => ({ key: b.key, count: 0 }));
  let neverLogged = 0;
  for (const ld of loginDays) {
    if (!ld) { neverLogged += 1; continue; }
    const diff = dayDiff(ld, today);
    const idx = loginBuckets.findIndex((b) => diff < b.max);
    loginRecency[idx].count += 1;
  }
  if (neverLogged) loginRecency.push({ key: 'לא ידוע', count: neverLogged });

  const allTx = users.flatMap((u) => u.transactions);

  const userRows = users
    .map((u) => ({
      pid: u.pid,
      email: u.email || null,
      plan: u.plan || 'free',
      createdAt: toDay(u.createdAt),
      lastLoginAt: toDay(u.lastLoginAt),
      daysSinceLogin: toDay(u.lastLoginAt) ? dayDiff(toDay(u.lastLoginAt), today) : null,
      txTotal: u.transactions.length,
      tx30d: u.transactions.filter((t) => t.date && t.date > from30 && t.date <= today).length,
      topCategories: topCategoriesForUser(u.transactions),
    }))
    .sort((a, b) => (a.daysSinceLogin ?? 1e9) - (b.daysSinceLogin ?? 1e9));

  return {
    generatedFor: today,
    k,
    overview: {
      totalUsers: users.length,
      active1d: active(1),
      active7d: active(7),
      active30d: active(30),
      newUsers30d: users.filter((u) => { const d = toDay(u.createdAt); return d && d > from30; }).length,
      totalTransactions: allTx.length,
      tx30d: allTx.filter((t) => t.date && t.date > from30 && t.date <= today).length,
      avgTxPerUser: round1(mean(txCounts)),
      medianTxPerUser: median(txCounts),
      usersWithoutTx: txCounts.filter((c) => c === 0).length,
      consentInsightsUsers: users.filter((u) => u.profile && u.profile.consentInsights === true).length,
    },
    money: monthlyMoneyAverages(users, today, k),
    signupsByWeek,
    loginRecency,
    categories: categoryBreakdown(users, today),
    otherMerchants: otherMerchants(users, today),
    sources: countBy(allTx, (t) => t.source || 'manual'),
    plans: countBy(users, (u) => u.plan || 'free'),
    segments: {
      ageRange: segments(users, today, k, 'ageRange'),
      region: segments(users, today, k, 'region'),
      occupation: segments(users, today, k, 'occupation'),
    },
    users: userRows,
  };
}

module.exports = { computeDashboard, topCategoriesForUser, monthlyMoneyAverages, categoryBreakdown, segments, toDay };
