import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { canonical, reconcile, replayJournal, type Entity } from '../src/reconcile/reconcile';
import { rebuildDatabase, connect, asUser, mkHousehold, epochOf, tx } from './helpers';

const F = () => ['type', 'amount', 'category', 'tx_date'];
const e = (id: string, d: object): Entity => ({ entity: 'transaction', id, data: d as any });

describe('SYNC-RECONCILE: record-level comparison (pure)', () => {
  it('SYNC-RECONCILE-001 identical sets: zero diffs; money 12.5 vs "12.50" equal; key order and null/absent ignored', () => {
    const r = reconcile([e('1', { amount: 12.5, type: 'expense', note: null })], [e('1', { type: 'expense', amount: '12.50' })], F);
    expect(r.total).toBe(0);
  });
  it('SYNC-RECONCILE-002 missing, extra and changed records are all reported as unexplained', () => {
    const r = reconcile([e('1', { amount: 1 }), e('2', { amount: 2 })], [e('1', { amount: 9 }), e('3', { amount: 3 })], F);
    expect(r.diffs.map(d => d.kind).sort()).toEqual(['mismatch', 'missing_in_source', 'missing_in_target']); expect(r.unexplained).toBe(3);
  });
  it('SYNC-RECONCILE-003 tombstoned ids are an explained difference only when listed', () => {
    const r = reconcile([e('1', { amount: 1 })], [], F, new Set(['transaction/1'])); expect(r.unexplained).toBe(0); expect(r.explained).toBe(1);
    expect(reconcile([e('1', { amount: 1 })], [], F).unexplained).toBe(1);
  });
  it('SYNC-RECONCILE-004 float rounding noise does not hide a real 1-agora difference', () => {
    expect(reconcile([e('1', { amount: 0.1 + 0.2 })], [e('1', { amount: 0.3 })], F).total).toBe(0);
    expect(reconcile([e('1', { amount: 10.01 })], [e('1', { amount: 10.0 })], F).total).toBe(1);
  });
  it('SYNC-RECONCILE-005 canonical() is deterministic', () => { expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonical({ a: [2, { c: 2, d: 1 }], b: 1 })); });
});

describe('SYNC-REPLAY: journal replay reproduces the Postgres state exactly', () => {
  let admin: Client, app: Client, sync: Client; let hh: string; const U = 'uid_replay_001';
  beforeAll(async () => { rebuildDatabase(); [admin, app, sync] = await Promise.all(['postgres', 't_app', 't_sync'].map(connect)); hh = await mkHousehold(admin, sync, U); });
  afterAll(async () => { await Promise.all([admin, app, sync].map(c => c.end())); });
  it('SYNC-REPLAY-001 after creates, updates, deletes and rejected resurrections, replay(journal) == current table (record-level)', async () => {
    const ep = await epochOf(admin, hh); const rev = async (id: string) => Number((await admin.query(`SELECT rev FROM app.transactions WHERE household_id=$1 AND id=$2`, [hh, id])).rows[0].rev);
    for (let i = 0; i < 30; i++) await asUser(app, U, c => tx(c, hh, `t${i}`, i + 1, ep, { extra: { merchant: `m${i}` } }));
    for (let i = 0; i < 30; i += 3) await asUser(app, U, async c => tx(c, hh, `t${i}`, 100 + i, ep, { op: 'update', base: await rev(`t${i}`) }));
    for (let i = 0; i < 30; i += 5) await asUser(app, U, async c => tx(c, hh, `t${i}`, 0, ep, { op: 'delete', base: await rev(`t${i}`) }));
    await asUser(app, U, c => tx(c, hh, 't0', 5, ep));   // resurrection attempt -> blocked
    const j = (await admin.query(`SELECT rev, entity, entity_id, op, payload FROM app.change_journal WHERE household_id=$1 ORDER BY rev`, [hh])).rows;
    const { state, tombstones } = replayJournal(j);
    const cur = (await admin.query(`SELECT id, to_jsonb(t) d FROM app.transactions t WHERE household_id=$1 AND deleted_at IS NULL`, [hh])).rows.map(r => e(r.id, r.d));
    const tombDb = new Set((await admin.query(`SELECT entity||'/'||entity_id k FROM app.tombstones WHERE household_id=$1`, [hh])).rows.map(r => r.k));
    expect(tombstones).toEqual(tombDb);
    const r = reconcile(state, cur, () => ['type', 'amount', 'category', 'tx_date', 'merchant'], tombDb);
    expect(r.unexplained).toBe(0); expect(state.length).toBe(cur.length);
  });
});
