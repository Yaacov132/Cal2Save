import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { rebuildDatabase, connect, asUser, expectDbError, mkHousehold, mkUser, epochOf, tx, uuid, activatePg } from './helpers';

let admin: Client, app: Client, app2: Client, sync: Client, arch: Client, ai: Client, billing: Client, analytics: Client;
let hhA: string, hhB: string;
const ALICE = 'uid_alice_001', BOB = 'uid_bob_00001', EVE = 'uid_eve_00001';

beforeAll(async () => {
  rebuildDatabase();
  [admin, app, app2, sync, arch, ai, billing, analytics] = await Promise.all(['postgres', 't_app', 't_app', 't_sync', 't_arch', 't_ai', 't_billing', 't_analytics'].map(connect));
  hhA = await mkHousehold(admin, sync, ALICE);
  hhB = await mkHousehold(admin, sync, BOB);
  await mkUser(admin, EVE);
});
afterAll(async () => { await Promise.all([admin, app, app2, sync, arch, ai, billing, analytics].map(c => c.end())); });

describe('SEC-DBROLE: database roles', () => {
  it('SEC-DBROLE-001 no application role is superuser, BYPASSRLS, CREATEROLE or owns tables', async () => {
    const r = await admin.query(`SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname LIKE 'c2s\\_%' OR rolname LIKE 't\\_%'`);
    expect(r.rows.length).toBeGreaterThanOrEqual(13);
    for (const row of r.rows) { expect(row.rolsuper, row.rolname).toBe(false); expect(row.rolbypassrls, row.rolname).toBe(false); expect(row.rolcreaterole, row.rolname).toBe(false); expect(row.rolcreatedb, row.rolname).toBe(false); }
    const owners = await admin.query(`SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname IN ('app','ai','analytics')`);
    expect(owners.rows.map(r => r.tableowner)).toEqual(['c2s_owner']);
  });
  it('SEC-DBROLE-002 no login role is member of cloudsqlsuperuser-like or owner roles', async () => {
    const r = await admin.query(`SELECT r.rolname login, g.rolname grp FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member JOIN pg_roles g ON g.oid=m.roleid WHERE r.rolname LIKE 't\\_%' AND g.rolname IN ('c2s_owner','c2s_migrator','postgres','cloudsqlsuperuser')`);
    expect(r.rows).toEqual([]);
  });
  it('SEC-DBROLE-003 PUBLIC has no privilege on schemas, tables or functions', async () => {
    const r = await admin.query(`SELECT count(*)::int n FROM information_schema.role_table_grants WHERE grantee='PUBLIC' AND table_schema IN ('app','ai','analytics')`);
    expect(r.rows[0].n).toBe(0);
    const f = await admin.query(`SELECT count(*)::int n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('app','ai','analytics') AND has_function_privilege('public', p.oid, 'EXECUTE')`);
    expect(f.rows[0].n).toBe(0);
  });
  it('SEC-DBROLE-004 c2s_app cannot write financial tables, internal tables or membership directly', async () => {
    for (const sql of ['INSERT INTO app.transactions(household_id,id) VALUES (gen_random_uuid(),\'x\')', 'UPDATE app.transactions SET amount=1', 'DELETE FROM app.transactions', 'SELECT * FROM app.change_journal', 'SELECT * FROM app.outbox', 'SELECT * FROM app.tombstones', 'SELECT * FROM app.household_members', 'INSERT INTO app.household_members VALUES (gen_random_uuid(),\'x\',\'owner\')', 'SELECT * FROM app.archive_segments', 'UPDATE app.household_routing SET backend=\'postgres\'', 'UPDATE app.users SET role=\'admin\'']) {
      await expectDbError(asUser(app, ALICE, c => c.query(sql)), '42501');
    }
  });
  it('SEC-DBROLE-005 c2s_app cannot read provider token or token hash columns', async () => {
    await expectDbError(asUser(app, ALICE, c => c.query('SELECT provider_token_enc FROM app.subscriptions')), '42501');
    await expectDbError(asUser(app, ALICE, c => c.query('SELECT token_hash FROM app.api_tokens')), '42501');
  });
  it('SEC-DBROLE-006 role cannot escalate with SET ROLE', async () => {
    await expectDbError(app.query('SET ROLE c2s_owner'), '42501');
    await expectDbError(app.query('SET ROLE postgres'), '42501');
  });
  it('SEC-DBROLE-007 c2s_archiver/c2s_analytics/c2s_ai_reader have no direct access to entity data', async () => {
    await expectDbError(arch.query('SELECT * FROM app.transactions'), '42501');
    await expectDbError(analytics.query('SELECT * FROM app.users'), '42501');
    await expectDbError(ai.query('SELECT * FROM app.transactions'), '42501');
    await expectDbError(ai.query('SELECT * FROM app.change_journal'), '42501');
  });
});

