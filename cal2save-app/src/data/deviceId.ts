/**
 * Stable per-install device id (GCP migration V2 step 4). Sent with every write so the server can attribute changes
 * and report app versions per device. Random, not derived from hardware, never shown to other users.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEVICE_ID_KEY = 'c2s.deviceId.v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `store` null = no storage (SSR / blocked): the id is then stable for this session only. */
export function createDeviceIdProvider(store: KeyValueStore | null, genUuid: () => string): () => string {
  let cached: string | null = null;
  return () => {
    if (cached) return cached;
    let id: string | null = null;
    try { const stored = store?.getItem(DEVICE_ID_KEY) ?? null; if (stored && UUID_RE.test(stored)) id = stored; } catch { /* unreadable storage: fall through */ }
    if (!id) {
      id = genUuid();
      try { store?.setItem(DEVICE_ID_KEY, id); } catch { /* keep it in memory; the next start gets a new id, which is harmless */ }
    }
    cached = id;
    return id;
  };
}

/** Browser/Capacitor default. Safe to import on the server: returns an in-memory id there. */
export function defaultDeviceId(): string {
  if (!defaultProvider) {
    let store: KeyValueStore | null = null;
    try { store = typeof window !== 'undefined' ? window.localStorage : null; } catch { store = null; }
    defaultProvider = createDeviceIdProvider(store, () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : fallbackUuid()));
  }
  return defaultProvider();
}
let defaultProvider: (() => string) | null = null;

function fallbackUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); });
}
