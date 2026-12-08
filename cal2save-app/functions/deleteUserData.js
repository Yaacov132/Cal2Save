'use strict';
/**
 * Full account deletion, server side (admin SDK, so firestore.rules cannot block a step).
 * Called by the app before it signs the user out. The client-only deletion it replaces left
 * behind mortgage/portfolio/wishlist, sync tokens, advisor links (the advisor kept seeing data),
 * travel documents in Storage, AI usage events, and an active subscription that kept renewing.
 *
 * Kept on purpose: subscription_orders (billing records for accounting). Whether and when to
 * remove them is a business/legal decision.
 */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

const RECENT_LOGIN_SECONDS = 10 * 60;

async function deleteWhere(db, collectionName, field, value) {
  const snap = await db.collection(collectionName).where(field, '==', value).get();
  await Promise.all(snap.docs.map((d) => db.recursiveDelete(d.ref)));
  return snap.docs.length;
}

/** Deletes everything stored for uid. Each step runs even if another fails; failures are returned. */
async function deleteAllUserData({ db, bucket, uid }) {
  if (typeof uid !== 'string' || !uid) throw new Error('uid required');
  const failed = [];
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (err) {
      console.error(`account deletion step failed: ${name}`, err.code || err.message);
      failed.push(name);
    }
  };

  // First stop billing, so a partial failure later can never leave a renewing subscription.
  await step('subscription', () => db.collection('subscriptions').doc(uid).delete());

  await step('sync_tokens', async () => {
    const tokens = await db.collection('api_tokens').where('uid', '==', uid).get();
    const ids = tokens.docs.map((d) => d.ref.path.split('/').pop());
    for (let i = 0; i < ids.length; i += 30) {
      const inbox = await db.collection('apple_pay_inbox').where('token', 'in', ids.slice(i, i + 30)).get();
      await Promise.all(inbox.docs.map((d) => d.ref.delete()));
    }
    await Promise.all(tokens.docs.map((d) => d.ref.delete()));
  });

  // Links where the user is the client or the advisor, with their months/tasks subcollections.
  await step('advisor_links', async () => {
    await deleteWhere(db, 'advisor_links', 'clientUid', uid);
    await deleteWhere(db, 'advisor_links', 'advisorUid', uid);
  });
  await step('advisors', () => deleteWhere(db, 'advisors', 'advisorUid', uid));
  await step('usernames', () => deleteWhere(db, 'usernames', 'uid', uid));
  await step('ai_usage', async () => {
    await deleteWhere(db, 'ai_usage_events', 'uid', uid);
    await db.collection('ai_rate_limits').doc(uid).delete();
  });
  await step('storage', () => bucket.deleteFiles({ prefix: `users/${uid}/` }));
  // Last: users/{uid} and every subcollection (finances, mortgage, portfolio, wishlist, profile...).
  await step('user_doc', () => db.recursiveDelete(db.collection('users').doc(uid)));

  return { failed };
}

const deleteMyAccount = onCall(
  { region: 'europe-west1', cors: true, timeoutSeconds: 120, maxInstances: 5 },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'פעולה זו דורשת משתמש מחובר.');
    }
    // Same protection as Firebase's own deleteUser: a stolen old session cannot wipe an account.
    const authTime = Number(request.auth.token.auth_time || 0);
    if (Date.now() / 1000 - authTime > RECENT_LOGIN_SECONDS) {
      throw new HttpsError('failed-precondition', 'auth/requires-recent-login');
    }

    const uid = request.auth.uid;
    const { failed } = await deleteAllUserData({
      db: admin.firestore(),
      bucket: admin.storage().bucket(),
      uid,
    });
    if (failed.length) {
      // The Auth user is kept so the user (or support) can retry; nothing is half-hidden.
      throw new HttpsError('internal', 'מחיקת חלק מהנתונים נכשלה. אנא נסה שוב.', { failed });
    }
    await admin.auth().deleteUser(uid);
    console.log('account deleted');
    return { success: true };
  }
);

module.exports = { deleteAllUserData, deleteMyAccount };