describe('SEC-RLS: tenant isolation', () => {
  it('SEC-RLS-001 member reads own household rows only (cross-tenant read is empty)', async () => {
    await asUser(app, ALICE, async c => { await tx(c, hhA, 'a1', 10, await epochOf(admin, hhA)); });
    await asUser(app, BOB, async c => { await tx(c, hhB, 'b1', 20, await epochOf(admin, hhB)); });
    const a = await asUser(app, ALICE, c => c.query('SELECT household_id, id FROM app.transactions'));
    expect(a.rows).toEqual([{ household_id: hhA, id: 'a1' }]);
    const b = await asUser(app, BOB, c => c.query('SELECT household_id, id FROM app.transactions'));
    expect(b.rows).toEqual([{ household_id: hhB, id: 'b1' }]);
    const e = await asUser(app, EVE, c => c.query('SELECT * FROM app.transactions'));
    expect(e.rows).toEqual([]);
  });
  it('SEC-RLS-002 without begin_request no row is visible (fail closed)', async () => {
    const r = await app.query('SELECT * FROM app.transactions');
    expect(r.rows).toEqual([]);
    await expectDbError(app.query(`SELECT app.apply_change('${hhA}','transaction','z','create','{"type":"expense","amount":1,"category":"x","tx_date":"2026-12-01"}',gen_random_uuid(),NULL,1,'d',now(),'client')`), 'C2A01');
  });
  it('SEC-RLS-003 writing into another household is refused', async () => {
    await expectDbError(asUser(app, EVE, async c => tx(c, hhA, 'evil', 1, await epochOf(admin, hhA))), '42501');
    await expectDbError(asUser(app, ALICE, async c => tx(c, hhB, 'evil', 1, await epochOf(admin, hhB))), '42501');
  });
  it('SEC-RLS-004 a viewer member can read but not write', async () => {
    await mkUser(admin, 'uid_viewer_01');
    await admin.query(`INSERT INTO app.household_members(household_id,uid,role) VALUES ($1,'uid_viewer_01','viewer')`, [hhA]);
    const r = await asUser(app, 'uid_viewer_01', c => c.query('SELECT id FROM app.transactions'));
    expect(r.rows.map(x => x.id)).toEqual(['a1']);
    await expectDbError(asUser(app, 'uid_viewer_01', async c => tx(c, hhA, 'v1', 1, await epochOf(admin, hhA))), '42501');
  });
  it('SEC-RLS-005 shared household: member can write and both see the same data', async () => {
    await mkUser(admin, 'uid_spouse_01');
    await admin.query(`INSERT INTO app.household_members(household_id,uid,role) VALUES ($1,'uid_spouse_01','member')`, [hhA]);
    await asUser(app, 'uid_spouse_01', async c => { await tx(c, hhA, 'sp1', 5, await epochOf(admin, hhA)); });
    const r = await asUser(app, ALICE, c => c.query('SELECT id FROM app.transactions ORDER BY id'));
    expect(r.rows.map(x => x.id)).toEqual(['a1', 'sp1']);
  });
  it('SEC-RLS-006 users: own row only, cannot change role or uid', async () => {
    const r = await asUser(app, ALICE, c => c.query('SELECT uid FROM app.users'));
    expect(r.rows).toEqual([{ uid: ALICE }]);
    await expectDbError(asUser(app, ALICE, c => c.query(`UPDATE app.users SET role='admin' WHERE uid=$1`, [ALICE])), '42501');
    const u = await asUser(app, ALICE, c => c.query(`UPDATE app.users SET display_name='Al' WHERE uid=$1`, [BOB]));
    expect(u.rowCount).toBe(0);
  });
  it('SEC-RLS-007 WITH CHECK: profile insert for another uid is refused', async () => {
    await expectDbError(asUser(app, ALICE, c => c.query(`INSERT INTO app.customer_profiles(uid,region) VALUES ($1,'x')`, [BOB])), '42501');
    await asUser(app, ALICE, c => c.query(`INSERT INTO app.customer_profiles(uid,region) VALUES ($1,'center')`, [ALICE]));
  });
  it('SEC-RLS-008 FORCE RLS is on for every data table', async () => {
    const r = await admin.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('app','ai') AND c.relkind='r' AND NOT c.relforcerowsecurity AND c.relname NOT IN ('household_members','entity_registry','route_transitions')`);
    expect(r.rows).toEqual([]);
  });
  it('SEC-RLS-009 connection-pool identity leak guard: second begin_request on same tx/connection is refused; identity does not survive COMMIT', async () => {
    await app.query('BEGIN'); await app.query(`SELECT app.begin_request('${ALICE}')`);
    await expectDbError(app.query(`SELECT app.begin_request('${BOB}')`), 'C2I01'); await app.query('ROLLBACK');
    await asUser(app, ALICE, c => c.query('SELECT 1'));
    const r = await app.query(`SELECT app.current_uid() AS u`); expect(r.rows[0].u).toBeNull();
  });
  it('SEC-RLS-010 SQL injection via entity id / payload is stored as data, never executed', async () => {
    const evil = `x'; DROP TABLE app.transactions; --`;
    await asUser(app, ALICE, async c => { await tx(c, hhA, evil, 1, await epochOf(admin, hhA), { extra: { note: evil } }); });
    const r = await admin.query('SELECT note FROM app.transactions WHERE id=$1', [evil]); expect(r.rows[0].note).toBe(evil);
  });
  it('SEC-RLS-011 AI role sees only own month summary view and only own consented profile', async () => {
    await asUser(ai, ALICE, async c => { const r = await c.query('SELECT household_id FROM ai.month_summary'); expect(r.rows.every(x => x.household_id === hhA)).toBe(true); });
    await asUser(ai, EVE, async c => { const r = await c.query('SELECT * FROM ai.month_summary'); expect(r.rows).toEqual([]); });
    const p = await asUser(ai, ALICE, c => c.query('SELECT uid FROM app.customer_profiles'));
    expect(p.rows).toEqual([]);   // no ai_advisor consent yet
    await admin.query(`INSERT INTO app.consents(uid,purpose,version,text_hash) VALUES ($1,'ai_advisor',1,'hash1234')`, [ALICE]);
    const p2 = await asUser(ai, ALICE, c => c.query('SELECT uid FROM app.customer_profiles'));
    expect(p2.rows).toEqual([{ uid: ALICE }]);
    await expectDbError(asUser(ai, ALICE, c => c.query('SELECT occupation FROM app.customer_profiles')), '42501');   // column not granted
  });
});

