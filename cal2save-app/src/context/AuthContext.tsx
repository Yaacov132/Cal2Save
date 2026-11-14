'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { 
  User, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  sendPasswordResetEmail,
  sendEmailVerification,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential
} from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export interface UserProfile {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  recoveryEmail?: string;
  emailVerified?: boolean;
  authProvider: 'firebase' | 'cloud_profile';
  role?: 'client' | 'advisor';
  isAdvisor?: boolean;
  advisorFirm?: string;
  advisorCode?: string;
  advisorPhone?: string;
  createdAt: string;
  lastLoginAt?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  firebaseUser: User | null;
  loading: boolean;
  authError: string | null;
  setAuthError: (err: string | null) => void;
  login: (identifier: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  register: (
    username: string, 
    pass: string, 
    email: string, 
    displayName?: string,
    advisorOptions?: {
      isAdvisor?: boolean;
      advisorFirm?: string;
      advisorCode?: string;
      advisorPhone?: string;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  resetPassword: (identifier: string) => Promise<{ success: boolean; error?: string }>;
  sendVerificationEmail: () => Promise<{ success: boolean; error?: string }>;
  reloadUser: () => Promise<void>;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  loginWithApple: () => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateDisplayName: (newName: string) => Promise<boolean>;
  updateAdvisorProfile: (options: {
    isAdvisor: boolean;
    advisorFirm?: string;
    advisorCode?: string;
    advisorPhone?: string;
  }) => Promise<boolean>;
  deleteAccount: (passwordConfirmation?: string) => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const ACTIVE_USER_STORAGE_KEY = 'c2s_active_user_session';
const SAVED_PROFILES_KEY = 'c2s_registered_cloud_profiles';

export function AuthProvider({ children }: { children: ReactNode }) {
  // Synchronously restore user from localStorage if in browser so there is ZERO flash of null user on refresh!
  const [user, setUser] = useState<UserProfile | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
        if (saved) return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // If we already restored a valid user session synchronously from localStorage, start loading as false
  // so there is zero blocking delay and the UI renders instantly!
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.uid) return false;
        }
      } catch {}
    }
    return true;
  });
  const [authError, setAuthError] = useState<string | null>(null);

  const buildDefaultAdvisorCode = (profile: Pick<UserProfile, 'uid' | 'username' | 'displayName' | 'advisorCode'>): string => {
    const existing = profile.advisorCode?.trim().toUpperCase();
    if (existing) return existing;
    const rawPrefix = (profile.displayName?.split(' ')[0] || profile.username || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const uidSuffix = profile.uid.slice(0, 4).toUpperCase();
    return rawPrefix ? `ADV-${rawPrefix}-${uidSuffix}` : `ADV-${profile.uid.slice(0, 6).toUpperCase()}`;
  };

  /**
   * Ensures an advisor profile has a valid, collision-free entry in /advisors/{advisorCode}
   * so any client can verify and join via that code.
   */
  const syncAdvisorDirectoryEntry = async (profile: UserProfile): Promise<UserProfile> => {
    if (!profile.isAdvisor) return profile;
    let targetCode = buildDefaultAdvisorCode(profile);
    const firmName = profile.advisorFirm?.trim() || (profile.displayName ? `${profile.displayName} - ייעוץ כלכלי` : 'ייעוץ פיננסי');

    try {
      const existingSnap = await getDoc(doc(db, 'advisors', targetCode));
      if (existingSnap.exists() && existingSnap.data()?.advisorUid && existingSnap.data()?.advisorUid !== profile.uid) {
        targetCode = `ADV-${profile.uid.slice(0, 6).toUpperCase()}`;
      }

      await setDoc(doc(db, 'advisors', targetCode), {
        advisorCode: targetCode,
        advisorUid: profile.uid,
        name: profile.displayName || firmName,
        firmName,
        email: profile.email || '',
        phone: profile.advisorPhone || '',
        updatedAt: new Date().toISOString()
      }, { merge: true });

      if (targetCode !== profile.advisorCode) {
        await setDoc(doc(db, 'users', profile.uid), { advisorCode: targetCode }, { merge: true });
      }
      return { ...profile, advisorCode: targetCode, advisorFirm: firmName };
    } catch (e: any) {
      console.error('[AuthContext] Advisor directory sync failed:', targetCode, e?.code, e?.message);
      return { ...profile, advisorCode: targetCode };
    }
  };

  // Restore persistent session on startup
  useEffect(() => {
    let unsubscribeFirebase: (() => void) | undefined;

    try {
      unsubscribeFirebase = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          setFirebaseUser(fbUser);
          
          let profileData: UserProfile = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'משתמש',
            photoURL: fbUser.photoURL || undefined,
            emailVerified: fbUser.emailVerified,
            authProvider: 'firebase',
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString()
          };

          // 1. Immediately restore from local cache so the UI opens in 0ms without waiting for network!
          let restoredFromLocal = false;
          if (typeof window !== 'undefined') {
            try {
              const saved = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
              if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed && parsed.uid === fbUser.uid) {
                  profileData = { ...profileData, ...parsed, emailVerified: fbUser.emailVerified };
                  setUser(profileData);
                  setLoading(false);
                  restoredFromLocal = true;
                }
              }
            } catch {}
          }

          if (!restoredFromLocal) {
            setUser(profileData);
            setLoading(false);
          }

          // 2. Synchronize profile with Firestore in the background with a 3.5s timeout
          // so slow/weak cellular connections NEVER block or freeze the app launch!
          const profileDocRef = doc(db, 'users', fbUser.uid);
          const syncFirestoreProfile = async () => {
            try {
              const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Firestore profile sync timeout')), 3500)
              );
              const snap = await Promise.race([getDoc(profileDocRef), timeoutPromise]);
              if (snap && snap.exists()) {
                profileData = { ...profileData, ...snap.data(), emailVerified: fbUser.emailVerified } as UserProfile;
              } else {
                setDoc(profileDocRef, profileData, { merge: true }).catch(() => {});
              }
              if (profileData.isAdvisor) {
                profileData = await syncAdvisorDirectoryEntry(profileData);
              }
              setUser(profileData);
              if (typeof window !== 'undefined') {
                localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(profileData));
              }
            } catch (e) {
              console.warn('Notice: Background Firestore profile sync notice:', e);
            }
          };

          syncFirestoreProfile();
        } else {
          setFirebaseUser(null);
          // If no firebase session, check local persistent session
          if (typeof window !== 'undefined') {
            const savedSession = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
            if (savedSession) {
              try {
                const parsed = JSON.parse(savedSession);
                setUser(parsed);
              } catch {
                setUser(null);
              }
            } else {
              setUser(null);
            }
          }
          setLoading(false);
        }
      });
    } catch (err) {
      console.warn('Firebase onAuthStateChanged notice:', err);
      // Fallback to local persistence
      if (typeof window !== 'undefined') {
        const savedSession = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
        if (savedSession) {
          try {
            setUser(JSON.parse(savedSession));
          } catch {
            setUser(null);
          }
        }
      }
      setLoading(false);
    }

    return () => {
      if (unsubscribeFirebase) unsubscribeFirebase();
    };
  }, []);

  // Helper to persist profile
  const saveUserSession = (profile: UserProfile) => {
    setUser(profile);
    if (typeof window !== 'undefined') {
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(profile));

      // Also maintain a registry of profiles so users can switch seamlessly
      try {
        const existing = JSON.parse(localStorage.getItem(SAVED_PROFILES_KEY) || '[]');
        const updated = [profile, ...existing.filter((p: UserProfile) => p.uid !== profile.uid)];
        localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(updated.slice(0, 10)));
      } catch (e) {
        console.error(e);
      }
    }
  };

  // Helper to check if a username is available
  const checkUsernameAvailable = async (uname: string): Promise<boolean> => {
    const clean = uname.trim().toLowerCase().replace(/\s+/g, '_');
    if (!clean || clean.length < 2) return false;
    try {
      const snap = await getDoc(doc(db, 'usernames', clean));
      return !snap.exists();
    } catch {
      return true;
    }
  };

  // 1. REGISTER (with chosen Username and mandatory Email)
  const register = async (
    username: string, 
    pass: string, 
    email: string, 
    displayName?: string,
    advisorOptions?: {
      isAdvisor?: boolean;
      advisorFirm?: string;
      advisorCode?: string;
      advisorPhone?: string;
    }
  ): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '_');
    const cleanName = displayName?.trim() || cleanUsername;
    const providedEmail = email ? email.trim().toLowerCase() : '';

    if (!cleanUsername || cleanUsername.length < 2) {
      const err = 'שם המשתמש חייב להכיל לפחות 2 תווים';
      setAuthError(err);
      return { success: false, error: err };
    }

    if (!providedEmail || !providedEmail.includes('@') || !providedEmail.includes('.')) {
      const err = 'כתובת אימייל הינה שדה חובה לצורך הרשמה ואימות החשבון';
      setAuthError(err);
      return { success: false, error: err };
    }

    if (!pass || pass.length < 6) {
      const err = 'הסיסמה חייבת להכיל לפחות 6 תווים';
      setAuthError(err);
      return { success: false, error: err };
    }

    // Check if username already exists in Firestore
    try {
      const uDoc = await getDoc(doc(db, 'usernames', cleanUsername));
      if (uDoc.exists()) {
        const err = 'שם המשתמש שבחרת כבר תפוס במערכת. אנא בחר שם משתמש אחר.';
        setAuthError(err);
        return { success: false, error: err };
      }
    } catch (e) {
      console.warn('Username check notice:', e);
    }

    const effectiveEmail = providedEmail;

    try {
      // Attempt Firebase Authentication
      const cred = await createUserWithEmailAndPassword(auth, effectiveEmail, pass);
      setFirebaseUser(cred.user);
      await updateProfile(cred.user, { displayName: cleanName });

      // Automatically send verification email in background without blocking user
      if (cred.user && !cred.user.email?.endsWith('@cal2save.me')) {
        (async () => {
          try {
            const origin = typeof window !== 'undefined' && window.location.origin 
              ? window.location.origin 
              : 'https://cal2save.firebaseapp.com';
            try {
              await sendEmailVerification(cred.user, {
                url: `${origin}/auth?verified=true`,
                handleCodeInApp: false
              });
            } catch (settingsErr) {
              console.warn('sendEmailVerification with ActionCodeSettings notice, attempting standard fallback:', settingsErr);
              await sendEmailVerification(cred.user);
            }
          } catch (verifyErr) {
            console.warn('Background sendEmailVerification on register notice:', verifyErr);
          }
        })();
      }

      const isAdv = Boolean(advisorOptions?.isAdvisor);
      const advCode = isAdv && advisorOptions?.advisorCode?.trim() 
        ? advisorOptions.advisorCode.trim().toUpperCase() 
        : (isAdv ? `ADV-${cleanUsername.toUpperCase()}` : undefined);

      const newProfile: UserProfile = {
        uid: cred.user.uid,
        email: effectiveEmail,
        username: cleanUsername,
        displayName: cleanName,
        recoveryEmail: providedEmail && providedEmail.includes('@') ? providedEmail : undefined,
        emailVerified: cred.user.emailVerified,
        authProvider: 'firebase',
        role: isAdv ? 'advisor' : 'client',
        isAdvisor: isAdv,
        advisorFirm: isAdv ? advisorOptions?.advisorFirm?.trim() : undefined,
        advisorCode: advCode,
        advisorPhone: isAdv ? advisorOptions?.advisorPhone?.trim() : undefined,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };

      // 1. Save user profile doc
      try {
        await setDoc(doc(db, 'users', cred.user.uid), newProfile);
      } catch (err) {
        console.warn('Firestore doc set notice:', err);
      }

      const finalProfile = isAdv ? await syncAdvisorDirectoryEntry(newProfile) : newProfile;

      // 2. Save username mapping doc
      try {
        await setDoc(doc(db, 'usernames', cleanUsername), {
          uid: cred.user.uid,
          username: cleanUsername,
          email: effectiveEmail,
          recoveryEmail: (providedEmail && providedEmail.includes('@')) ? providedEmail : null,
          createdAt: new Date().toISOString()
        });
      } catch (err) {
        console.warn('Firestore username mapping set notice:', err);
      }

      // Cache locally
      if (typeof window !== 'undefined') {
        try {
          const map = JSON.parse(localStorage.getItem('c2s_username_map') || '{}');
          map[cleanUsername] = effectiveEmail;
          localStorage.setItem('c2s_username_map', JSON.stringify(map));
        } catch {}
      }

      saveUserSession(finalProfile);
      return { success: true };
    } catch (fbErr: any) {
      console.warn('Firebase Auth create error:', fbErr);

      if (fbErr.code === 'auth/email-already-in-use') {
        const err = providedEmail && providedEmail.includes('@')
          ? 'כתובת האימייל כבר קיימת במערכת. אנא התחבר במקום.'
          : 'שם המשתמש כבר קיים במערכת. אנא בחר שם משתמש אחר.';
        setAuthError(err);
        return { success: false, error: err };
      }

      if (fbErr.code === 'auth/configuration-not-found' || fbErr.message?.includes('CONFIGURATION_NOT_FOUND')) {
        const err = 'שירות האימות בענן אינו פעיל. יש להפעיל Authentication (Email/Password) ב-Firebase Console.';
        setAuthError(err);
        return { success: false, error: err };
      }

      const err = fbErr.message || 'שגיאה ביצירת המשתמש. אנא נסה שוב.';
      setAuthError(err);
      return { success: false, error: err };
    }
  };

  // 2. LOGIN (by Username or Email)
  const login = async (identifier: string, pass: string): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const rawId = identifier.trim().toLowerCase();

    if (!rawId) {
      const err = 'נא להזין שם משתמש או אימייל';
      setAuthError(err);
      return { success: false, error: err };
    }
    if (!pass) {
      const err = 'נא להזין סיסמה';
      setAuthError(err);
      return { success: false, error: err };
    }

    let targetEmail = rawId;

    // If identifier is a username (doesn't contain '@')
    if (!rawId.includes('@')) {
      const cleanUsername = rawId.replace(/\s+/g, '_');
      try {
        const uDoc = await getDoc(doc(db, 'usernames', cleanUsername));
        if (uDoc.exists() && uDoc.data()?.email) {
          targetEmail = uDoc.data().email;
        } else {
          let localEmail = null;
          if (typeof window !== 'undefined') {
            try {
              const map = JSON.parse(localStorage.getItem('c2s_username_map') || '{}');
              localEmail = map[cleanUsername];
            } catch {}
          }
          targetEmail = localEmail || `${cleanUsername}@cal2save.me`;
        }
      } catch (e) {
        console.warn('Username resolution error:', e);
        targetEmail = `${cleanUsername}@cal2save.me`;
      }
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, targetEmail, pass);
      setFirebaseUser(cred.user);

      const profileDocRef = doc(db, 'users', cred.user.uid);
      let profileData: UserProfile = {
        uid: cred.user.uid,
        email: cred.user.email || targetEmail,
        username: !rawId.includes('@') ? rawId : undefined,
        displayName: cred.user.displayName || rawId.split('@')[0],
        photoURL: cred.user.photoURL || undefined,
        emailVerified: cred.user.emailVerified,
        authProvider: 'firebase',
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };

      try {
        const snap = await getDoc(profileDocRef);
        if (snap.exists()) {
          profileData = { ...profileData, ...snap.data(), emailVerified: cred.user.emailVerified } as UserProfile;
          await setDoc(profileDocRef, { lastLoginAt: new Date().toISOString(), emailVerified: cred.user.emailVerified }, { merge: true });
        } else {
          await setDoc(profileDocRef, profileData);
        }
      } catch (e) {
        console.warn('Firestore profile sync on login:', e);
      }

      if (profileData.username && typeof window !== 'undefined') {
        try {
          const map = JSON.parse(localStorage.getItem('c2s_username_map') || '{}');
          map[profileData.username.toLowerCase()] = profileData.email;
          localStorage.setItem('c2s_username_map', JSON.stringify(map));
        } catch {}
      }

      saveUserSession(profileData);
      return { success: true };
    } catch (fbErr: any) {
      console.warn('Firebase login notice:', fbErr);

      if (fbErr.code === 'auth/wrong-password' || fbErr.code === 'auth/invalid-credential') {
        const err = !rawId.includes('@') && targetEmail.endsWith('@cal2save.me')
          ? 'שם משתמש או סיסמה שגויים (אם נרשמת עם כתובת אימייל, נסה להתחבר באמצעותה)'
          : 'שם משתמש/אימייל או סיסמה שגויים';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (fbErr.code === 'auth/user-not-found') {
        const err = 'משתמש לא נמצא. האם נרשמת בעבר?';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (fbErr.code === 'auth/too-many-requests') {
        const err = 'יותר מדי ניסיונות התחברות כושלים. אנא המתן מספר דקות או אפס את סיסמתך.';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (fbErr.code === 'auth/network-request-failed') {
        const err = 'שגיאת תקשורת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
        setAuthError(err);
        return { success: false, error: err };
      }

      if (fbErr.code === 'auth/configuration-not-found' || fbErr.message?.includes('CONFIGURATION_NOT_FOUND')) {
        const err = 'שירות האימות בענן אינו פעיל. יש להפעיל Authentication (Email/Password) ב-Firebase Console.';
        setAuthError(err);
        return { success: false, error: err };
      }

      const err = fbErr.message || 'ההתחברות נכשלה. אנא נסה שוב.';
      setAuthError(err);
      return { success: false, error: err };
    }
  };

  // 3. RESET PASSWORD (by Username or Email)
  const resetPassword = async (identifier: string): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const rawId = identifier.trim().toLowerCase();
    if (!rawId) {
      const err = 'נא להזין שם משתמש או כתובת אימייל';
      setAuthError(err);
      return { success: false, error: err };
    }

    let targetEmail = rawId;

    if (!rawId.includes('@')) {
      const cleanUsername = rawId.replace(/\s+/g, '_');
      try {
        const uDoc = await getDoc(doc(db, 'usernames', cleanUsername));
        if (uDoc.exists()) {
          const data = uDoc.data();
          targetEmail = data.recoveryEmail || data.email;
        } else {
          if (typeof window !== 'undefined') {
            const map = JSON.parse(localStorage.getItem('c2s_username_map') || '{}');
            if (map[cleanUsername]) targetEmail = map[cleanUsername];
          }
        }
      } catch (e) {
        console.warn('Username reset lookup notice:', e);
      }
    }

    if (!targetEmail || !targetEmail.includes('@') || targetEmail.endsWith('@cal2save.me')) {
      const err = 'לא נמצאה כתובת אימייל מקושרת לשם משתמש זה לשחזור סיסמה';
      setAuthError(err);
      return { success: false, error: err };
    }

    try {
      await sendPasswordResetEmail(auth, targetEmail);
      return { success: true };
    } catch (fbErr: any) {
      console.warn('Password reset notice:', fbErr);
      if (fbErr.code === 'auth/user-not-found') {
        const err = 'לא נמצא חשבון המשויך לפרטים אלו';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (fbErr.code === 'auth/invalid-email') {
        const err = 'כתובת אימייל לא תקינה';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (fbErr.code === 'auth/too-many-requests') {
        const err = 'יותר מדי ניסיונות. אנא המתן מספר דקות ונסה שוב.';
        setAuthError(err);
        return { success: false, error: err };
      }
      const err = fbErr.message || 'שגיאה בשליחת קישור לאיפוס סיסמה. אנא נסה שוב.';
      setAuthError(err);
      return { success: false, error: err };
    }
  };

  // 4. GOOGLE SIGN IN
  const loginWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);

      const userDocRef = doc(db, 'users', cred.user.uid);
      let profileData: UserProfile;

      try {
        const snap = await getDoc(userDocRef);
        if (snap.exists()) {
          profileData = {
            ...snap.data(),
            email: cred.user.email || snap.data().email || '',
            displayName: snap.data().displayName || cred.user.displayName || 'משתמש Google',
            photoURL: cred.user.photoURL || snap.data().photoURL,
            emailVerified: cred.user.emailVerified,
            lastLoginAt: new Date().toISOString()
          } as UserProfile;
          await setDoc(userDocRef, { lastLoginAt: new Date().toISOString() }, { merge: true });
        } else {
          const cleanUsername = (cred.user.email?.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_]/g, '');
          profileData = {
            uid: cred.user.uid,
            email: cred.user.email || '',
            username: cleanUsername,
            displayName: cred.user.displayName || cleanUsername,
            photoURL: cred.user.photoURL || undefined,
            emailVerified: cred.user.emailVerified,
            authProvider: 'firebase',
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString()
          };
          await setDoc(userDocRef, profileData, { merge: true });

          if (cleanUsername) {
            try {
              await setDoc(doc(db, 'usernames', cleanUsername), {
                uid: cred.user.uid,
                username: cleanUsername,
                email: cred.user.email || '',
                createdAt: new Date().toISOString()
              }, { merge: true });
            } catch (uErr) {
              console.warn('Username mapping error:', uErr);
            }
          }
        }
      } catch (docErr) {
        console.warn('Firestore doc read/write on Google login:', docErr);
        profileData = {
          uid: cred.user.uid,
          email: cred.user.email || '',
          displayName: cred.user.displayName || 'משתמש Google',
          photoURL: cred.user.photoURL || undefined,
          emailVerified: cred.user.emailVerified,
          authProvider: 'firebase',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
      }

      setFirebaseUser(cred.user);
      saveUserSession(profileData);
      return { success: true };
    } catch (err: any) {
      console.warn('Google sign-in error:', err);
      let msg = 'שגיאה בהתחברות עם Google';
      if (err.code === 'auth/popup-closed-by-user') {
        msg = 'חלון ההתחברות של Google נסגר לפני סיום הפעולה.';
      } else if (err.code === 'auth/popup-blocked') {
        msg = 'חלון ההתחברות נחסם על ידי הדפדפן. אנא אפשר חלונות קופצים בדפדפן ונסה שוב.';
      } else if (err.code === 'auth/cancelled-popup-request') {
        msg = 'בקשת התחברות בוטלה עקב בקשה חדשה.';
      } else if (err.code === 'auth/network-request-failed') {
        msg = 'שגיאת רשת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = 'התחברות באמצעות Google אינה מופעלת כעת במסוף Firebase.';
      } else if (err.message) {
        msg = err.message;
      }
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // 3b. LOGIN / REGISTER WITH APPLE
  const loginWithApple = async (): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    try {
      const provider = new OAuthProvider('apple.com');
      provider.addScope('email');
      provider.addScope('name');
      const cred = await signInWithPopup(auth, provider);

      const userDocRef = doc(db, 'users', cred.user.uid);
      let profileData: UserProfile;

      try {
        const snap = await getDoc(userDocRef);
        if (snap.exists()) {
          profileData = {
            ...snap.data(),
            email: cred.user.email || snap.data().email || '',
            displayName: snap.data().displayName || snap.data().displayName || 'משתמש Apple',
            photoURL: cred.user.photoURL || snap.data().photoURL,
            emailVerified: cred.user.emailVerified,
            lastLoginAt: new Date().toISOString()
          } as UserProfile;
          await setDoc(userDocRef, { lastLoginAt: new Date().toISOString() }, { merge: true });
        } else {
          const rawName = cred.user.displayName || (cred.user.email ? cred.user.email.split('@')[0] : 'apple_user');
          const cleanUsername = rawName.toLowerCase().replace(/[^a-z0-9_]/g, '') || `apple_${cred.user.uid.slice(0, 6)}`;
          profileData = {
            uid: cred.user.uid,
            email: cred.user.email || '',
            username: cleanUsername,
            displayName: cred.user.displayName || 'משתמש Apple',
            photoURL: cred.user.photoURL || undefined,
            emailVerified: cred.user.emailVerified,
            authProvider: 'firebase',
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString()
          };
          await setDoc(userDocRef, profileData, { merge: true });

          if (cleanUsername) {
            try {
              await setDoc(doc(db, 'usernames', cleanUsername), {
                uid: cred.user.uid,
                username: cleanUsername,
                email: cred.user.email || '',
                createdAt: new Date().toISOString()
              }, { merge: true });
            } catch (uErr) {
              console.warn('Username mapping error for Apple user:', uErr);
            }
          }
        }
      } catch (docErr) {
        console.warn('Firestore user fetch failed, creating fallback profile:', docErr);
        profileData = {
          uid: cred.user.uid,
          email: cred.user.email || '',
          displayName: cred.user.displayName || 'משתמש Apple',
          authProvider: 'firebase',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
      }

      setFirebaseUser(cred.user);
      saveUserSession(profileData);
      return { success: true };
    } catch (err: any) {
      console.warn('Apple sign-in error:', err);
      let msg = 'שגיאה בהתחברות עם Apple';
      if (err.code === 'auth/popup-closed-by-user') {
        msg = 'חלון ההתחברות של Apple נסגר לפני סיום הפעולה.';
      } else if (err.code === 'auth/popup-blocked') {
        msg = 'חלון ההתחברות נחסם על ידי הדפדפן. אנא אפשר חלונות קופצים ונסה שוב.';
      } else if (err.code === 'auth/cancelled-popup-request') {
        msg = 'בקשת ההתחברות בוטלה.';
      } else if (err.code === 'auth/network-request-failed') {
        msg = 'שגיאת רשת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      } else if (err.code === 'auth/operation-not-allowed') {
        msg = 'התחברות באמצעות Apple זמינה ישירות באפליקציית ה-iOS (אייפון). בדפדפן מומלץ להתחבר באמצעות Google או שם משתמש וסיסמה.';
      } else if (err.message) {
        msg = err.message;
      }
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // 4. LOGOUT
  const logout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Firebase signOut notice:', e);
    }
    setUser(null);
    setFirebaseUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
    }
  };

  // 5. UPDATE DISPLAY NAME
  const updateDisplayName = async (newName: string): Promise<boolean> => {
    if (!user || !newName.trim()) return false;
    const trimmed = newName.trim();

    try {
      if (firebaseUser) {
        await updateProfile(firebaseUser, { displayName: trimmed });
      }
      const updated: UserProfile = { ...user, displayName: trimmed };
      try {
        await setDoc(doc(db, 'users', user.uid), { displayName: trimmed }, { merge: true });
      } catch (e) {
        console.warn(e);
      }
      saveUserSession(updated);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  // 5b. UPDATE ADVISOR PROFILE ROLE & FIRM
  const updateAdvisorProfile = async (options: {
    isAdvisor: boolean;
    advisorFirm?: string;
    advisorCode?: string;
    advisorPhone?: string;
  }): Promise<boolean> => {
    if (!user) return false;
    const cleanRole: 'advisor' | 'client' = options.isAdvisor ? 'advisor' : 'client';
    const cleanCode = options.isAdvisor
      ? (options.advisorCode?.trim().toUpperCase() || buildDefaultAdvisorCode(user))
      : user.advisorCode?.trim().toUpperCase();

    const advisorFirmName = options.advisorFirm?.trim() || user.advisorFirm || (user.displayName ? `${user.displayName} - ייעוץ כלכלי` : 'ייעוץ פיננסי');
    const advisorPhoneNum = options.advisorPhone?.trim() || user.advisorPhone || '';

    let updated: UserProfile = {
      ...user,
      role: cleanRole,
      isAdvisor: options.isAdvisor,
      advisorFirm: options.isAdvisor ? advisorFirmName : undefined,
      advisorCode: cleanCode,
      advisorPhone: options.isAdvisor ? advisorPhoneNum : undefined
    };

    // Optimistically update local session & React state immediately so mobile UI never blocks
    saveUserSession(updated);

    const syncWork = (async () => {
      try {
        const userWritePromise = setDoc(doc(db, 'users', user.uid), {
          role: cleanRole,
          isAdvisor: options.isAdvisor,
          advisorFirm: options.isAdvisor ? advisorFirmName : null,
          advisorCode: cleanCode || null,
          advisorPhone: options.isAdvisor ? advisorPhoneNum : null
        }, { merge: true });

        if (options.isAdvisor) {
          const [, syncedProfile] = await Promise.all([
            userWritePromise,
            syncAdvisorDirectoryEntry(updated)
          ]);
          if (syncedProfile.advisorCode !== updated.advisorCode || syncedProfile.advisorFirm !== updated.advisorFirm) {
            saveUserSession(syncedProfile);
          }
        } else {
          await userWritePromise;
        }
      } catch (e) {
        console.error('[AuthContext] Background advisor profile sync error:', e);
      }
    })();

    // Bound wait to 800ms max so slow iOS/Firestore connections never stall navigation
    await Promise.race([
      syncWork,
      new Promise<void>((resolve) => setTimeout(resolve, 800))
    ]);

    return true;
  };

  // 6. SEND VERIFICATION EMAIL (Behind the scenes)
  const sendVerificationEmail = async (): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const targetUser = auth.currentUser || firebaseUser;
    if (!targetUser) {
      const err = 'אין משתמש מחובר במערכת';
      setAuthError(err);
      return { success: false, error: err };
    }
    if (targetUser.email?.endsWith('@cal2save.me')) {
      const err = 'לא הוגדר אימייל אמיתי לחשבון זה לשליחת אימות';
      setAuthError(err);
      return { success: false, error: err };
    }
    try {
      const origin = typeof window !== 'undefined' && window.location.origin 
        ? window.location.origin 
        : 'https://cal2save.firebaseapp.com';

      try {
        await sendEmailVerification(targetUser, {
          url: `${origin}/auth?verified=true`,
          handleCodeInApp: false
        });
        return { success: true };
      } catch (settingsErr: any) {
        console.warn('sendEmailVerification with ActionCodeSettings notice, attempting fallback:', settingsErr);
        await sendEmailVerification(targetUser);
        return { success: true };
      }
    } catch (err: any) {
      console.warn('sendEmailVerification notice:', err);
      if (err.code === 'auth/too-many-requests') {
        const msg = 'נשלחו יותר מדי בקשות בזמן קצר. אנא המתן מספר דקות ונסה שוב.';
        setAuthError(msg);
        return { success: false, error: msg };
      }
      const msg = err.message || 'שגיאה בשליחת מייל אימות';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // 7. RELOAD USER (refresh emailVerified status)
  const reloadUser = async () => {
    const targetUser = auth.currentUser || firebaseUser;
    if (targetUser) {
      try {
        await targetUser.reload();
        const refreshed = auth.currentUser || targetUser;
        setFirebaseUser({ ...refreshed });
        if (user) {
          const updated: UserProfile = { ...user, emailVerified: refreshed.emailVerified };
          saveUserSession(updated);
          if (refreshed.emailVerified && !user.emailVerified) {
            try {
              await setDoc(doc(db, 'users', user.uid), { emailVerified: true }, { merge: true });
            } catch (err) {
              console.warn('Failed to update emailVerified in Firestore:', err);
            }
          }
        }
      } catch (e) {
        console.warn('reloadUser notice:', e);
      }
    }
  };

  // 8. DELETE ACCOUNT (Apple Guideline 5.1.1(v) & Google Play Data Safety Compliance)
  const deleteAccount = async (passwordConfirmation?: string): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const targetUser = auth.currentUser || firebaseUser;
    if (!targetUser || !user) {
      return { success: false, error: 'אין משתמש מחובר למחיקה' };
    }

    const currentUid = user.uid;
    const currentUsername = user.username?.trim().toLowerCase().replace(/\s+/g, '_');

    try {
      // Step A: Re-authenticate if password is provided
      if (passwordConfirmation && targetUser.email) {
        try {
          const credential = EmailAuthProvider.credential(targetUser.email, passwordConfirmation);
          await reauthenticateWithCredential(targetUser, credential);
        } catch (reauthErr: any) {
          console.warn('Re-auth notice during account deletion:', reauthErr);
          if (reauthErr.code === 'auth/wrong-password' || reauthErr.code === 'auth/invalid-credential') {
            return { success: false, error: 'הסיסמה שהזנת אינה נכונה' };
          }
        }
      }

      // Step B: Delete Firestore user data
      try {
        // 1. Delete user finances document
        await deleteDoc(doc(db, 'users', currentUid, 'data', 'finances'));
      } catch (e) {
        console.warn('Delete finances doc notice:', e);
      }

      try {
        // 2. Delete user root profile document
        await deleteDoc(doc(db, 'users', currentUid));
      } catch (e) {
        console.warn('Delete user doc notice:', e);
      }

      try {
        // 3. Delete username mapping document
        if (currentUsername) {
          await deleteDoc(doc(db, 'usernames', currentUsername));
        }
      } catch (e) {
        console.warn('Delete username doc notice:', e);
      }

      // Step C: Delete Firebase Auth User
      try {
        await deleteUser(targetUser);
      } catch (delUserErr: any) {
        console.warn('deleteUser auth error:', delUserErr);
        if (delUserErr.code === 'auth/requires-recent-login') {
          return { 
            success: false, 
            error: 'auth/requires-recent-login' 
          };
        }
        throw delUserErr;
      }

      // Step D: Wipe all local device storage & cache
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
          localStorage.removeItem(`c2s_user_${currentUid}_data`);
          localStorage.removeItem(`c2s_user_${currentUid}_portfolio`);
          localStorage.removeItem('cal2save_txs');
          localStorage.removeItem('cal2save_goals');
          localStorage.removeItem('cal2save_payment_cards');
          localStorage.removeItem('cal2save_budgets');
          localStorage.removeItem('cal2save_guest_data');
        } catch (storageErr) {
          console.warn('Storage cleanup notice:', storageErr);
        }
      }

      setUser(null);
      setFirebaseUser(null);
      return { success: true };
    } catch (err: any) {
      console.error('Account deletion error:', err);
      const msg = err.message || 'שגיאה במחיקת החשבון. אנא נסה שוב.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        loading,
        authError,
        setAuthError,
        login,
        register,
        checkUsernameAvailable,
        resetPassword,
        sendVerificationEmail,
        reloadUser,
        loginWithGoogle,
        loginWithApple,
        logout,
        updateDisplayName,
        updateAdvisorProfile,
        deleteAccount
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
