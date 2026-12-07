import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, browserLocalPersistence, setPersistence } from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager,
  disableNetwork,
  enableNetwork
} from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';

const resolvedAuthDomain =
  typeof window !== 'undefined' && window.location.hostname === 'cal2save.web.app'
    ? 'cal2save.web.app'
    : 'cal2save.firebaseapp.com';

const firebaseConfig = {
  apiKey: "AIzaSyCawJYZn6tG-rZ_cZg5w-MuP79OnoGqxIw",
  authDomain: resolvedAuthDomain,
  projectId: "cal2save",
  storageBucket: "cal2save.firebasestorage.app",
  messagingSenderId: "783416107813",
  appId: "1:783416107813:web:8dda1a072a641cc84f30cc"
};

// Initialize or reuse existing Firebase app
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

const auth = getAuth(app);

// Enable persistent offline IndexedDB cache for Firestore so all queries & reads
// resolve instantaneously from local disk even with zero or weak internet reception!
let db: ReturnType<typeof getFirestore>;
try {
  if (typeof window !== 'undefined') {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    });
  } else {
    db = getFirestore(app);
  }
} catch {
  db = getFirestore(app);
}

const functions = getFunctions(app, 'europe-west1');
const storage = getStorage(app);

// Enable persistent local auth session in browser
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('Firebase persistence setup notice:', err);
  });
}

export async function pauseFirestoreNetwork(): Promise<void> {
  try {
    await disableNetwork(db);
  } catch {
    // ignore if already disabled
  }
}

export async function resumeFirestoreNetwork(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // ignore if already enabled
  }
}

export { app, auth, db, functions, storage };