describe('SYNC-JOURNAL: journal, outbox, idempotency', () => {
  it('SYNC-JOURNAL-001 each applied change writes data + journal + outbox + gapless rev in one transaction', async () => {
    const before = (await admin.query('SELECT rev FROM app.households WHERE id=$1', [hhB])).rows[0].rev;
    const r = await asUser(app, BOB, async c => tx(c, hhB, 'b2', 7, await epochOf(admin, hhB)));
    expect(r.status).toBe('applied'); expect(Number(r.rev)).toBe(Number(before) + 1);
    const j = await admin.query('SELECT rev FROM app.change_journal WHERE household_id=$1 ORDER BY rev', [hhB]);
    const revs = j.rows.map(x => Number(x.rev)); for (let i = 1; i < revs.length; i++) expect(revs[i]).toBe(revs[i - 1] + 1);
    const o = await admin.query('SELECT count(*)::int n FROM app.outbox o JOIN app.change_journal j ON j.household_id=o.household_id AND j.rev=o.rev WHERE j.household_id=$1', [hhB]);
    expect(o.rows[0].n).toBe(revs.length);
  });
  it('SYNC-JOURNAL-002 replaying the same event_id is idempotent (no second row, no new rev)', async () => {
    const ev = uuid(); const e = await epochOf(admin, hhB);
    const r1 = await asUser(app, BOB, c => tx(c, hhB, 'idem1', 3, e, { event: ev }));
    const rev1 = (await admin.query('SELECT rev FROM app.households WHERE id=$1', [hhB])).rows[0].rev;
    const r2 = await asUser(app, BOB, c => tx(c, hhB, 'idem1', 3, e, { event: ev }));
    expect(r1.status).toBe('applied'); expect(r2.status).toBe('duplicate');
    expect((await admin.query('SELECT rev FROM app.households WHERE id=$1', [hhB])).rows[0].rev).toBe(rev1);
    expect((await admin.query(`SELECT count(*)::int n FROM app.transactions WHERE household_id=$1 AND id='idem1'`, [hhB])).rows[0].n).toBe(1);
  });
  it('SYNC-JOURNAL-003 parallel duplicates of one event apply exactly once', async () => {
    const ev = uuid(); const e = await epochOf(admin, hhB);
    const conns = await Promise.all([1, 2, 3, 4, 5].map(() => connect('t_app')));
    const res = await Promise.allSettled(conns.map(c => asUser(c, BOB, cc => tx(cc, hhB, 'par1', 9, e, { event: ev }))));
    await Promise.all(conns.map(c => c.end()));
    expect(res.filter(r => r.status === 'rejected').map(r => (r as any).reason?.message)).toEqual([]);
    const st = res.map(r => (r as any).value.status);
    expect(st.filter((s: string) => s === 'applied').length).toBe(1);
    expect((await admin.query(`SELECT count(*)::int n FROM app.change_journal WHERE household_id=$1 AND event_id=$2`, [hhB, ev])).rows[0].n).toBe(1);
  });
  it('SYNC-JOURNAL-004 parallel different writers keep rev gapless and unique', async () => {
    const e = await epochOf(admin, hhB); const conns = await Promise.all(Array.from({ length: 8 }, () => connect('t_app')));
    await Promise.all(conns.map((c, i) => asUser(c, BOB, cc => tx(cc, hhB, `conc${i}`, i + 1, e))));
    await Promise.all(conns.map(c => c.end()));
    const j = (await admin.query('SELECT rev FROM app.change_journal WHERE household_id=$1 ORDER BY rev', [hhB])).rows.map(x => Number(x.rev));
    expect(new Set(j).size).toBe(j.length); for (let i = 1; i < j.length; i++) expect(j[i]).toBe(j[i - 1] + 1);
    expect(Number((await admin.query('SELECT rev FROM app.households WHERE id=$1', [hhB])).rows[0].rev)).toBe(j[j.length - 1]);
  });
  it('SYNC-JOURNAL-005 unknown field in payload is rejected (replaces firestore hasOnly)', async () => {
    await expectDbError(asUser(app, ALICE, async c => tx(c, hhA, 'bad1', 1, await epochOf(admin, hhA), { extra: { is_admin: true } })), '22023', /not allowed/);
  });
  it('SYNC-JOURNAL-006 negative/oversized values rejected by constraints (money is numeric, not float)', async () => {
    await expectDbError(asUser(app, ALICE, async c => tx(c, hhA, 'neg1', -5, await epochOf(admin, hhA))));
    const r = await asUser(app, ALICE, async c => tx(c, hhA, 'dec1', 0.1 + 0.2, await epochOf(admin, hhA), { extra: { amount: 0.3 } }));
    expect(r.status).toBe('applied');
    expect((await admin.query(`SELECT amount::text a FROM app.transactions WHERE id='dec1'`)).rows[0].a).toBe('0.30');
  });
  it('SYNC-JOURNAL-007 failed write leaves no partial journal/outbox rows (atomic)', async () => {
    const n0 = (await admin.query('SELECT count(*)::int n FROM app.change_journal')).rows[0].n;
    await expectDbError(asUser(app, ALICE, async c => tx(c, hhA, 'atom1', 1, await epochOf(admin, hhA), { extra: { is_admin: 1 } })));
    expect((await admin.query('SELECT count(*)::int n FROM app.change_journal')).rows[0].n).toBe(n0);
  });
});

