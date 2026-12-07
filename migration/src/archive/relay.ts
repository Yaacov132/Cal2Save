import type { Client } from 'pg';
import { type ObjectStore, ObjectExistsError, sha256 } from './objectStore';

export interface ClaimedRow { household_id: string; rev: string; event_id: string; entity: string; entity_id: string; op: string; payload: unknown; base_rev: string | null; source: string; actor_uid: string | null; server_ts: Date; fs_update_time: Date | null }
export interface RelayResult { claimed: number; archived: number; segments: number; failed: number }

/** split one household's claimed revs into contiguous runs (the DB only advances the checkpoint over contiguous runs) */
export function contiguousRuns(rows: ClaimedRow[]): ClaimedRow[][] {
  const runs: ClaimedRow[][] = [];
  for (const r of [...rows].sort((a, b) => Number(a.rev) - Number(b.rev))) {
    const last = runs[runs.length - 1];
    if (last && Number(last[last.length - 1].rev) + 1 === Number(r.rev)) last.push(r); else runs.push([r]);
  }
  return runs;
}
export const segmentName = (hh: string, from: number, to: number) => `journal/${hh}/${String(from).padStart(12, '0')}-${String(to).padStart(12, '0')}.ndjson`;
export function encodeSegment(rows: ClaimedRow[]): Buffer { return Buffer.from(rows.map(r => JSON.stringify(r)).join('\n') + '\n', 'utf8'); }

/**
 * One relay pass: claim -> write NDJSON to the vault (create-only) -> archive_complete ONLY after the store returned a generation.
 * A crash between the store write and archive_complete is safe: the lease expires, the same range is re-claimed, putIfAbsent
 * reports "exists", the relay re-reads the object, compares sha256 and then completes with the existing generation.
 */
export async function relayOnce(db: Client, store: ObjectStore, worker: string, limit = 500): Promise<RelayResult> {
  const res: RelayResult = { claimed: 0, archived: 0, segments: 0, failed: 0 };
  const { rows } = await db.query<ClaimedRow>('SELECT * FROM app.archive_claim($1,$2,interval \'60 seconds\')', [worker, limit]);
  res.claimed = rows.length;
  const byHh = new Map<string, ClaimedRow[]>();
  for (const r of rows) (byHh.get(r.household_id) ?? byHh.set(r.household_id, []).get(r.household_id)!).push(r);
  for (const [hh, list] of byHh) for (const run of contiguousRuns(list)) {
    const from = Number(run[0].rev), to = Number(run[run.length - 1].rev); const name = segmentName(hh, from, to); const body = encodeSegment(run); const digest = sha256(body);
    try {
      let generation: string;
      try { generation = (await store.putIfAbsent(name, body)).generation; }
      catch (e) {
        if (!(e instanceof ObjectExistsError)) throw e;
        const existing = await store.get(name);
        if (!existing || sha256(existing) !== digest) throw new Error(`existing object ${name} differs from the journal range: refusing to mark archived`);
        generation = (store as any).objects?.get(name)?.generation ?? 'existing';
      }
      await db.query('SELECT app.archive_complete($1,$2,$3,$4::jsonb)', [worker, name, generation, JSON.stringify([{ household_id: hh, from_rev: from, to_rev: to, sha256: digest, bytes: body.length }])]);
      res.archived += run.length; res.segments++;
    } catch { res.failed += run.length; }   // lease expires; the rows are retried by a later pass
  }
  return res;
}

/** independent verification: re-read each stored segment, recompute sha256 and compare with the one recorded in the DB */
export async function verifyArchive(db: Client, store: ObjectStore, household: string): Promise<{ verified: number; bad: string[] }> {
  const { rows } = await db.query('SELECT * FROM app.archive_unverified($1)', [household]);
  let verified = 0; const bad: string[] = [];
  for (const s of rows) {
    const data = await store.get(s.object_name);
    if (!data || sha256(data) !== s.sha256) { bad.push(s.object_name); break; }   // stop at the first bad segment: later ones must not be verified over a hole
    const ok = (await db.query('SELECT app.archive_mark_verified($1,$2,$3) ok', [household, s.from_rev, s.sha256])).rows[0].ok;
    if (ok) verified++;
  }
  return { verified, bad };
}
