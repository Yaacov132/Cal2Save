'use strict';
/**
 * AI usage and cost. Source: the ai_usage_events collection written by the AI Cloud Functions
 * (metadata only, logging started 2026-11-30). Cost is an estimate from list prices, not an invoice.
 */

// USD per 1M tokens, paid tier, read from Google's pricing page on 2026-11-30.
// Models absent from that page have no price here and are reported as "unpriced".
const FLASH = [
  { from: '0000-00-00', input: 0.75, output: 3.75 },
  { from: '2027-01-01', input: 1.5, output: 7.5 },
];
const PRICES = {
  'gemini-3.8-flash': FLASH,
  'gemini-3.6-flash': FLASH,
  'gemini-3.5-flash-lite': [{ from: '0000-00-00', input: 0.3, output: 2.5 }],
};

function costUsd(e) {
  const tiers = PRICES[e.model];
  if (!tiers) return null;
  const p = tiers.filter((t) => t.from <= e.day).pop();
  return (e.inputTokens * p.input + e.outputTokens * p.output) / 1e6;
}

function toEvent(d) {
  const at = d.createdAt && typeof d.createdAt.toDate === 'function' ? d.createdAt.toDate() : new Date(d.createdAt);
  return {
    kind: d.kind, model: d.model, status: d.status, day: at.toISOString().slice(0, 10),
    calls: 1, inputTokens: Number(d.inputTokens) || 0, outputTokens: Number(d.outputTokens) || 0,
  };
}

/** Map(uid -> events[]) for the last 30 days. Read-only. */
async function loadAiUsage(db, now = Date.now()) {
  const snap = await db.collection('ai_usage_events')
    .where('createdAt', '>=', new Date(now - 30 * 86400000))
    .get();
  const byUid = new Map();
  for (const doc of snap.docs) {
    const d = doc.data();
    if (!byUid.has(d.uid)) byUid.set(d.uid, []);
    byUid.get(d.uid).push(toEvent(d));
  }
  return byUid;
}

/** One user's last-30-days totals. */
function userAi(events) {
  const out = { calls: 0, chat: 0, document: 0, failed: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, unpriced: 0 };
  for (const e of events) {
    if (e.status !== 'ok') { out.failed += e.calls; continue; }
    out.calls += e.calls;
    out[e.kind === 'chat' ? 'chat' : 'document'] += e.calls;
    out.inputTokens += e.inputTokens;
    out.outputTokens += e.outputTokens;
    const c = costUsd(e);
    if (c == null) out.unpriced += e.calls; else out.costUsd += c;
  }
  return out;
}

/** users[].ai is an events array when usage is available, undefined otherwise. */
function aiSummary(users, { available, usdIls = 3.7 }) {
  if (!available) return { available: false };
  const rows = users.map((u) => userAi(u.ai || []));
  const sum = (key) => rows.reduce((a, r) => a + r[key], 0);
  const activeUsers = rows.filter((r) => r.calls > 0).length;
  const calls = sum('calls');
  const costIls = sum('costUsd') * usdIls;
  const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
  return {
    available: true, days: 30, usdIls, calls, chat: sum('chat'), document: sum('document'), failed: sum('failed'),
    unpriced: sum('unpriced'), activeUsers, inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'),
    costUsd: round(sum('costUsd')), costIls: round(costIls),
    costPerCallIls: calls ? round(costIls / calls, 3) : null,
    costPerActiveUserIls: activeUsers ? round(costIls / activeUsers) : null,
  };
}

module.exports = { loadAiUsage, aiSummary, userAi, costUsd, PRICES };