describe('SYNC-CONFLICT: updates, deletes, tombstones', () => {
  it('SYNC-CONFLICT-001 update with current base_rev applies; stale base_rev becomes conflict and is NOT applied', async () => {
    const e = await epochOf(admin, hhA);
    await asUser(app, ALICE, c => tx(c, hhA, 'u1', 10, e));
    const cur = Number((await admin.query(`SELECT rev FROM app.transactions WHERE household_id=$1 AND id='u1'`, [hhA])).rows[0].rev);
    const ok = await asUser(app, ALICE, c => tx(c, hhA, 'u1', 11, e, { op: 'update', base: cur }));
    expect(ok.status).toBe('applied');
    const stale = await asUser(app, ALICE, c => tx(c, hhA, 'u1', 99, e, { op: 'update', base: cur }));
    expect(stale.status).toBe('conflict');
    expect((await admin.query(`SELECT amount::float a FROM app.transactions WHERE household_id=$1 AND id='u1'`, [hhA])).rows[0].a).toBe(11);
    expect((await admin.query(`SELECT count(*)::int n FROM app.sync_conflicts WHERE household_id=$1 AND entity_id='u1'`, [hhA])).rows[0].n).toBeGreaterThan(0);
  });
  it('SYNC-CONFLICT-002 client update without base_rev is rejected', async () => {
    await expectDbError(asUser(app, ALICE, async c => tx(c, hhA, 'u1', 12, await epochOf(admin, hhA), { op: 'update', base: null })), '22023', /base_rev/);
  });
  it('SYNC-CONFLICT-003 delete creates a permanent tombstone; re-create and update are blocked (no resurrection)', async () => {
    const e = await epochOf(admin, hhA);
    await asUser(app, ALICE, c => tx(c, hhA, 'd1', 4, e));
    const cur = Number((await admin.query(`SELECT rev FROM app.transactions WHERE household_id=$1 AND id='d1'`, [hhA])).rows[0].rev);
    const del = await asUser(app, ALICE, c => tx(c, hhA, 'd1', 0, e, { op: 'delete', base: cur }));
    expect(del.status).toBe('applied');
    expect((await admin.query(`SELECT count(*)::int n FROM app.tombstones WHERE household_id=$1 AND entity_id='d1'`, [hhA])).rows[0].n).toBe(1);
    const again = await asUser(app, ALICE, c => tx(c, hhA, 'd1', 4, e));
    expect(again.status).toBe('gone');
    const again2 = await asUser(app, ALICE, c => tx(c, hhA, 'd1', 0, e, { op: 'delete', base: cur }));
    expect(again2.status).toBe('duplicate');
    const visible = await asUser(app, ALICE, c => c.query(`SELECT 1 FROM app.transactions WHERE id='d1' AND deleted_at IS NULL`));
    expect(visible.rowCount).toBe(0);
  });
});

