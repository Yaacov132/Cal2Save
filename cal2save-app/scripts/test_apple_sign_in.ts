// Tests for Sign in with Apple helpers (src/lib/appleSignIn.ts).
// Pure logic only: no Firebase, no network, no native plugin. Native/Firebase calls are mocked.
import {
  APPLE_PROVIDER_ID,
  APPLE_WEB_SERVICES_ID,
  APPLE_REDIRECT_URI,
  selectAppleSignInFlow,
  generateRawNonce,
  sha256Hex,
  createNoncePair,
  buildAppleDisplayName,
  isAppleRelayEmail,
  classifyAppleError,
  appleErrorMessage,
  isApplePasswordlessUser,
  pickAvailableUsername,
  performNativeAppleSignIn,
  AppleSignInError,
  type NativeAppleAuthorizeOptions,
} from '../src/lib/appleSignIn';

let passed = 0;
function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${msg}`);
    process.exit(1);
  }
  passed++;
  console.log(`✅ PASSED: ${msg}`);
}

async function main() {
  console.log('--- Sign in with Apple tests ---');

  // 1. Constants match the Apple Developer / Firebase setup
  assert(APPLE_PROVIDER_ID === 'apple.com', 'provider id is apple.com');
  assert(APPLE_WEB_SERVICES_ID === 'com.cal2save.web', 'Services ID is com.cal2save.web');
  assert(APPLE_REDIRECT_URI === 'https://cal2save.firebaseapp.com/__/auth/handler', 'redirect URI is the Firebase auth handler');

  // 2. Flow selection per platform
  assert(selectAppleSignInFlow('ios', true) === 'native-ios', 'iOS app uses the native Apple sheet');
  assert(selectAppleSignInFlow('android', true) === 'unsupported', 'Android app is not supported (WebView popup is unreliable)');
  assert(selectAppleSignInFlow('web', false) === 'web-popup', 'website uses the Firebase popup');
  assert(selectAppleSignInFlow('ios', false) === 'web-popup', 'Safari on iPhone (not the app) uses the popup');

  // 3. SHA-256 known vector
  assert(
    (await sha256Hex('abc')) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'sha256Hex matches the standard test vector'
  );

  // 4. Raw nonce: length, charset, randomness
  const n1 = generateRawNonce();
  const n2 = generateRawNonce();
  assert(n1.length === 32, 'raw nonce default length is 32');
  assert(/^[0-9A-Za-z\-._]+$/.test(n1), 'raw nonce uses the safe charset');
  assert(n1 !== n2, 'two nonces differ');
  assert(generateRawNonce(48).length === 48, 'custom nonce length is honoured');

  // 5. Nonce pair: hashed = sha256(raw)
  const pair = await createNoncePair();
  assert(pair.hashedNonce === (await sha256Hex(pair.rawNonce)), 'hashed nonce is sha256 of raw nonce');

  // 6. Native flow: hashed nonce goes to Apple, raw nonce goes to Firebase
  {
    let seenAuthorize: NativeAppleAuthorizeOptions | null = null;
    let seenFirebase: { idToken: string; rawNonce: string } | null = null;
    const res = await performNativeAppleSignIn({
      nonce: async () => ({ rawNonce: 'RAW', hashedNonce: 'HASHED' }),
      authorize: async (opts) => {
        seenAuthorize = opts;
        return {
          response: {
            user: '001.abc',
            email: 'x@privaterelay.appleid.com',
            givenName: 'ישראל',
            familyName: 'ישראלי',
            identityToken: 'ID_TOKEN',
            authorizationCode: 'AUTH_CODE',
          },
        };
      },
      signInWithIdToken: async (input) => {
        seenFirebase = input;
        return { uid: 'uid-1' };
      },
    });
    const a = seenAuthorize as NativeAppleAuthorizeOptions | null;
    const f = seenFirebase as { idToken: string; rawNonce: string } | null;
    assert(a?.nonce === 'HASHED', 'Apple receives the hashed nonce');
    assert(Boolean(a?.scopes?.includes('email') && a?.scopes?.includes('name')), 'email and name scopes requested');
    assert(a?.clientId === APPLE_WEB_SERVICES_ID && a?.redirectURI === APPLE_REDIRECT_URI, 'clientId/redirectURI passed');
    assert(f?.idToken === 'ID_TOKEN' && f?.rawNonce === 'RAW', 'Firebase receives the id token and the raw nonce');
    assert(res.result.uid === 'uid-1', 'Firebase result is returned');
    assert(res.displayName === 'ישראל ישראלי', 'display name built from Apple name (first sign-in only)');
    assert(res.authorizationCode === 'AUTH_CODE', 'authorization code kept for token revocation');
  }

  // 7. Native flow: missing identity token -> error, Firebase never called
  {
    let firebaseCalled = false;
    let caught: unknown = null;
    try {
      await performNativeAppleSignIn({
        nonce: async () => ({ rawNonce: 'R', hashedNonce: 'H' }),
        authorize: async () => ({
          response: { user: null, email: null, givenName: null, familyName: null, identityToken: '', authorizationCode: '' },
        }),
        signInWithIdToken: async () => {
          firebaseCalled = true;
          return {};
        },
      });
    } catch (e) {
      caught = e;
    }
    assert(caught instanceof AppleSignInError && caught.code === 'apple/missing-identity-token', 'missing token raises apple/missing-identity-token');
    assert(!firebaseCalled, 'Firebase is not called without a token');
  }

  // 8. Native flow: existing account with same email -> error keeps the credential for linking
  {
    let caught: unknown = null;
    try {
      await performNativeAppleSignIn({
        nonce: async () => ({ rawNonce: 'R2', hashedNonce: 'H2' }),
        authorize: async () => ({
          response: { user: 'u', email: 'a@b.com', givenName: null, familyName: null, identityToken: 'TOK', authorizationCode: 'C' },
        }),
        signInWithIdToken: async () => {
          throw { code: 'auth/account-exists-with-different-credential', message: 'exists' };
        },
      });
    } catch (e) {
      caught = e;
    }
    assert(caught instanceof AppleSignInError, 'Firebase error is wrapped in AppleSignInError');
    const err = caught as AppleSignInError;
    assert(err.code === 'auth/account-exists-with-different-credential', 'Firebase error code preserved');
    assert(err.credentialInput?.idToken === 'TOK' && err.credentialInput?.rawNonce === 'R2', 'pending credential kept for later linking');
    assert(err.email === 'a@b.com', 'email kept so the user knows which account to use');
  }

  // 9. Native flow: user cancels the Apple sheet
  {
    let caught: unknown = null;
    try {
      await performNativeAppleSignIn({
        nonce: async () => ({ rawNonce: 'R', hashedNonce: 'H' }),
        authorize: async () => {
          throw new Error('The operation couldn’t be completed. (com.apple.AuthenticationServices.AuthorizationError error 1001.)');
        },
        signInWithIdToken: async () => ({}),
      });
    } catch (e) {
      caught = e;
    }
    assert(classifyAppleError(caught) === 'cancelled', 'Apple error 1001 is classified as cancelled');
  }

  // 10. Error classification + Hebrew messages
  assert(classifyAppleError({ code: 'auth/popup-closed-by-user' }) === 'cancelled', 'closed popup = cancelled');
  assert(classifyAppleError({ code: 'auth/account-exists-with-different-credential' }) === 'account-exists', 'account-exists classified');
  assert(classifyAppleError({ code: 'auth/operation-not-allowed' }) === 'not-enabled', 'provider disabled classified');
  assert(classifyAppleError({ code: 'auth/network-request-failed' }) === 'network', 'network classified');
  assert(classifyAppleError({ code: 'auth/popup-blocked' }) === 'popup-blocked', 'popup blocked classified');
  assert(classifyAppleError({ code: 'auth/invalid-credential' }) === 'invalid', 'invalid credential classified');
  assert(classifyAppleError(new Error('boom')) === 'other', 'unknown error = other');
  for (const kind of ['cancelled', 'account-exists', 'not-enabled', 'network', 'popup-blocked', 'invalid', 'unsupported', 'other'] as const) {
    const m = appleErrorMessage(kind);
    assert(typeof m === 'string' && m.length > 5 && /[א-ת]/.test(m), `Hebrew message exists for ${kind}`);
  }
  assert(appleErrorMessage('account-exists', 'a@b.com').includes('a@b.com'), 'account-exists message names the email');

  // 11. Display name helper
  assert(buildAppleDisplayName('Dana', 'Levi') === 'Dana Levi', 'first + last');
  assert(buildAppleDisplayName('Dana', null) === 'Dana', 'first only');
  assert(buildAppleDisplayName('  ', undefined) === undefined, 'empty -> undefined');

  // 12. Relay email + passwordless detection
  assert(isAppleRelayEmail('abc@privaterelay.appleid.com'), 'relay email detected');
  assert(!isAppleRelayEmail('dana@gmail.com'), 'normal email is not relay');
  assert(!isAppleRelayEmail(null), 'null email is not relay');
  assert(isApplePasswordlessUser(['apple.com']), 'Apple-only user is passwordless');
  assert(!isApplePasswordlessUser(['apple.com', 'password']), 'Apple + password user is not passwordless');
  assert(!isApplePasswordlessUser(['google.com']), 'Google-only user is not an Apple user');

  // 13. Username: never take a username that belongs to someone else
  {
    const taken = new Set(['dana', 'dana_2']);
    const isTaken = async (u: string) => taken.has(u);
    assert((await pickAvailableUsername('moshe', 'uid123456', isTaken)) === 'moshe', 'free username used as is');
    assert((await pickAvailableUsername('dana', 'uid123456', isTaken)) === 'dana_3', 'taken username gets a numeric suffix');
    assert((await pickAvailableUsername('Dana Levi!', 'uid123456', isTaken)) === 'danalevi', 'username sanitized to [a-z0-9_]');
    assert((await pickAvailableUsername('א', 'uidABCDEF99', isTaken)) === 'apple_uidabc', 'non-latin/short name falls back to apple_<uid>');
    assert((await pickAvailableUsername('', 'uidQQQ111', isTaken, { fallbackPrefix: 'user' })) === 'user_uidqqq', 'custom fallback prefix for Google users');
    const allTaken = async () => true;
    const last = await pickAvailableUsername('dana', 'uidXYZ789', allTaken);
    assert(last === 'dana_uidxyz', 'falls back to uid suffix when all numeric suffixes are taken');
  }

  console.log(`\n🎉 ALL ${passed} APPLE SIGN-IN ASSERTIONS PASSED!`);
}

main().catch((e) => {
  console.error('❌ Unexpected error', e);
  process.exit(1);
});
