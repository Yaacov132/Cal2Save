import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import type { Client } from 'pg';
import { rebuildDatabase, connect, expectDbError, mkHousehold, mkUser, uuid } from './helpers';

// 0006: profile / consents / tokens / subscription / devices / advisors through the SQL Connect role (t_sc = member of c2s_sc only).
let admin: Client, sync: Client, sc: Client;
let hhA: string;
const ALICE = 'uid_alice_001', BOB = 'uid_bob_00001', EVE = 'uid_eve_00001', ADV = 'uid_advisor_01', ADV2 = 'uid_advisor_02';

/** one SQL Connect operation = one transaction with exactly one sc_* field */
async function op(c: Client, sql: string, params: unknown[]): Promise<any> {
  await c.query('BEGIN');
  try { const r = await c.query(sql, params); await c.query('COMMIT'); return r.rows[0].r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
}
const q = (uid: string, fn: string, ...args: unknown[]) => op(sc, `SELECT app.${fn}(${['$1', ...args.map((_, i) => `$${i + 2}`)].join(',')}) AS r`, [uid, ...args]);
const json = (o: unknown) => JSON.stringify(o);
const hashOf = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

beforeAll(async () => {
  rebuildDatabase();
  [admin, sync, sc] = await Promise.all(['postgres', 't_sync', 't_sc'].map(connect));
  hhA = await mkHousehold(admin, sync, ALICE);
  await mkHousehold(admin, sync, BOB);
  await mkUser(admin, EVE);
  for (const [uid, code] of [[ADV, 'ADV-ONE'], [ADV2, 'ADV-TWO']]) {
    await admin.query(`INSERT INTO app.users(uid, email, role) VALUES ($1, $2, 'advisor')`, [uid, `${uid}@x.test`]);     // role is immutable after insert
    await admin.query(`INSERT INTO app.advisors(code, uid, firm) VALUES ($1,$2,$3)`, [code, uid, `firm ${code}`]);
  }
});
afterAll(async () => { await Promise.all([admin, sync, sc].map(c => c.end())); });

describe('profile', () => {
  it('starts empty, saves a partial profile, and later partial saves keep the other fields', async () => {
    expect(await q(ALICE, 'sc_profile_get')).toEqual({ ok: true, profile: null });
    const a = await q(ALICE, 'sc_profile_upsert', json({ age_range: '30-39', region: 'center', children_count: 2 }));
    expect(a.ok).toBe(true);
    expect(a.profile).toMatchObject({ age_range: '30-39', region: 'center', children_count: 2, version: 1 });
    expect(a.profile).not.toHaveProperty('uid');
    const b = await q(ALICE, 'sc_profile_upsert', json({ housing: 'rent' }));
    expect(b.profile).toMatchObject({ age_range: '30-39', region: 'center', children_count: 2, housing: 'rent', version: 2 });
    const c = await q(ALICE, 'sc_profile_upsert', json({ region: null }));       // explicit null clears
    expect(c.profile.region).toBeNull();
    expect(c.profile.housing).toBe('rent');
  });
  it('consent_at is stamped by the server and a client-supplied uid/version/consent_at is ignored', async () => {
    const r = await q(BOB, 'sc_profile_upsert', json({ uid: ALICE, version: 99, consent_at: '2001-01-01T00:00:00Z', consent_insights: true, main_goal: 'save' }));
    expect(r.ok).toBe(true);
    expect(r.profile.version).toBe(1);
    expect(new Date(r.profile.consent_at).getFullYear()).toBeGreaterThanOrEqual(2026);
    expect((await admin.query('SELECT uid FROM app.customer_profiles WHERE uid=$1 AND main_goal=$2', [ALICE, 'save'])).rows).toEqual([]);   // never written to Alice
    expect((await q(ALICE, 'sc_profile_get')).profile).not.toMatchObject({ main_goal: 'save' });
  });
  it('bad input is INVALID and writes nothing; a missing user is NOT_FOUND', async () => {
    const before = (await admin.query('SELECT version FROM app.customer_profiles WHERE uid=$1', [ALICE])).rows[0].version;
    expect(await q(ALICE, 'sc_profile_upsert', json({ children_count: 'many' }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_profile_upsert', json({ children_count: 99 }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_profile_upsert', json({ region: 'x'.repeat(101) }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_profile_upsert', json([1, 2]))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q('uid_ghost_0001', 'sc_profile_upsert', json({ region: 'north' }))).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect((await admin.query('SELECT version FROM app.customer_profiles WHERE uid=$1', [ALICE])).rows[0].version).toBe(before);
  });
  it('a user only ever sees their own profile', async () => {
    expect((await q(EVE, 'sc_profile_get')).profile).toBeNull();
    expect((await q(BOB, 'sc_profile_get')).profile).toMatchObject({ main_goal: 'save' });
  });
});

describe('consents', () => {
  it('grant is idempotent for the same text, a new text version is a new row, list shows only my rows', async () => {
    const g1 = await q(ALICE, 'sc_consent_grant', 'ai_advisor', 1, 'hash-of-text-v1');
    expect(g1).toMatchObject({ ok: true, already: false });
    expect(await q(ALICE, 'sc_consent_grant', 'ai_advisor', 1, 'hash-of-text-v1')).toMatchObject({ ok: true, already: true, id: g1.id });
    expect(await q(ALICE, 'sc_consent_grant', 'ai_advisor', 2, 'hash-of-text-v2')).toMatchObject({ ok: true, already: false });
    const l = await q(ALICE, 'sc_consents_list');
    expect(l.consents.length).toBe(2);
    expect((await q(EVE, 'sc_consents_list')).consents).toEqual([]);
  });
  it('invalid purpose / version / hash are INVALID', async () => {
    expect(await q(ALICE, 'sc_consent_grant', 'selling_your_data', 1, 'hash-of-text-v1')).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_consent_grant', 'ai_advisor', 0, 'hash-of-text-v1')).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_consent_grant', 'ai_advisor', 1, 'short')).toMatchObject({ ok: false, code: 'INVALID' });
  });
  it('revoke stamps revoked_at on my active rows only, keeps history, and the AI-consent helper follows it', async () => {
    await q(BOB, 'sc_consent_grant', 'ai_advisor', 1, 'hash-of-text-v1');
    expect(await q(ALICE, 'sc_consent_revoke', 'ai_advisor')).toEqual({ ok: true, revoked: 2 });
    expect(await q(ALICE, 'sc_consent_revoke', 'ai_advisor')).toEqual({ ok: true, revoked: 0 });
    const l = (await q(ALICE, 'sc_consents_list')).consents;
    expect(l.length).toBe(2);
    for (const c of l) expect(c.revoked_at).not.toBeNull();
    expect((await admin.query(`SELECT count(*)::int n FROM app.consents WHERE uid=$1 AND revoked_at IS NULL`, [BOB])).rows[0].n).toBe(1);     // Bob untouched
    expect(await q(ALICE, 'sc_consent_revoke', 'nope')).toMatchObject({ ok: false, code: 'INVALID' });
    // granting again after a revoke creates a fresh active row (same text is not "already")
    expect(await q(ALICE, 'sc_consent_grant', 'ai_advisor', 1, 'hash-of-text-v1')).toMatchObject({ ok: true, already: false });
  });
});

describe('ingestion tokens', () => {
  it('create returns the secret once; only its SHA-256 is stored and the hash resolves to the owner + household', async () => {
    const r = await q(ALICE, 'sc_api_token_create', hhA);
    expect(r.ok).toBe(true);
    expect(r.token).toMatch(/^c2s_[0-9a-f]{64}$/);
    const rows = (await admin.query(`SELECT encode(token_hash,'hex') h, uid, household_id, active FROM app.api_tokens WHERE uid=$1`, [ALICE])).rows;
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ h: hashOf(r.token), uid: ALICE, household_id: hhA, active: true });
    expect(r.ref).toBe(rows[0].h.slice(0, 12));
    const res = await admin.query(`SELECT * FROM app.resolve_api_token(sha256(convert_to($1,'UTF8')))`, [r.token]);
    expect(res.rows).toEqual([{ uid: ALICE, household_id: hhA }]);
    // the plaintext exists nowhere in the database
    const dump = JSON.stringify((await admin.query('SELECT * FROM app.api_tokens')).rows);
    expect(dump).not.toContain(r.token);
    const l = await q(ALICE, 'sc_api_tokens_list');
    expect(l.tokens.length).toBe(1);
    expect(JSON.stringify(l)).not.toContain(r.token);
    expect(l.tokens[0]).toMatchObject({ ref: r.ref, household_id: hhA, active: true });
    expect(l.tokens[0]).not.toHaveProperty('token_hash');
  });
  it('a non-member, a viewer and a ghost household are all FORBIDDEN (no oracle); nothing is stored', async () => {
    const n = async () => (await admin.query('SELECT count(*)::int n FROM app.api_tokens')).rows[0].n;
    const before = await n();
    expect(await q(BOB, 'sc_api_token_create', hhA)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(BOB, 'sc_api_token_create', uuid())).toEqual({ ok: false, code: 'FORBIDDEN' });
    await admin.query(`INSERT INTO app.household_members(household_id,uid,role) VALUES ($1,$2,'viewer')`, [hhA, EVE]);
    expect(await q(EVE, 'sc_api_token_create', hhA)).toEqual({ ok: false, code: 'FORBIDDEN' });
    await admin.query(`DELETE FROM app.household_members WHERE household_id=$1 AND uid=$2`, [hhA, EVE]);
    expect(await n()).toBe(before);
  });
  it('at most 5 active tokens per user; revoke frees a slot; a revoked token no longer resolves', async () => {
    const made: any[] = [];
    for (let i = 0; i < 4; i++) made.push(await q(ALICE, 'sc_api_token_create', hhA));
    expect(made.every(m => m.ok)).toBe(true);
    expect(await q(ALICE, 'sc_api_token_create', hhA)).toEqual({ ok: false, code: 'CONFLICT', reason: 'TOKEN_LIMIT' });
    expect(await q(ALICE, 'sc_api_token_revoke', made[0].ref)).toEqual({ ok: true, revoked: 1 });
    expect((await admin.query(`SELECT count(*)::int n FROM app.resolve_api_token(sha256(convert_to($1,'UTF8')))`, [made[0].token])).rows[0].n).toBe(0);
    expect(await q(ALICE, 'sc_api_token_revoke', made[0].ref)).toEqual({ ok: false, code: 'NOT_FOUND' });   // already revoked
    expect((await q(ALICE, 'sc_api_token_create', hhA)).ok).toBe(true);
  });
  it("revoking somebody else's token, or a malformed ref, does nothing", async () => {
    const ref = (await q(ALICE, 'sc_api_tokens_list')).tokens.find((t: any) => t.active).ref;
    expect(await q(BOB, 'sc_api_token_revoke', ref)).toEqual({ ok: false, code: 'NOT_FOUND' });
    expect((await q(ALICE, 'sc_api_tokens_list')).tokens.find((t: any) => t.ref === ref).active).toBe(true);
    expect(await q(ALICE, 'sc_api_token_revoke', 'zz')).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_api_token_revoke', "x' OR '1'='1")).toMatchObject({ ok: false, code: 'INVALID' });
    expect((await q(BOB, 'sc_api_tokens_list')).tokens).toEqual([]);
  });
});

describe('subscription status', () => {
  it('defaults to status none, exposes only the whitelisted columns, and is per user', async () => {
    expect(await q(ALICE, 'sc_subscription_status')).toMatchObject({ ok: true, subscription: { status: 'none', plan_id: null, auto_renew: false } });
    await admin.query(`INSERT INTO app.subscriptions(uid, plan_id, status, valid_until, source, auto_renew, current_period_end, failed_attempts, provider_token_enc)
      VALUES ($1,'advanced','active', now() + interval '30 days','tranzila', true, now() + interval '30 days', 2, '\\xdeadbeef')`, [ALICE]);
    const s = await q(ALICE, 'sc_subscription_status');
    expect(s.subscription).toMatchObject({ plan_id: 'advanced', status: 'active', source: 'tranzila', auto_renew: true });
    expect(Object.keys(s.subscription).sort()).toEqual(['auto_renew', 'current_period_end', 'plan_id', 'source', 'status', 'valid_until']);
    expect(JSON.stringify(s)).not.toMatch(/deadbeef|provider_token|failed_attempts/);
    expect((await q(BOB, 'sc_subscription_status')).subscription.status).toBe('none');
  });
  it('there is no sc_* that writes a subscription', async () => {
    const r = await admin.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' AND p.proname LIKE 'sc\\_%' AND p.prosrc ~* '(insert into|update|delete from)\\s+app\\.subscriptions'`);
    expect(r.rows).toEqual([]);
  });
});

describe('device registration', () => {
  it('registers, then updates version and last_seen for the same device; keeps one row per (user, device)', async () => {
    expect(await q(ALICE, 'sc_register_device', 'device-aaaa-0001', 'android', '1.4.0', '77')).toEqual({ ok: true });
    const first = (await admin.query(`SELECT first_seen_at, last_seen_at FROM app.client_devices WHERE uid=$1`, [ALICE])).rows[0];
    await new Promise(r => setTimeout(r, 20));
    expect(await q(ALICE, 'sc_register_device', 'device-aaaa-0001', 'android', '1.5.0', null)).toEqual({ ok: true });
    const rows = (await admin.query(`SELECT app_version, build, first_seen_at, last_seen_at FROM app.client_devices WHERE uid=$1`, [ALICE])).rows;
    expect(rows.length).toBe(1);
    expect(rows[0].app_version).toBe('1.5.0');
    expect(rows[0].build).toBeNull();
    expect(rows[0].first_seen_at).toEqual(first.first_seen_at);
    expect(rows[0].last_seen_at.getTime()).toBeGreaterThan(first.last_seen_at.getTime());
  });
  it('rejects bad platform / short id / empty version, and caps a user at 20 devices', async () => {
    expect(await q(BOB, 'sc_register_device', 'device-bbbb-0001', 'symbian', '1.0', null)).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(BOB, 'sc_register_device', 'short', 'ios', '1.0', null)).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(BOB, 'sc_register_device', 'device-bbbb-0001', 'ios', '', null)).toMatchObject({ ok: false, code: 'INVALID' });
    for (let i = 0; i < 20; i++) expect((await q(BOB, 'sc_register_device', `device-bob-${String(i).padStart(4, '0')}`, 'web', '1.0', null)).ok).toBe(true);
    expect(await q(BOB, 'sc_register_device', 'device-bob-extra1', 'web', '1.0', null)).toEqual({ ok: false, code: 'CONFLICT', reason: 'DEVICE_LIMIT' });
    expect((await q(BOB, 'sc_register_device', 'device-bob-0003', 'web', '1.1', null)).ok).toBe(true);    // an existing device can still update
    expect((await admin.query(`SELECT count(*)::int n FROM app.client_devices WHERE uid=$1`, [ALICE])).rows[0].n).toBe(1);
  });
  it('the SQL Connect role has no direct access to the device table', async () => {
    await expectDbError(sc.query('SELECT * FROM app.client_devices'), '42501');
  });
});

