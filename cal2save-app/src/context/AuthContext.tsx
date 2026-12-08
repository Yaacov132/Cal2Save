'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { 
  User, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  OAuthProvider,
  OAuthCredential,
  signInWithPopup,
  signInWithCredential,
  linkWithCredential,
  reauthenticateWithPopup,
  revokeAccessToken,
  signInWithRedirect,
  getRedirectResult,
  sendPasswordResetEmail,
  sendEmailVerification,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  RecaptchaVerifier,
  linkWithPhoneNumber,
  ConfirmationResult
} from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db, functions } from '@/lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { markNewSignup, deleteCustomerProfile } from '@/lib/customerProfile';
import { generateAdvisorCode, isUsableAdvisorCode, normalizeAdvisorCode } from '@/lib/advisorCode';
import { Capacitor } from '@capacitor/core';
import {
  APPLE_PROVIDER_ID,
  AppleSignInError,
  appleErrorMessage,
  classifyAppleError,
  performNativeAppleSignIn,
  pickAvailableUsername,
  selectAppleSignInFlow,
} from '@/lib/appleSignIn';

function getAuthErrorInfo(err: unknown): { code?: string; message?: string } {
  if (err && typeof err === 'object') {
    const rec = err as { code?: unknown; message?: unknown };
    return {
      code: typeof rec.code === 'string' ? rec.code : undefined,
      message: typeof rec.message === 'string' ? rec.message : undefined
    };
  }
  return {};
}

