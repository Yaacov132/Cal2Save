/**
 * Advisor code helpers (no Firebase imports, safe to use from AuthContext and services).
 */

/**
 * Normalizes advisor code input (handles unicode dashes from iOS/WhatsApp, whitespace, case)
 */
export function normalizeAdvisorCode(code: string): string {
  return (code || '')
    .trim()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '')
    .toUpperCase();
}

// No 0/O or 1/I/L so codes are easy to read aloud and type from a WhatsApp message
const ADVISOR_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Generates a random advisor code like "ADV-7K3QXM".
 * Uniqueness is enforced by the caller, which reserves /advisors/{code} only when it does not exist.
 */
export function generateAdvisorCode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < length; i++) {
    suffix += ADVISOR_CODE_ALPHABET[bytes[i] % ADVISOR_CODE_ALPHABET.length];
  }
  return `ADV-${suffix}`;
}

/** Valid Firestore doc id for /advisors (rules allow 2..64 chars; no slashes) */
export function isUsableAdvisorCode(code: string | undefined | null): boolean {
  return /^[A-Z0-9_-]{2,64}$/.test(normalizeAdvisorCode(code || ''));
}