describe('advisors', () => {
  let link: string;
  it('lookup finds a code case-insensitively and returns null for unknown codes', async () => {
    expect(await q(ALICE, 'sc_advisor_lookup', 'adv-one')).toEqual({ ok: true, advisor: { code: 'ADV-ONE', firm: 'firm ADV-ONE' } });
    expect(await q(ALICE, 'sc_advisor_lookup', 'NOPE-NOPE')).toEqual({ ok: true, advisor: null });
  });
  it('a client links by code: unknown code NOT_FOUND, linking yourself INVALID, repeat is idempotent, unlink + relink reuses the row', async () => {
    expect(await q(ALICE, 'sc_advisor_link_create', 'NOPE-NOPE')).toEqual({ ok: false, code: 'NOT_FOUND' });
    expect(await q(ADV, 'sc_advisor_link_create', 'ADV-ONE')).toMatchObject({ ok: false, code: 'INVALID' });
    const a = await q(ALICE, 'sc_advisor_link_create', 'adv-one');
    expect(a).toMatchObject({ ok: true, already: false });
    link = a.link_id;
    expect(await q(ALICE, 'sc_advisor_link_create', 'ADV-ONE')).toMatchObject({ ok: true, already: true, link_id: link });
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ active: false }))).toEqual({ ok: true });
    expect((await q(ALICE, 'sc_advisor_links_list', 'client')).links).toEqual([]);
    const again = await q(ALICE, 'sc_advisor_link_create', 'ADV-ONE');
    expect(again).toMatchObject({ ok: true, link_id: link, reactivated: true });
    expect((await admin.query(`SELECT unlinked_at FROM app.advisor_links WHERE id=$1`, [link])).rows[0].unlinked_at).toBeNull();
  });
  it('both sides list their links; only the advisor sees the client name; strangers see nothing', async () => {
    await admin.query(`UPDATE app.users SET display_name='Alice A' WHERE uid=$1`, [ALICE]);
    const c = (await q(ALICE, 'sc_advisor_links_list', 'client')).links;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: link, advisor_code: 'ADV-ONE', firm: 'firm ADV-ONE', client_name: null });
    const a = (await q(ADV, 'sc_advisor_links_list', 'advisor')).links;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: link, client_name: 'Alice A' });
    expect((await q(ADV2, 'sc_advisor_links_list', 'advisor')).links).toEqual([]);
    expect((await q(BOB, 'sc_advisor_links_list', 'client')).links).toEqual([]);
    expect(await q(ALICE, 'sc_advisor_links_list', 'admin')).toMatchObject({ ok: false, code: 'INVALID' });
    expect(JSON.stringify(a)).not.toContain(ALICE);          // advisor never receives the client's uid
  });
  it('the client sets sharing; the advisor cannot; the advisor writes notes; the client cannot; strangers are FORBIDDEN', async () => {
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ share_history: true, share_months: 6, share_transactions: true }))).toEqual({ ok: true });
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ share_months: 99 }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ advisor_notes: 'hi' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ advisor_uid: ALICE }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV, 'sc_advisor_link_update', link, json({ share_categories: false }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV, 'sc_advisor_link_update', link, json({ active: false }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV, 'sc_advisor_link_update', link, json({ advisor_notes: 'watch dining out' }))).toEqual({ ok: true });
    for (const who of [BOB, ADV2, EVE]) expect(await q(who, 'sc_advisor_link_update', link, json({ advisor_notes: 'x' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(BOB, 'sc_advisor_link_update', uuid(), json({ active: false }))).toEqual({ ok: false, code: 'FORBIDDEN' });   // ghost link == foreign link
    const row = (await admin.query(`SELECT share_history, share_months, share_transactions, advisor_notes, advisor_activity_at FROM app.advisor_links WHERE id=$1`, [link])).rows[0];
    expect(row).toMatchObject({ share_history: true, share_months: 6, share_transactions: true, advisor_notes: 'watch dining out' });
    expect(row.advisor_activity_at).not.toBeNull();
  });
  it('the advisor reads the shared month; a stranger or an unshared month is refused', async () => {
    const month = new Date().toISOString().slice(0, 7);
    const r = await q(ADV, 'sc_advisor_client_month', link, month);
    expect(r.ok).toBe(true);
    expect(r).toHaveProperty('transactions');
    expect(await q(ADV2, 'sc_advisor_client_month', link, month)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ALICE, 'sc_advisor_client_month', link, month)).toEqual({ ok: false, code: 'FORBIDDEN' });          // the client is not the advisor
    expect(await q(ADV, 'sc_advisor_client_month', link, '2001-01')).toEqual({ ok: false, code: 'FORBIDDEN' });         // outside the shared window
    expect(await q(ADV, 'sc_advisor_client_month', link, 'garbage')).toMatchObject({ ok: false, code: 'INVALID' });
  });
  it('tasks: only an advisor of an active link creates; client may only change status/progress; both read; only the advisor deletes', async () => {
    expect(await q(ALICE, 'sc_advisor_task_create', link, json({ title: 'x' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV2, 'sc_advisor_task_create', link, json({ title: 'x' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV, 'sc_advisor_task_create', link, json({}))).toMatchObject({ ok: false, code: 'INVALID' });
    const t = await q(ADV, 'sc_advisor_task_create', link, json({ title: 'Cut dining out', target_amount: 500, category: 'food', due_date: '2027-01-31' }));
    expect(t.ok).toBe(true);
    const list = (await q(ALICE, 'sc_advisor_tasks_list', link)).tasks;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: t.id, title: 'Cut dining out', status: 'open' });
    expect(list[0]).not.toHaveProperty('link_id');
    expect((await q(ADV, 'sc_advisor_tasks_list', link)).tasks).toHaveLength(1);
    expect(await q(BOB, 'sc_advisor_tasks_list', link)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ALICE, 'sc_advisor_task_update', t.id, json({ status: 'in_progress', progress_note: 'started' }))).toEqual({ ok: true });
    expect(await q(ALICE, 'sc_advisor_task_update', t.id, json({ title: 'hacked' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ALICE, 'sc_advisor_task_update', t.id, json({ status: 'finished' }))).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await q(ADV, 'sc_advisor_task_update', t.id, json({ target_amount: 400 }))).toEqual({ ok: true });
    expect(await q(BOB, 'sc_advisor_task_update', t.id, json({ status: 'done' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ALICE, 'sc_advisor_task_delete', t.id)).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV2, 'sc_advisor_task_delete', t.id)).toEqual({ ok: false, code: 'FORBIDDEN' });
    const row = (await admin.query(`SELECT title, status, progress_note, target_amount::float8 amt FROM app.advisor_tasks WHERE id=$1`, [t.id])).rows[0];
    expect(row).toEqual({ title: 'Cut dining out', status: 'in_progress', progress_note: 'started', amt: 400 });
    expect(await q(ADV, 'sc_advisor_task_delete', t.id)).toEqual({ ok: true });
    expect(await q(ADV, 'sc_advisor_task_delete', t.id)).toEqual({ ok: false, code: 'FORBIDDEN' });
  });
  it('after the client unlinks, the advisor can no longer create tasks or read months', async () => {
    expect(await q(ALICE, 'sc_advisor_link_update', link, json({ active: false }))).toEqual({ ok: true });
    expect(await q(ADV, 'sc_advisor_task_create', link, json({ title: 'late' }))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect(await q(ADV, 'sc_advisor_client_month', link, new Date().toISOString().slice(0, 7))).toEqual({ ok: false, code: 'FORBIDDEN' });
    expect((await q(ADV, 'sc_advisor_links_list', 'advisor')).links).toEqual([]);
  });
});

describe('boundary', () => {
  it('every new wrapper refuses a missing or short uid with C2A01 and a second sc_* call in one transaction with C2I01', async () => {
    for (const bad of [null, '', 'abc']) {
      await expectDbError(op(sc, 'SELECT app.sc_profile_get($1) AS r', [bad]), 'C2A01');
      await expectDbError(op(sc, 'SELECT app.sc_api_tokens_list($1) AS r', [bad]), 'C2A01');
      await expectDbError(op(sc, 'SELECT app.sc_advisor_links_list($1,$2) AS r', [bad, 'client']), 'C2A01');
    }
    await sc.query('BEGIN');
    await sc.query('SELECT app.sc_profile_get($1)', [ALICE]);
    await expectDbError(sc.query('SELECT app.sc_subscription_status($1)', [BOB]), 'C2I01');
    await sc.query('ROLLBACK');
  });
  it('a soft failure leaves no partial data: failed upserts, grants and registrations write nothing', async () => {
    const snap = async () => (await admin.query(`SELECT (SELECT count(*)::int FROM app.consents) c, (SELECT count(*)::int FROM app.client_devices) d, (SELECT sum(version)::int FROM app.customer_profiles) p`)).rows[0];
    const before = await snap();
    await q(EVE, 'sc_profile_upsert', json({ children_count: 'x' }));
    await q(EVE, 'sc_consent_grant', 'bogus', 1, 'hash-of-text-v1');
    await q(EVE, 'sc_register_device', 'device-eve-0001', 'plan9', '1', null);
    expect(await snap()).toEqual(before);
  });
});
