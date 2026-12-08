'use strict';
/**
 * Per-user rate limit for the AI functions (chat and document scan).
 * State lives in ai_rate_limits/{uid} (server-only: firestore.rules default-deny covers it).
 * Limits can be overridden without a deploy in config/ai_limits:
 *   { chat: { perMinute, perDay }, document: { perMinute, perDay } }
 * Starting values, to be calibrated (see .claude/skills/ai-gateway section 4.5).
 */
const { HttpsError } = require('firebase-functions/v2/https');

const DEFAULT_LIMITS = {
  chat: { perMinute: 6, perDay: 100 },
  document: { perMinute: 3, perDay: 30 },
};
const CONFIG_CACHE_MS = 5 * 60 * 1000;
let cachedConfig = null;
let cachedAt = 0;

function jerusalemDay(ms) {
  // en-CA formats as YYYY-MM-DD
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
}

/** Pure decision: no I/O, so it can be unit tested. */
function evaluateRateLimit(state, limits, now) {
  const s = state || {};
  const today = jerusalemDay(now);
  const sameMinute = typeof s.minuteStart === 'number' && now - s.minuteStart < 60000;
  const minuteStart = sameMinute ? s.minuteStart : now;
  const minuteCount = sameMinute ? s.minuteCount || 0 : 0;
  const dayCount = s.day === today ? s.dayCount || 0 : 0;

  if (dayCount >= limits.perDay) return { allowed: false, reason: 'day' };
  if (minuteCount >= limits.perMinute) return { allowed: false, reason: 'minute' };
  return {
    allowed: true,
    next: { minuteStart, minuteCount: minuteCount + 1, day: today, dayCount: dayCount + 1 },
  };
}

function validLimit(l) {
  return l && Number.isInteger(l.perMinute) && l.perMinute > 0 && Number.isInteger(l.perDay) && l.perDay > 0;
}

async function loadLimits(db, kind) {
  const now = Date.now();
  if (!cachedConfig || now - cachedAt > CONFIG_CACHE_MS) {
    try {
      const snap = await db.collection('config').doc('ai_limits').get();
      cachedConfig = snap.exists ? snap.data() : {};
    } catch (err) {
      console.warn('ai_limits config read failed, using defaults:', err.code || err.message);
      cachedConfig = {};
    }
    cachedAt = now;
  }
  return validLimit(cachedConfig[kind]) ? cachedConfig[kind] : DEFAULT_LIMITS[kind];
}

/** Throws resource-exhausted when the user is over the limit. Transactional, so parallel calls count correctly. */
async function enforceAiRateLimit(db, uid, kind) {
  const limits = await loadLimits(db, kind);
  const ref = db.collection('ai_rate_limits').doc(uid);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = snap.exists ? snap.data()[kind] : null;
    const r = evaluateRateLimit(state, limits, Date.now());
    if (r.allowed) tx.set(ref, { [kind]: r.next }, { merge: true });
    return r;
  });
  if (!result.allowed) {
    console.warn(`ai rate limit hit kind=${kind} reason=${result.reason}`);
    throw new HttpsError(
      'resource-exhausted',
      result.reason === 'day'
        ? 'הגעת למכסת השימוש היומית ב-AI. אפשר לנסות שוב מחר.'
        : 'יותר מדי בקשות בזמן קצר. נסה שוב בעוד דקה.'
    );
  }
}

module.exports = { evaluateRateLimit, enforceAiRateLimit, jerusalemDay, DEFAULT_LIMITS };
