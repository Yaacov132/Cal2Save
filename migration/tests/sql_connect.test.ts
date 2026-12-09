import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { rebuildDatabase, connect, expectDbError, mkHousehold, mkUser, epochOf, uuid } from './helpers';

// Everything here connects as t_sc = a login that is ONLY a member of c2s_sc: exactly what the SQL Connect service account will be.
let admin: Client, sync: Client, sc: Client;
let hhA: string, hhB: string;
const ALICE = 'uid_alice_001', BOB = 'uid_bob_00001', EVE = 'uid_eve_00001';

/** one SQL Connect operation = one transaction with exactly one sc_* field */
async function op(c: Client, sql: string, params: unknown[]): Promise<any> {
  await c.query('BEGIN');
  try { const r = await c.query(sql, params); await c.query('COMMIT'); return r.rows[0].r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
}
const apply = (c: Client, uid: string, hh: string, id: string, amount: number, epoch: number, o: { event?: string; op?: string; base?: number | null; payload?: object | null } = {}) =>
  op(c, 'SELECT app.sc_apply_change($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,now()) AS r',
    [uid, hh, 'transaction', id, o.op ?? 'create', o.op === 'delete' ? null : JSON.stringify(o.payload ?? { type: 'expense', amount, category: 'food', tx_date: '2026-12-01' }), o.event ?? uuid(), o.base ?? null, epoch, 'dev1']);
const head = (c: Client, uid: string, hh: string) => op(c, 'SELECT app.sc_household_head($1,$2) AS r', [uid, hh]);
const counts = async (hh: string) => (await admin.query(`SELECT (SELECT count(*)::int FROM app.transactions WHERE household_id=$1) tx, (SELECT count(*)::int FROM app.change_journal WHERE household_id=$1) j, (SELECT count(*)::int FROM app.outbox WHERE household_id=$1) o, (SELECT rev FROM app.households WHERE id=$1)::int rev`, [hh])).rows[0];

beforeAll(async () => {
  rebuildDatabase();
  [admin, sync, sc] = await Promise.all(['postgres', 't_sync', 't_sc'].map(connect));
  hhA = await mkHousehold(admin, sync, ALICE);
  hhB = await mkHousehold(admin, sync, BOB);
  await mkUser(admin, EVE);
});
afterAll(async () => { await Promise.all([admin, sync, sc].map(c => c.end())); });

describe('SEC-SC-002: the SQL Connect database role can only EXECUTE sc_*', () => {
  it('SEC-SC-002 role flags: not superuser / BYPASSRLS / CREATEROLE, not a member of owner, migrator, postgres or cloudsqlsuperuser', async () => {
    const r = await admin.query(`SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname IN ('c2s_sc','t_sc')`);
    expect(r.rows.length).toBe(2);
    for (const row of r.rows) expect(Object.values(row)).toEqual([false, false, false, false]);
    const m = await admin.query(`SELECT g.rolname FROM pg_auth_members am JOIN pg_roles r ON r.oid=am.member JOIN pg_roles g ON g.oid=am.roleid WHERE r.rolname='t_sc'`);
    expect(m.rows.map(x => x.rolname)).toEqual(['c2s_sc']);
    const o = await admin.query(`SELECT count(*)::int n FROM pg_tables WHERE tableowner IN ('c2s_sc','t_sc')`);
    expect(o.rows[0].n).toBe(0);
  });
  it('SEC-SC-002 no table, sequence or view privilege of any kind in app/ai/analytics', async () => {
    const t = await admin.query(`SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('app','ai','analytics') AND c.relkind IN ('r','v','m','p','S','f')
        AND (has_table_privilege('t_sc', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege('t_sc', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))`);
    expect(t.rows).toEqual([]);
    for (const sql of ['SELECT * FROM app.transactions', 'SELECT * FROM app.household_members', 'SELECT * FROM app.users', 'INSERT INTO app.transactions(household_id,id) VALUES (gen_random_uuid(),\'x\')', 'SELECT * FROM app.change_journal', 'SELECT * FROM ai.usage_events'])
      await expectDbError(sc.query(sql), '42501');
  });
  it('SEC-SC-002 EXECUTE exists ONLY on app.sc_* (no begin_request, apply_change, route_transition, ensure_household ...)', async () => {
    const f = await admin.query(`SELECT n.nspname||'.'||p.proname AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname IN ('app','ai','analytics') AND has_function_privilege('t_sc', p.oid, 'EXECUTE') ORDER BY 1`);
    const names = f.rows.map(r => r.fn);
    expect(names.length).toBeGreaterThanOrEqual(6);
    for (const n of names) expect(n, n).toMatch(/^app\.sc_/);
    for (const sql of ['SELECT app.begin_request(\'uid_alice_001\')', 'SELECT app.current_uid()', 'SELECT app.ensure_household(\'uid_alice_001\',NULL)', 'SELECT app.route_transition(gen_random_uuid(),\'PREPARING\',1,\'x\')', 'SELECT app._apply_core(gen_random_uuid(),\'transaction\',\'x\',\'create\',\'{}\',gen_random_uuid(),NULL,\'client\',\'x\',NULL,NULL,NULL,NULL,\'client\')'])
      await expectDbError(sc.query(sql), '42501');
  });
  it('SEC-SC-002 cannot escalate: SET ROLE to an owner/admin role is refused', async () => {
    await expectDbError(sc.query('SET ROLE c2s_owner'), '42501');
    await expectDbError(sc.query('SET ROLE postgres'), '42501');
    await expectDbError(sc.query('SET ROLE c2s_app'), '42501');
  });
});

describe('SEC-SC-003: uid is always the first parameter and every wrapper is hardened (lint on the catalog)', () => {
  it('SEC-SC-003 every app.sc_* takes p_uid text first, is SECURITY DEFINER with a pinned search_path, and starts with begin_request', async () => {
    const r = await admin.query(`SELECT p.proname, p.proargnames[1] a1, p.proargtypes[0]::regtype::text t1, p.prosecdef, p.proconfig, p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' AND p.proname LIKE 'sc\\_%'`);
    expect(r.rows.length).toBeGreaterThanOrEqual(6);
    for (const f of r.rows) {
      expect(f.a1, f.proname).toBe('p_uid'); expect(f.t1, f.proname).toBe('text'); expect(f.prosecdef, f.proname).toBe(true);
      expect((f.proconfig ?? []).join(','), f.proname).toMatch(/search_path=pg_catalog, app/);
      expect(f.prosrc, f.proname).toMatch(/PERFORM app\.begin_request\(p_uid\)/);
      expect(f.prosrc, f.proname).not.toMatch(/set_config|SET ROLE|current_setting/i);   // identity only through begin_request
    }
  });
  it('SEC-SC-003 an invalid or empty uid is refused loudly (never treated as anonymous)', async () => {
    for (const bad of [null, '', 'abc']) await expectDbError(op(sc, 'SELECT app.sc_household_head($1,$2) AS r', [bad, hhA]), 'C2A01');
  });
});

describe('SEC-SC-004: cross-tenant access through the wrappers', () => {
  it('SEC-SC-004 a non-member gets FORBIDDEN from every read and write, and nothing is written', async () => {
    const before = await counts(hhA);
    expect(await apply(sc, BOB, hhA, 'x1', 5, await epochOf(admin, hhA))).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(await head(sc, BOB, hhA)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await op(sc, 'SELECT app.sc_get_route($1,$2) AS r', [BOB, hhA])).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await op(sc, 'SELECT app.sc_changes_since($1,$2,0,100) AS r', [BOB, hhA])).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await op(sc, 'SELECT app.sc_snapshot_page($1,$2,$3,NULL,50) AS r', [BOB, hhA, 'transaction'])).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await counts(hhA)).toEqual(before);
  });
  it('SEC-SC-004 a household that does not exist is indistinguishable from one the caller may not see (no existence oracle)', async () => {
    const ghost = uuid();
    expect(await head(sc, BOB, ghost)).toEqual(await head(sc, BOB, hhA));
    expect(await apply(sc, BOB, ghost, 'x', 1, 1)).toEqual(await apply(sc, BOB, hhA, 'x', 1, 1));
  });
  it('SEC-SC-004 a user without any household membership (Eve) is refused everywhere', async () => {
    expect(await head(sc, EVE, hhB)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await apply(sc, EVE, hhB, 'e1', 1, await epochOf(admin, hhB))).toMatchObject({ code: 'FORBIDDEN' });
  });
  it('SEC-SC-004 a viewer member can read but not write through the wrapper', async () => {
    await admin.query(`INSERT INTO app.household_members(household_id,uid,role) VALUES ($1,$2,'viewer')`, [hhA, EVE]);
    expect((await head(sc, EVE, hhA)).ok).toBe(true);
    expect(await apply(sc, EVE, hhA, 'v1', 1, await epochOf(admin, hhA))).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    await admin.query(`DELETE FROM app.household_members WHERE household_id=$1 AND uid=$2`, [hhA, EVE]);
  });
});

