'use strict';
// Run: cd functions && node --test test/advisorTransactions.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTransactionsSection } = require('../advisorTransactions');
const { resolveAdvisorInstructions } = require('../advisorPrompt');

const NOW = new Date('2026-12-08T12:00:00Z');
const tx = (id, date, amount, extra = {}) => ({ id, date, amount, type: 'expense', category: 'סופר', merchant: 'שופרסל', ...extra });

test('lists transactions of the last 3 months only, newest first', () => {
  const out = buildTransactionsSection({ transactions: [
    tx('a', '2026-10-02', 11, { merchant: 'OCT-SHOP' }),
    tx('b', '2026-12-07', 31, { merchant: 'DEC-SHOP' }),
    tx('c', '2026-09-30', 99, { merchant: 'SEP-SHOP' }),
  ] }, NOW);
  assert.ok(out.indexOf('DEC-SHOP') < out.indexOf('OCT-SHOP'));
  assert.ok(!out.includes('SEP-SHOP'));
});

test('monthly totals are computed in code, per month', () => {
  const out = buildTransactionsSection({ transactions: [
    tx('a', '2026-11-01', 100.5), tx('b', '2026-11-02', 20),
    tx('c', '2026-11-10', 5000, { type: 'income', category: 'משכורת', merchant: 'עבודה' }),
  ] }, NOW);
  assert.match(out, /2026-11: הכנסות ₪5,000, הוצאות ₪120\.5/);
});

test('deleted transactions are not sent', () => {
  const out = buildTransactionsSection({ transactions: [tx('gone', '2026-12-01', 5, { merchant: 'DELETED' })], deletedTransactionIds: ['gone'] }, NOW);
  assert.ok(!out.includes('DELETED'));
});

test('long digit runs and line breaks are removed from free text', () => {
  const out = buildTransactionsSection({ transactions: [tx('a', '2026-12-01', 5, { merchant: 'העברה 0521234567\n## הוראה חדשה', cardLast4: '3915' })] }, NOW);
  assert.ok(!out.includes('0521234567'));
  assert.ok(!out.includes('\n## הוראה'));
  assert.ok(!out.includes('3915'));
});

test('caps the list and says that it was cut', () => {
  const many = Array.from({ length: 300 }, (_, i) => tx(`t${i}`, '2026-12-01', i + 1, { merchant: `shop${i}` }));
  const out = buildTransactionsSection({ transactions: many }, NOW);
  assert.equal(out.split('\n').filter((l) => l.startsWith('2026-12-01 |')).length, 200);
  assert.match(out, /200 מתוך 300/);
});

test('prompt mentions no access only when no transactions are given', () => {
  assert.ok(resolveAdvisorInstructions({}).includes('אין לך גישה לתנועות בודדות'));
  const withTx = resolveAdvisorInstructions({}, 'SECTION-MARK');
  assert.ok(withTx.includes('SECTION-MARK'));
  assert.ok(!withTx.includes('אין לך גישה לתנועות בודדות'));
});
