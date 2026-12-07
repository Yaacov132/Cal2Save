'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadAiUsage, aiSummary, costUsd } = require('../lib/aiUsage');

const ev = (extra = {}) => ({ kind: 'chat', model: 'gemini-3.8-flash', status: 'ok', day: '2026-11-30', calls: 1, inputTokens: 4000, outputTokens: 1000, ...extra });

test('cost uses the price in force on the day of the call', () => {
  assert.equal(costUsd(ev()), 0.00675);
  assert.equal(costUsd(ev({ day: '2027-01-01' })), 0.0135);
  assert.equal(costUsd(ev({ model: 'gemini-flash-lite-latest' })), null);
});

test('summary counts failures and unpriced calls separately', () => {
  const s = aiSummary([{ ai: [ev({ calls: 100, inputTokens: 400000, outputTokens: 100000 }), ev({ status: 'failed' }), ev({ model: 'x' })] }, {}], { available: true, usdIls: 4 });
  assert.equal(s.calls, 101);
  assert.equal(s.failed, 1);
  assert.equal(s.unpriced, 1);
  assert.equal(s.activeUsers, 1);
  assert.equal(s.costIls, 2.7);
});

test('unavailable is not reported as zero', () => {
  assert.deepEqual(aiSummary([], { available: false }), { available: false });
});

test('Firestore events are grouped by uid', async () => {
  const docs = [{ uid: 'u1', kind: 'chat', model: 'gemini-3.8-flash', status: 'ok', inputTokens: 10, outputTokens: 5, createdAt: { toDate: () => new Date('2026-11-30T10:00:00Z') } }];
  const db = { collection: () => ({ where: () => ({ get: async () => ({ docs: docs.map((d) => ({ data: () => d })) }) }) }) };
  const m = await loadAiUsage(db);
  assert.equal(m.get('u1')[0].calls, 1);
  assert.equal(m.get('u1')[0].day, '2026-11-30');
});

test('function logger stores only metadata and never throws', async () => {
  const { logAiUsage } = require('../../cal2save-app/functions/aiUsageLog');
  let saved;
  await logAiUsage({ collection: () => ({ add: async (d) => { saved = d; } }) }, 'u1', 'chat', 'm', 'ok', { promptTokenCount: 12, candidatesTokenCount: 3, thoughtsTokenCount: 4, text: 'SECRET' });
  assert.deepEqual(Object.keys(saved).sort(), ['createdAt', 'expireAt', 'inputTokens', 'kind', 'model', 'outputTokens', 'status', 'uid']);
  assert.equal(saved.outputTokens, 7);
  await logAiUsage({ collection: () => { throw new Error('down'); } }, 'u1', 'chat', 'm', 'ok');
});

test('a slow first write finishes before the function replies', async () => {
  const { logAiUsage } = require('../../cal2save-app/functions/aiUsageLog');
  let written = false;
  const db = { collection: () => ({ add: () => new Promise((r) => setTimeout(() => { written = true; r(); }, 2500)) }) };
  await logAiUsage(db, 'u1', 'chat', 'm', 'ok');
  assert.equal(written, true);
});
