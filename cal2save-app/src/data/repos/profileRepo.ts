/**
 * Data-access boundary for the user's root profile document users/{uid} (name, email flags, advisor flags, sync token...).
 * Behaviour is identical to the previous inline Firestore calls in AuthContext. `usernames/*` (pre-login lookups, decision D19)
 * and the advisor directory `advisors/*` are NOT part of this repo and stay where they are.
 */
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface ProfileRepo {
  /** The raw stored profile, or null when it does not exist. May reject (network). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  read(uid: string): Promise<Record<string, any> | null>;
  /** merge=true updates only the given fields; without it the document is replaced. Resolves after the backend acknowledged. */
  write(uid: string, data: object, opts?: { merge?: boolean }): Promise<void>;
  remove(uid: string): Promise<void>;
}

export const firestoreProfileRepo: ProfileRepo = {
  async read(uid) {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? snap.data() : null;
  },
  async write(uid, data, opts) {
    const ref = doc(db, 'users', uid);
    const payload = data as Record<string, unknown>;
    if (opts?.merge) await setDoc(ref, payload, { merge: true });
    else await setDoc(ref, payload);
  },
  async remove(uid) {
    await deleteDoc(doc(db, 'users', uid));
  },
};

let active: ProfileRepo = firestoreProfileRepo;
export const profileRepo = (): ProfileRepo => active;
/** test seam / future backend switch */
export function setProfileRepo(r: ProfileRepo) { active = r; }
