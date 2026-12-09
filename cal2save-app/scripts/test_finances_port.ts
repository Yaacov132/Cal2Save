/**
 * Finances port (GCP migration V2 step 4): pure helpers that turn Firestore snapshots into the backend-neutral shapes
 * TransactionContext consumes. Run like the other scripts/test_*.ts (tsc to a temp dir, then node).
 */
import { normalizeDocSnapshot, addedInboxItems, financesDocPath } from '../src/data/financesPort';

let failures = 0;
function check(c: boolean, m: string) { if (c) console.log(`✅ PASSED: ${m}`); else { failures++; console.error(`❌ FAILED: ${m}`); } }

const docSnap = (exists: boolean, data: unknown, fromCache: boolean, hasPendingWrites: boolean) => ({
  exists: () => exists, data: () => (exists ? data : undefined), metadata: { fromCache, hasPendingWrites },
});
{
  const n = normalizeDocSnapshot(docSnap(true, { transactions: [1] }, true, false));
  check(n.exists && n.fromCache && !n.hasPendingWrites && (n.data as { transactions: number[] }).transactions[0] === 1, 'FIN-001 an existing cached document keeps data and metadata flags');
  const m = normalizeDocSnapshot(docSnap(false, null, false, true));
  check(!m.exists && m.data === undefined && !m.fromCache && m.hasPendingWrites, 'FIN-002 a missing document has no data and keeps flags');
}
const change = (type: string, id: string, data: unknown) => ({ type, doc: { id, data: () => data } });
{
  const items = addedInboxItems({ empty: false, docChanges: () => [change('added', 'a', { amount: 5 }), change('modified', 'b', {}), change('removed', 'c', {}), change('added', 'd', { amount: 7 })] });
  check(items.length === 2 && items[0].id === 'a' && items[1].id === 'd' && (items[1].data as { amount: number }).amount === 7, 'FIN-003 only added inbox documents are returned, in order');
  check(addedInboxItems({ empty: true, docChanges: () => [change('added', 'x', {})] }).length === 0, 'FIN-004 an empty snapshot yields nothing (same early return as before)');
}
check(financesDocPath('u1') === 'users/u1/data/finances', 'FIN-005 the finances document path is unchanged');
console.log(failures === 0 ? '\nALL FINANCES PORT TESTS PASSED' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
