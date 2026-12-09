/**
 * Data-access boundary for the small per-user documents users/{uid}/data/{name} that have no listener
 * (mortgage, portfolio, wishlist). Behaviour is identical to the previous inline Firestore calls:
 * read = one get (cache or server), write = set (merge only when asked), remove = delete; all resolve after the backend acknowledged.
 * The customer profile has its own repo (customerProfileRepo.ts) and the finances document has financesRepo.
 */
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export type UserDataName = 'mortgage' | 'portfolio' | 'wishlist';

export interface UserDataRepo {
  /** The raw stored document, or null when it does not exist. May reject (network). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  read(uid: string, name: UserDataName): Promise<Record<string, any> | null>;
  write(uid: string, name: UserDataName, data: Record<string, unknown>, opts?: { merge?: boolean }): Promise<void>;
  remove(uid: string, name: UserDataName): Promise<void>;
}

export const firestoreUserDataRepo: UserDataRepo = {
  async read(uid, name) {
    const snap = await getDoc(doc(db, 'users', uid, 'data', name));
    return snap.exists() ? snap.data() : null;
  },
  async write(uid, name, data, opts) {
    const ref = doc(db, 'users', uid, 'data', name);
    if (opts?.merge) await setDoc(ref, data, { merge: true });
    else await setDoc(ref, data);
  },
  async remove(uid, name) {
    await deleteDoc(doc(db, 'users', uid, 'data', name));
  },
};

let active: UserDataRepo = firestoreUserDataRepo;
export const userDataRepo = (): UserDataRepo => active;
/** test seam / future backend switch */
export function setUserDataRepo(r: UserDataRepo) { active = r; }
