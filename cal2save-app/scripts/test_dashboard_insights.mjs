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

test('at most 10 insights, each with a question for the advisor and a basis', () => {
  const data = [];
  for (let i = 0; i < 14; i++) data.push(tx('2026-12-05', 10 + i, `m${i}`), tx('2026-12-05', 10 + i, `m${i}`));
  const out = buildDashboardInsights(data, [], NOW);
  assert.equal(out.length, 10);
  assert.ok(out.every((i) => i.question && i.basis && i.source === 'rule'));
});

const find = (list, prefix) => list.find((i) => i.id.startsWith(prefix));
const lastMonthBase = [tx('2026-11-01', 100, 'a'), tx('2026-11-02', 100, 'b'), tx('2026-11-03', 100, 'c')];

test('category that jumped compared with the same days last month', () => {
  const out = buildDashboardInsights([...lastMonthBase, tx('2026-12-04', 600, 'd')], [], NOW);
  assert.match(find(out, 'category-up').text, /סופר.*₪600.*₪300/);
  // later days of last month are not part of the comparison; a small rise is not reported
  const small = buildDashboardInsights([...lastMonthBase, tx('2026-11-25', 900, 'z'), tx('2026-12-04', 350, 'd')], [], NOW);
  assert.ok(!find(small, 'category-up'));
});

test('spending less than the same days last month is praised', () => {
  const out = buildDashboardInsights([...lastMonthBase, tx('2026-12-04', 120, 'd')], [], NOW);
  assert.equal(find(out, 'spent-less').tone, 'positive');
  assert.match(find(out, 'spent-less').text, /₪180/);
  // not enough history to compare
  assert.ok(!find(buildDashboardInsights([tx('2026-11-01', 900, 'a'), tx('2026-12-04', 10, 'd')], [], NOW), 'spent-less'));
});

test('most visited merchant needs 3 visits', () => {
  const two = [tx('2026-12-01', 20, 'קפה'), tx('2026-12-02', 20, 'קפה')];
  assert.ok(!find(buildDashboardInsights(two, [], NOW), 'frequent'));
  const out = buildDashboardInsights([...two, tx('2026-12-03', 25, 'קפה')], [], NOW);
  assert.match(find(out, 'frequent').text, /קפה.*3.*₪65/);
});

test('daily amount left inside the budgets', () => {
  const out = buildDashboardInsights([tx('2026-12-02', 340, 'a')], [{ category: 'סופר', limit: 1000 }], NOW);
  assert.match(find(out, 'daily').text, /₪30 /); // 660 over 22 days (10..31)
  assert.ok(!find(buildDashboardInsights([], [{ category: 'סופר', limit: 1000 }], NOW), 'daily'));
});

test('fixed charges are summed with their yearly cost', () => {
  const fixed = { isFixed: true };
  const out = buildDashboardInsights([tx('2026-12-01', 50, 'a', fixed), tx('2026-12-02', 150, 'b', fixed)], [], NOW);
  assert.match(find(out, 'fixed').text, /₪200/);
  assert.match(find(out, 'fixed').basis, /₪2,400/);
});

test('small purchases that add up', () => {
  const data = Array.from({ length: 8 }, (_, i) => tx(`2026-12-0${i + 1}`, 15, `m${i}`));
  assert.match(find(buildDashboardInsights(data, [], NOW), 'small').text, /8.*₪120/);
  assert.ok(!find(buildDashboardInsights(data.slice(1), [], NOW), 'small'));
});

test('one purchase that dominates the variable spending', () => {
  const data = Array.from({ length: 4 }, (_, i) => tx(`2026-12-0${i + 1}`, 50, `m${i}`));
  assert.ok(!find(buildDashboardInsights(data, [], NOW), 'biggest'));
  const out = buildDashboardInsights([...data, tx('2026-12-05', 800, 'איקאה')], [], NOW);
  assert.match(find(out, 'biggest').text, /איקאה.*₪800/);
});

test('most expensive weekday needs two weeks and enough purchases', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const data = Array.from({ length: 10 }, (_, i) => tx(`2026-12-${String(i + 6).padStart(2, '0')}`, 50, `m${i}`));
  data.push(tx('2026-12-17', 600, 'x')); // Thursday
  assert.match(find(buildDashboardInsights(data, [], now), 'weekday').text, /חמישי/);
  assert.ok(!find(buildDashboardInsights(data.slice(5), [], now), 'weekday'));
});