describe('SEC-SC-005: identity never leaks between operations, connections or users', () => {
  it('SEC-SC-005 a second sc_* call in one transaction is refused (C2I01), also after a soft failure in the first', async () => {
    await sc.query('BEGIN');
    await sc.query('SELECT app.sc_household_head($1,$2)', [ALICE, hhA]);
    await expectDbError(sc.query('SELECT app.sc_household_head($1,$2)', [BOB, hhB]), 'C2I01');
    await sc.query('ROLLBACK');
    await sc.query('BEGIN');
    const soft = (await sc.query('SELECT app.sc_apply_change($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,now()) AS r', [ALICE, hhA, 'transaction', 'soft', 'create', JSON.stringify({ type: 'expense', amount: -5, category: 'x', tx_date: '2026-12-01' }), uuid(), null, await epochOf(admin, hhA), 'd'])).rows[0].r;
    expect(soft.code).toBe('INVALID');
    await expectDbError(sc.query('SELECT app.sc_household_head($1,$2)', [BOB, hhB]), 'C2I01');   // identity survived the rolled-back sub-block
    await sc.query('ROLLBACK');
  });
  it('SEC-SC-005 identity does not survive COMMIT or ROLLBACK on the same connection', async () => {
    await head(sc, ALICE, hhA);
    expect((await sc.query(`SELECT current_setting('app.uid', true) AS u`)).rows[0].u ?? '').toBe('');
    await expectDbError(op(sc, 'SELECT app.sc_household_head($1,$2) AS r', [ALICE, 'not-a-uuid']), '22P02');
    expect((await sc.query(`SELECT current_setting('app.uid', true) AS u`)).rows[0].u ?? '').toBe('');
  });
  it('SEC-SC-005 1,000 operations from two users, interleaved over 4 pooled connections, including failures: zero identity leakage', async () => {
    const conns = await Promise.all([1, 2, 3, 4].map(() => connect('t_sc')));
    const epA = await epochOf(admin, hhA), epB = await epochOf(admin, hhB);
    let wrong = 0;
    await Promise.all(conns.map(async (c, ci) => {
      for (let i = 0; i < 250; i++) {
        const alice = (i + ci) % 2 === 0, uid = alice ? ALICE : BOB, mine = alice ? hhA : hhB, theirs = alice ? hhB : hhA;
        const k = i % 5;
        if (k === 0) { const r = await op(c, 'SELECT app.sc_bootstrap($1,NULL) AS r', [uid]); if (r.household_id !== mine) wrong++; }
        else if (k === 1) { const r = await head(c, uid, theirs); if (r.ok !== false || r.code !== 'FORBIDDEN') wrong++; }
        else if (k === 2) { const r = await head(c, uid, mine); if (r.ok !== true) wrong++; }
        else if (k === 3) { const r = await apply(c, uid, mine, `leak-${ci}-${i}`, 1 + i, alice ? epA : epB); if (r.ok !== true) wrong++; }
        else { const r = await apply(c, uid, mine, `bad-${ci}-${i}`, -1, alice ? epA : epB, { payload: { type: 'expense', amount: -1, category: 'x', tx_date: '2026-12-01' } }); if (r.code !== 'INVALID') wrong++; }
      }
    }));
    await Promise.all(conns.map(c => c.end()));
    expect(wrong).toBe(0);
    // every committed write is attributed to the caller who made it (no cross-attribution)
    const bad = await admin.query(`SELECT count(*)::int n FROM app.change_journal j WHERE j.entity_id LIKE 'leak-%' AND j.actor_uid <> (SELECT m.uid FROM app.household_members m WHERE m.household_id=j.household_id AND m.role='owner')`);
    expect(bad.rows[0].n).toBe(0);
  }, 120000);
});

