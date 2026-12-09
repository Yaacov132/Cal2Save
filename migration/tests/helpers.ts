import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PG = { host: process.env.PGHOST_TEST ?? '127.0.0.1', port: Number(process.env.PGPORT_TEST ?? 5544) };
// Optional: run the whole suite against a remote instance (staging Cloud SQL): PGHOST_TEST, PGSSL_TEST=1, PGADMINPW_TEST (password of `postgres`).
const SSL = process.env.PGSSL_TEST ? { rejectUnauthorized: false } : undefined;
export const DB = 'c2s_vitest';
const MIG = fileURLToPath(new URL('../db/migrations/', import.meta.url));

function psql(db: string, args: string[]) {
  const a = ['-h', PG.host, '-p', String(PG.port), '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-d', db, ...args];
  try { execFileSync('psql', a, { stdio: 'pipe' }); }
  catch (e: any) {
    if (e.code !== 'ENOENT') throw e;   // psql not installed (Windows dev box): use the pg-based stand-in
    execFileSync(process.execPath, [fileURLToPath(new URL('../tools/psql_shim.cjs', import.meta.url)), ...a], { stdio: 'pipe' });
  }
}
export function rebuildDatabase() {
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, '-c', 'DROP DATABASE IF EXISTS c2s_test WITH (FORCE)']);
  for (const l of ['t_app', 't_sync', 't_arch', 't_ai', 't_billing', 't_analytics', 't_sc']) psql('postgres', ['-c', `DROP ROLE IF EXISTS ${l}`]);
  psql('postgres', ['-c', `CREATE DATABASE ${DB}`]);
  for (const f of ['0001_roles', '0002_core_tables', '0003_functions', '0004_rls_grants', '0005_sql_connect', '0006_sql_connect_account']) psql(DB, ['-f', `${MIG}${f}.sql`]);
  const logins: [string, string][] = [['t_app', 'c2s_app'], ['t_sync', 'c2s_sync'], ['t_arch', 'c2s_archiver'], ['t_ai', 'c2s_ai_reader'], ['t_billing', 'c2s_billing'], ['t_analytics', 'c2s_analytics'], ['t_sc', 'c2s_sc']];
  for (const [l, r] of logins) psql(DB, ['-c', `CREATE ROLE ${l} LOGIN PASSWORD 'test' NOSUPERUSER NOBYPASSRLS IN ROLE ${r}`]);
}
export async function connect(user: string): Promise<Client> {
  const c = new Client({ ...PG, user, password: user === 'postgres' ? process.env.PGADMINPW_TEST : 'test', database: DB, ssl: SSL });
  await c.connect();
  return c;
}
/** one request = one transaction, identity set with app.begin_request (the production pattern) */
export async function asUser<T>(c: Client, uid: string, fn: (c: Client) => Promise<T>): Promise<T> {
  await c.query('BEGIN');
  try {
    await c.query('SELECT app.begin_request($1)', [uid]);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) { await c.query('ROLLBACK'); throw e; }
}
export async function expectDbError(p: Promise<unknown>, code?: string, msg?: RegExp) {
  try { await p; } catch (e: any) {
    if (code && e.code !== code) throw new Error(`expected SQLSTATE ${code}, got ${e.code}: ${e.message}`);
    if (msg && !msg.test(e.message)) throw new Error(`message mismatch: ${e.message}`);
    return e;
  }
  throw new Error('expected the statement to fail but it succeeded');
}
export const uuid = () => randomUUID();
export async function mkUser(admin: Client, uid: string, email?: string) {
  await admin.query('INSERT INTO app.users(uid,email) VALUES ($1,$2) ON CONFLICT DO NOTHING', [uid, email ?? `${uid}@x.test`]);
}
/** household with a given member state; routed to postgres/PG_ACTIVE through the legal transition path */
export async function mkHousehold(admin: Client, sync: Client, ownerUid: string, activate = true) {
  await mkUser(admin, ownerUid);
  const r = await admin.query('SELECT app.ensure_household($1, $2) AS id', [ownerUid, `${ownerUid}@x.test`]);
  const id: string = r.rows[0].id;
  if (activate) await activatePg(sync, admin, id);
  return id;
}
export async function activatePg(sync: Client, admin: Client, hh: string) {
  for (const s of ['PREPARING', 'FREEZE', 'DRAIN']) { const e = (await admin.query('SELECT epoch FROM app.household_routing WHERE household_id=$1', [hh])).rows[0].epoch; await sync.query('SELECT app.route_transition($1,$2,$3,$4)', [hh, s, e, 'test']); }
  const e = (await admin.query('SELECT epoch FROM app.household_routing WHERE household_id=$1', [hh])).rows[0].epoch;
  const rev = (await admin.query('SELECT rev FROM app.households WHERE id=$1', [hh])).rows[0].rev;
  await sync.query(`SELECT app.record_reconcile($1,'forward',$2,true,0,0,now(),'sha')`, [hh, rev]);
  await sync.query('SELECT app.route_transition($1,$2,$3,$4)', [hh, 'PG_ACTIVE', e, 'test']);
}
export async function epochOf(admin: Client, hh: string): Promise<number> { return Number((await admin.query('SELECT epoch FROM app.household_routing WHERE household_id=$1', [hh])).rows[0].epoch); }
export function tx(c: Client, hh: string, id: string, amount: number, epoch: number, opts: { event?: string; op?: string; base?: number | null; extra?: object } = {}) {
  const payload = opts.op === 'delete' ? null : { type: 'expense', amount, category: 'food', tx_date: '2026-12-01', ...(opts.extra ?? {}) };
  return c.query('SELECT app.apply_change($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,now(),$10) AS r', [hh, 'transaction', id, opts.op ?? 'create', payload ? JSON.stringify(payload) : null, opts.event ?? uuid(), opts.base ?? null, epoch, 'dev1', 'client']).then(r => r.rows[0].r);
}
