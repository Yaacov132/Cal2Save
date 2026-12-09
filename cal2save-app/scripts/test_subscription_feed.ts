/**
 * Subscription feed (GCP migration V2 step 4): the subscription listener moved out of SubscriptionContext behind
 * SubscriptionRepo. These tests pin the behaviour the context had with the inline Firestore onSnapshot.
 *
 * Run (from cal2save-app):
 *   node node_modules/typescript/bin/tsc scripts/test_subscription_feed.ts --outDir <temp dir> --module commonjs --target es2020 --skipLibCheck
 *   node <temp dir>/scripts/test_subscription_feed.js
 */
import { startSubscriptionFeed } from '../src/data/subscriptionFeed';
import type { SubscriptionRepo, SubscriptionHandlers } from '../src/data/subscriptionFeed';
import type { UserSubscription } from '../src/types/subscription';

let failures = 0;
function check(condition: boolean, msg: string) {
  if (condition) console.log(`✅ PASSED: ${msg}`);
  else { failures += 1; console.error(`❌ FAILED: ${msg}`); }
}
const sub = (status: UserSubscription['status']): UserSubscription => ({ uid: 'u1', planId: 'p', planName: 'P', status, source: 'trial', autoRenew: false, price: 0, currency: '₪', createdAt: 'x', updatedAt: 'x' });

function harness(serverResult: UserSubscription | null | 'never') {
  const state = { subs: [] as Array<UserSubscription | null>, loading: [] as boolean[], fetches: 0, unsubscribed: 0, subscribedUid: '' as string, warnings: 0 };
  let handlers!: SubscriptionHandlers; let resolveFetch: (v: UserSubscription | null) => void = () => {};
  const repo: SubscriptionRepo = { subscribe(uid, h) { state.subscribedUid = uid; handlers = h; return () => { state.unsubscribed++; }; } };
  const stop = startSubscriptionFeed(repo, 'u1', {
    setSubscription: s => state.subs.push(s),
    setLoading: l => state.loading.push(l),
    fetchServerSubscriptionStatus: () => { state.fetches++; return serverResult === 'never' ? new Promise(r => { resolveFetch = r; }) : Promise.resolve(serverResult); },
    warn: () => { state.warnings++; },
  });
  return { state, stop, emit: handlers, resolveFetch: (v: UserSubscription | null) => resolveFetch(v), get h() { return handlers; } };
}
const tick = () => new Promise(r => setTimeout(r, 0));

async function main() {
  {
    const t = harness(null); t.h.onData(sub('active'));
    check(t.state.subscribedUid === 'u1', 'SUB-001 the feed subscribes for the signed-in uid');
    check(t.state.subs.length === 1 && t.state.subs[0]?.status === 'active' && t.state.loading.join() === 'false' && t.state.fetches === 0, 'SUB-002 an existing document is shown as is: loading ends, no server call');
  }
  {
    const t = harness(sub('trial')); t.h.onData(null); await tick();
    check(t.state.fetches === 1 && t.state.subs.length === 1 && t.state.subs[0]?.status === 'trial' && t.state.loading.join() === 'false', 'SUB-003 a missing document initialises the trial on the server, shows it, then ends loading');
  }
  {
    const t = harness(null); t.h.onData(null); await tick();
    check(t.state.fetches === 1 && t.state.subs.length === 0 && t.state.loading.join() === 'false', 'SUB-004 a missing document with no server answer leaves the subscription unset and ends loading');
  }
  {
    const t = harness(sub('active')); t.h.onError(new Error('permission-denied')); await tick();
    check(t.state.warnings === 1 && t.state.fetches === 1 && t.state.subs[0]?.status === 'active' && t.state.loading.join() === 'false', 'SUB-005 a listener error warns and falls back to the server callable');
  }
  {
    const t = harness('never'); t.h.onData(null);
    t.stop(); t.resolveFetch(sub('trial')); await tick();
    check(t.state.unsubscribed === 1 && t.state.subs.length === 0 && t.state.loading.length === 0, 'SUB-006 stopping unsubscribes, and a server answer that arrives afterwards (user switched) is ignored');
  }
  {
    const t = harness(null); t.stop(); t.stop();
    check(t.state.unsubscribed === 1, 'SUB-007 stop is idempotent');
  }
  console.log(failures === 0 ? '\nALL SUBSCRIPTION FEED TESTS PASSED' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
main();
