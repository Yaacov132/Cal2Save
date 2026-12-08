'use strict';
// Run: cd functions && node --test test/deleteUserData.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { deleteAllUserData } = require('../deleteUserData');

/** Minimal in-memory Firestore: flat map of path -> data, enough for the calls deleteAllUserData makes. */
function fakeDb(seed) {
  const docs = new Map(Object.entries(seed));
  const docRef = (path) => ({
    path,
    delete: async () => { docs.delete(path); },
  });
  const collection = (name) => ({
    doc: (id) => docRef(`${name}/${id}`),
    where: (field, op, value) => {
      assert.equal(op, field === 'token' ? 'in' : '==');
      return {
        get: async () => ({
          docs: [...docs.entries()]
            .filter(([p, d]) => {
              const parts = p.split('/');
              if (parts.length !== 2 || parts[0] !== name) return false;
              return op === 'in' ? value.includes(d[field]) : d[field] === value;
            })
            .map(([p]) => ({ ref: docRef(p) })),
        }),
      };
    },
  });
  return {
    docs,
    collection,
    recursiveDelete: async (ref) => {
      for (const p of [...docs.keys()]) if (p === ref.path || p.startsWith(ref.path + '/')) docs.delete(p);
    },
  };
}

const ME = 'uid_me';
const OTHER = 'uid_other';

function seed() {
  return {
    [`users/${ME}`]: { username: 'me' },
    [`users/${ME}/data/finances`]: {},
    [`users/${ME}/data/mortgage`]: {},
    [`users/${ME}/data/portfolio`]: {},
    [`users/${ME}/data/wishlist`]: {},
    [`users/${OTHER}`]: {},
    [`users/${OTHER}/data/finances`]: {},
    'usernames/me': { uid: ME },
    'usernames/other': { uid: OTHER },
    'api_tokens/tokMe1234567890abc': { uid: ME },
    'api_tokens/tokOther1234567890': { uid: OTHER },
    'apple_pay_inbox/e1': { token: 'tokMe1234567890abc' },
    'apple_pay_inbox/e2': { token: 'tokOther1234567890' },
    'advisor_links/l1': { clientUid: ME, advisorUid: OTHER },
    'advisor_links/l1/months/2026-12': {},
    'advisor_links/l1/tasks/t1': {},
    'advisor_links/l2': { clientUid: OTHER, advisorUid: 'uid_third' },
    'advisors/MYCODE': { advisorUid: ME },
    'advisors/THEIRS': { advisorUid: OTHER },
    [`subscriptions/${ME}`]: { uid: ME, autoRenew: true },
    [`subscriptions/${OTHER}`]: { uid: OTHER, autoRenew: true },
    'ai_usage_events/a1': { uid: ME },
    'ai_usage_events/a2': { uid: OTHER },
    [`ai_rate_limits/${ME}`]: {},
    'subscription_orders/o1': { uid: ME },
  };
}

test('deletes every piece of the user data and nothing of other users', async () => {
  const db = fakeDb(seed());
  const deletedPrefixes = [];
  const bucket = { deleteFiles: async ({ prefix }) => { deletedPrefixes.push(prefix); } };

  await deleteAllUserData({ db, bucket, uid: ME });

  const left = [...db.docs.keys()].sort();
  assert.deepEqual(left, [
    'advisor_links/l2',
    'advisors/THEIRS',
    'ai_usage_events/a2',
    'api_tokens/tokOther1234567890',
    'apple_pay_inbox/e2',
    // Billing records are kept for accounting (not deleted here, see deleteUserData.js).
    'subscription_orders/o1',
    `subscriptions/${OTHER}`,
    'usernames/other',
    `users/${OTHER}`,
    `users/${OTHER}/data/finances`,
  ].sort());
  assert.deepEqual(deletedPrefixes, [`users/${ME}/`]);
});

test('a failing step does not stop the others, and is reported', async () => {
  const db = fakeDb(seed());
  const bucket = { deleteFiles: async () => { throw new Error('storage down'); } };
  const result = await deleteAllUserData({ db, bucket, uid: ME });
  assert.deepEqual(result.failed, ['storage']);
  assert.ok(!db.docs.has(`users/${ME}/data/finances`));
  assert.ok(!db.docs.has(`subscriptions/${ME}`));
});

test('refuses an empty uid', async () => {
  await assert.rejects(() => deleteAllUserData({ db: fakeDb({}), bucket: {}, uid: '' }));
});
