/**
 * Safe merge of the synced lists that live in users/{uid}/data/finances
 * (goals, shifts, paymentCards, sharedBudgets, customCategories).
 *
 * Before this file the first snapshot after login merged each list by LENGTH
 * (`cloud.length >= local.length ? cloud : local`). That silently dropped an edit that had
 * not reached the cloud yet (same number of goals -> cloud copy won) and resurrected items
 * deleted on another device. Now every item is merged by its key:
 *  - the copy with the newer `updatedAt` wins;
 *  - equal times (e.g. legacy items without `updatedAt`) -> `tieWinner` decides;
 *  - an item that exists on one side only is kept, unless a tombstone at least as new deletes it.
 *
 * Tombstones are stored inside the existing `deletedTransactionIds` array (the Firestore rules
 * only allow a fixed set of fields on the finances document) with a prefix that can never
 * collide with a transaction id: `~del:<kind>:<key>@<ISO time>`.
 *
 * Pure functions only (no React / Firebase) so they can be unit tested.
 */

export type SyncListKind = 'goal' | 'shift' | 'card' | 'budget' | 'category';

export const LIST_TOMBSTONE_PREFIX = '~del:';
export const MAX_TX_TOMBSTONES = 200;
export const MAX_LIST_TOMBSTONES = 250; // 200 + 250 stays under the rules limit of 500 entries

const normalizeName = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** Stable identity of an item inside its list. Empty string = not a valid item. */
export function listItemKey(kind: SyncListKind, item: any): string {
  if (!item || typeof item !== 'object') return '';
  switch (kind) {
    case 'budget':
      return normalizeName(item.category);
    case 'category':
      return normalizeName(item.name);
    default:
      return item.id === undefined || item.id === null || item.id === '' ? '' : String(item.id);
  }
}

/** Milliseconds of an item's updatedAt (ISO string or number). Missing/invalid = 0 (legacy data). */
export function itemTime(item: any): number {
  const v = item?.updatedAt;
  if (typeof v === 'number' && isFinite(v)) return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return isNaN(t) ? 0 : t;
  }
  return 0;
}

export function isListTombstone(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(LIST_TOMBSTONE_PREFIX);
}

export function listTombstone(kind: SyncListKind, key: string | number, atIso: string): string {
  const k = kind === 'budget' || kind === 'category' ? normalizeName(String(key)) : String(key);
  return `${LIST_TOMBSTONE_PREFIX}${kind}:${k}@${atIso}`;
}

function parseOne(id: string): { mapKey: string; at: number } | null {
  if (!isListTombstone(id)) return null;
  const body = id.slice(LIST_TOMBSTONE_PREFIX.length);
  const at = body.lastIndexOf('@');
  if (at <= 0) return null;
  const mapKey = body.slice(0, at);
  const time = Date.parse(body.slice(at + 1));
  if (!mapKey.includes(':') || isNaN(time)) return null;
  return { mapKey, at: time };
}

/** `${kind}:${key}` -> time of the latest delete. */
export function parseListTombstones(ids: readonly unknown[] | undefined): Map<string, number> {
  const map = new Map<string, number>();
  (Array.isArray(ids) ? ids : []).forEach((id) => {
    if (typeof id !== 'string') return;
    const p = parseOne(id);
    if (!p) return;
    if ((map.get(p.mapKey) ?? -1) < p.at) map.set(p.mapKey, p.at);
  });
  return map;
}

/**
 * Dedupe and cap the combined tombstone array. Transaction ids and list tombstones are capped
 * separately so many transaction deletes can never push list tombstones out (or vice versa).
 * Only the latest tombstone per list item is kept.
 */
export function capDeletedIds(ids: readonly unknown[] | undefined): string[] {
  const all = Array.from(new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === 'string' && x.length > 0)));
  const txIds = all.filter((x) => !isListTombstone(x)).slice(-MAX_TX_TOMBSTONES);
  const latest = new Map<string, { id: string; at: number }>();
  all.forEach((x) => {
    const p = parseOne(x);
    if (!p) return;
    const cur = latest.get(p.mapKey);
    if (!cur || cur.at < p.at) latest.set(p.mapKey, { id: x, at: p.at });
  });
  const tombs = Array.from(latest.values())
    .sort((a, b) => a.at - b.at)
    .map((t) => t.id)
    .slice(-MAX_LIST_TOMBSTONES);
  return [...txIds, ...tombs];
}

export interface MergeListOptions {
  kind: SyncListKind;
  /** From parseListTombstones(combined deleted ids). */
  tombstones?: Map<string, number>;
  /** Who wins when both copies have the same updatedAt (legacy items have none). */
  tieWinner: 'local' | 'cloud';
}

