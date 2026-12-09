/**
 * Which backend does a household talk to? (GCP migration V2 §routing; server side: app.household_routing + app.apply_change)
 * The client mirrors the server rules so it never writes to the wrong backend while a migration step runs:
 *   - no routing info at all (today, or never migrated) -> Firestore: NO behaviour change for the current app;
 *   - a route that is present but invalid/unknown -> HOLD (queue in the outbox), never guess a backend;
 *   - FREEZE / DRAIN / ROLLBACK_FREEZE / REPLAY / VERIFY -> HOLD;
 *   - Postgres only for backend=postgres + state=PG_ACTIVE, together with the route epoch the server checks.
 */
export type Backend = 'firestore' | 'postgres';
export type RouteState = 'FS_ACTIVE' | 'PREPARING' | 'FREEZE' | 'DRAIN' | 'PG_ACTIVE' | 'ROLLBACK_FREEZE' | 'REPLAY' | 'VERIFY';

export interface Route { backend: Backend; state: RouteState; epoch: number; cutoverRev?: number }

export type WriteTarget =
  | { kind: 'firestore' }
  | { kind: 'postgres'; epoch: number }
  | { kind: 'hold'; reason: 'migration_step' | 'invalid_route' };

const STATES: ReadonlySet<string> = new Set(['FS_ACTIVE', 'PREPARING', 'FREEZE', 'DRAIN', 'PG_ACTIVE', 'ROLLBACK_FREEZE', 'REPLAY', 'VERIFY']);

/** Accepts the server shape ({backend,state,epoch,cutover_rev}); returns null when it is not a valid route. */
export function parseRoute(raw: unknown): Route | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.backend !== 'firestore' && r.backend !== 'postgres') return null;
  if (typeof r.state !== 'string' || !STATES.has(r.state)) return null;
  if (typeof r.epoch !== 'number' || !Number.isInteger(r.epoch) || r.epoch < 1) return null;
  const cutover = r.cutover_rev ?? r.cutoverRev;
  const route: Route = { backend: r.backend, state: r.state as RouteState, epoch: r.epoch };
  if (typeof cutover === 'number' && Number.isFinite(cutover)) route.cutoverRev = cutover;
  return route;
}

export function decideWrite(raw: unknown): WriteTarget {
  if (raw === null || raw === undefined) return { kind: 'firestore' };
  const route = parseRoute(raw);
  if (!route) return { kind: 'hold', reason: 'invalid_route' };
  if (route.backend === 'firestore') {
    if (route.state === 'FS_ACTIVE' || route.state === 'PREPARING') return { kind: 'firestore' };
    if (route.state === 'FREEZE' || route.state === 'DRAIN') return { kind: 'hold', reason: 'migration_step' };
    return { kind: 'hold', reason: 'invalid_route' };            // e.g. firestore + PG_ACTIVE can not exist on the server
  }
  if (route.state === 'PG_ACTIVE') return { kind: 'postgres', epoch: route.epoch };
  if (route.state === 'ROLLBACK_FREEZE' || route.state === 'REPLAY' || route.state === 'VERIFY') return { kind: 'hold', reason: 'migration_step' };
  return { kind: 'hold', reason: 'invalid_route' };
}

/** Reads are safe against either backend, so an unknown route reads Firestore (today's behaviour). */
export function decideRead(raw: unknown): Backend {
  const route = parseRoute(raw);
  return route && route.backend === 'postgres' ? 'postgres' : 'firestore';
}
