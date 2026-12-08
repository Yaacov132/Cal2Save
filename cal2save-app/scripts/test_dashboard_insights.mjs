// Run (from cal2save-app): node --test scripts/test_dashboard_insights.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardInsights } from '../src/lib/dashboardInsights.ts';

const NOW = new Date('2026-12-10T10:00:00Z');
const tx = (date, amount, merchant, extra = {}) => ({ date, amount, merchant, type: 'expense', category: 'סופר', ...extra });
const ids = (list) => list.map((i) => i.id.split(':')[0]);

test('new user with no data gets no insights', () => {
  assert.deepEqual(buildDashboardInsights([], [], NOW), []);
});

test('over budget and close to budget are flagged; comfortably inside is not', () => {
  const out = buildDashboardInsights(
    [tx('2026-12-02', 600, 'a', { category: 'מסעדות' }), tx('2026-12-03', 90, 'b'), tx('2026-12-04', 10, 'c', { category: 'דלק' })],
    [{ category: 'מסעדות', limit: 500 }, { category: 'סופר', limit: 100 }, { category: 'דלק', limit: 400 }],
    NOW
  );
  const budget = out.filter((i) => i.id.startsWith('budget'));
  assert.equal(budget.length, 2);
  assert.match(budget[0].text, /מסעדות.*₪100/);
  assert.match(budget[1].text, /90%/);
});

test('possible double charge: same day, merchant and amount', () => {
  const out = buildDashboardInsights([tx('2026-12-06', 226.8, 'כוורת'), tx('2026-12-06', 226.8, 'כוורת')], [], NOW);
  assert.ok(ids(out).includes('duplicate'));
  const single = buildDashboardInsights([tx('2026-12-06', 226.8, 'כוורת'), tx('2026-12-07', 226.8, 'כוורת')], [], NOW);
  assert.ok(!ids(single).includes('duplicate'));
});

test('a monthly charge that got more expensive', () => {
  const out = buildDashboardInsights([tx('2026-11-02', 29, 'מוביטי'), tx('2026-12-02', 35, 'מוביטי')], [], NOW);
  assert.match(out.find((i) => i.id.startsWith('price')).text, /מוביטי.*₪29.*₪35/);
});

test('forecast needs at least 4 days of the month', () => {
  const data = [tx('2026-12-01', 100, 'x')];
  assert.ok(ids(buildDashboardInsights(data, [], NOW)).includes('forecast'));
  assert.ok(!ids(buildDashboardInsights(data, [], new Date('2026-12-02T10:00:00Z'))).includes('forecast'));
});

test('at most 4 insights, each with a question for the advisor and a basis', () => {
  const data = [];
  for (let i = 0; i < 6; i++) data.push(tx('2026-12-05', 10 + i, `m${i}`), tx('2026-12-05', 10 + i, `m${i}`));
  const out = buildDashboardInsights(data, [], NOW);
  assert.equal(out.length, 4);
  assert.ok(out.every((i) => i.question && i.basis && i.source === 'rule'));
});
