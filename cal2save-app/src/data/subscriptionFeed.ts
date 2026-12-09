/**
 * Subscription feed (GCP migration V2 step 4). The listener that used to live inline in SubscriptionContext,
 * now behind a repo port so the backend (Firestore today, SQL Connect `subscribe` later) can change without touching the UI.
 * Behaviour is identical to the previous inline onSnapshot code:
 *   document exists   -> show it, loading ends
 *   document missing  -> ask the server to initialise the trial, show the result, loading ends
 *   listener error    -> warn, fall back to the same server call
 * One addition: answers that arrive after stop() (user switched / signed out) are ignored instead of overwriting the next user's state.
 */
import type { UserSubscription } from '../types/subscription';

export interface SubscriptionHandlers {
  /** null = the subscription document does not exist yet */
  onData(sub: UserSubscription | null): void;
  onError(err: unknown): void;
}
export interface SubscriptionRepo {
  /** Live updates for the user's subscription. Returns the unsubscribe function. */
  subscribe(uid: string, handlers: SubscriptionHandlers): () => void;
}

export interface SubscriptionFeedDeps {
  setSubscription(sub: UserSubscription | null): void;
  setLoading(loading: boolean): void;
  fetchServerSubscriptionStatus(): Promise<UserSubscription | null>;
  warn?(message: string, err: unknown): void;
}

export function startSubscriptionFeed(repo: SubscriptionRepo, uid: string, deps: SubscriptionFeedDeps): () => void {
  let stopped = false;
  const fromServer = () => {
    deps.fetchServerSubscriptionStatus().then(sub => {
      if (stopped) return;
      if (sub) deps.setSubscription(sub);
      deps.setLoading(false);
    });
  };
  const unsubscribe = repo.subscribe(uid, {
    onData(sub) {
      if (stopped) return;
      if (sub) { deps.setSubscription(sub); deps.setLoading(false); }
      else fromServer();      // document does not exist yet -> initialise the trial on the server
    },
    onError(err) {
      if (stopped) return;
      (deps.warn ?? console.warn)('Subscription listener error:', err);
      fromServer();           // fallback to the server callable
    },
  });
  return () => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
  };
}
