'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeDashboard, topCategoriesForUser, categoryBreakdown, monthlyMoneyAverages } = require('../lib/metrics');
const { minimalTx } = require('../lib/firestoreSource');

const TODAY = '2026-11-30';
const tx = (cat, shekels, date, type = 'expense', source = 'manual') => ({ amountAgorot: Math.round(shekels * 100), type, category: cat, date, source });
const user = (pid, txs, extra = {}) => ({ pid, createdAt: '2026-10-01', lastLoginAt: '2026-11-29T10:00:00Z', plan: 'free', profile: null, transactions: txs, ...extra });

test('top categories per user are names only, ordered by count', () => {
  const r = topCategoriesForUser([tx('סופר', 10, TODAY), tx('סופר', 10, TODAY), tx('דלק', 500, TODAY), tx('משכורת', 9000, TODAY, 'income')]);
  assert.deepEqual(r, ['סופר', 'דלק']);
});

test('monthly averages: known synthetic values', () => {
  // 3 users, each 900 expense and 3000 income within 90 days -> 300/month expense, 1000/month income
  const users = [1, 2, 3].map((i) => user('u' + i, [tx('סופר', 900, '2026-11-01'), tx('משכורת', 3000, '2026-11-02', 'income')]));
  const m = monthlyMoneyAverages(users, TODAY, 3);
  assert.equal(m.avgMonthlyExpense, 300);
  assert.equal(m.avgMonthlyIncome, 1000);
  assert.equal(m.avgSavingsRatePct, 70);
});

test('k-anonymity: money hidden below k', () => {
  const users = [user('a', [tx('סופר', 100, '2026-11-01')])];
  const m = monthlyMoneyAverages(users, TODAY, 2);
  assert.equal(m.avgMonthlyExpense, null);
});

test('every category is listed by name, even with a single user', () => {
  const users = [
    user('a', [tx('סופר', 100, '2026-11-01'), tx('נדיר', 50, '2026-11-01'), tx('אחר', 50, '2026-11-01')]),
    user('b', [tx('סופר', 200, '2026-11-01')]),
  ];
  const c = categoryBreakdown(users, TODAY);
  assert.deepEqual(c.rows.map((r) => [r.name, r.sharePct, r.usersPct]), [['סופר', 75, 100], ['נדיר', 12.5, 50], ['אחר', 12.5, 50]]);
});

test('segments use only consenting users and hide small groups', () => {
  const p = (age, consent) => ({ ageRange: age, region: null, occupation: null, consentInsights: consent });
  const users = [
    user('a', [], { profile: p('25-34', true) }), user('b', [], { profile: p('25-34', true) }),
    user('c', [], { profile: p('25-34', false) }), user('d', [], { profile: p('55+', true) }),
  ];
  const d = computeDashboard(users, { today: TODAY, k: 2 });
  assert.deepEqual(d.segments.ageRange.rows.map((r) => [r.key, r.users]), [['25-34', 2]]);
  assert.equal(d.segments.ageRange.hiddenGroups, 1);
});

test('output never contains identifying or per-user money fields', () => {
  const users = [1, 2, 3].map((i) => user('p' + i, [tx('סופר', 123.45, '2026-11-20')]));
  const d = computeDashboard(users, { today: TODAY, k: 2 });
  const keys = new Set(d.users.flatMap((u) => Object.keys(u)));
  for (const forbidden of ['uid', 'name', 'displayName', 'phone', 'amount', 'amountAgorot', 'merchant', 'note', 'transactions']) {
    assert.equal(keys.has(forbidden), false, forbidden);
  }
  assert.equal(JSON.stringify(d).includes('12345'), false);
});

test('loader minimizes raw transactions (drops merchant, note, card fields)', () => {
  const m = minimalTx({ id: 'x', amount: -42.5, type: 'expense', category: 'סופר', date: '2026-11-01T08:00', merchant: 'שופרסל', note: 'secret', cardLast4: '1234', source: 'android' });
  assert.deepEqual(m, { amountAgorot: 4250, type: 'expense', category: 'סופר', date: '2026-11-01', source: 'android' });
});

test('email appears in per-user rows only, not in aggregates', () => {
  const users = [1, 2].map((i) => user('p' + i, [], { email: `p${i}@example.com` }));
  const { users: rows, ...aggregates } = computeDashboard(users, { today: TODAY, k: 2 });
  assert.deepEqual(rows.map((r) => r.email).sort(), ['p1@example.com', 'p2@example.com']);
  assert.equal(JSON.stringify(aggregates).includes('@example.com'), false);
});

test('activity counts by last login', () => {
  const users = [user('a', [], { lastLoginAt: '2026-11-30' }), user('b', [], { lastLoginAt: '2026-11-20' }), user('c', [], { lastLoginAt: null })];
  const d = computeDashboard(users, { today: TODAY, k: 2 });
  assert.equal(d.overview.active1d, 1);
  assert.equal(d.overview.active7d, 1);
  assert.equal(d.overview.active30d, 2);
});

test('merchants inside "אחר" are aggregated, and merchant is kept only there', () => {
  const raw = (merchant, category = 'אחר') => minimalTx({ amount: 10, type: 'expense', category, date: '2026-11-01', merchant });
  assert.equal('merchant' in raw('שופרסל', 'סופר'), false);
  const users = [user('a', [raw('Kiosk  X'), raw(''), raw('שופרסל', 'סופר')]), user('b', [raw('kiosk x')])];
  const d = computeDashboard(users, { today: TODAY, k: 3 });
  assert.deepEqual(d.otherMerchants, { total: 3, unnamed: 1, distinct: 1, rows: [{ name: 'Kiosk X', txCount: 2, sharePct: 66.7, users: 2 }] });
  assert.equal(JSON.stringify(d.users).toLowerCase().includes('kiosk'), false);
});
