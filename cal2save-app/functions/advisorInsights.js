'use strict';
/**
 * Deterministic insights over the user's recent transactions, so the model explains numbers
 * instead of computing them. Rows: { day: 'YYYY-MM-DD', amount, merchant, type, isFixed }.
 */
const round = (n) => Math.round(n * 100) / 100;
const key = (r) => String(r.merchant || '').trim().toLowerCase();

/** Charges that come back monthly: one per month, in 2+ months, amounts within 30%. */
function findRecurring(rows) {
  const byMerchant = new Map();
  for (const r of rows) {
    if (r.type !== 'expense' || !key(r)) continue;
    if (!byMerchant.has(key(r))) byMerchant.set(key(r), []);
    byMerchant.get(key(r)).push(r);
  }
  const out = [];
  for (const list of byMerchant.values()) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    const months = new Set(list.map((r) => r.day.slice(0, 7)));
    if (months.size < 2 || list.length !== months.size) continue;
    const amounts = list.map((r) => r.amount);
    if (Math.max(...amounts) > Math.min(...amounts) * 1.3) continue;
    const last = list[list.length - 1];
    out.push({ merchant: last.merchant, amount: last.amount, previous: list[list.length - 2].amount, months: months.size });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 15);
}

function findDuplicates(rows) {
  const seen = new Map();
  for (const r of rows) {
    if (r.type !== 'expense' || !key(r)) continue;
    const k = `${r.day}|${key(r)}|${r.amount}`;
    const hit = seen.get(k) || { day: r.day, merchant: r.merchant, amount: r.amount, count: 0 };
    hit.count += 1;
    seen.set(k, hit);
  }
  return [...seen.values()].filter((h) => h.count > 1).slice(0, 10);
}

/** End-of-month estimate: variable spend at the current daily rate, plus fixed charges not seen yet. */
function forecastMonth(rows, now = new Date()) {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const [y, m, d] = today.split('-').map(Number);
  if (d < 4) return null;
  const month = today.slice(0, 7);
  const previousMonth = new Date(Date.UTC(y, m - 2, 15)).toISOString().slice(0, 7);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const current = rows.filter((r) => r.day.startsWith(month));
  const sum = (list) => list.reduce((s, r) => s + r.amount, 0);
  const expensesNow = current.filter((r) => r.type === 'expense');
  const variable = sum(expensesNow.filter((r) => !r.isFixed && r.day <= today));
  const fixed = sum(expensesNow.filter((r) => r.isFixed));
  const paid = new Set(expensesNow.map(key));
  const expectedFixed = sum(rows.filter((r) => r.type === 'expense' && r.isFixed && r.day.startsWith(previousMonth) && !paid.has(key(r))));

  const expenses = Math.round((variable / d) * days + fixed + expectedFixed);
  const income = Math.round(sum(current.filter((r) => r.type === 'income')));
  return { expenses, income, net: income - expenses, expectedFixed: round(expectedFixed) };
}

module.exports = { findRecurring, findDuplicates, forecastMonth };
