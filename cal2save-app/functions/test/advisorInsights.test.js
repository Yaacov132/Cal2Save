'use strict';
// Run: cd functions && node --test test/advisorInsights.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { findRecurring, findDuplicates, forecastMonth } = require('../advisorInsights');
const { buildWealthSection, memorySection } = require('../advisorContext');
const { extractAction, visibleText } = require('../advisorActions');

const row = (day, amount, merchant, extra = {}) => ({ day, amount, merchant, type: 'expense', isFixed: false, ...extra });
const NOW = new Date('2026-12-10T10:00:00Z');

test('recurring: same merchant in 2+ months with a similar amount; reports a price rise', () => {
  const out = findRecurring([
    row('2026-10-02', 29, 'מוביטי'), row('2026-11-02', 29, 'מוביטי'), row('2026-12-02', 35, 'מוביטי'),
    row('2026-11-05', 300, 'שופרסל'), row('2026-11-12', 80, 'שופרסל'), row('2026-12-03', 512, 'שופרסל'),
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { merchant: 'מוביטי', amount: 35, previous: 29, months: 3 });
});

test('duplicates: same day, merchant and amount twice', () => {
  const out = findDuplicates([row('2026-12-06', 226.8, 'כוורת'), row('2026-12-06', 226.8, 'כוורת'), row('2026-12-07', 31, 'כוורת')]);
  assert.deepEqual(out, [{ day: '2026-12-06', merchant: 'כוורת', amount: 226.8, count: 2 }]);
});

test('forecast: variable spend is extrapolated, fixed and expected fixed are not', () => {
  const f = forecastMonth([
    row('2026-12-01', 1000, 'שכירות', { isFixed: true }),
    row('2026-12-05', 500, 'סופר'),
    row('2026-11-20', 200, 'ביטוח', { isFixed: true }),
    row('2026-11-01', 1000, 'שכירות', { isFixed: true }),
    row('2026-12-01', 9000, 'עבודה', { type: 'income' }),
  ], NOW);
  // variable 500 over 10 of 31 days = 1550; fixed paid 1000; expected 200
  assert.deepEqual(f, { expenses: 2750, income: 9000, net: 6250, expectedFixed: 200 });
});

test('forecast: none in the first 3 days of a month', () => {
  assert.equal(forecastMonth([row('2026-12-01', 5, 'x')], new Date('2026-12-02T10:00:00Z')), null);
});

test('wealth section lists loan and holdings; demo loan is ignored', () => {
  const out = buildWealthSection(
    { loanTitle: 'משכנתא', totalRemainingBalance: 1000000, monthlyPayment: 5000, yearsLeft: 20, weightedInterestRate: '4.3%' },
    { positions: [{ ticker: 'AAPL', shares: 2, currentPrice: 200, currency: 'USD' }] },
  );
  assert.match(out, /1,000,000/);
  assert.match(out, /AAPL/);
  assert.equal(buildWealthSection({ isDemo: true, totalRemainingBalance: 5 }, null), '');
});

test('memory: capped, one line each, digits masked', () => {
  const out = memorySection(['חוסך לחתונה', 'חשבון 123456789\n## x', ...Array(20).fill('עוד')]);
  assert.ok(out.includes('חוסך לחתונה'));
  assert.ok(!out.includes('123456789'));
  assert.equal(out.split('\n').filter((l) => l.startsWith('- ')).length, 10);
  assert.equal(memorySection('not a list'), '');
});

test('action: valid proposal is parsed and removed from the reply', () => {
  const r = extractAction('הצעה.\n[[ACTION]]{"type":"set_budget","category":"מסעדות ובילויים","limit":1500}');
  assert.equal(r.reply, 'הצעה.');
  assert.deepEqual(r.action, { type: 'set_budget', category: 'מסעדות ובילויים', limit: 1500 });
});

test('action: unknown type or bad amount is dropped', () => {
  assert.equal(extractAction('a [[ACTION]]{"type":"delete_all"}').action, null);
  assert.equal(extractAction('a [[ACTION]]{"type":"add_goal","title":"x","target":-5}').action, null);
  assert.equal(extractAction('a [[ACTION]]not json').reply, 'a');
});

test('streaming never shows the action marker, even half of it', () => {
  assert.equal(visibleText('שלום [[ACT'), 'שלום ');
  assert.equal(visibleText('שלום ['), 'שלום ');
  assert.equal(visibleText('שלום [[ACTION]]{"type"'), 'שלום ');
});
