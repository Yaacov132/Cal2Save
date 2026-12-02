// Sign in with Apple helpers for Cal2Save.
//
// Pure logic, no Firebase and no Capacitor imports, so it can be unit tested
// (scripts/test_apple_sign_in.ts). AuthContext wires these helpers to Firebase
// Auth (web SDK) and to the native plugin @capacitor-community/apple-sign-in.
//
// Flows:
//  - Website / PC / Safari:  Firebase signInWithPopup(OAuthProvider('apple.com')).
//  - iOS app (Capacitor):    native Apple sheet -> identityToken + raw nonce ->
//                            Firebase signInWithCredential. The same token + nonce
//                            pair works with Supabase signInWithIdToken later.
//  - Android app:            not supported for now (WebView popup is unreliable).
//
// No secrets live here. The Apple private key (.p8) is configured only in the
// Firebase Console.

export const APPLE_PROVIDER_ID = 'apple.com';
/** Apple Services ID used for the web flow (Apple Developer > Identifiers). */
export const APPLE_WEB_SERVICES_ID = 'com.cal2save.web';
/** Firebase auth handler registered as Return URL for the Services ID. */
export const APPLE_REDIRECT_URI = 'https://cal2save.firebaseapp.com/__/auth/handler';

export type AppleSignInFlow = 'native-ios' | 'web-popup' | 'unsupported';

export function selectAppleSignInFlow(platform: string, isNativePlatform: boolean): AppleSignInFlow {
  if (!isNativePlatform) return 'web-popup';
  if (platform === 'ios') return 'native-ios';
  return 'unsupported';
}

const NONCE_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._';

function getCrypto(): Crypto {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c || typeof c.getRandomValues !== 'function' || !c.subtle) {
    throw new AppleSignInError('apple/crypto-unavailable', 'Web Crypto is not available');
  }
  return c;
}

/** Cryptographically random nonce (unbiased by rejection sampling). */
export function generateRawNonce(length = 32): string {
  const c = getCrypto();
  const max = 256 - (256 % NONCE_CHARSET.length);
  let out = '';
  while (out.length < length) {
    const bytes = new Uint8Array(length);
    c.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < max && out.length < length) out += NONCE_CHARSET[b % NONCE_CHARSET.length];
    }
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await getCrypto().subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Apple gets the hashed nonce, Firebase gets the raw one and checks the hash. */
export async function createNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const rawNonce = generateRawNonce();
  return { rawNonce, hashedNonce: await sha256Hex(rawNonce) };
}

export function buildAppleDisplayName(givenName?: string | null, familyName?: string | null): string | undefined {
  const name = [givenName, familyName]
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(' ');
  return name || undefined;
}

export function isAppleRelayEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith('@privaterelay.appleid.com'));
}

/** True when the account signs in only with Apple (no password to re-authenticate with). */
export function isApplePasswordlessUser(providerIds: string[]): boolean {
  return providerIds.includes(APPLE_PROVIDER_ID) && !providerIds.includes('password');
}

export class AppleSignInError extends Error {
  code: string;
  /** Apple credential that could not be used yet (e.g. account exists). Kept in memory only. */
  credentialInput?: { idToken: string; rawNonce: string };
  email?: string | null;
  constructor(code: string, message?: string) {
    super(message || code);
    this.name = 'AppleSignInError';
    this.code = code;
  }
}

export type AppleErrorKind =
  | 'cancelled'
  | 'account-exists'
  | 'not-enabled'
  | 'network'
  | 'popup-blocked'
  | 'invalid'
  | 'unsupported'
  | 'other';

function errorCodeAndMessage(err: unknown): { code: string; message: string } {
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; message?: unknown };
    return { code: typeof e.code === 'string' ? e.code : '', message: typeof e.message === 'string' ? e.message : '' };
  }
  return { code: '', message: typeof err === 'string' ? err : '' };
}

export function classifyAppleError(err: unknown): AppleErrorKind {
  const { code, message } = errorCodeAndMessage(err);
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/user-cancelled' ||
    /AuthorizationError error 1001|\b1001\b|cancel/i.test(message)
  ) {
    return 'cancelled';
  }
  if (code === 'auth/account-exists-with-different-credential' || code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
    return 'account-exists';
  }
  if (code === 'auth/operation-not-allowed') return 'not-enabled';
  if (code === 'auth/network-request-failed') return 'network';
  if (code === 'auth/popup-blocked') return 'popup-blocked';
  if (code === 'auth/invalid-credential' || code === 'auth/missing-or-invalid-nonce' || code === 'apple/missing-identity-token') {
    return 'invalid';
  }
  if (code === 'apple/unsupported-platform' || code === 'auth/operation-not-supported-in-this-environment') return 'unsupported';
  return 'other';
}