export function normalizeIsraeliPhone(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (/^05\d{8}$/.test(cleaned)) {
    return `+972${cleaned.slice(1)}`;
  }
  if (/^5\d{8}$/.test(cleaned)) {
    return `+972${cleaned}`;
  }
  if (/^9725\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+97205\d{8}$/.test(cleaned)) {
    return `+972${cleaned.slice(5)}`;
  }
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export interface UserProfile {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  phone?: string;
  phoneVerified?: boolean;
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
  pendingInitialVerification: boolean;
  completeInitialVerification: () => void;
  sendRegistrationSmsOtp: (
    phoneInput: string,
    recaptchaContainerId?: string
  ) => Promise<{ success: boolean; error?: string; providerNotEnabled?: boolean; normalizedPhone?: string }>;
  verifyRegistrationSmsOtp: (otpCode: string) => Promise<{ success: boolean; error?: string }>;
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
      phone?: string;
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
  // Keep loading true until Firebase Auth verifies the active credential session
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingInitialVerification, setPendingInitialVerification] = useState<boolean>(false);

  const isRegisteringRef = useRef<boolean>(false);
  const confirmationResultRef = useRef<ConfirmationResult | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  // Apple credential that hit an existing account with the same email. Kept in memory only,
  // and linked to that account after the user signs in with their original method.
  const pendingAppleLinkRef = useRef<{ credential: OAuthCredential; email: string | null } | null>(null);

  // Returns the advisor's current code if it is usable. New codes are generated randomly and
  // reserved in /advisors by syncAdvisorDirectoryEntry, so the advisor never types one.
  const buildDefaultAdvisorCode = useCallback((profile: Pick<UserProfile, 'advisorCode'>): string | undefined => {
    const existing = normalizeAdvisorCode(profile.advisorCode || '');
    return existing && isUsableAdvisorCode(existing) ? existing : undefined;
  }, []);

  // Helper to persist profile
  const saveUserSession = useCallback((profile: UserProfile) => {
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
  }, []);

  /**
   * Ensures an advisor profile has a valid, collision-free entry in /advisors/{advisorCode}
   * so any client can verify and join via that code.
   */
  const syncAdvisorDirectoryEntry = useCallback(async (profile: UserProfile): Promise<UserProfile> => {
    if (!profile.isAdvisor) return profile;
    const firmName = (profile.advisorFirm?.trim() || (profile.displayName ? `${profile.displayName} - ייעוץ כלכלי` : 'ייעוץ פיננסי')).slice(0, 150);
    const safeName = (profile.displayName?.trim() || firmName).slice(0, 150);
    const safeEmail = (profile.email || '').trim().slice(0, 150);
    const safePhone = (profile.advisorPhone || '').trim().slice(0, 50);

    // Ensure Firebase Auth session matches profile.uid before writing to /advisors
    if (!auth.currentUser || auth.currentUser.uid !== profile.uid) {
      console.warn('[AuthContext] Skipping advisor directory write: auth.currentUser mismatch or not ready');
      return { ...profile, advisorFirm: firmName };
    }

    // Keep the advisor's existing code if /advisors/{code} is free or already theirs;
    // otherwise reserve a fresh random code that no one else holds.
    const resolveCode = async (): Promise<string> => {
      const current = buildDefaultAdvisorCode(profile);
      if (current) {
        const snap = await getDoc(doc(db, 'advisors', current));
        const owner = snap.exists() ? snap.data()?.advisorUid : undefined;
        if (!owner || owner === profile.uid) return current;
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generateAdvisorCode();
        const snap = await getDoc(doc(db, 'advisors', candidate));
        if (!snap.exists()) return candidate;
      }
      throw new Error('Could not reserve a unique advisor code');
    };

    const writeEntry = async (): Promise<string> => {
      const targetCode = await resolveCode();
      await setDoc(doc(db, 'advisors', targetCode), {
        advisorCode: targetCode,
        advisorUid: profile.uid,
        name: safeName,
        firmName,
        email: safeEmail,
        phone: safePhone,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      if (targetCode !== profile.advisorCode) {
        await setDoc(doc(db, 'users', profile.uid), { advisorCode: targetCode }, { merge: true });
      }
      return targetCode;
    };

    try {
      const code = await writeEntry();
      return { ...profile, advisorCode: code, advisorFirm: firmName };
    } catch (e: unknown) {
      const errInfo = getAuthErrorInfo(e);
      console.warn('[AuthContext] Advisor directory sync attempt 1 failed, retrying:', errInfo.code, errInfo.message);
      try {
        await new Promise((r) => setTimeout(r, 400));
        const code = await writeEntry();
        return { ...profile, advisorCode: code, advisorFirm: firmName };
      } catch (retryErr: unknown) {
        const retryInfo = getAuthErrorInfo(retryErr);
        console.error('[AuthContext] Advisor directory sync failed:', retryInfo.code, retryInfo.message);
        // Do not invent a code here: a code that is not in /advisors cannot be used by clients
        return { ...profile, advisorFirm: firmName };
      }
    }
  }, [buildDefaultAdvisorCode]);

  // Shared helper to synchronize a federated (Google/Apple) user with Firestore & local session
  const syncSocialUserProfile = useCallback(async (
    fbUser: User,
    defaultDisplayName: string,
    fallbackUsernamePrefix: string
  ): Promise<UserProfile> => {
    const userDocRef = doc(db, 'users', fbUser.uid);
    let profileData: UserProfile;

    try {
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        const existingData = snap.data();
        profileData = {
          ...existingData,
          uid: fbUser.uid,
          email: fbUser.email || existingData.email || '',
          displayName: existingData.displayName || fbUser.displayName || defaultDisplayName,
          photoURL: fbUser.photoURL || existingData.photoURL,
          emailVerified: fbUser.emailVerified,
          phoneVerified: Boolean(fbUser.phoneNumber) || Boolean(existingData.phoneVerified),
          lastLoginAt: new Date().toISOString()
        } as UserProfile;
        await setDoc(userDocRef, { lastLoginAt: new Date().toISOString(), emailVerified: fbUser.emailVerified }, { merge: true });
      } else {
        const rawName = fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : fallbackUsernamePrefix);
        // Never reuse a username that already belongs to another account
        const cleanUsername = await pickAvailableUsername(
          rawName,
          fbUser.uid,
          async (candidate) => {
            try {
              const existing = await getDoc(doc(db, 'usernames', candidate));
              return existing.exists() && existing.data()?.uid !== fbUser.uid;
            } catch {
              return false;
            }
          },
          { fallbackPrefix: fallbackUsernamePrefix }
        );
        profileData = {
          uid: fbUser.uid,
          email: fbUser.email || '',
          username: cleanUsername,
          displayName: fbUser.displayName || cleanUsername || defaultDisplayName,
          photoURL: fbUser.photoURL || undefined,
          emailVerified: fbUser.emailVerified,
          phoneVerified: Boolean(fbUser.phoneNumber),
          authProvider: 'firebase',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
        await setDoc(userDocRef, profileData, { merge: true });
        // Brand-new social account -> show the "get to know you" step once
        markNewSignup(fbUser.uid);

        // usernames/{name} requires an email (rules); Apple may hide it entirely
        if (cleanUsername && fbUser.email) {
          try {
            await setDoc(doc(db, 'usernames', cleanUsername), {
              uid: fbUser.uid,
              username: cleanUsername,
              email: fbUser.email || '',
              createdAt: new Date().toISOString()
            }, { merge: true });
          } catch (uErr) {
            console.warn('Username mapping error for social user:', uErr);
          }
        }
      }
    } catch (docErr) {
      console.warn('Firestore doc read/write on social login:', docErr);
      profileData = {
        uid: fbUser.uid,
        email: fbUser.email || '',
        displayName: fbUser.displayName || defaultDisplayName,
        photoURL: fbUser.photoURL || undefined,
        emailVerified: fbUser.emailVerified,
        phoneVerified: Boolean(fbUser.phoneNumber),
        authProvider: 'firebase',
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
    }

    setFirebaseUser(fbUser);
    if (profileData.isAdvisor) {
      profileData = await syncAdvisorDirectoryEntry(profileData);
    }
    saveUserSession(profileData);
    return profileData;
  }, [saveUserSession, syncAdvisorDirectoryEntry]);

  // Attach a pending Apple credential to the account the user just signed in to,
  // only when the emails match, so Apple and the existing login share one uid and one data set.
  const linkPendingAppleCredential = useCallback(async (fbUser: User) => {
    const pending = pendingAppleLinkRef.current;
    if (!pending) return;
    pendingAppleLinkRef.current = null;
    const sameEmail = Boolean(
      pending.email && fbUser.email && pending.email.trim().toLowerCase() === fbUser.email.trim().toLowerCase()
    );
    if (!sameEmail) return;
    if (fbUser.providerData.some((p) => p.providerId === APPLE_PROVIDER_ID)) return;
    try {
      await linkWithCredential(fbUser, pending.credential);
    } catch (linkErr) {
      console.warn('Apple account link notice:', linkErr);
    }
  }, []);

  // Restore persistent session on startup
  useEffect(() => {
    let unsubscribeFirebase: (() => void) | undefined;

    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          const providerId = result.providerId || result.user.providerData?.[0]?.providerId || '';
          const isApple = providerId.includes('apple');
          await syncSocialUserProfile(
            result.user,
            isApple ? 'משתמש Apple' : 'משתמש Google',
            isApple ? 'apple' : 'user'
          );
        }
      })
      .catch((err: unknown) => {
        const errInfo = getAuthErrorInfo(err);
        if (errInfo.code && errInfo.code !== 'auth/popup-closed-by-user') {
          console.warn('OAuth redirect sign-in notice:', err);
          setAuthError(errInfo.message || 'שגיאה בהתחברות החיצונית');
        }
      });

    try {
      unsubscribeFirebase = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          setFirebaseUser(fbUser);

          // Avoid racing with active register() while it creates the full Firestore profile
          if (isRegisteringRef.current) {
            setLoading(false);
            return;
          }
          
          let profileData: UserProfile = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'משתמש',
            photoURL: fbUser.photoURL || undefined,
            emailVerified: fbUser.emailVerified,
            phone: fbUser.phoneNumber || undefined,
            phoneVerified: Boolean(fbUser.phoneNumber),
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
                  profileData = {
                    ...profileData,
                    ...parsed,
                    emailVerified: fbUser.emailVerified,
                    phoneVerified: Boolean(fbUser.phoneNumber) || Boolean(parsed.phoneVerified)
                  };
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
              if (typeof window !== 'undefined' && window.location.search.includes('verified=true')) {
                await fbUser.reload().catch(() => {});
              }
              const currentEmailVerified = Boolean((auth.currentUser || fbUser).emailVerified);
              const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Firestore profile sync timeout')), 3500)
              );
              const snap = await Promise.race([getDoc(profileDocRef), timeoutPromise]);
              if (snap && snap.exists()) {
                const snapData = snap.data();
                profileData = {
                  ...profileData,
                  ...snapData,
                  emailVerified: currentEmailVerified,
                  phoneVerified: Boolean(fbUser.phoneNumber) || Boolean(snapData.phoneVerified)
                } as UserProfile;
                if (currentEmailVerified && !snapData.emailVerified) {
                  setDoc(profileDocRef, { emailVerified: true }, { merge: true }).catch(() => {});
                }
              } else {
                profileData.emailVerified = currentEmailVerified;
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
          setUser(null);
          setPendingInitialVerification(false);
          if (typeof window !== 'undefined') {
            localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
          }
          setLoading(false);
        }
      });
    } catch (err) {
      console.warn('Firebase onAuthStateChanged notice:', err);
      queueMicrotask(() => {
        setFirebaseUser(null);
        setUser(null);
        setLoading(false);
      });
    }

    return () => {
      if (unsubscribeFirebase) unsubscribeFirebase();
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {}
        recaptchaVerifierRef.current = null;
      }
    };
  }, [syncAdvisorDirectoryEntry, syncSocialUserProfile]);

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

  // 1. REGISTER (with chosen Username, mandatory Email, and optional/mandatory Phone for SMS)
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
      phone?: string;
    }
  ): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '_');
    const cleanName = displayName?.trim() || cleanUsername;
    const providedEmail = email ? email.trim().toLowerCase() : '';
    const rawPhone = advisorOptions?.phone?.trim() || '';
    const normalizedPhone = rawPhone ? normalizeIsraeliPhone(rawPhone) : null;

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

    if (rawPhone && !normalizedPhone) {
      const err = 'נא להזין מספר טלפון נייד תקין (לדוגמה: 050-1234567)';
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
    isRegisteringRef.current = true;
    setPendingInitialVerification(true);

    try {
      // Attempt Firebase Authentication
      const cred = await createUserWithEmailAndPassword(auth, effectiveEmail, pass);
      setFirebaseUser(cred.user);
      await updateProfile(cred.user, { displayName: cleanName });

      // Send verification email right after registration
      if (cred.user && !cred.user.email?.endsWith('@cal2save.me')) {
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
          console.warn('sendEmailVerification on register notice:', verifyErr);
        }
      }

      const isAdv = Boolean(advisorOptions?.isAdvisor);
      // Advisor code is generated and reserved automatically by syncAdvisorDirectoryEntry below
      const advCode = isAdv && isUsableAdvisorCode(advisorOptions?.advisorCode)
        ? normalizeAdvisorCode(advisorOptions?.advisorCode || '')
        : undefined;

      const newProfile: UserProfile = {
        uid: cred.user.uid,
        email: effectiveEmail,
        username: cleanUsername,
        displayName: cleanName,
        phone: normalizedPhone || undefined,
        phoneVerified: false,
        recoveryEmail: providedEmail && providedEmail.includes('@') ? providedEmail : undefined,
        emailVerified: cred.user.emailVerified,
        authProvider: 'firebase',
        role: isAdv ? 'advisor' : 'client',
        isAdvisor: isAdv,
        advisorFirm: isAdv ? advisorOptions?.advisorFirm?.trim() : undefined,
        advisorCode: advCode,
        advisorPhone: isAdv ? (advisorOptions?.advisorPhone?.trim() || normalizedPhone || undefined) : undefined,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };

      // 1. Save user profile doc. Firestore rejects `undefined` values (ignoreUndefinedProperties
      //    is off), which used to make this write fail silently for most sign-ups.
      try {
        const profileForFirestore = Object.fromEntries(
          Object.entries(newProfile).filter(([, v]) => v !== undefined)
        );
        await setDoc(doc(db, 'users', cred.user.uid), profileForFirestore);
      } catch (err) {
        console.warn('Firestore doc set notice:', err);
      }

      const finalProfile = isAdv ? await syncAdvisorDirectoryEntry(newProfile) : newProfile;
      // Brand-new account -> show the "get to know you" step after sign-up (clients only)
      if (!isAdv) markNewSignup(cred.user.uid);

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
    } catch (fbErr: unknown) {
      setPendingInitialVerification(false);
      console.warn('Firebase Auth create error:', fbErr);
      const errInfo = getAuthErrorInfo(fbErr);

      if (errInfo.code === 'auth/email-already-in-use') {
        const err = providedEmail && providedEmail.includes('@')
          ? 'כתובת האימייל כבר קיימת במערכת. אנא התחבר במקום.'
          : 'שם המשתמש כבר קיים במערכת. אנא בחר שם משתמש אחר.';
        setAuthError(err);
        return { success: false, error: err };
      }

      if (errInfo.code === 'auth/configuration-not-found' || errInfo.message?.includes('CONFIGURATION_NOT_FOUND')) {
        const err = 'שירות האימות בענן אינו פעיל. יש להפעיל Authentication (Email/Password) ב-Firebase Console.';
        setAuthError(err);
        return { success: false, error: err };
      }

      const err = errInfo.message || 'שגיאה ביצירת המשתמש. אנא נסה שוב.';
      setAuthError(err);
      return { success: false, error: err };
    } finally {
      isRegisteringRef.current = false;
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

      if (profileData.isAdvisor) {
        profileData = await syncAdvisorDirectoryEntry(profileData);
      }
      saveUserSession(profileData);
      await linkPendingAppleCredential(cred.user);
      return { success: true };
    } catch (fbErr: unknown) {
      console.warn('Firebase login notice:', fbErr);
      const errInfo = getAuthErrorInfo(fbErr);

      if (errInfo.code === 'auth/wrong-password' || errInfo.code === 'auth/invalid-credential') {
        const err = !rawId.includes('@') && targetEmail.endsWith('@cal2save.me')
          ? 'שם משתמש או סיסמה שגויים (אם נרשמת עם כתובת אימייל, נסה להתחבר באמצעותה)'
          : 'שם משתמש/אימייל או סיסמה שגויים';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (errInfo.code === 'auth/user-not-found') {
        const err = 'משתמש לא נמצא. האם נרשמת בעבר?';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (errInfo.code === 'auth/too-many-requests') {
        const err = 'יותר מדי ניסיונות התחברות כושלים. אנא המתן מספר דקות או אפס את סיסמתך.';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (errInfo.code === 'auth/network-request-failed') {
        const err = 'שגיאת תקשורת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
        setAuthError(err);
        return { success: false, error: err };
      }

      if (errInfo.code === 'auth/configuration-not-found' || errInfo.message?.includes('CONFIGURATION_NOT_FOUND')) {
        const err = 'שירות האימות בענן אינו פעיל. יש להפעיל Authentication (Email/Password) ב-Firebase Console.';
        setAuthError(err);
        return { success: false, error: err };
      }

      const err = errInfo.message || 'ההתחברות נכשלה. אנא נסה שוב.';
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
    } catch (fbErr: unknown) {
      console.warn('Password reset notice:', fbErr);
      const errInfo = getAuthErrorInfo(fbErr);
      if (errInfo.code === 'auth/user-not-found') {
        const err = 'לא נמצא חשבון המשויך לפרטים אלו';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (errInfo.code === 'auth/invalid-email') {
        const err = 'כתובת אימייל לא תקינה';
        setAuthError(err);
        return { success: false, error: err };
      }
      if (errInfo.code === 'auth/too-many-requests') {
        const err = 'יותר מדי ניסיונות. אנא המתן מספר דקות ונסה שוב.';
        setAuthError(err);
        return { success: false, error: err };
      }
      const err = errInfo.message || 'שגיאה בשליחת קישור לאיפוס סיסמה. אנא נסה שוב.';
      setAuthError(err);
      return { success: false, error: err };
    }
  };

  // Shared social OAuth popup/redirect runner
  const signInWithSocialProvider = async (
    provider: GoogleAuthProvider | OAuthProvider,
    providerLabel: 'Google' | 'Apple'
  ): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const defaultDisplayName = providerLabel === 'Apple' ? 'משתמש Apple' : 'משתמש Google';
    const fallbackPrefix = providerLabel === 'Apple' ? 'apple' : 'user';

    try {
      const capWindow = typeof window !== 'undefined'
        ? (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } })
        : null;
      const isNativeCapacitor = Boolean(capWindow?.Capacitor?.isNativePlatform?.());

      if (isNativeCapacitor && providerLabel === 'Google') {
        const nativeMsg = 'באפליקציית האייפון (WKWebView) Google חוסמת התחברות אינטרנטית רגילה. יש להתחבר עם שם משתמש וסיסמה או להוסיף תוסף Google Sign-In מקורי ל-iOS.';
        setAuthError(nativeMsg);
        return { success: false, error: nativeMsg };
      }

      // Always try signInWithPopup first (even on iOS PWA, where signInWithRedirect loses sessionStorage in iOS <= 16)
      let cred;
      try {
        cred = await signInWithPopup(auth, provider);
      } catch (popupErr: unknown) {
        const popupInfo = getAuthErrorInfo(popupErr);
        if (
          popupInfo.code === 'auth/popup-blocked' ||
          popupInfo.code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return { success: true };
        }
        throw popupErr;
      }

      await syncSocialUserProfile(cred.user, defaultDisplayName, fallbackPrefix);
      if (providerLabel === 'Google') {
        await linkPendingAppleCredential(cred.user);
      }
      return { success: true };
    } catch (err: unknown) {
      console.warn(`${providerLabel} sign-in error:`, err);
      if (providerLabel === 'Apple') {
        const kind = classifyAppleError(err);
        const pendingEmail = (err as { customData?: { email?: string } })?.customData?.email ?? null;
        if (kind === 'account-exists') {
          const pendingCred = OAuthProvider.credentialFromError(err as Parameters<typeof OAuthProvider.credentialFromError>[0]);
          if (pendingCred) {
            pendingAppleLinkRef.current = { credential: pendingCred, email: pendingEmail };
          }
        }
        const appleMsg = appleErrorMessage(kind, pendingEmail);
        setAuthError(appleMsg);
        return { success: false, error: appleMsg };
      }
      const errInfo = getAuthErrorInfo(err);
      let msg = `שגיאה בהתחברות עם ${providerLabel}`;
      if (errInfo.code === 'auth/popup-closed-by-user') {
        msg = `חלון ההתחברות של ${providerLabel} נסגר לפני סיום הפעולה.`;
      } else if (errInfo.code === 'auth/popup-blocked') {
        msg = 'חלון ההתחברות נחסם על ידי הדפדפן. בהגדרות האייפון (Safari) יש לאפשר חלונות קופצים ולנסות שוב.';
      } else if (errInfo.code === 'auth/cancelled-popup-request') {
        msg = 'בקשת ההתחברות בוטלה עקב בקשה חדשה.';
      } else if (errInfo.code === 'auth/web-storage-unsupported') {
        msg = 'הדפדפן חוסם שמירת נתונים (Cookies / Storage). יש לבדוק שאינך בגלישה פרטית או שחוסם המעקב של Safari אינו חוסם את ההתחברות.';
      } else if (errInfo.code === 'auth/network-request-failed') {
        msg = 'שגיאת רשת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      } else if (errInfo.code === 'auth/operation-not-allowed') {
        // Apple errors are handled above via appleErrorMessage()
        msg = 'התחברות באמצעות Google אינה מופעלת כעת במסוף Firebase.';
      } else if (errInfo.message) {
        msg = errInfo.message;
      }
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // 4. GOOGLE SIGN IN
  const loginWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return signInWithSocialProvider(provider, 'Google');
  };

  // 3b. LOGIN / REGISTER WITH APPLE
  const loginWithApple = async (): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const flow = selectAppleSignInFlow(Capacitor.getPlatform(), Capacitor.isNativePlatform());

    if (flow === 'unsupported') {
      const msg = appleErrorMessage('unsupported');
      setAuthError(msg);
      return { success: false, error: msg };
    }

    // Website / PC / Safari: Firebase popup (redirect fallback inside signInWithSocialProvider)
    if (flow === 'web-popup') {
      const provider = new OAuthProvider(APPLE_PROVIDER_ID);
      provider.addScope('email');
      provider.addScope('name');
      provider.setCustomParameters({ locale: 'he' });
      return signInWithSocialProvider(provider, 'Apple');
    }

    // iOS app: native Apple sheet -> identity token -> Firebase credential (popups don't work in WKWebView)
    try {
      const { SignInWithApple } = await import('@capacitor-community/apple-sign-in');
      const native = await performNativeAppleSignIn({
        authorize: (options) => SignInWithApple.authorize(options),
        signInWithIdToken: ({ idToken, rawNonce }) =>
          signInWithCredential(auth, new OAuthProvider(APPLE_PROVIDER_ID).credential({ idToken, rawNonce })),
      });
      const fbUser = native.result.user;
      // Apple sends the name only on the very first sign-in, so save it right away
      if (!fbUser.displayName && native.displayName) {
        try {
          await updateProfile(fbUser, { displayName: native.displayName });
        } catch (nameErr) {
          console.warn('Apple display name update notice:', nameErr);
        }
      }
      await syncSocialUserProfile(fbUser, 'משתמש Apple', 'apple');
      return { success: true };
    } catch (err: unknown) {
      console.warn('Apple native sign-in error:', err);
      const kind = classifyAppleError(err);
      const appleErr = err instanceof AppleSignInError ? err : null;
      if (kind === 'account-exists' && appleErr?.credentialInput) {
        pendingAppleLinkRef.current = {
          credential: new OAuthProvider(APPLE_PROVIDER_ID).credential(appleErr.credentialInput),
          email: appleErr.email ?? null,
        };
      }
      const msg = appleErrorMessage(kind, appleErr?.email);
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // Re-confirm an Apple user before account deletion and revoke the Apple token
  // (App Store guideline 5.1.1(v)). Revocation is best-effort and never blocks deletion.
  const reauthenticateAndRevokeApple = async (targetUser: User): Promise<{ success: boolean; error?: string }> => {
    const flow = selectAppleSignInFlow(Capacitor.getPlatform(), Capacitor.isNativePlatform());
    if (flow === 'unsupported') return { success: true };
    try {
      let tokenToRevoke: string | undefined;
      if (flow === 'native-ios') {
        const { SignInWithApple } = await import('@capacitor-community/apple-sign-in');
        const native = await performNativeAppleSignIn({
          authorize: (options) => SignInWithApple.authorize(options),
          signInWithIdToken: ({ idToken, rawNonce }) =>
            reauthenticateWithCredential(targetUser, new OAuthProvider(APPLE_PROVIDER_ID).credential({ idToken, rawNonce })),
        });
        tokenToRevoke = native.authorizationCode;
      } else {
        const provider = new OAuthProvider(APPLE_PROVIDER_ID);
        const result = await reauthenticateWithPopup(targetUser, provider);
        tokenToRevoke = OAuthProvider.credentialFromResult(result)?.accessToken;
      }
      if (tokenToRevoke) {
        try {
          await revokeAccessToken(auth, tokenToRevoke);
        } catch (revokeErr) {
          console.warn('Apple token revoke notice:', revokeErr);
        }
      }
      return { success: true };
    } catch (err: unknown) {
      const kind = classifyAppleError(err);
      if (kind === 'cancelled') {
        return { success: false, error: 'כדי למחוק את החשבון צריך לאשר את הפעולה עם Apple.' };
      }
      return { success: false, error: appleErrorMessage(kind) };
    }
  };

  // 3c. INITIAL REGISTRATION SMS VERIFICATION (Only triggered on brand-new signups)
  const sendRegistrationSmsOtp = async (
    phoneInput: string,
    recaptchaContainerId = 'c2s-recaptcha-container'
  ): Promise<{ success: boolean; error?: string; providerNotEnabled?: boolean; normalizedPhone?: string }> => {
    const normalizedPhone = normalizeIsraeliPhone(phoneInput);
    if (!normalizedPhone) {
      return { success: false, error: 'נא להזין מספר טלפון נייד תקין (לדוגמה: 050-1234567)' };
    }

    const targetUser = auth.currentUser || firebaseUser;
    if (!targetUser) {
      return { success: false, error: 'לא נמצא משתמש מחובר לצורך שליחת קוד SMS.' };
    }

    if (targetUser.phoneNumber === normalizedPhone) {
      try {
        await setDoc(doc(db, 'users', targetUser.uid), {
          phone: normalizedPhone,
          phoneVerified: true,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {
        console.warn('Phone sync notice:', e);
      }
      setUser((prev) => {
        if (!prev || prev.uid !== targetUser.uid) return prev;
        const updated = { ...prev, phone: normalizedPhone, phoneVerified: true };
        if (typeof window !== 'undefined') {
          localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(updated));
        }
        return updated;
      });
      return { success: true, normalizedPhone };
    }

    if (typeof document === 'undefined') {
      return { success: false, error: 'אימות SMS זמין בדפדפן בלבד.' };
    }

    const containerEl = document.getElementById(recaptchaContainerId);
    if (!containerEl) {
      return { success: false, error: 'רכיב האבטחה לא נטען. אנא רענן ונסה שוב.' };
    }

    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {}
      recaptchaVerifierRef.current = null;
    }
    containerEl.innerHTML = '';

    try {
      const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
        size: 'invisible'
      });
      recaptchaVerifierRef.current = verifier;

      const confirmation = await linkWithPhoneNumber(targetUser, normalizedPhone, verifier);
      confirmationResultRef.current = confirmation;

      try {
        await setDoc(doc(db, 'users', targetUser.uid), {
          phone: normalizedPhone,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {
        console.warn('Phone save notice:', e);
      }

      setUser((prev) => {
        if (!prev || prev.uid !== targetUser.uid) return prev;
        const updated = { ...prev, phone: normalizedPhone };
        if (typeof window !== 'undefined') {
          localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(updated));
        }
        return updated;
      });

      return { success: true, normalizedPhone };
    } catch (err: unknown) {
      const errInfo = getAuthErrorInfo(err);
      console.warn('SMS OTP send notice:', errInfo.code, errInfo.message);
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {}
        recaptchaVerifierRef.current = null;
      }

      if (errInfo.code === 'auth/provider-already-linked') {
        return { success: false, error: 'כבר מקושר מספר טלפון מאומת לחשבון זה.' };
      }
      if (errInfo.code === 'auth/credential-already-in-use') {
        return { success: false, error: 'מספר טלפון זה כבר משויך לחשבון אחר במערכת.' };
      }
      if (errInfo.code === 'auth/invalid-phone-number') {
        return { success: false, error: 'מספר הטלפון שהוזן אינו תקין. אנא הזן מספר ישראלי תקין (05X-XXXXXXX).' };
      }
      if (
        errInfo.code === 'auth/operation-not-allowed' ||
        errInfo.code === 'auth/configuration-not-found' ||
        errInfo.code === 'auth/billing-not-enabled' ||
        errInfo.code === 'auth/invalid-app-credential' ||
        errInfo.code === 'auth/captcha-check-failed' ||
        errInfo.code === 'auth/unauthorized-domain'
      ) {
        return {
          success: false,
          providerNotEnabled: true,
          error: 'שירות שליחת ה-SMS דורש הפעלת ספק Phone ב-Firebase Console. ניתן להמשיך באמצעות אימות האימייל.'
        };
      }
      if (errInfo.code === 'auth/too-many-requests' || errInfo.code === 'auth/quota-exceeded') {
        return {
          success: false,
          error: 'נשלחו יותר מדי בקשות SMS. אנא המתן מספר דקות או המשך עם אימות האימייל.'
        };
      }
      return {
        success: false,
        error: 'לא ניתן היה לשלוח קוד SMS כרגע. ניתן לנסות שוב או להמשיך באמצעות אימות האימייל.'
      };
    }
  };

  const verifyRegistrationSmsOtp = async (otpCode: string): Promise<{ success: boolean; error?: string }> => {
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      return { success: false, error: 'נא להזין קוד אימות בן 6 ספרות.' };
    }
    if (!confirmationResultRef.current) {
      return { success: false, error: 'לא נשלח קוד אימות פעיל. לחץ על "שלח קוד אימות" ונסה שוב.' };
    }

    try {
      const cred = await confirmationResultRef.current.confirm(cleanCode);
      setFirebaseUser(cred.user);
      confirmationResultRef.current = null;
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {}
        recaptchaVerifierRef.current = null;
      }

      const verifiedPhone = cred.user.phoneNumber || user?.phone || undefined;
      try {
        await setDoc(doc(db, 'users', cred.user.uid), {
          ...(verifiedPhone ? { phone: verifiedPhone } : {}),
          phoneVerified: true,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e) {
        console.warn('Firestore phoneVerified update notice:', e);
      }

      setUser((prev) => {
        if (!prev || prev.uid !== cred.user.uid) return prev;
        const updated: UserProfile = {
          ...prev,
          ...(verifiedPhone ? { phone: verifiedPhone } : {}),
          phoneVerified: true
        };
        if (typeof window !== 'undefined') {
          localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(updated));
        }
        return updated;
      });

      return { success: true };
    } catch (err: unknown) {
      const errInfo = getAuthErrorInfo(err);
      console.warn('SMS OTP verify notice:', errInfo.code, errInfo.message);
      if (errInfo.code === 'auth/invalid-verification-code') {
        return { success: false, error: 'קוד האימות שהוזן שגוי. אנא בדוק את ההודעה ונסה שוב.' };
      }
      if (errInfo.code === 'auth/code-expired') {
        return { success: false, error: 'פג תוקף קוד ה-SMS. לחץ על "שלח קוד שוב" לקבלת קוד חדש.' };
      }
      if (errInfo.code === 'auth/credential-already-in-use') {
        return { success: false, error: 'מספר טלפון זה כבר משויך לחשבון אחר במערכת.' };
      }
      if (errInfo.code === 'auth/provider-already-linked') {
        return { success: true };
      }
      return { success: false, error: 'אימות הקוד נכשל. אנא ודא את הקוד ונסה שוב.' };
    }
  };

  const completeInitialVerification = () => {
    setPendingInitialVerification(false);
    confirmationResultRef.current = null;
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {}
      recaptchaVerifierRef.current = null;
    }
  };

  // 4. LOGOUT
  const logout = async () => {
    const previousUid = user?.uid;
    completeInitialVerification();
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('Firebase signOut notice:', e);
    }
    setUser(null);
    setFirebaseUser(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(ACTIVE_USER_STORAGE_KEY);
        localStorage.removeItem(SAVED_PROFILES_KEY);
        localStorage.removeItem('c2s_username_map');
        localStorage.removeItem('cal2save_sync_token');
        if (previousUid) {
          localStorage.removeItem(`c2s_sync_token_${previousUid}`);
          localStorage.removeItem(`c2s_sub_${previousUid}`);
        }
      } catch {}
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
    const requestedCode = normalizeAdvisorCode(options.advisorCode || user.advisorCode || '');
    const cleanCode = isUsableAdvisorCode(requestedCode) ? requestedCode : undefined;

    const advisorFirmName = options.advisorFirm?.trim() || user.advisorFirm || (user.displayName ? `${user.displayName} - ייעוץ כלכלי` : 'ייעוץ פיננסי');
    const advisorPhoneNum = options.advisorPhone?.trim() || user.advisorPhone || '';

    const updated: UserProfile = {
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
        if (options.isAdvisor) {
          // Reserve the code first, then save the profile with the code that was actually reserved
          const syncedProfile = await syncAdvisorDirectoryEntry(updated);
          await setDoc(doc(db, 'users', user.uid), {
            role: cleanRole,
            isAdvisor: true,
            advisorFirm: advisorFirmName,
            advisorCode: syncedProfile.advisorCode || null,
            advisorPhone: advisorPhoneNum
          }, { merge: true });
          if (syncedProfile.advisorCode !== updated.advisorCode || syncedProfile.advisorFirm !== updated.advisorFirm) {
            saveUserSession(syncedProfile);
          }
        } else {
          await setDoc(doc(db, 'users', user.uid), {
            role: cleanRole,
            isAdvisor: false,
            advisorFirm: null,
            advisorCode: cleanCode || null,
            advisorPhone: null
          }, { merge: true });
        }
      } catch (e) {
        console.error('[AuthContext] Background advisor profile sync error:', e);
      }
    })();

    // Wait up to 5000ms so /advisors/{advisorCode} is committed before navigation
    await Promise.race([
      syncWork,
      new Promise<void>((resolve) => setTimeout(resolve, 5000))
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
      } catch (settingsErr: unknown) {
        console.warn('sendEmailVerification with ActionCodeSettings notice, attempting fallback:', settingsErr);
        await sendEmailVerification(targetUser);
        return { success: true };
      }
    } catch (err: unknown) {
      console.warn('sendEmailVerification notice:', err);
      const errInfo = getAuthErrorInfo(err);
      if (errInfo.code === 'auth/too-many-requests') {
        const msg = 'נשלחו יותר מדי בקשות בזמן קצר. אנא המתן מספר דקות ונסה שוב.';
        setAuthError(msg);
        return { success: false, error: msg };
      }
      const msg = errInfo.message || 'שגיאה בשליחת מייל אימות';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  // 7. RELOAD USER (refresh emailVerified status)
  const reloadUser = async () => {
    const targetUser = auth.currentUser || firebaseUser;
    if (targetUser && typeof targetUser.reload === 'function') {
      try {
        await targetUser.reload();
        const refreshed = auth.currentUser || targetUser;
        const isVerified = Boolean(refreshed.emailVerified);
        setFirebaseUser(refreshed);

        let becameVerified = false;
        setUser((prev) => {
          if (!prev) return prev;
          if (prev.emailVerified === isVerified) return prev;
          if (isVerified && !prev.emailVerified) {
            becameVerified = true;
          }
          const updated: UserProfile = { ...prev, emailVerified: isVerified };
          if (typeof window !== 'undefined') {
            localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(updated));
          }
          return updated;
        });

        if (becameVerified && refreshed.uid) {
          try {
            await setDoc(doc(db, 'users', refreshed.uid), { emailVerified: true }, { merge: true });
          } catch (err) {
            console.warn('Failed to update emailVerified in Firestore:', err);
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

    // Step 0: Apple users confirm with Apple (and the Apple token is revoked) before any data is deleted
    const hasApple = targetUser.providerData.some((p) => p.providerId === APPLE_PROVIDER_ID);
    if (hasApple && !passwordConfirmation) {
      const appleReauth = await reauthenticateAndRevokeApple(targetUser);
      if (!appleReauth.success) {
        setAuthError(appleReauth.error || null);
        return appleReauth;
      }
    }

    try {
      // Step A: Re-authenticate if password is provided
      if (passwordConfirmation && targetUser.email) {
        try {
          const credential = EmailAuthProvider.credential(targetUser.email, passwordConfirmation);
          await reauthenticateWithCredential(targetUser, credential);
        } catch (reauthErr: unknown) {
          console.warn('Re-auth notice during account deletion:', reauthErr);
          const reauthInfo = getAuthErrorInfo(reauthErr);
          if (reauthInfo.code === 'auth/wrong-password' || reauthInfo.code === 'auth/invalid-credential') {
            return { success: false, error: 'הסיסמה שהזנת אינה נכונה' };
          }
        }
      }

      // Step B (preferred): full deletion on the server (functions/deleteUserData.js): every
      // user document, sync tokens, advisor links, storage files, the subscription, then the Auth user.
      let serverDeleted = false;
      try {
        const deleteFn = httpsCallable<Record<string, never>, { success?: boolean }>(
          functions,
          'deleteMyAccount',
          { timeout: 120000 }
        );
        const res = await deleteFn({});
        serverDeleted = Boolean(res.data?.success);
      } catch (fnErr: unknown) {
        const info = fnErr as { code?: string; message?: string; details?: { failed?: string[] } } | null;
        if (info?.code === 'functions/failed-precondition' && info.message === 'auth/requires-recent-login') {
          return { success: false, error: 'auth/requires-recent-login' };
        }
        if (info?.details?.failed?.length) {
          const msg = 'מחיקת חלק מהנתונים נכשלה. אנא נסה שוב.';
          setAuthError(msg);
          return { success: false, error: msg };
        }
        // Function not reachable (e.g. not deployed yet): fall back to the older client-side deletion.
        console.warn('Server account deletion unavailable, using client fallback:', fnErr);
      }

      if (serverDeleted) {
        try {
          await signOut(auth);
        } catch (e) {
          console.warn('Sign-out after server deletion notice:', e);
        }
      } else {
        // Step B: Delete Firestore user data
        try {
          // 1. Delete user finances document
          await deleteDoc(doc(db, 'users', currentUid, 'data', 'finances'));
        } catch (e) {
          console.warn('Delete finances doc notice:', e);
        }

        // 1b. Delete "get to know you" profile (best-effort, never blocks deletion)
        await deleteCustomerProfile(currentUid);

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
        } catch (delUserErr: unknown) {
          console.warn('deleteUser auth error:', delUserErr);
          const delInfo = getAuthErrorInfo(delUserErr);
          if (delInfo.code === 'auth/requires-recent-login') {
            return { 
              success: false, 
              error: 'auth/requires-recent-login' 
            };
          }
          throw delUserErr;
        }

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
    } catch (err: unknown) {
      console.error('Account deletion error:', err);
      const errInfo = getAuthErrorInfo(err);
      const msg = errInfo.message || 'שגיאה במחיקת החשבון. אנא נסה שוב.';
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
        pendingInitialVerification,
        completeInitialVerification,
        sendRegistrationSmsOtp,
        verifyRegistrationSmsOtp,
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
