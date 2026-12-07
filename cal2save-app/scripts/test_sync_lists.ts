/**
 * Synced lists (savings goals "יעדי חיסכון", shifts, payment cards, budget limits, custom
 * categories) regression tests for the login merge + tombstones + save confirmation.
 *
 * Run (from cal2save-app):
 *   node node_modules/typescript/bin/tsc scripts/test_sync_lists.ts --outDir <temp dir> --module commonjs --target es2020 --skipLibCheck
 *   node <temp dir>/scripts/test_sync_lists.js
 *
 * Every scenario is run against the OLD length-based merge too, to prove it reproduces the bug.
 */
import {
  FinancesAckState,
  MAX_LIST_TOMBSTONES,
  capDeletedIds,
  isFinancesSaveAcked,
  isListTombstone,
  listTombstone,
  mergeListById,
  parseListTombstones,
  stampListChanges,
  SyncListKind,
} from '../src/lib/mergeLists';

let failures = 0;
function check(condition: boolean, msg: string) {
  if (condition) {
    console.log(`✅ PASSED: ${msg}`);
  } else {
    failures += 1;
    console.error(`❌ FAILED: ${msg}`);
  }
}

interface FinDoc {
  goals: any[];
  shifts?: any[];
  paymentCards?: any[];
  sharedBudgets?: any[];
  customCategories?: any[];
  deletedTransactionIds?: string[];
  updatedAt?: string;
}

const T0 = '2026-11-30T10:00:00.000Z';
const T1 = '2026-12-01T09:00:00.000Z';
const T2 = '2026-12-01T10:00:00.000Z';
const T3 = '2026-12-01T11:00:00.000Z';

