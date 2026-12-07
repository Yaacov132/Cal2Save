import { createHash } from 'node:crypto';
export type Entity = { entity: string; id: string; data: Record<string, unknown> };
export type Diff = { kind: 'missing_in_target' | 'missing_in_source' | 'mismatch' | 'tombstoned_in_source'; entity: string; id: string; fields?: string[] };

/** stable stringify: sorted keys, numbers normalised to 2-decimals for money fields, null/undefined treated as absent */
export function canonical(v: unknown, moneyFields: ReadonlySet<string> = MONEY): string {
  const walk = (x: unknown, key?: string): unknown => {
    if (x === null || x === undefined) return undefined;
    if (typeof x === 'number' || (typeof x === 'string' && key && moneyFields.has(key) && /^-?\d+(\.\d+)?$/.test(x))) return key && moneyFields.has(key) ? Number(Number(x).toFixed(2)) : x;
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(i => walk(i));
    if (typeof x === 'object') { const o: Record<string, unknown> = {}; for (const k of Object.keys(x as object).sort()) { const w = walk((x as any)[k], k); if (w !== undefined) o[k] = w; } return o; }
    return x;
  };
  return JSON.stringify(walk(v));
}
export const MONEY: ReadonlySet<string> = new Set(['amount', 'monthly_limit', 'target_amount', 'saved_amount', 'total', 'rate', 'budget', 'total_remaining', 'monthly_payment', 'original_amount']);
export const hashOf = (e: Entity, fields: string[]) => createHash('sha256').update(canonical(Object.fromEntries(fields.map(f => [f, e.data[f]])))).digest('hex');

/** record-level comparison on the closed field list; tombstoned ids are an *explained* difference, everything else is not */
export function reconcile(source: Entity[], target: Entity[], fieldsOf: (entity: string) => string[], tombstones: Set<string> = new Set()) {
  const key = (e: { entity: string; id: string }) => `${e.entity}/${e.id}`;
  const t = new Map(target.map(e => [key(e), e])); const s = new Map(source.map(e => [key(e), e])); const diffs: Diff[] = [];
  for (const [k, se] of s) {
    const te = t.get(k);
    if (!te) { diffs.push({ kind: tombstones.has(k) ? 'tombstoned_in_source' : 'missing_in_target', entity: se.entity, id: se.id }); continue; }
    const f = fieldsOf(se.entity); const bad = f.filter(x => canonical({ [x]: se.data[x] }) !== canonical({ [x]: te.data[x] }));
    if (bad.length) diffs.push({ kind: 'mismatch', entity: se.entity, id: se.id, fields: bad });
  }
  for (const [k, te] of t) if (!s.has(k)) diffs.push({ kind: tombstones.has(k) ? 'tombstoned_in_source' : 'missing_in_source', entity: te.entity, id: te.id });
  const explained = diffs.filter(d => d.kind === 'tombstoned_in_source').length;
  return { total: diffs.length, explained, unexplained: diffs.length - explained, diffs };
}

/** rebuilds entity state purely from journal rows (what Replay/rollback does); order is by rev, never by device time */
export function replayJournal(rows: { rev: string | number; entity: string; entity_id: string; op: string; payload: Record<string, unknown> }[]) {
  const state = new Map<string, Entity>(); const dead = new Set<string>();
  for (const r of [...rows].sort((a, b) => Number(a.rev) - Number(b.rev))) {
    const k = `${r.entity}/${r.entity_id}`;
    if (dead.has(k)) continue;                                   // permanent tombstone
    if (r.op === 'delete') { state.delete(k); dead.add(k); continue; }
    const cur = state.get(k); state.set(k, { entity: r.entity, id: r.entity_id, data: { ...(cur?.data ?? {}), ...r.payload } });
  }
  return { state: [...state.values()], tombstones: dead };
}