export interface MergeListResult<T> {
  items: T[];
  /** True when the merged list is not what the cloud has (the cloud needs a push). */
  differsFromCloud: boolean;
}

function isDeleted(kind: SyncListKind, key: string, item: any, tombstones?: Map<string, number>): boolean {
  if (!tombstones) return false;
  const t = tombstones.get(`${kind}:${key}`);
  return t !== undefined && t >= itemTime(item);
}

/** Per-item merge of one synced list (see file header). */
export function mergeListById<T = any>(
  cloudList: readonly T[] | undefined,
  localList: readonly T[] | undefined,
  opts: MergeListOptions
): MergeListResult<T> {
  const { kind, tombstones, tieWinner } = opts;
  const cloud = (Array.isArray(cloudList) ? cloudList : []).filter((i) => listItemKey(kind, i) !== '');
  const local = (Array.isArray(localList) ? localList : []).filter((i) => listItemKey(kind, i) !== '');

  const localByKey = new Map<string, T>();
  local.forEach((i) => {
    const k = listItemKey(kind, i);
    if (!localByKey.has(k)) localByKey.set(k, i);
  });

  const seen = new Set<string>();
  const items: T[] = [];
  cloud.forEach((c) => {
    const k = listItemKey(kind, c);
    if (seen.has(k)) return;
    seen.add(k);
    const l = localByKey.get(k);
    let winner: T = c;
    if (l !== undefined) {
      const lt = itemTime(l);
      const ct = itemTime(c);
      winner = lt > ct ? l : ct > lt ? c : tieWinner === 'local' ? l : c;
    }
    if (!isDeleted(kind, k, winner, tombstones)) items.push(winner);
  });
  local.forEach((l) => {
    const k = listItemKey(kind, l);
    if (seen.has(k)) return;
    seen.add(k);
    if (!isDeleted(kind, k, l, tombstones)) items.push(l);
  });

  const differsFromCloud = !sameList(items, Array.isArray(cloudList) ? cloudList : []);
  return { items, differsFromCloud };
}

/** JSON with object keys sorted: Firestore returns map keys in its own order, so plain
 *  JSON.stringify would see a difference where there is none (and push on every login). */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v).sort().reduce((acc: any, key) => { acc[key] = (v as any)[key]; return acc; }, {})
      : v
  );
}

/** Same list content (used to avoid needless state updates / writes). */
export function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a === b) return true;
  try {
    return stableStringify(a) === stableStringify(b);
  } catch {
    return false;
  }
}

/**
 * Stamp `updatedAt` on items that were added or changed between `prev` and `next`, and
 * return the keys that were removed (to be tombstoned). Used for lists that pages set directly
 * (sharedBudgets), so every edit carries a time without changing each caller.
 */
export function stampListChanges<T = any>(
  kind: SyncListKind,
  prev: readonly T[],
  next: readonly T[],
  nowIso: string
): { items: T[]; removedKeys: string[] } {
  const prevByKey = new Map<string, any>();
  (prev || []).forEach((p) => {
    const k = listItemKey(kind, p);
    if (k) prevByKey.set(k, p);
  });
  const nextKeys = new Set<string>();
  const items = (next || []).map((n: any) => {
    const k = listItemKey(kind, n);
    if (!k) return n;
    nextKeys.add(k);
    const p = prevByKey.get(k);
    if (!p) return { ...n, updatedAt: nowIso };
    const { updatedAt: _a, ...pRest } = p || {};
    const { updatedAt: _b, ...nRest } = n || {};
    return sameList([pRest], [nRest]) ? n : { ...n, updatedAt: nowIso };
  });
  const removedKeys = Array.from(prevByKey.keys()).filter((k) => !nextKeys.has(k));
  return { items: items as T[], removedKeys };
}

// ---------------------------------------------------------------------------
// Save confirmation for any data in the finances document
// ---------------------------------------------------------------------------

export interface FinancesAckState {
  /** Time of the latest local change to the finances data (0 = none this session). */
  lastChangeAt: number;
  /** Latest change time included in a write the Firestore server acknowledged. */
  ackedChangeAt: number;
  /** The server answered at least once this session. */
  serverReady: boolean;
}

/**
 * Is a save that the user made at `sinceMs` stored on the server?
 *  - every local change so far has been acknowledged, and
 *  - a change was recorded at/after `sinceMs` (the user's change), or, when nothing changed
 *    (e.g. saving an unchanged form), the grace period passed and the server is reachable.
 */
export function isFinancesSaveAcked(s: FinancesAckState, sinceMs: number, nowMs: number, graceMs = 1000): boolean {
  if (s.ackedChangeAt < s.lastChangeAt) return false;
  if (s.lastChangeAt >= sinceMs) return true;
  return s.serverReady && nowMs - sinceMs >= graceMs;
}
