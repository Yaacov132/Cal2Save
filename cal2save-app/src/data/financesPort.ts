/**
 * Backend-neutral port for the finances document, sync tokens and the Apple Pay inbox (GCP migration V2 step 4).
 * TransactionContext talks only to this; Firestore implements it today (repos/financesRepo.ts), SQL Connect later.
 * No Firebase imports here so the helpers stay unit-testable.
 */
export interface FinancesSnapshot {
  exists: boolean;
  /** the document body; undefined when it does not exist */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any> | undefined;
  fromCache: boolean;
  hasPendingWrites: boolean;
}
export interface InboxItem {
  id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
}

export interface FinancesRepo {
  /** Live updates of users/{uid}/data/finances (metadata changes included, see FINANCES_LISTENER_OPTIONS). */
  subscribeFinances(uid: string, onSnapshot: (s: FinancesSnapshot) => void, onError: (e: unknown) => void): () => void;
  /** Resolves only after the backend acknowledged the write. merge defaults to false (replace). */
  writeFinances(uid: string, payload: Record<string, unknown>, opts?: { merge?: boolean }): Promise<void>;
  /** users/{uid}.syncToken, or null when the profile or field is missing. */
  getSyncToken(uid: string): Promise<string | null>;
  saveSyncToken(uid: string, token: string): Promise<void>;
  /** api_tokens/{token}: lets the server-side ingestion resolve token -> uid. */
  activateApiToken(token: string, uid: string): Promise<void>;
  revokeApiToken(token: string, uid: string): Promise<void>;
  /** Newly added Apple Pay inbox items for this token; the handler is awaited per delivery. */
  subscribeInbox(token: string, onAdded: (items: InboxItem[]) => Promise<void>, onError: (e: unknown) => void): () => void;
  deleteInboxItem(id: string): Promise<void>;
  /** Account deletion (client-side fallback path). */
  deleteFinances(uid: string): Promise<void>;
}

export const financesDocPath = (uid: string) => `users/${uid}/data/finances`;

interface RawDocSnapshot {
  exists(): boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data(): any;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
export function normalizeDocSnapshot(snap: RawDocSnapshot): FinancesSnapshot {
  const exists = snap.exists();
  return { exists, data: exists ? snap.data() : undefined, fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites };
}

interface RawQuerySnapshot {
  empty: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  docChanges(): Array<{ type: string; doc: { id: string; data(): any } }>;
}
export function addedInboxItems(snap: RawQuerySnapshot): InboxItem[] {
  if (snap.empty) return [];
  return snap.docChanges().filter(c => c.type === 'added').map(c => ({ id: c.doc.id, data: c.doc.data() }));
}
