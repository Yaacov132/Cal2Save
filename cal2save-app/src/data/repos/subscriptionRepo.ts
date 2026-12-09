/**
 * Firestore implementation of the subscription port (see ../subscriptionFeed.ts). Read-only: the document is written
 * only by Cloud Functions (billing/Tranzila/store receipts), never by the client.
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { UserSubscription } from '@/types/subscription';
import type { SubscriptionRepo } from '../subscriptionFeed';

export type { SubscriptionRepo, SubscriptionHandlers } from '../subscriptionFeed';

export const firestoreSubscriptionRepo: SubscriptionRepo = {
  subscribe(uid, handlers) {
    return onSnapshot(
      doc(db, 'subscriptions', uid),
      snap => handlers.onData(snap.exists() ? (snap.data() as UserSubscription) : null),
      err => handlers.onError(err),
    );
  },
};

let active: SubscriptionRepo = firestoreSubscriptionRepo;
export const subscriptionRepo = (): SubscriptionRepo => active;
/** test seam / future backend switch */
export function setSubscriptionRepo(r: SubscriptionRepo) { active = r; }
