import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { rebuildDatabase, connect, asUser, mkHousehold, epochOf, tx } from './helpers';
import { InMemoryObjectStore, sha256 } from '../src/archive/objectStore';
import { relayOnce, verifyArchive, contiguousRuns } from '../src/archive/relay';

let admin: Client, app: Client, sync: Client, arch: Client; let hh: string; const U = 'uid_arch_00001';
const head = async () => Number((await admin.query('SELECT rev FROM app.households WHERE id=$1', [hh])).rows[0].rev);
const cp = async () => (await admin.query('SELECT archived_rev, verified_rev FROM app.archive_checkpoint WHERE household_id=$1', [hh])).rows[0] ?? { archived_rev: 0, verified_rev: 0 };
async function write(n: number, prefix: string) { for (let i = 0; i < n; i++) await asUser(app, U, async c => tx(c, hh, `${prefix}${i}`, i + 1, await epochOf(admin, hh))); }

beforeAll(async () => { rebuildDatabase(); [admin, app, sync, arch] = await Promise.all(['postgres', 't_app', 't_sync', 't_arch'].map(connect)); hh = await mkHousehold(admin, sync, U); });
afterAll(async () => { await Promise.all([admin, app, sync, arch].map(c => c.end())); });

describe('SYNC-ARCHIVE relay (real Postgres + in-memory vault)', () => {
  it('SYNC-ARCHIVE-010 relay stores NDJSON, advances archived_rev only to the stored head, verification advances verified_rev', async () => {
    const store = new InMemoryObjectStore(); await write(5, 'a');
    const r = await relayOnce(arch, store, 'w1'); expect(r.failed).toBe(0); expect(r.archived).toBe(await head());
    expect(Number((await cp()).archived_rev)).toBe(await head()); expect(Number((await cp()).verified_rev)).toBe(0);
    const v = await verifyArchive(arch, store, hh); expect(v.bad).toEqual([]);
    expect(Number((await cp()).verified_rev)).toBe(await head());
    const rep = (await arch.query(`SELECT * FROM app.archive_continuity_report()`)).rows.filter(x => x.household_id === hh); expect(rep).toEqual([]);
  });
  it('SYNC-ARCHIVE-011 storage outage: nothing is marked archived, lag is reported, no data loss after recovery', async () => {
    const store = new InMemoryObjectStore(); await write(3, 'b'); store.failNextPut = 1;
    const before = Number((await cp()).archived_rev);
    const r = await relayOnce(arch, store, 'w1'); expect(r.failed).toBeGreaterThan(0); expect(Number((await cp()).archived_rev)).toBe(before);
    const rep = (await arch.query(`SELECT * FROM app.archive_continuity_report(interval '0 seconds')`)).rows.find(x => x.household_id === hh);
    expect(Number(rep.lag_revs)).toBe(3); expect(rep.lag_exceeded).toBe(true);
    await admin.query(`UPDATE app.outbox SET claimed_until = now() - interval '1 second' WHERE household_id=$1`, [hh]);   // lease expiry
    const r2 = await relayOnce(arch, store, 'w2'); expect(r2.failed).toBe(0); expect(Number((await cp()).archived_rev)).toBe(await head());
  });
  it('SYNC-ARCHIVE-012 crash after store write but before archive_complete: re-claim detects identical object and completes (idempotent)', async () => {
    const store = new InMemoryObjectStore(); await write(2, 'c');
    const claimed = (await arch.query(`SELECT * FROM app.archive_claim('crashy',100,interval '60 seconds')`)).rows;
    const from = Number(claimed[0].rev), to = Number(claimed[claimed.length - 1].rev);
    const { segmentName, encodeSegment } = await import('../src/archive/relay'); await store.putIfAbsent(segmentName(hh, from, to), encodeSegment(claimed));   // stored, then "crash"
    await admin.query(`UPDATE app.outbox SET claimed_until = now() - interval '1 second' WHERE household_id=$1`, [hh]);
    const r = await relayOnce(arch, store, 'w3'); expect(r.failed).toBe(0); expect(Number((await cp()).archived_rev)).toBe(await head());
    expect((await admin.query(`SELECT count(*)::int n FROM app.archive_segments WHERE household_id=$1 AND from_rev=$2`, [hh, from])).rows[0].n).toBe(1);
  });
  it('SYNC-ARCHIVE-013 a corrupted stored object is detected by verification and verified_rev does not advance past it', async () => {
    const store = new InMemoryObjectStore(); await write(2, 'd'); await relayOnce(arch, store, 'w4');
    const seg = (await admin.query(`SELECT object_name FROM app.archive_segments WHERE household_id=$1 AND verified_at IS NULL ORDER BY from_rev LIMIT 1`, [hh])).rows[0].object_name;
    store.corrupt.add(seg); const v = await verifyArchive(arch, store, hh);
    expect(v.bad).toEqual([seg]); expect(Number((await cp()).verified_rev)).toBeLessThan(await head());
  });
  it('SYNC-ARCHIVE-014 refuses to mark a differing pre-existing object as archived', async () => {
    const store = new InMemoryObjectStore(); await write(1, 'e');
    const claimed = (await arch.query(`SELECT * FROM app.archive_claim('x',100,interval '1 second')`)).rows;
    const { segmentName } = await import('../src/archive/relay'); const from = Number(claimed[0].rev), to = Number(claimed[claimed.length - 1].rev);
    await store.putIfAbsent(segmentName(hh, from, to), Buffer.from('tampered'));
    await admin.query(`UPDATE app.outbox SET claimed_until = now() - interval '1 second' WHERE household_id=$1`, [hh]);
    const before = Number((await cp()).archived_rev); const r = await relayOnce(arch, store, 'w5'); expect(r.failed).toBeGreaterThan(0); expect(Number((await cp()).archived_rev)).toBe(before);
  });
  it('SYNC-ARCHIVE-015 archive_complete without a generation is rejected (ack is not stored)', async () => {
    await expect(arch.query(`SELECT app.archive_complete('w','o','', '[]'::jsonb)`)).rejects.toThrow(/generation/);
  });
  it('SYNC-ARCHIVE-016 contiguousRuns splits holes (checkpoint must not skip a missing rev)', () => {
    const mk = (n: number) => ({ rev: String(n) } as any);
    expect(contiguousRuns([mk(1), mk(2), mk(4), mk(5), mk(7)]).map(r => r.map(x => x.rev).join(','))).toEqual(['1,2', '4,5', '7']);
  });
  it('SYNC-ARCHIVE-017 hole in archive: checkpoint stays before the hole', async () => {
    const hh2 = await mkHousehold(admin, sync, 'uid_arch_00002'); const e = await epochOf(admin, hh2);
    for (let i = 0; i < 4; i++) await asUser(app, 'uid_arch_00002', c => tx(c, hh2, `h${i}`, 1, e));
    const rows = (await admin.query(`SELECT rev FROM app.change_journal WHERE household_id=$1 ORDER BY rev`, [hh2])).rows.map(r => Number(r.rev));
    const seg = async (a: number, b: number) => arch.query(`SELECT app.archive_complete('w','o${a}','g${a}',$1::jsonb)`, [JSON.stringify([{ household_id: hh2, from_rev: a, to_rev: b, sha256: sha256(String(a)), bytes: 1 }])]);
    await seg(rows[2], rows[3]); expect(Number((await admin.query(`SELECT archived_rev FROM app.archive_checkpoint WHERE household_id=$1`, [hh2])).rows[0].archived_rev)).toBe(0);
    const rep = (await arch.query(`SELECT * FROM app.archive_continuity_report()`)).rows.find(x => x.household_id === hh2); expect(rep.has_gap).toBe(true);
    await seg(rows[0], rows[1]); expect(Number((await admin.query(`SELECT archived_rev FROM app.archive_checkpoint WHERE household_id=$1`, [hh2])).rows[0].archived_rev)).toBe(rows[3]);
  });
});