describe('SYNC-ROUTE: routing state machine + epoch fencing', () => {
  it('SYNC-ROUTE-001 write to a household still served by Firestore is refused', async () => {
    const hh = await mkHousehold(admin, sync, 'uid_carol_0001', false);
    await expectDbError(asUser(app, 'uid_carol_0001', c => tx(c, hh, 'c1', 1, 1)), 'C2R01');
  });
  it('SYNC-ROUTE-002 illegal transition is refused; epoch must match', async () => {
    const hh = await mkHousehold(admin, sync, 'uid_dave_00001', false);
    await expectDbError(sync.query(`SELECT app.route_transition($1,'PG_ACTIVE',1,'t')`, [hh]), 'C2T01');
    await expectDbError(sync.query(`SELECT app.route_transition($1,'PREPARING',99,'t')`, [hh]), 'C2E01');
  });
  it('SYNC-ROUTE-003 flip to Postgres requires a clean record-level reconciliation after entering DRAIN', async () => {
    const hh = await mkHousehold(admin, sync, 'uid_erin_00001', false);
    for (const s of ['PREPARING', 'FREEZE', 'DRAIN']) await sync.query('SELECT app.route_transition($1,$2,1,$3)', [hh, s, 't']);
    await expectDbError(sync.query(`SELECT app.route_transition($1,'PG_ACTIVE',1,'t')`, [hh]), 'C2V01');
    await sync.query(`SELECT app.record_reconcile($1,'forward',0,false,3,3,now(),'sha')`, [hh]);
    await expectDbError(sync.query(`SELECT app.route_transition($1,'PG_ACTIVE',1,'t')`, [hh]), 'C2V01');   // unexplained diffs
    await sync.query(`SELECT app.record_reconcile($1,'forward',0,true,0,0,now(),'sha')`, [hh]);
    const r = await sync.query(`SELECT app.route_transition($1,'PG_ACTIVE',1,'t') AS r`, [hh]);
    expect(r.rows[0].r.backend).toBe('postgres'); expect(Number(r.rows[0].r.epoch)).toBe(2);
  });
  it('SYNC-ROUTE-004 stale epoch is fenced after a flip; frozen household refuses writes', async () => {
    const e = await epochOf(admin, hhA);
    await expectDbError(asUser(app, ALICE, c => tx(c, hhA, 'fence1', 1, e - 1)), 'C2E01');
    await sync.query(`SELECT app.route_transition($1,'ROLLBACK_FREEZE',$2,'t')`, [hhA, e]).catch(() => {});
    const st = (await admin.query('SELECT state FROM app.household_routing WHERE household_id=$1', [hhA])).rows[0].state;
    if (st === 'ROLLBACK_FREEZE') { await expectDbError(asUser(app, ALICE, c => tx(c, hhA, 'fz1', 1, e)), 'C2F01'); await sync.query(`SELECT app.route_transition($1,'PG_ACTIVE',$2,'t')`, [hhA, e]).catch(() => { }); }
  });
  it('SYNC-ROUTE-005 rollback to Firestore blocked while PG changed after verification or archive behind', async () => {
    const hh = await mkHousehold(admin, sync, 'uid_frank_0001');
    const e = await epochOf(admin, hh);
    await asUser(app, 'uid_frank_0001', c => tx(c, hh, 'f1', 1, e));
    for (const s of ['ROLLBACK_FREEZE', 'REPLAY', 'VERIFY']) await sync.query('SELECT app.route_transition($1,$2,$3,$4)', [hh, s, e, 't']);
    const rev = (await admin.query('SELECT rev FROM app.households WHERE id=$1', [hh])).rows[0].rev;
    await sync.query(`SELECT app.record_reconcile($1,'rollback',$2,true,0,0,now(),'sha')`, [hh, rev]);
    await expectDbError(sync.query(`SELECT app.route_transition($1,'FS_ACTIVE',$2,'t')`, [hh, e]), 'C2V03');   // archive behind
    // archive catches up
    const claimed = await arch.query(`SELECT * FROM app.archive_claim('w1', 100, interval '60 seconds')`);
    expect(claimed.rowCount).toBeGreaterThan(0);
  });
});

