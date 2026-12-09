/**
 * Stage 0 data layer (GCP migration V2 step 4): device id, routing decision, durable write outbox.
 * Pure modules, no Firebase import. The result codes mirror app.sc_* in migration/db/migrations/0005_sql_connect.sql.
 *
 * Run (from cal2save-app):
 *   node node_modules/typescript/bin/tsc scripts/test_stage0_data.ts --outDir <temp dir> --module commonjs --target es2020 --skipLibCheck
 *   node <temp dir>/scripts/test_stage0_data.js
 */
import { createDeviceIdProvider, DEVICE_ID_KEY } from '../src/data/deviceId';
import { decideWrite, decideRead, parseRoute } from '../src/data/routing';
import { createOutbox, OutboxItem, SendResult, OUTBOX_MAX_ITEMS } from '../src/data/outbox';

let failures = 0;
function check(condition: boolean, msg: string) {
  if (condition) console.log(`✅ PASSED: ${msg}`);
  else { failures += 1; console.error(`❌ FAILED: ${msg}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

class MemStore {
  m = new Map<string, string>(); writes = 0; failWrites = false;
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { if (this.failWrites) throw new Error('QuotaExceededError'); this.writes++; this.m.set(k, v); }
}
let idn = 0;
const gen = () => `00000000-0000-4000-8000-${String(++idn).padStart(12, '0')}`;
const now = () => '2026-12-09T10:00:00.000Z';

async function main() {
  // ---------- device id ----------
  {
    const s = new MemStore();
    const a = createDeviceIdProvider(s, gen)();
    const b = createDeviceIdProvider(s, gen)();   // "next app start": same store
    check(a === b && /^[0-9a-f-]{36}$/.test(a), 'DEV-001 device id is generated once and survives restarts');
    s.setItem(DEVICE_ID_KEY, 'not-a-uuid');
    const c = createDeviceIdProvider(s, gen)();
    check(c !== 'not-a-uuid' && /^[0-9a-f-]{36}$/.test(c) && s.getItem(DEVICE_ID_KEY) === c, 'DEV-002 a corrupted stored id is replaced by a valid one');
    const p = createDeviceIdProvider(null, gen);
    check(p() === p(), 'DEV-003 without storage (SSR / private mode) the id is still stable within the session');
    const bad = new MemStore(); bad.failWrites = true;
    const q = createDeviceIdProvider(bad, gen);
    check(q() === q(), 'DEV-004 a failing storage write does not throw and keeps the id stable in memory');
  }

  // ---------- routing ----------
  {
    check(eq(decideWrite(null), { kind: 'firestore' }) && eq(decideWrite(undefined), { kind: 'firestore' }), 'RT-001 no routing info (today, or never migrated) = write to Firestore: no behaviour change');
    check(eq(decideWrite({ backend: 'firestore', state: 'FS_ACTIVE', epoch: 1 }), { kind: 'firestore' }), 'RT-002 FS_ACTIVE writes to Firestore');
    check(eq(decideWrite({ backend: 'firestore', state: 'PREPARING', epoch: 1 }), { kind: 'firestore' }), 'RT-003 PREPARING (shadow sync running) still writes to Firestore');
    check(eq(decideWrite({ backend: 'postgres', state: 'PG_ACTIVE', epoch: 4 }), { kind: 'postgres', epoch: 4 }), 'RT-004 PG_ACTIVE writes to Postgres with the route epoch');
    for (const [b, st] of [['firestore', 'FREEZE'], ['firestore', 'DRAIN'], ['postgres', 'ROLLBACK_FREEZE'], ['postgres', 'REPLAY'], ['postgres', 'VERIFY']] as const)
      check(decideWrite({ backend: b, state: st, epoch: 2 }).kind === 'hold', `RT-005 ${b}/${st} holds writes in the outbox (never writes anywhere)`);
    for (const bad of [{ backend: 'mysql', state: 'FS_ACTIVE', epoch: 1 }, { backend: 'postgres', state: 'NOPE', epoch: 1 }, { backend: 'postgres', state: 'PG_ACTIVE', epoch: 0 }, { backend: 'postgres', state: 'PG_ACTIVE' }, 'x', 7, {}, { backend: 'firestore', state: 'PG_ACTIVE', epoch: 1 }])
      check(decideWrite(bad).kind === 'hold', `RT-006 an invalid route ${JSON.stringify(bad)} holds writes (never guesses a backend)`);
    check(parseRoute({ backend: 'postgres', state: 'PG_ACTIVE', epoch: 3, cutover_rev: 12 })?.cutoverRev === 12, 'RT-007 server field names (cutover_rev) are parsed');
    check(decideRead(null) === 'firestore' && decideRead({ backend: 'postgres', state: 'ROLLBACK_FREEZE', epoch: 2 }) === 'postgres' && decideRead({ backend: 'firestore', state: 'DRAIN', epoch: 1 }) === 'firestore' && decideRead('garbage') === 'firestore', 'RT-008 reads follow the route backend; unknown route reads Firestore (reads are safe)');
  }

  // ---------- outbox ----------
  const H1 = 'h1', H2 = 'h2';
  const mk = (s: MemStore, extra: Partial<{ max: number }> = {}) => createOutbox({ store: s, key: 'c2s.outbox.test', genId: gen, now, maxItems: extra.max });
  const tx = (id: string, amount: number, o: Partial<OutboxItem> = {}) => ({ householdId: H1, entity: 'transaction', entityId: id, op: 'create' as const, payload: { amount }, baseRev: null, deviceId: 'dev', ...o });
  const okRes = (rev: number): SendResult => ({ ok: true, status: 'applied', rev });

  {
    const s = new MemStore(); const ob = mk(s);
    const a = ob.enqueue(tx('t1', 5));
    check(/^[0-9a-f-]{36}$/.test(a.opId) && a.attempts === 0 && ob.pending().length === 1, 'OB-001 enqueue assigns an opId and keeps the op pending');
    const ob2 = mk(s);
    check(ob2.pending().length === 1 && ob2.pending()[0].opId === a.opId, 'OB-002 pending ops survive an app restart (durable)');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('t1', 1)); ob.enqueue(tx('t2', 2)); ob.enqueue(tx('t3', 3));
    const sent: string[] = [];
    const r = await ob.flush(async it => { sent.push(it.entityId); return okRes(sent.length); });
    check(eq(sent, ['t1', 't2', 't3']) && r.sent === 3 && ob.pending().length === 0, 'OB-003 flush sends in FIFO order and empties the queue after server acknowledgement');
    check(mk(s).pending().length === 0, 'OB-004 acknowledged ops are removed from durable storage too');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('t1', 1)); ob.enqueue(tx('t2', 2));
    const calls: string[] = []; let attempt = 0; const ids: string[] = [];
    const r = await ob.flush(async it => { calls.push(it.entityId); ids.push(it.opId); attempt++; return attempt === 1 ? { ok: false, code: 'FROZEN' } : okRes(9); });
    check(eq(calls, ['t1']) && r.blocked?.code === 'FROZEN' && ob.pending().length === 2, 'OB-005 FROZEN stops that household queue at the first op (order preserved), nothing is lost');
    check(ob.pending()[0].attempts === 1 && ob.pending()[0].lastCode === 'FROZEN', 'OB-006 attempts and the last code are recorded');
    await ob.flush(async it => { ids.push(it.opId); return okRes(10); });
    check(ids[0] === ids[1] && ob.pending().length === 0, 'OB-007 the retry re-sends the SAME opId (server idempotency key)');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('a', 1)); ob.enqueue(tx('b', 2, { householdId: H2 }));
    const calls: string[] = [];
    const r = await ob.flush(async it => { calls.push(it.householdId); return it.householdId === H1 ? { ok: false, code: 'RETRY' } : okRes(1); });
    check(eq(calls, ['h1', 'h2']) && ob.pending().length === 1 && ob.pending()[0].householdId === H1 && r.sent === 1, 'OB-008 a blocked household does not block other households');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('t1', 1));
    const r = await ob.flush(async () => { throw new Error('network down'); });
    check(r.blocked?.code === 'NETWORK' && ob.pending().length === 1 && ob.pending()[0].lastCode === 'NETWORK', 'OB-009 a thrown error (offline) keeps the op and reports NETWORK');
  }
  {
    for (const code of ['STALE_EPOCH', 'ROUTED_TO_FIRESTORE', 'RETRY', 'SOME_FUTURE_CODE']) {
      const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('t1', 1));
      const r = await ob.flush(async () => ({ ok: false, code }));
      check(ob.pending().length === 1 && ob.rejected().length === 0 && r.blocked?.code === code, `OB-010 ${code} keeps the op pending (unknown codes are never treated as final: no data loss)`);
    }
    check((await (async () => { const ob = mk(new MemStore()); ob.enqueue(tx('t1', 1)); return (await ob.flush(async () => ({ ok: false, code: 'STALE_EPOCH' }))).needsRouteRefresh; })()) === true, 'OB-011 STALE_EPOCH / ROUTED_TO_FIRESTORE ask the caller to reload the route');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('bad', 1)); ob.enqueue(tx('good', 2));
    const r = await ob.flush(async it => it.entityId === 'bad' ? { ok: false, code: 'INVALID', sqlstate: '22023' } : okRes(3));
    check(r.sent === 1 && r.rejected === 1 && ob.pending().length === 0 && ob.rejected().length === 1, 'OB-012 a final rejection (INVALID) moves the op to rejected and the queue continues');
    check(ob.rejected()[0].code === 'INVALID' && ob.rejected()[0].entityId === 'bad' && mk(s).rejected().length === 1, 'OB-013 rejected ops keep their data + code, durably, so the UI can show them');
    for (const code of ['CONFLICT', 'GONE', 'FORBIDDEN', 'NOT_FOUND', 'UNEXPECTED_STATUS']) {
      const ob2 = mk(new MemStore()); ob2.enqueue(tx('x', 1));
      const rr = await ob2.flush(async () => ({ ok: false, code, kind: 'stale_update', server: { amount: 9 } }));
      check(rr.rejected === 1 && ob2.rejected()[0].code === code, `OB-014 ${code} is final`);
    }
    const ob3 = mk(new MemStore()); ob3.enqueue(tx('x', 1)); await ob3.flush(async () => ({ ok: false, code: 'CONFLICT', kind: 'stale_update', server: { amount: 9 } }));
    check(eq((ob3.rejected()[0].detail as { server?: unknown } | undefined)?.server, { amount: 9 }), 'OB-015 the server copy from a CONFLICT is kept as detail');
  }
  {
    const s = new MemStore(); const ob = mk(s);
    ob.enqueue(tx('e1', 10, { op: 'update', baseRev: 4 })); ob.enqueue(tx('e1', 11, { op: 'update', baseRev: 4 })); ob.enqueue(tx('e1', 0, { op: 'delete', baseRev: 4 })); ob.enqueue(tx('e2', 5, { op: 'update', baseRev: 7 }));
    const bases: Array<number | null> = [];
    await ob.flush(async it => { bases.push(it.baseRev); return okRes(it.entityId === 'e1' ? 20 + bases.length : 30); });
    check(eq(bases, [4, 21, 22, 7]), 'OB-016 chained updates of one entity are rebased on the rev the server returned (no self-inflicted stale_update); other entities untouched');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('a', 1));
    let resolve!: (v: SendResult) => void; let calls = 0;
    const p1 = ob.flush(() => { calls++; return new Promise<SendResult>(r => { resolve = r; }); });
    const p2 = ob.flush(async () => { calls++; return okRes(1); });
    resolve(okRes(1)); const [r1, r2] = await Promise.all([p1, p2]);
    check(calls === 1 && r1.sent === 1 && r2.sent === 1, 'OB-017 overlapping flushes share one run (no double send)');
  }
  {
    const s = new MemStore(); const ob = mk(s, { max: 3 });
    ob.enqueue(tx('1', 1)); ob.enqueue(tx('2', 1)); ob.enqueue(tx('3', 1));
    let threw = false; try { ob.enqueue(tx('4', 1)); } catch { threw = true; }
    check(threw && ob.pending().length === 3 && OUTBOX_MAX_ITEMS >= 1000, 'OB-018 a full outbox refuses new ops loudly instead of dropping old ones');
    const bad = new MemStore(); const ob2 = mk(bad); bad.failWrites = true;
    let threw2 = false; try { ob2.enqueue(tx('1', 1)); } catch { threw2 = true; }
    check(threw2 && ob2.pending().length === 0, 'OB-019 if the op cannot be persisted, enqueue throws (the UI must not say "saved") and nothing is queued in memory only');
  }
  {
    const s = new MemStore(); s.setItem('c2s.outbox.test', '{not json');
    const ob = mk(s);
    check(ob.pending().length === 0 && [...s.m.keys()].some(k => k.startsWith('c2s.outbox.test.corrupt.')), 'OB-020 a corrupted store is preserved under a .corrupt key, not silently destroyed; the outbox starts empty');
    const s2 = new MemStore(); s2.setItem('c2s.outbox.test', JSON.stringify({ v: 99, items: [{ x: 1 }] }));
    check(mk(s2).pending().length === 0 && [...s2.m.keys()].some(k => k.includes('.corrupt.')), 'OB-021 an unknown future format is preserved, not interpreted');
  }
  {
    const s = new MemStore(); const ob = mk(s); ob.enqueue(tx('x', 1)); await ob.flush(async () => ({ ok: false, code: 'INVALID' }));
    const id = ob.rejected()[0].opId; ob.dismissRejected([id]);
    check(ob.rejected().length === 0 && mk(s).rejected().length === 0, 'OB-022 the user can dismiss rejected ops');
  }

  console.log(failures === 0 ? '\nALL STAGE 0 DATA TESTS PASSED' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main();
