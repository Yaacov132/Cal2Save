/**
 * Data-access boundary for the customer profile document.
 * UI/lib code must go through this interface; only the implementation knows the backend (Firestore today, Postgres later).
 * Behaviour is intentionally identical to the previous inline Firestore calls (raw document in/out, timeouts handled by the caller).
 */
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export const CUSTOMER_PROFILE_DOC = 'customerProfile';

export interface CustomerProfileRepo {
  /** Returns the raw stored document or null when it does not exist. May reject (network). */
  read(uid: string): Promise<Record<string, unknown> | null>;
  /** Full overwrite (not merge), so cleared answers disappear in the backend too. */
  write(uid: string, data: Record<string, unknown>): Promise<void>;
  remove(uid: string): Promise<void>;
}

export const firestoreCustomerProfileRepo: CustomerProfileRepo = {
  async read(uid) {
    const snap = await getDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  },
  async write(uid, data) {
    await setDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC), { ...data, userId: uid });
  },
  async remove(uid) {
    await deleteDoc(doc(db, 'users', uid, 'data', CUSTOMER_PROFILE_DOC));
  },
};

let active: CustomerProfileRepo = firestoreCustomerProfileRepo;
export const customerProfileRepo = (): CustomerProfileRepo => active;
/** test seam / future backend switch */
export function setCustomerProfileRepo(r: CustomerProfileRepo) { active = r; }
