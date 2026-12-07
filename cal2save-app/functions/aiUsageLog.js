'use strict';
/**
 * Usage metadata for the admin dashboard: who, kind, model, outcome, token counts.
 * Never message or document content. Server-only collection (firestore.rules denies clients).
 * A logging problem never fails the user's request.
 * The write is awaited before the reply: after a function replies its CPU is throttled and an
 * unfinished write can be lost. The first write on a cold instance can take a few seconds.
 */
const KEEP_DAYS = 90;
const MAX_WAIT_MS = 8000;

async function logAiUsage(db, uid, kind, model, status, usage) {
  let timer;
  try {
    const now = Date.now();
    const write = db.collection('ai_usage_events').add({
      uid,
      kind,
      model,
      status,
      inputTokens: usage?.promptTokenCount || 0,
      outputTokens: (usage?.candidatesTokenCount || 0) + (usage?.thoughtsTokenCount || 0),
      createdAt: new Date(now),
      expireAt: new Date(now + KEEP_DAYS * 86400000), // for a Firestore TTL policy
    });
    const done = await Promise.race([
      write.then(() => true),
      new Promise((resolve) => { timer = setTimeout(() => resolve(false), MAX_WAIT_MS); }),
    ]);
    if (done) console.log('ai usage recorded', kind, model, status);
    else console.warn('ai usage log timed out', kind, model);
  } catch (err) {
    console.warn('ai usage log failed:', err.code || err.message);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { logAiUsage };