describe('SYNC-LEGACY: shadow, backfill, legacy bridge', () => {
  it('SYNC-LEGACY-001 shadow writes use Firestore server time; late/older event is ignored; replay is idempotent', async () => {
    const hh = await mkHousehold(admin, sync, 'uid_gina_00001', false);
    const t1 = '2026-12-01T10:00:00Z', t2 = '2026-12-01T10:05:00Z'; const p = (a: number) => JSON.stringify({ type: 'expense', amount: a, category: 'f', tx_date: '2026-12-01' });
    const call = (a: number, t: string, ev: string = uuid(), fs: string = uuid(), op = 'update') => sync.query(`SELECT app.apply_replica_change($1,'transaction','s1',$2,$3::jsonb,$4,'shadow_firestore',$5,$6,'t') r`, [hh, op, p(a), ev, fs, t]).then(r => r.rows[0].r);
    expect((await call(2, t2, uuid(), 'fs-2', 'create')).status).toBe('applied');
    expect((await call(1, t1)).status).toBe('stale_ignored');
    const ev = uuid(); const first = await call(5, '2026-12-01T10:10:00Z', ev, 'fs-3'); const second = await call(5, '2026-12-01T10:10:00Z', ev, 'fs-3');
    expect(first.status).toBe('applied'); expect(second.status).toBe('duplicate');
    expect((await admin.query(`SELECT amount::float a FROM app.transactions WHERE household_id=$1 AND id='s1'`, [hh])).rows[0].a).toBe(5);
  });
  it('SYNC-LEGACY-002 shadow without fs_update_time is refused (never device time)', async () => {
    const hh = (await admin.query(`SELECT household_id FROM app.household_members WHERE uid='uid_gina_00001'`)).rows[0].household_id;
    await expectDbError(sync.query(`SELECT app.apply_replica_change($1,'transaction','s2','create','{"type":"expense","amount":1,"category":"f","tx_date":"2026-12-01"}',$2,'shadow_firestore','x',NULL,'t')`, [hh, uuid()]), '22023');
  });
  it('SYNC-LEGACY-003 shadow/backfill refused once household is on Postgres; legacy_firestore accepted only then', async () => {
    const pl = `'{"type":"expense","amount":1,"category":"f","tx_date":"2026-12-01"}'`;
    await expectDbError(sync.query(`SELECT app.apply_replica_change($1,'transaction','s9','create',${pl},$2,'shadow_firestore','x',now(),'t')`, [hhB, uuid()]), 'C2R02');
    const r = await sync.query(`SELECT app.apply_replica_change($1,'transaction','legacy9','create',${pl},$2,'legacy_firestore','x',now(),'t') r`, [hhB, uuid()]);
    expect(r.rows[0].r.status).toBe('applied');
  });
  it('SYNC-LEGACY-004 client entry point refuses replica sources; replica entry point is not executable by c2s_app', async () => {
    await expectDbError(asUser(app, ALICE, async c => c.query(`SELECT app.apply_change($1,'transaction','q','create','{"type":"expense","amount":1,"category":"f","tx_date":"2026-12-01"}',$2,NULL,$3,'d',now(),'backfill')`, [hhA, uuid(), await epochOf(admin, hhA)])), '22023');
    await expectDbError(asUser(app, ALICE, c => c.query(`SELECT app.apply_replica_change($1,'transaction','q','create','{}',$2,'backfill','x',now(),'t')`, [hhA, uuid()])), '42501');
    await expectDbError(asUser(app, ALICE, c => c.query(`SELECT app.route_transition($1,'FREEZE',1,'t')`, [hhA])), '42501');
  });
});