/** The pre-fix merge, copied from TransactionContext (first snapshot after login). */
function legacyLoginMerge(cloud: FinDoc, local: FinDoc) {
  const pick = (c: any[] = [], l: any[] = []) => (c.length >= (l?.length || 0) ? c : l || c);
  return {
    goals: pick(cloud.goals, local.goals),
    shifts: pick(cloud.shifts, local.shifts),
    paymentCards: pick(cloud.paymentCards, local.paymentCards),
    sharedBudgets: (cloud.sharedBudgets || []).length > 0 ? cloud.sharedBudgets! : local.sharedBudgets || [],
    customCategories: [...(cloud.customCategories || []), ...(local.customCategories || [])].filter(
      (c, i, arr) => arr.findIndex((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()) === i
    ),
  };
}

/** The new merge, mirroring what TransactionContext does now. */
// SYNC_TEST_LEGACY=1 runs the scenarios against the old logic: they must fail.
const USE_LEGACY = (globalThis as any).process?.env?.SYNC_TEST_LEGACY === '1';

function newLoginMerge(cloud: FinDoc, local: FinDoc): ReturnType<typeof legacyLoginMerge> & { needsCloudPush: boolean } {
  if (USE_LEGACY) return { ...legacyLoginMerge(cloud, local), needsCloudPush: false };
  const deleted = capDeletedIds([...(local.deletedTransactionIds || []), ...(cloud.deletedTransactionIds || [])]);
  const tombstones = parseListTombstones(deleted);
  const tieWinner: 'local' | 'cloud' =
    (Date.parse(local.updatedAt || '') || 0) >= (Date.parse(cloud.updatedAt || '') || 0) ? 'local' : 'cloud';
  const m = (kind: SyncListKind, c?: any[], l?: any[]) => mergeListById(c, l, { kind, tombstones, tieWinner });
  const goals = m('goal', cloud.goals, local.goals);
  const shifts = m('shift', cloud.shifts, local.shifts);
  const cards = m('card', cloud.paymentCards, local.paymentCards);
  const budgets = m('budget', cloud.sharedBudgets, local.sharedBudgets);
  const cats = m('category', cloud.customCategories, local.customCategories);
  return {
    goals: goals.items,
    shifts: shifts.items,
    paymentCards: cards.items,
    sharedBudgets: budgets.items,
    customCategories: cats.items,
    needsCloudPush: [goals, shifts, cards, budgets, cats].some((r) => r.differsFromCloud),
  };
}

const goal = (id: number, target: number, updatedAt?: string, extra: any = {}) => ({
  id,
  title: `יעד ${id}`,
  targetAmount: target,
  currentAmount: 0,
  ...(updatedAt ? { updatedAt } : {}),
  ...extra,
});
const targetOf = (goals: any[], id: number) => goals.find((g) => g.id === id)?.targetAmount;
const ids = (list: any[]) => list.map((g) => g.id).sort().join(',');

console.log('\n--- Savings goal edit survives re-login (the reported bug) ---');
{
  // The user raised the target of goal 1 from 10,000 to 15,000. The edit reached localStorage,
  // but not the cloud (app closed within the debounce / edited before the server answered).
  const cloud: FinDoc = { goals: [goal(1, 10000, T1), goal(2, 5000, T1)], updatedAt: T1 };
  const local: FinDoc = { goals: [goal(1, 15000, T2), goal(2, 5000, T1)], updatedAt: T2 };
  const oldR = legacyLoginMerge(cloud, local);
  check(targetOf(oldR.goals, 1) === 10000, 'old logic reproduces the bug: same goal count -> cloud copy wins, edit lost');
  const r = newLoginMerge(cloud, local);
  check(targetOf(r.goals, 1) === 15000, 'goal edit survives re-login');
  check(r.needsCloudPush, 'the recovered edit is pushed to the cloud');
}

console.log('\n--- Existing goals without updatedAt (saved by the old app) ---');
{
  const cloud: FinDoc = { goals: [goal(1, 10000), goal(2, 5000)], updatedAt: T1 };
  const local: FinDoc = { goals: [goal(1, 12000), goal(2, 5000)], updatedAt: T2 };
  check(targetOf(legacyLoginMerge(cloud, local).goals, 1) === 10000, 'old logic loses the unsynced legacy edit');
  const r = newLoginMerge(cloud, local);
  check(targetOf(r.goals, 1) === 12000 && r.goals.length === 2, 'legacy edit kept when the device copy is newer');

  const same = newLoginMerge({ goals: [goal(1, 10000)], updatedAt: T1 }, { goals: [goal(1, 10000)], updatedAt: T1 });
  check(same.goals.length === 1 && !same.needsCloudPush, 'identical legacy data: unchanged, no needless write');

  const otherDevice = newLoginMerge({ goals: [goal(1, 9000)], updatedAt: T3 }, { goals: [goal(1, 10000)], updatedAt: T1 });
  check(targetOf(otherDevice.goals, 1) === 9000, 'legacy edit made later on another device (newer cloud doc) wins');

  const legacyCache = newLoginMerge({ goals: [goal(1, 9000)], updatedAt: T1 }, { goals: [goal(1, 10000)] });
  check(targetOf(legacyCache.goals, 1) === 9000, 'old cache without any timestamp does not override the cloud');
}

console.log('\n--- Deleted goal is not resurrected ---');
{
  const cloud: FinDoc = { goals: [goal(1, 100, T1), goal(2, 200, T1)], updatedAt: T1 };
  const local: FinDoc = {
    goals: [goal(1, 100, T1)],
    deletedTransactionIds: [listTombstone('goal', 2, T2)],
    updatedAt: T2,
  };
  check(ids(legacyLoginMerge(cloud, local).goals) === '1,2', 'old logic resurrects the deleted goal (cloud list is longer)');
  const r = newLoginMerge(cloud, local);
  check(ids(r.goals) === '1', 'deleted goal stays deleted');
  check(r.needsCloudPush, 'the delete is pushed so other devices drop it too');
  // Another device that still has the goal, logs in after the delete reached the cloud
  const r2 = newLoginMerge(
    { goals: [goal(1, 100, T1)], deletedTransactionIds: [listTombstone('goal', 2, T2)], updatedAt: T2 },
    { goals: [goal(1, 100, T1), goal(2, 200, T1)], updatedAt: T1 }
  );
  check(ids(r2.goals) === '1', 'a second device with a stale copy does not bring it back');
  // An edit made AFTER the delete (e.g. on another device) wins over the older delete
  const r3 = newLoginMerge(
    { goals: [goal(2, 300, T3)], updatedAt: T3 },
    { goals: [], deletedTransactionIds: [listTombstone('goal', 2, T2)], updatedAt: T2 }
  );
  check(ids(r3.goals) === '2', 'newer edit beats an older delete');
}

console.log('\n--- Goal added offline is kept ---');
{
  // Device A (offline) added goal 3; device B meanwhile added goal 2 to the cloud
  const cloud: FinDoc = { goals: [goal(1, 100, T1), goal(2, 200, T2)], updatedAt: T2 };
  const local: FinDoc = { goals: [goal(1, 100, T1), goal(3, 300, T3)], updatedAt: T3 };
  check(!legacyLoginMerge(cloud, local).goals.some((g: any) => g.id === 3), 'old logic drops the offline goal (equal lengths)');
  const r = newLoginMerge(cloud, local);
  check(ids(r.goals) === '1,2,3', 'offline goal kept and the other device goal added');
}

console.log('\n--- Cloud edit from another device wins when newer ---');
{
  const cloud: FinDoc = { goals: [goal(1, 300, T3)], updatedAt: T3 };
  const local: FinDoc = { goals: [goal(1, 200, T1), goal(4, 50, T2)], updatedAt: T2 };
  check(targetOf(legacyLoginMerge(cloud, local).goals, 1) === 200, 'old logic: longer local list overwrites the newer cloud edit');
  const r = newLoginMerge(cloud, local);
  check(targetOf(r.goals, 1) === 300, 'newer cloud edit wins');
  check(r.goals.some((g: any) => g.id === 4), 'local-only goal is still kept');
}

console.log('\n--- Deposits (goal updates) ---');
{
  const dep = (id: string, amount: number) => ({ id, amount, date: T1 });
  const cloud: FinDoc = { goals: [goal(1, 1000, T1, { currentAmount: 100, deposits: [dep('a', 100)] })], updatedAt: T1 };
  const local: FinDoc = { goals: [goal(1, 1000, T2, { currentAmount: 350, deposits: [dep('b', 250), dep('a', 100)] })], updatedAt: T2 };
  const r = newLoginMerge(cloud, local);
  check(r.goals[0].currentAmount === 350 && r.goals[0].deposits.length === 2, 'unsynced deposit survives re-login');
}

console.log('\n--- Shifts, payment cards ---');
{
  const shift = (id: string, hours: number, updatedAt?: string) => ({ id, hours, rate: 50, total: hours * 50, date: '2026-12-01', description: '', ...(updatedAt ? { updatedAt } : {}) });
  const r = newLoginMerge(
    { goals: [], shifts: [shift('s-a', 8, T1), shift('s-b', 4, T1)], updatedAt: T1 },
    { goals: [], shifts: [shift('s-a', 8, T1)], deletedTransactionIds: [listTombstone('shift', 's-b', T2)], updatedAt: T2 }
  );
  check(r.shifts.length === 1 && r.shifts[0].id === 's-a', 'deleted shift is not resurrected');

  const card = (id: string, name: string, updatedAt?: string) => ({ id, name, last4: '1234', ...(updatedAt ? { updatedAt } : {}) });
  const c = newLoginMerge(
    { goals: [], paymentCards: [card('card-a', 'ישן', T1), card('card-b', 'ב', T1)], updatedAt: T1 },
    { goals: [], paymentCards: [card('card-a', 'חדש', T2), card('card-b', 'ב', T1)], updatedAt: T2 }
  );
  check(c.paymentCards.find((x: any) => x.id === 'card-a')?.name === 'חדש', 'renamed card survives re-login');
}

console.log('\n--- Budget limits and custom categories ---');
{
  const cloud: FinDoc = { goals: [], sharedBudgets: [{ category: 'מזון', limit: 1000, updatedAt: T1 }], updatedAt: T1 };
  const local: FinDoc = { goals: [], sharedBudgets: [{ category: 'מזון', limit: 1500, updatedAt: T2 }], updatedAt: T2 };
  check(legacyLoginMerge(cloud, local).sharedBudgets[0].limit === 1000, 'old logic: cloud budgets always win, local limit edit lost');
  check(newLoginMerge(cloud, local).sharedBudgets[0].limit === 1500, 'budget limit edit survives re-login');

  const delB = newLoginMerge(
    { goals: [], sharedBudgets: [{ category: 'מזון', limit: 1000, updatedAt: T1 }, { category: 'דלק', limit: 400, updatedAt: T1 }], updatedAt: T1 },
    { goals: [], sharedBudgets: [{ category: 'מזון', limit: 1000, updatedAt: T1 }], deletedTransactionIds: [listTombstone('budget', 'דלק', T2)], updatedAt: T2 }
  );
  check(delB.sharedBudgets.length === 1, 'deleted budget limit is not resurrected');
  const readd = newLoginMerge(
    { goals: [], sharedBudgets: [], deletedTransactionIds: [listTombstone('budget', 'דלק', T2)], updatedAt: T2 },
    { goals: [], sharedBudgets: [{ category: 'דלק', limit: 500, updatedAt: T3 }], updatedAt: T3 }
  );
  check(readd.sharedBudgets.length === 1 && readd.sharedBudgets[0].limit === 500, 'a category re-added after delete is kept');

  const catCloud: FinDoc = { goals: [], customCategories: [{ name: 'חיות', icon: '🐶', type: 'variable' }], updatedAt: T1 };
  const catLocal: FinDoc = { goals: [], customCategories: [], deletedTransactionIds: [listTombstone('category', ' חיות ', T2)], updatedAt: T2 };
  check(legacyLoginMerge(catCloud, catLocal).customCategories.length === 1, 'old logic (union) resurrects a deleted custom category');
  check(newLoginMerge(catCloud, catLocal).customCategories.length === 0, 'deleted custom category stays deleted');
}

console.log('\n--- No needless writes ---');
{
  // Firestore returns map keys in its own order; the same data must not count as a change
  const cloudGoal = { currentAmount: 0, id: 1, targetAmount: 100, title: 'יעד 1' };
  const localGoal = { id: 1, title: 'יעד 1', targetAmount: 100, currentAmount: 0 };
  const r = newLoginMerge({ goals: [cloudGoal], updatedAt: T1 }, { goals: [localGoal], updatedAt: T1 });
  check(!r.needsCloudPush, 'same goal with a different key order does not trigger a cloud write');
}

console.log('\n--- Tombstone storage ---');
{
  const txIds = Array.from({ length: 300 }, (_, i) => `tx-${i}`);
  const tomb = listTombstone('goal', 7, T2);
  const capped = capDeletedIds([tomb, ...txIds]);
  check(capped.includes(tomb), 'many transaction deletes do not evict a goal tombstone');
  check(capped.filter((x) => !isListTombstone(x)).length === 200, 'transaction tombstones still capped at 200');
  check(capped.length <= 500, 'stays under the Firestore rules limit (500)');
  const dup = capDeletedIds([listTombstone('goal', 7, T1), listTombstone('goal', 7, T2)]);
  check(dup.length === 1 && dup[0] === tomb, 'only the latest tombstone per item is kept');
  const many = capDeletedIds(Array.from({ length: 400 }, (_, i) => listTombstone('shift', `s${i}`, new Date(Date.parse(T0) + i * 1000).toISOString())));
  check(many.length === MAX_LIST_TOMBSTONES && many[many.length - 1].includes('s399'), 'list tombstones capped, newest kept');
  check(!isListTombstone('tx-123') && isListTombstone(tomb), 'tombstones never look like transaction ids');
}

console.log('\n--- stampListChanges (budget limits set directly by pages) ---');
{
  const prev = [{ category: 'מזון', limit: 1000, updatedAt: T1 }, { category: 'דלק', limit: 400, updatedAt: T1 }];
  const next = [{ category: 'מזון', limit: 1200, updatedAt: T1 }, { category: 'ביגוד', limit: 300 }];
  const r = stampListChanges('budget', prev, next, T3);
  check(r.items[0].updatedAt === T3 && (r.items[1] as any).updatedAt === T3, 'changed and added items get a new updatedAt');
  check(r.removedKeys.length === 1 && r.removedKeys[0] === 'דלק', 'removed item is reported for tombstoning');
  const same = stampListChanges('budget', prev, prev.map((p) => ({ ...p })), T3);
  check(same.items[0].updatedAt === T1, 'unchanged item keeps its time');
}

console.log('\n--- Save confirmation for non-transaction data ---');
{
  const since = 1_000_000;
  const s = (lastChangeAt: number, ackedChangeAt: number, serverReady = true): FinancesAckState => ({ lastChangeAt, ackedChangeAt, serverReady });
  check(!isFinancesSaveAcked(s(since + 5, 0), since, since + 10), 'not confirmed while the write is not acknowledged');
  check(isFinancesSaveAcked(s(since + 5, since + 5), since, since + 400), 'confirmed once the server acknowledged a write containing the change');
  check(!isFinancesSaveAcked(s(since + 5, since + 5), since + 6, since + 10), 'an older ack does not confirm a newer save');
  check(!isFinancesSaveAcked(s(since + 9, since + 5), since, since + 400), 'a later unacknowledged change keeps it pending');
  check(!isFinancesSaveAcked(s(since - 50, since - 50), since, since + 10), 'not confirmed instantly before the change was recorded');
  check(isFinancesSaveAcked(s(since - 50, since - 50), since, since + 1500), 'unchanged save confirmed after the grace period');
  check(!isFinancesSaveAcked(s(since - 50, since - 50, false), since, since + 1500), 'offline (no server answer) is never confirmed');
}

console.log(failures === 0 ? '\nALL SYNC LIST TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
(globalThis as any).process.exit(failures === 0 ? 0 : 1);