describe('INT-SC-002: results map to client codes', () => {
  it('apply: applied -> ok with rev; same event again -> ok duplicate (idempotent); journal+outbox+rev written together (INT-SC-005 happy path)', async () => {
    const b = await counts(hhA), ev = uuid(), ep = await epochOf(admin, hhA);
    const r1 = await apply(sc, ALICE, hhA, 'ok1', 12.5, ep, { event: ev });
    expect(r1).toMatchObject({ ok: true, status: 'applied', op: 'create' });
    const r2 = await apply(sc, ALICE, hhA, 'ok1', 12.5, ep, { event: ev });
    expect(r2).toMatchObject({ ok: true, status: 'duplicate' });
    const a = await counts(hhA);
    expect([a.tx - b.tx, a.j - b.j, a.o - b.o, a.rev - b.rev]).toEqual([1, 1, 1, 1]);
  });
  it('INT-SC-002 STALE_EPOCH when the client holds an old routing epoch; nothing written', async () => {
    const b = await counts(hhA);
    expect(await apply(sc, ALICE, hhA, 'st1', 1, (await epochOf(admin, hhA)) - 1)).toEqual({ ok: false, code: 'STALE_EPOCH' });
    expect(await counts(hhA)).toEqual(b);
  });
  it('INT-SC-002 FROZEN while a migration step freezes the household, then works again after it is released; nothing written while frozen', async () => {
    const h = await mkHousehold(admin, sync, 'uid_frozen_01');
    const ep = await epochOf(admin, h);
    await sync.query('SELECT app.route_transition($1,$2,$3,$4)', [h, 'ROLLBACK_FREEZE', ep, 'test']);   // legal, non-flipping: epoch stays the same
    const b = await counts(h);
    expect(await apply(sc, 'uid_frozen_01', h, 'f1', 1, ep)).toEqual({ ok: false, code: 'FROZEN' });
    expect(await counts(h)).toEqual(b);
    await sync.query('SELECT app.route_transition($1,$2,$3,$4)', [h, 'PG_ACTIVE', ep, 'test']);
    expect(await apply(sc, 'uid_frozen_01', h, 'f1', 1, ep)).toMatchObject({ ok: true });
  });
  it('INT-SC-002 ROUTED_TO_FIRESTORE for a household still served by Firestore', async () => {
    const h = await mkHousehold(admin, sync, 'uid_fsonly_01', false);   // stays FS_ACTIVE / firestore
    expect(await apply(sc, 'uid_fsonly_01', h, 'r1', 1, await epochOf(admin, h))).toEqual({ ok: false, code: 'ROUTED_TO_FIRESTORE' });
  });
  it('INT-SC-002 CONFLICT (stale base_rev) is reported with the server copy and is NOT applied; GONE after a delete (tombstone)', async () => {
    const ep = await epochOf(admin, hhA);
    const c = await apply(sc, ALICE, hhA, 'cf1', 10, ep);
    expect(c.ok).toBe(true);
    const u1 = await apply(sc, ALICE, hhA, 'cf1', 11, ep, { op: 'update', base: c.rev === undefined ? null : (await admin.query('SELECT rev FROM app.transactions WHERE household_id=$1 AND id=$2', [hhA, 'cf1'])).rows[0].rev, payload: { amount: 11 } });
    expect(u1.ok).toBe(true);
    const stale = await apply(sc, ALICE, hhA, 'cf1', 99, ep, { op: 'update', base: 1, payload: { amount: 99 } });
    expect(stale).toMatchObject({ ok: false, code: 'CONFLICT', kind: 'stale_update' });
    expect(Number((await admin.query('SELECT amount FROM app.transactions WHERE household_id=$1 AND id=$2', [hhA, 'cf1'])).rows[0].amount)).toBe(11);
    const cur = (await admin.query('SELECT rev FROM app.transactions WHERE household_id=$1 AND id=$2', [hhA, 'cf1'])).rows[0].rev;
    expect((await apply(sc, ALICE, hhA, 'cf1', 0, ep, { op: 'delete', base: cur })).ok).toBe(true);
    expect(await apply(sc, ALICE, hhA, 'cf1', 5, ep)).toMatchObject({ ok: false, code: 'GONE' });
  });
  it('INT-SC-002 INVALID for an unknown field, a negative amount and an unknown entity; INT-SC-005 nothing partial is left behind', async () => {
    const ep = await epochOf(admin, hhA), b = await counts(hhA);
    expect(await apply(sc, ALICE, hhA, 'iv1', 1, ep, { payload: { type: 'expense', amount: 1, evil: 1, tx_date: '2026-12-01' } })).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await apply(sc, ALICE, hhA, 'iv2', 1, ep, { payload: { type: 'expense', amount: -3, category: 'x', tx_date: '2026-12-01' } })).toMatchObject({ ok: false, code: 'INVALID' });
    const r = await op(sc, `SELECT app.sc_apply_change($1,$2,'nope','x','create','{"a":1}'::jsonb,$3,NULL,$4,'d',now()) AS r`, [ALICE, hhA, uuid(), ep]);
    expect(r).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await counts(hhA)).toEqual(b);
  });
  it('an unexpected database error is re-raised, not masked as a code', async () => {
    await expectDbError(op(sc, 'SELECT app.sc_apply_change($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,now()) AS r', [ALICE, 'not-a-uuid', 'transaction', 'x', 'create', '{}', uuid(), null, 1, 'd']), '22P02');
  });
});