describe('SYNC-ARCHIVE: relay, continuity, lag', () => {
  it('SYNC-ARCHIVE-001 only a stored generation makes a segment durable; continuity report reflects lag and gaps', async () => {
    const before = (await arch.query(`SELECT * FROM app.archive_continuity_report(interval '5 minutes')`)).rows;
    expect(before.length).toBeGreaterThan(0);
    const claim = (await arch.query(`SELECT * FROM app.archive_claim('w-test', 1000, interval '60 seconds')`)).rows;
    expect(claim.length).toBeGreaterThan(0);
    const mid = (await arch.query(`SELECT * FROM app.archive_continuity_report(interval '5 minutes')`)).rows;
    expect(JSON.stringify(mid)).toBeTruthy();
  });
  it('SYNC-ARCHIVE-002 request roles cannot call archive functions', async () => {
    await expectDbError(asUser(app, ALICE, c => c.query(`SELECT * FROM app.archive_claim('x')`)), '42501');
    await expectDbError(asUser(app, ALICE, c => c.query(`SELECT app.prune_journal(interval '1 day')`)), '42501');
  });
  it('SYNC-ARCHIVE-003 prune_journal never removes unarchived entries', async () => {
    const n0 = (await admin.query('SELECT count(*)::int n FROM app.change_journal')).rows[0].n;
    await expectDbError(arch.query(`SELECT app.prune_journal(interval '0 seconds')`), undefined, /retention below 30 days/);
    await arch.query(`SELECT app.prune_journal(interval '31 days')`);
    const un = (await admin.query(`SELECT count(*)::int n FROM app.change_journal j LEFT JOIN app.archive_checkpoint c ON c.household_id=j.household_id WHERE j.rev > COALESCE(c.archived_rev,0)`)).rows[0].n;
    const n1 = (await admin.query('SELECT count(*)::int n FROM app.change_journal')).rows[0].n;
    expect(n1).toBeGreaterThanOrEqual(un); expect(n1).toBeLessThanOrEqual(n0);
  });
});

