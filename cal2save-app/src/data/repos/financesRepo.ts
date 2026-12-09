/** Firestore implementation of FinancesRepo. Every call is the exact Firestore call TransactionContext used to make inline. */
import { doc, getDoc, setDoc, collection, query, where, onSnapshot, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { FINANCES_LISTENER_OPTIONS } from '@/lib/tripExpenses';
import { normalizeDocSnapshot, addedInboxItems } from '../financesPort';
import type { FinancesRepo } from '../financesPort';

export type { FinancesRepo, FinancesSnapshot, InboxItem } from '../financesPort';

export const firestoreFinancesRepo: FinancesRepo = {
  subscribeFinances(uid, onSnap, onError) {
    return onSnapshot(doc(db, 'users', uid, 'data', 'finances'), FINANCES_LISTENER_OPTIONS, snap => onSnap(normalizeDocSnapshot(snap)), onError);
  },
  async writeFinances(uid, payload, opts) {
    const ref = doc(db, 'users', uid, 'data', 'finances');
    if (opts?.merge) await setDoc(ref, payload, { merge: true });
    else await setDoc(ref, payload);
  },
  async getSyncToken(uid) {
    const userDoc = await getDoc(doc(db, 'users', uid));
    const token = userDoc.exists() ? userDoc.data()?.syncToken : null;
    return typeof token === 'string' ? token : null;
  },
  async saveSyncToken(uid, token) {
    await setDoc(doc(db, 'users', uid), { syncToken: token }, { merge: true });
  },
  async activateApiToken(token, uid) {
    await setDoc(doc(db, 'api_tokens', token), { uid, active: true, createdAt: new Date().toISOString() }, { merge: true });
  },
  async revokeApiToken(token, uid) {
    await setDoc(doc(db, 'api_tokens', token), { uid, active: false, revokedAt: new Date().toISOString() }, { merge: true });
  },
  subscribeInbox(token, onAdded, onError) {
    const q = query(collection(db, 'apple_pay_inbox'), where('token', '==', token));
    return onSnapshot(q, async snapshot => {
      const items = addedInboxItems(snapshot);
      if (items.length) await onAdded(items);
    }, onError);
  },
  async deleteInboxItem(id) {
    await deleteDoc(doc(db, 'apple_pay_inbox', id));
  },
  async deleteFinances(uid) {
    await deleteDoc(doc(db, 'users', uid, 'data', 'finances'));
  },
};

let active: FinancesRepo = firestoreFinancesRepo;
export const financesRepo = (): FinancesRepo => active;
/** test seam / future backend switch */
export function setFinancesRepo(r: FinancesRepo) { active = r; }