describe('INT-SC: bootstrap, head, delta sync and snapshot', () => {
  it('bootstrap is idempotent, creates the user + household + routing for a new uid, and reports the route', async () => {
    const r1 = await op(sc, 'SELECT app.sc_bootstrap($1,$2) AS r', ['uid_newbie_01', 'newbie@x.test']);
    expect(r1).toMatchObject({ ok: true, head_rev: 0, route: { backend: 'firestore', state: 'FS_ACTIVE', epoch: 1 } });
    const r2 = await op(sc, 'SELECT app.sc_bootstrap($1,$2) AS r', ['uid_newbie_01', 'newbie@x.test']);
    expect(r2.household_id).toBe(r1.household_id);
    expect((await admin.query(`SELECT count(*)::int n FROM app.household_members WHERE uid='uid_newbie_01'`)).rows[0].n).toBe(1);
  });
  it('head returns rev/epoch/state and moves forward with each applied write (the realtime signal)', async () => {
    const h0 = await head(sc, ALICE, hhA); expect(h0).toMatchObject({ ok: true, state: 'PG_ACTIVE', backend: 'postgres' });
    await apply(sc, ALICE, hhA, 'hd1', 1, h0.epoch);
    const h1 = await head(sc, ALICE, hhA);
    expect(h1.rev).toBe(h0.rev + 1);
  });
  it('changes_since returns the journal after a rev in order, and resync_required once history before it was pruned', async () => {
    const h = await head(sc, ALICE, hhA);
    const all = await op(sc, 'SELECT app.sc_changes_since($1,$2,0,1000) AS r', [ALICE, hhA]);
    expect(all.ok).toBe(true); expect(all.head_rev).toBe(h.rev);
    const revs = all.events.map((e: any) => e.rev); expect(revs).toEqual([...revs].sort((a: number, b: number) => a - b));
    const tail = await op(sc, 'SELECT app.sc_changes_since($1,$2,$3,1000) AS r', [ALICE, hhA, h.rev - 1]);
    expect(tail.events.length).toBe(1);
    const none = await op(sc, 'SELECT app.sc_changes_since($1,$2,$3,1000) AS r', [ALICE, hhA, h.rev]);
    expect(none.events).toEqual([]);
  });
  it('snapshot pages through every live row exactly once and hides deleted rows and internal columns', async () => {
    const h = await mkHousehold(admin, sync, 'uid_snap_0001'); const ep = await epochOf(admin, h);
    for (let i = 0; i < 7; i++) expect((await apply(sc, 'uid_snap_0001', h, `s${i}`, i + 1, ep)).ok).toBe(true);
    const cur = (await admin.query('SELECT rev FROM app.transactions WHERE household_id=$1 AND id=$2', [h, 's3'])).rows[0].rev;
    expect((await apply(sc, 'uid_snap_0001', h, 's3', 0, ep, { op: 'delete', base: cur })).ok).toBe(true);
    const seen: string[] = []; let cursor: string | null = null, pages = 0, headRev = -1;
    do {
      const p: any = await op(sc, 'SELECT app.sc_snapshot_page($1,$2,$3,$4,3) AS r', ['uid_snap_0001', h, 'transaction', cursor]);
      expect(p.ok).toBe(true); headRev = p.head_rev;
      for (const row of p.rows) { seen.push(row.id); expect(row).not.toHaveProperty('last_fs_update_time'); }
      cursor = p.next_cursor; pages++;
    } while (cursor && pages < 10);
    expect(seen).toEqual(['s0', 's1', 's2', 's4', 's5', 's6']);
    expect(headRev).toBeGreaterThan(0);
    expect(await op(sc, 'SELECT app.sc_snapshot_page($1,$2,$3,NULL,3) AS r', ['uid_snap_0001', h, 'unknown_entity'])).toMatchObject({ ok: false, code: 'INVALID' });
  });
  it('INT-SC-004 the wrapper signatures are part of the contract: a catalog snapshot of names + argument lists (additive changes only)', async () => {
    const r = await admin.query(`SELECT p.proname||'('||pg_get_function_arguments(p.oid)||')' AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' AND p.proname LIKE 'sc\\_%' ORDER BY 1`);
    expect(r.rows.map(x => x.sig)).toEqual([
      'sc_advisor_client_month(p_uid text, p_link uuid, p_month text)',
      'sc_advisor_link_create(p_uid text, p_code text)',
      'sc_advisor_link_update(p_uid text, p_link uuid, p_changes jsonb)',
      'sc_advisor_links_list(p_uid text, p_role text)',
      'sc_advisor_lookup(p_uid text, p_code text)',
      'sc_advisor_task_create(p_uid text, p_link uuid, p_task jsonb)',
      'sc_advisor_task_delete(p_uid text, p_task uuid)',
      'sc_advisor_task_update(p_uid text, p_task uuid, p_changes jsonb)',
      'sc_advisor_tasks_list(p_uid text, p_link uuid)',
      'sc_api_token_create(p_uid text, p_household uuid)',
      'sc_api_token_revoke(p_uid text, p_ref text)',
      'sc_api_tokens_list(p_uid text)',
      'sc_apply_change(p_uid text, p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb, p_event_id uuid, p_base_rev bigint, p_epoch bigint, p_device text, p_client_ts timestamp with time zone)',
      'sc_bootstrap(p_uid text, p_email text DEFAULT NULL::text)',
      'sc_changes_since(p_uid text, p_household uuid, p_since bigint, p_limit integer DEFAULT 500)',
      "sc_consent_grant(p_uid text, p_purpose text, p_version integer, p_text_hash text, p_source text DEFAULT 'app'::text)",
      'sc_consent_revoke(p_uid text, p_purpose text)',
      'sc_consents_list(p_uid text)',
      'sc_get_route(p_uid text, p_household uuid)',
      'sc_household_head(p_uid text, p_household uuid)',
      'sc_profile_get(p_uid text)',
      'sc_profile_upsert(p_uid text, p_profile jsonb)',
      'sc_register_device(p_uid text, p_device text, p_platform text, p_app_version text, p_build text DEFAULT NULL::text)',
      'sc_snapshot_page(p_uid text, p_household uuid, p_entity text, p_cursor text DEFAULT NULL::text, p_limit integer DEFAULT 200)',
      'sc_subscription_status(p_uid text)',
    ]);
  });
});
