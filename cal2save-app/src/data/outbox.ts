/**
 * Durable client write outbox (GCP migration V2 step 4).
 * A write is "saved" only after the server acknowledged it (see SaveConfirmOverlay). Until then it stays here, in order,
 * with a stable opId that the server uses as its idempotency key (event_id), so retrying is always safe.
 * Result codes mirror app.sc_apply_change (migration/db/migrations/0005_sql_connect.sql).
 *
 *   ok (applied | duplicate)                          -> done, removed
 *   FROZEN | STALE_EPOCH | ROUTED_TO_FIRESTORE | RETRY | NETWORK | any unknown code
 *                                                     -> keep, stop THIS household's queue (order is preserved), retry later
 *   CONFLICT | GONE | INVALID | FORBIDDEN | NOT_FOUND | UNEXPECTED_STATUS
 *                                                     -> final: moved to rejected (with the server detail) and the queue continues
 * Unknown codes are never final: a newer server must not make an older app drop the user's data.
 */
import type { KeyValueStore } from './deviceId';

export const OUTBOX_MAX_ITEMS = 5000;
const MAX_REJECTED = 200;
const FORMAT_VERSION = 1;

export type OutboxOp = 'create' | 'update' | 'delete';

export interface OutboxItem {
  opId: string;
  householdId: string;
  entity: string;
  entityId: string;
  op: OutboxOp;
  payload: Record<string, unknown> | null;
  /** the entity's rev this change is based on (null for create) */
  baseRev: number | null;
  deviceId: string;
  clientTs: string;
  attempts: number;
  lastCode?: string;
}
export type NewOutboxItem = Omit<OutboxItem, 'opId' | 'clientTs' | 'attempts' | 'lastCode'>;

export interface RejectedItem extends OutboxItem { code: string; detail?: unknown; rejectedAt: string }

export type SendResult =
  | { ok: true; status?: string; rev?: number; [k: string]: unknown }
  | { ok: false; code: string; [k: string]: unknown };
type FailResult = { ok: false; code: string; [k: string]: unknown };
export type Sender = (item: OutboxItem) => Promise<SendResult>;

export interface FlushResult {
  sent: number;
  rejected: number;
  /** first retryable failure, if any household is still blocked */
  blocked?: { householdId: string; code: string };
  /** the caller should reload the household route (STALE_EPOCH / ROUTED_TO_FIRESTORE) before the next flush */
  needsRouteRefresh: boolean;
}

const FINAL_CODES: ReadonlySet<string> = new Set(['CONFLICT', 'GONE', 'INVALID', 'FORBIDDEN', 'NOT_FOUND', 'UNEXPECTED_STATUS']);
const ROUTE_REFRESH_CODES: ReadonlySet<string> = new Set(['STALE_EPOCH', 'ROUTED_TO_FIRESTORE']);

export interface OutboxOptions {
  store: KeyValueStore;
  /** storage key, normally per signed-in user: `c2s.outbox.v1.<uid>` */
  key: string;
  genId: () => string;
  now: () => string;
  maxItems?: number;
}

export function createOutbox(opts: OutboxOptions) {
  const max = opts.maxItems ?? OUTBOX_MAX_ITEMS;
  let items: OutboxItem[] = [];
  let rejected: RejectedItem[] = [];
  let running: Promise<FlushResult> | null = null;

  function load() {
    let raw: string | null = null;
    try { raw = opts.store.getItem(opts.key); } catch { raw = null; }
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== FORMAT_VERSION || !Array.isArray(parsed.items) || !Array.isArray(parsed.rejected)) throw new Error('unknown format');
      items = parsed.items; rejected = parsed.rejected;
    } catch {
      // never destroy what we cannot read: keep it for support/recovery and start clean
      try { opts.store.setItem(`${opts.key}.corrupt.${Date.parse(opts.now()) || 0}`, raw); } catch { /* nothing more we can do */ }
      items = []; rejected = [];
    }
  }
  /** throws when the state cannot be persisted: the caller must then NOT show "saved" */
  function persist() { opts.store.setItem(opts.key, JSON.stringify({ v: FORMAT_VERSION, items, rejected })); }
  load();

  function enqueue(n: NewOutboxItem): OutboxItem {
    if (items.length >= max) throw new Error('outbox_full');
    const item: OutboxItem = { ...n, opId: opts.genId(), clientTs: opts.now(), attempts: 0 };
    const before = items;
    items = [...items, item];
    try { persist(); } catch (e) { items = before; throw e; }
    return item;
  }

  async function run(send: Sender): Promise<FlushResult> {
    const res: FlushResult = { sent: 0, rejected: 0, needsRouteRefresh: false };
    const blockedHouseholds = new Set<string>();
    for (;;) {
      const next = items.find(i => !blockedHouseholds.has(i.householdId));
      if (!next) break;
      let r: SendResult;
      try { r = await send(next); } catch { r = { ok: false, code: 'NETWORK' }; }
      if (r.ok) {
        items = items.filter(i => i.opId !== next.opId);
        const rev = typeof r.rev === 'number' ? r.rev : null;
        if (rev !== null) items = items.map(i => i.householdId === next.householdId && i.entity === next.entity && i.entityId === next.entityId && i.op !== 'create' ? { ...i, baseRev: rev } : i);
        res.sent++;
      } else if (FINAL_CODES.has((r as FailResult).code)) {
        items = items.filter(i => i.opId !== next.opId);
        const detail: Record<string, unknown> = { ...r };
        delete detail.ok; delete detail.code;
        rejected = [...rejected, { ...next, attempts: next.attempts + 1, lastCode: (r as FailResult).code, code: (r as FailResult).code, detail, rejectedAt: opts.now() }].slice(-MAX_REJECTED);
        res.rejected++;
      } else {
        const code = (r as FailResult).code;
        items = items.map(i => (i.opId === next.opId ? { ...i, attempts: i.attempts + 1, lastCode: code } : i));
        blockedHouseholds.add(next.householdId);
        if (!res.blocked) res.blocked = { householdId: next.householdId, code };
        if (ROUTE_REFRESH_CODES.has(code)) res.needsRouteRefresh = true;
      }
      try { persist(); } catch { /* the acknowledged state is in memory; a failed persist must not stop sending */ }
    }
    return res;
  }

  function flush(send: Sender): Promise<FlushResult> {
    if (!running) running = run(send).finally(() => { running = null; });
    return running;
  }

  return {
    enqueue,
    flush,
    pending: (): OutboxItem[] => items.slice(),
    rejected: (): RejectedItem[] => rejected.slice(),
    dismissRejected(opIds: string[]) { const s = new Set(opIds); rejected = rejected.filter(r => !s.has(r.opId)); try { persist(); } catch { /* best effort */ } },
  };
}
export type Outbox = ReturnType<typeof createOutbox>;