export function appleErrorMessage(kind: AppleErrorKind, email?: string | null): string {
  switch (kind) {
    case 'cancelled':
      return 'ההתחברות עם Apple בוטלה לפני סיום הפעולה.';
    case 'account-exists':
      return `כבר קיים חשבון Cal2Save עם האימייל ${email || 'הזה'}. התחבר בדרך שבה נרשמת (סיסמה או Google), ו-Apple יחובר לאותו חשבון אוטומטית, כך שכל הנתונים יישמרו.`;
    case 'not-enabled':
      return 'התחברות עם Apple עדיין לא הופעלה בשרת. נסה שוב מאוחר יותר או התחבר בדרך אחרת.';
    case 'network':
      return 'שגיאת רשת. בדוק את החיבור לאינטרנט ונסה שוב.';
    case 'popup-blocked':
      return 'חלון ההתחברות של Apple נחסם על ידי הדפדפן. אפשר חלונות קופצים לאתר ונסה שוב.';
    case 'invalid':
      return 'Apple החזירה אישור לא תקין. נסה להתחבר שוב.';
    case 'unsupported':
      return 'התחברות עם Apple זמינה כרגע באתר ובאפליקציית האייפון. במכשיר הזה התחבר עם אימייל וסיסמה.';
    default:
      return 'שגיאה בהתחברות עם Apple. נסה שוב.';
  }
}

/**
 * Username for a new social account without ever taking one owned by someone else.
 * `isTaken` should check usernames/{name} in Firestore.
 */
export async function pickAvailableUsername(
  base: string,
  uid: string,
  isTaken: (username: string) => Promise<boolean>,
  options: { fallbackPrefix?: string; maxNumericTries?: number } = {}
): Promise<string> {
  const { fallbackPrefix = 'apple', maxNumericTries = 20 } = options;
  const uidPart = uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'user';
  const clean = (base || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40);
  if (clean.length < 2) return `${fallbackPrefix}_${uidPart}`;
  if (!(await isTaken(clean))) return clean;
  for (let i = 2; i <= maxNumericTries; i++) {
    const candidate = `${clean}_${i}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  return `${clean}_${uidPart}`;
}

export interface NativeAppleAuthorizeOptions {
  clientId: string;
  redirectURI: string;
  scopes?: string;
  state?: string;
  nonce?: string;
}

export interface NativeAppleAuthorizeResponse {
  response: {
    user: string | null;
    email: string | null;
    givenName: string | null;
    familyName: string | null;
    identityToken: string;
    authorizationCode: string;
  };
}

export interface NativeAppleSignInDeps<T> {
  authorize: (options: NativeAppleAuthorizeOptions) => Promise<NativeAppleAuthorizeResponse>;
  signInWithIdToken: (input: { idToken: string; rawNonce: string }) => Promise<T>;
  nonce?: () => Promise<{ rawNonce: string; hashedNonce: string }>;
}

export interface NativeAppleSignInResult<T> {
  result: T;
  displayName?: string;
  email: string | null;
  authorizationCode: string;
}

/** Native iOS flow: Apple sheet -> Firebase credential. */
export async function performNativeAppleSignIn<T>(deps: NativeAppleSignInDeps<T>): Promise<NativeAppleSignInResult<T>> {
  const { rawNonce, hashedNonce } = await (deps.nonce || createNoncePair)();

  const { response } = await deps.authorize({
    clientId: APPLE_WEB_SERVICES_ID,
    redirectURI: APPLE_REDIRECT_URI,
    scopes: 'email name',
    nonce: hashedNonce,
  });

  if (!response?.identityToken) {
    throw new AppleSignInError('apple/missing-identity-token', 'Apple did not return an identity token');
  }

  const credentialInput = { idToken: response.identityToken, rawNonce };
  try {
    const result = await deps.signInWithIdToken(credentialInput);
    return {
      result,
      displayName: buildAppleDisplayName(response.givenName, response.familyName),
      email: response.email,
      authorizationCode: response.authorizationCode,
    };
  } catch (err) {
    const { code, message } = errorCodeAndMessage(err);
    const wrapped = new AppleSignInError(code || 'apple/firebase-sign-in-failed', message);
    wrapped.credentialInput = credentialInput;
    wrapped.email = response.email;
    throw wrapped;
  }
}
