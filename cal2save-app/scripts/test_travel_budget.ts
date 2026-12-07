/**
 * Travel budget ("תקציב חו״ל") regression + acceptance tests.
 *
 * Run (from cal2save-app):
 *   npx tsc scripts/test_travel_budget.ts --outDir /tmp/c2s-travel-test --module commonjs --target es2020 --skipLibCheck
 *   node /tmp/c2s-travel-test/scripts/test_travel_budget.js
 */
import {
  FINANCES_LISTENER_OPTIONS,
  INITIAL_SYNC_GATE,
  SyncGateState,
  TripTxLike,
  buildTripCategoryBreakdown,
  buildTripExpenseFields,
  canPersistLocally,
  canPersistToCloud,
  deriveTripExpenses,
  mergeTripsOnLoad,
  migrateLegacyTripExpenses,
  sanitizeTripsForCloud,
  summarizeTrip,
  tripExpenseTxId,
} from '../src/lib/tripExpenses';

let failures = 0;
function check(condition: boolean, msg: string) {
  if (condition) {
    console.log(`✅ PASSED: ${msg}`);
  } else {
    failures += 1;
    console.error(`❌ FAILED: ${msg}`);
  }
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

// ---------------------------------------------------------------------------
// Minimal model of the Firestore listener + the app's save gate.
// Firestore (persistent cache) first raises a snapshot from cache. When the server copy is identical,
// the cache->server switch is a metadata-only change and is only raised with includeMetadataChanges.
// ---------------------------------------------------------------------------
type SnapEvent = { fromCache: boolean; dataVersion: number };
function deliverSnapshots(events: SnapEvent[], options: { includeMetadataChanges?: boolean }): SnapEvent[] {
  const out: SnapEvent[] = [];
  let lastVersion: number | null = null;
  events.forEach((e) => {
    const dataChanged = lastVersion === null || e.dataVersion !== lastVersion;
    if (dataChanged || options.includeMetadataChanges) out.push(e);
    lastVersion = e.dataVersion;
  });
  return out;
}

interface Device {
  cloud: { transactions: TripTxLike[] };
  localStorage: { transactions: TripTxLike[] } | null;
}

/** Pre-fix gate, copied from TransactionContext before this change. */
function legacySession(device: Device, events: SnapEvent[], userAddsExpense: TripTxLike) {
  let isInitialLoad = true;
  let hasServerSnapshot = false;
  let memory = device.localStorage ? [...device.localStorage.transactions] : [];
  deliverSnapshots(events, {}).forEach((snap) => {
    if (!snap.fromCache) hasServerSnapshot = true;
    memory = [...device.cloud.transactions];
    if (!snap.fromCache) isInitialLoad = false;
  });
  // user adds a trip expense (old code only called setTrips; persistence relied on the auto-sync effect)
  memory = [...memory, userAddsExpense];
  if (!isInitialLoad && hasServerSnapshot) {
    device.localStorage = { transactions: memory };
    device.cloud = { transactions: memory };
  }
}

/** Fixed gate (uses the shipped helpers). */
function fixedSession(device: Device, events: SnapEvent[], userAddsExpense: TripTxLike) {
  let gate: SyncGateState = { ...INITIAL_SYNC_GATE };
  let memory = device.localStorage ? [...device.localStorage.transactions] : [];
  gate = { ...gate, localRestored: true };
  deliverSnapshots(events, FINANCES_LISTENER_OPTIONS).forEach((snap) => {
    memory = [...device.cloud.transactions];
    if (!snap.fromCache) gate = { ...gate, serverConfirmed: true };
  });
  memory = [...memory, userAddsExpense];
  if (canPersistLocally(gate)) device.localStorage = { transactions: memory };
  if (canPersistToCloud(gate)) device.cloud = { transactions: memory };
}

const NOW = '2026-12-01T10:00:00.000Z';
const TRIP_ID = 1764583200000;

function makeTx(id: string, amount: number, categoryId: string, description = '', date = '2026-12-01'): TripTxLike {
  return { id, eventId: id, ...buildTripExpenseFields(TRIP_ID, { amount, categoryId, description, date }, NOW) };
}

console.log('--- Regression: trip expense disappears after leaving and coming back ---');
{
  // Returning user: local cache == server copy, so Firestore only raises the cache snapshot by default.
  const sameData: SnapEvent[] = [
    { fromCache: true, dataVersion: 1 },
    { fromCache: false, dataVersion: 1 },
  ];
  const expense = makeTx('tx-a', 250, 'shopping', 'קניון');

  const legacyDevice: Device = { cloud: { transactions: [] }, localStorage: { transactions: [] } };
  legacySession(legacyDevice, sameData, expense);
  const legacyAfterRelogin = legacyDevice.cloud.transactions.concat(legacyDevice.localStorage?.transactions || []);
  check(
    !legacyAfterRelogin.some((t) => t.id === 'tx-a'),
    'reproduced with the pre-fix logic: the expense is neither in the cloud nor on the device after re-login'
  );

  const fixedDevice: Device = { cloud: { transactions: [] }, localStorage: { transactions: [] } };
  fixedSession(fixedDevice, sameData, expense);
  check(fixedDevice.cloud.transactions.some((t) => t.id === 'tx-a'), 'fixed: expense reaches the cloud');
  check(fixedDevice.localStorage!.transactions.some((t) => t.id === 'tx-a'), 'fixed: expense is kept on the device');

  // Offline: server never answers -> must still be kept on the device, and never pushed to the cloud
  const offline: Device = { cloud: { transactions: [] }, localStorage: { transactions: [] } };
  fixedSession(offline, [{ fromCache: true, dataVersion: 1 }], expense);
  check(offline.localStorage!.transactions.some((t) => t.id === 'tx-a'), 'offline: expense kept on the device');
  check(offline.cloud.transactions.length === 0, 'offline: no cloud write before the server copy was merged');

  check(!canPersistToCloud({ localRestored: true, serverConfirmed: false }), 'empty/initial state can never overwrite the cloud');
  check(!canPersistLocally({ localRestored: false, serverConfirmed: false }), 'nothing is written before the local cache was restored');
}

console.log('\n--- Acceptance: 10,000 ₪ budget, shopping 250 + 100, flights 1,000 ---');
let txs: TripTxLike[] = [
  makeTx('tx-1', 250, 'shopping', 'קניון'),
  makeTx('tx-2', 100, 'shopping', 'מזכרות'),
  makeTx('tx-3', 1000, 'flights', 'אל על'),
  // noise that must not leak into the trip
  { id: 'tx-other', amount: 999, type: 'expense', isFixed: false, category: 'סופר או מכולת', date: NOW, paymentMethod: 'אשראי' },
  makeTxForOtherTrip(),
];
function makeTxForOtherTrip(): TripTxLike {
  return { id: 'tx-other-trip', eventId: 'x', ...buildTripExpenseFields(42, { amount: 777, categoryId: 'food' }, NOW) };
}

function assertTripState(label: string, list: TripTxLike[], expect: { shopping?: [number, number]; flights?: [number, number]; total: number; remaining: number }) {
  const expenses = deriveTripExpenses(list, TRIP_ID);
  const sum = summarizeTrip(10000, expenses);
  const slices = buildTripCategoryBreakdown(expenses);
  const shop = slices.find((s) => s.id === 'shopping');
  const fl = slices.find((s) => s.id === 'flights');
  if (expect.shopping) check(!!shop && near(shop.amount, expect.shopping[0]) && shop.count === expect.shopping[1], `${label}: shopping ₪${expect.shopping[0]} / ${expect.shopping[1]} tx`);
  else check(!shop, `${label}: no shopping group`);
  if (expect.flights) check(!!fl && near(fl.amount, expect.flights[0]) && fl.count === expect.flights[1], `${label}: flights ₪${expect.flights[0]} / ${expect.flights[1]} tx`);
  else check(!fl, `${label}: no flights group`);
  check(near(sum.totalSpent, expect.total), `${label}: total spent ₪${expect.total}`);
  check(near(sum.remaining, expect.remaining), `${label}: remaining ₪${expect.remaining}`);
  const pctSum = slices.reduce((s, x) => s + x.percentage, 0);
  check(slices.length === 0 ? pctSum === 0 : near(pctSum, 100), `${label}: percentages add up (${pctSum.toFixed(2)})`);
  const sliceSum = slices.reduce((s, x) => s + x.amount, 0);
  check(near(sliceSum, sum.totalSpent), `${label}: chart slices == list total`);
  return slices;
}

{
  const slices = assertTripState('after adding', txs, { shopping: [350, 2], flights: [1000, 1], total: 1350, remaining: 8650 });
  check(slices[0].id === 'flights' && slices[1].id === 'shopping', 'sorted by amount, highest first');
  const fl = slices.find((s) => s.id === 'flights')!;
  check(near(fl.percentage, (1000 / 1350) * 100), 'flights % is of recorded expenses (74%), not of the budget');
  check(fl.color === '#3b82f6' && slices.find((s) => s.id === 'shopping')!.color === '#10b981', 'colors fixed per category');
}

console.log('\n--- Persistence: save, close, log out, log in ---');
{
  // what goes to localStorage / Firestore is plain JSON
  const persisted = JSON.parse(JSON.stringify(txs)) as TripTxLike[];
  assertTripState('after re-login', persisted, { shopping: [350, 2], flights: [1000, 1], total: 1350, remaining: 8650 });
  check(persisted.every((t) => t.tripId === undefined || typeof t.tripId === 'number'), 'trip id survives serialization');
}

console.log('\n--- Edit / category change / delete ---');
{
  // edit amount 100 -> 150
  txs = txs.map((t) => (t.id === 'tx-2' ? { ...t, amount: 150 } : t));
  assertTripState('after edit', txs, { shopping: [400, 2], flights: [1000, 1], total: 1400, remaining: 8600 });
  // move tx-1 (250) shopping -> flights
  txs = txs.map((t) => (t.id === 'tx-1' ? { ...t, ...buildTripExpenseFields(TRIP_ID, { amount: 250, categoryId: 'flights', description: 'קניון' }, NOW), id: 'tx-1' } : t));
  assertTripState('after category change', txs, { shopping: [150, 1], flights: [1250, 2], total: 1400, remaining: 8600 });
  // delete tx-2
  txs = txs.filter((t) => t.id !== 'tx-2');
  const s = assertTripState('after delete', JSON.parse(JSON.stringify(txs)), { flights: [1250, 2], total: 1250, remaining: 8750 });
  check(s.length === 1, 'emptied category disappears');
  // delete all
  const none = assertTripState('empty trip', txs.filter((t) => t.tripId !== TRIP_ID), { total: 0, remaining: 10000 });
  check(none.length === 0, 'empty state: no fake slices');
}

console.log('\n--- Legacy migration (trip.expenses[] -> transactions) ---');
{
  const legacyTrips = [
    {
      id: TRIP_ID,
      destination: 'רומא',
      budget: 10000,
      startDate: '2026-12-10',
      endDate: '2026-12-15',
      documents: [],
      expenses: [
        { id: 1764500000000, amount: 250, category: 'קניות ושופינג', categoryId: 'shopping', description: 'קניון' },
        { id: 1764500000001, amount: 1000, category: 'טיסות', description: 'אל על', attachment: { dataUrl: 'data:image/png;base64,AAA', fileName: 'a.png', fileType: 'image' } },
      ],
    },
  ];
  const r1 = migrateLegacyTripExpenses(legacyTrips, [], [], NOW);
  check(r1.changed && r1.newTransactions.length === 2, 'two legacy expenses migrated');
  check(r1.trips[0].expenses === undefined, 'trip no longer embeds expenses');
  check(r1.newTransactions[0].id === tripExpenseTxId(TRIP_ID, 1764500000000), 'deterministic ids');
  check(r1.trips[0].documents.length === 1 && r1.newTransactions[1].tripMeta?.documentId === r1.trips[0].documents[0].id, 'legacy attachment moved to the trip pouch and linked');
  const r2 = migrateLegacyTripExpenses(legacyTrips, r1.newTransactions, [], NOW);
  check(r2.newTransactions.length === 0, 'idempotent: running again (e.g. on a second device) creates no duplicates');
  const r3 = migrateLegacyTripExpenses(legacyTrips, [], [tripExpenseTxId(TRIP_ID, 1764500000000)], NOW);
  check(r3.newTransactions.length === 1, 'a deleted migrated expense is not resurrected');
  const migrated = assertTripState('migrated', r1.newTransactions, { shopping: [250, 1], flights: [1000, 1], total: 1250, remaining: 8750 });
  check(migrated.length === 2, 'migrated expenses show in the breakdown');
}

console.log('\n--- Trip list merge on login ---');
{
  const cloud = [{ id: 1, destination: 'ישן', documents: [{ id: 'd1', dataUrl: '', isStoredLocally: true }] }];
  const local = [{ id: 1, destination: 'חדש', documents: [{ id: 'd1', dataUrl: 'data:x' }] }];
  const a = mergeTripsOnLoad(cloud, '2026-12-01T10:00:00Z', local, '2026-12-01T11:00:00Z');
  check(a.localIsNewer && a.trips[0].destination === 'חדש', 'unsynced newer local change is kept (was overwritten by cloud before)');
  const b = mergeTripsOnLoad(cloud, '2026-12-01T12:00:00Z', local, '2026-12-01T11:00:00Z');
  check(!b.localIsNewer && b.trips[0].destination === 'ישן', 'newer cloud change (other device) wins');
  check(b.trips[0].documents[0].dataUrl === 'data:x', 'locally stored document file is re-attached');
  const c = mergeTripsOnLoad([], '2026-12-01T12:00:00Z', local, '2026-12-01T11:00:00Z');
  check(c.trips.length === 0, 'trip deleted on another device stays deleted');
  const big = 'data:image/jpeg;base64,' + 'A'.repeat(200000);
  const s = sanitizeTripsForCloud([{ id: 1, image: big, documents: [] }]);
  check(s[0].image === '' && s[0].imageStoredLocally === true, 'oversized trip photo is kept off the 1MB cloud document');
}

console.log(failures === 0 ? '\nALL TRAVEL BUDGET TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
(globalThis as any).process.exit(failures === 0 ? 0 : 1);
