'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDashboard, retention, funnel, churn, subscriptions, alerts, parseFilters } = require('../lib/insights');
const { toCsv, cell } = require('../lib/exportCsv');

const TODAY = '2026-11-30';
const user = (extra = {}) => ({ pid: 'p', email: 'a@example.com', createdAt: '2026-08-01', lastLoginAt: TODAY, plan: 'free', profile: null, transactions: [], ...extra });
const tx = (date) => ({ amountAgorot: 1000, type: 'expense', category: 'סופר', date, source: 'manual' });

test('retention counts only users old enough, using login or transaction activity', () => {
  const r = retention([
    user({ lastLoginAt: '2026-08-02' }),
    user({ lastLoginAt: '2026-08-02', transactions: [tx('2026-09-05')] }),
    user({ createdAt: '2026-11-28' }),
  ], TODAY);
  assert.equal(r[0].month, '2026-11');
  assert.equal(r[0].d7, null);
  assert.equal(r[1].d7, 50);
  assert.equal(r[1].d30, 50);
  assert.equal(r[1].d90, 0);
});

test('funnel and churn', () => {
  const users = [
    user({ onboarded: true, transactions: [tx(TODAY)], features: { goals: true } }),
    user({ lastLoginAt: '2026-11-16' }),
    user({ lastLoginAt: '2026-11-17' }),
  ];
  assert.deepEqual(funnel(users).map((f) => f.count), [3, 1, 1, 1]);
  assert.equal(churn(users, TODAY).atRisk, 1);
});

test('subscriptions: MRR and trial conversion from known values', () => {
  const sub = (status, amountAgorot, extra = {}) => ({ status, amountAgorot, autoRenew: true, periodEnd: '2026-12-10', trialEndsAt: '2026-10-01', ...extra });
  const s = subscriptions([
    user({ paid: true, subscription: sub('active', 1990) }),
    user({ paid: true, subscription: sub('active', 1990) }),
    user({ subscription: sub('expired', 0) }),
    user({ subscription: sub('trial', 0, { trialEndsAt: '2026-12-20' }) }),
  ], TODAY);
  assert.equal(s.mrrIls, 39.8);
  assert.equal(s.trialsFinished, 3);
  assert.equal(s.conversionPct, 66.7);
});

test('alerts flag a signup drop only when there is a baseline', () => {
  const old = Array.from({ length: 20 }, () => user({ createdAt: '2026-11-10' }));
  assert.ok(alerts(old, TODAY).some((a) => a.text.includes('ירידה בהרשמות')));
  assert.deepEqual(alerts([user({ createdAt: '2026-11-10' })], TODAY), []);
});

test('profile filter hides the user table and suppresses small groups', () => {
  const p = (region, consentInsights = true) => ({ region, ageRange: null, occupation: null, consentInsights });
  const users = [user({ profile: p('מרכז') }), user({ profile: p('מרכז') }), user({ profile: p('מרכז') }), user({ profile: p('צפון') }), user({ profile: p('מרכז', false) })];
  const big = buildDashboard(users, { today: TODAY, k: 3, filters: { region: 'מרכז' } });
  assert.equal(big.overview.totalUsers, 3);
  assert.deepEqual(big.users, []);
  const small = buildDashboard(users, { today: TODAY, k: 3, filters: { region: 'צפון' } });
  assert.equal(small.suppressed, true);
  assert.equal(small.overview.totalUsers, 0);
});

test('date and plan filters; malformed dates ignored', () => {
  const users = [user({ plan: 'active' }), user({ createdAt: '2026-11-01' })];
  assert.equal(buildDashboard(users, { today: TODAY, filters: { from: '2026-10-01' } }).overview.totalUsers, 1);
  assert.equal(buildDashboard(users, { today: TODAY, filters: { plan: 'active' } }).overview.totalUsers, 1);
  assert.deepEqual(parseFilters(new URLSearchParams('from=abc&plan=active')), { plan: 'active' });
});

test('CSV has no emails and neutralises formulas', () => {
  const users = [1, 2, 3].map(() => user({ transactions: [{ ...tx(TODAY), category: '=HYPERLINK("x")' }] }));
  const csv = toCsv(buildDashboard(users, { today: TODAY, k: 3 }));
  assert.equal(csv.includes('@example.com'), false);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.equal(cell('=1+1'), "'=1+1");
});

test('merchant list is absent under a profile filter and from the CSV', () => {
  const users = [1, 2, 3].map(() => user({ profile: { region: 'מרכז', consentInsights: true }, transactions: [{ ...tx(TODAY), category: 'אחר', merchant: 'SECRETSHOP' }] }));
  assert.equal(buildDashboard(users, { today: TODAY, filters: { region: 'מרכז' } }).otherMerchants, null);
  assert.equal(toCsv(buildDashboard(users, { today: TODAY })).includes('SECRETSHOP'), false);
});