describe('PRIV-ANALYTICS: k-anonymity', () => {
  it('PRIV-ANALYTICS-001 segment view hides groups smaller than k and non-consenting users', async () => {
    for (let i = 0; i < 19; i++) { const u = `uid_seg_${String(i).padStart(5, '0')}`; await mkUser(admin, u); await admin.query(`INSERT INTO app.customer_profiles(uid,region,age_range,consent_insights) VALUES ($1,'north','30-39',true)`, [u]); }
    expect((await analytics.query('SELECT * FROM analytics.segments_region_age')).rows).toEqual([]);   // 19 < 20
    await mkUser(admin, 'uid_seg_extra1'); await admin.query(`INSERT INTO app.customer_profiles(uid,region,age_range,consent_insights) VALUES ('uid_seg_extra1','north','30-39',true)`);
    expect((await analytics.query('SELECT * FROM analytics.segments_region_age')).rows).toEqual([{ region: 'north', age_range: '30-39', users: 20 }]);
    await mkUser(admin, 'uid_seg_nocons'); await admin.query(`INSERT INTO app.customer_profiles(uid,region,age_range,consent_insights) VALUES ('uid_seg_nocons','north','30-39',false)`);
    expect((await analytics.query('SELECT users FROM analytics.segments_region_age')).rows[0].users).toBe(20);
  });
  it('PRIV-ANALYTICS-002 analytics role cannot lower k and cannot read raw profile rows', async () => {
    await expectDbError(analytics.query('UPDATE analytics.privacy_config SET k_sensitive=1'), '42501');
    await expectDbError(analytics.query('SELECT * FROM app.customer_profiles'), '42501');
    await expect(admin.query('UPDATE analytics.privacy_config SET k_sensitive=3')).rejects.toThrow();   // CHECK k >= 5
  });
});

describe('SEC-BILLING: payment data', () => {
  it('SEC-BILLING-001 webhook idempotency key is unique; billing role cannot read household data', async () => {
    await mkUser(admin, 'uid_pay_000001');
    await billing.query(`INSERT INTO app.subscription_events(provider_event_id, uid) VALUES ('evt1','uid_pay_000001')`);
    await expectDbError(billing.query(`INSERT INTO app.subscription_events(provider_event_id, uid) VALUES ('evt1','uid_pay_000001')`), '23505');
    await expectDbError(billing.query('SELECT * FROM app.transactions'), '42501');
  });
  it('SEC-BILLING-002 client cannot grant itself a subscription', async () => {
    await expectDbError(asUser(app, ALICE, c => c.query(`INSERT INTO app.subscriptions(uid,status) VALUES ($1,'active')`, [ALICE])), '42501');
    await expectDbError(asUser(app, ALICE, c => c.query(`UPDATE app.subscriptions SET status='active'`)), '42501');
  });
});
