# Test report – DB layer (local PostgreSQL 16)

Generated: 2026-12-07T17:16:28.305Z
Environment: PostgreSQL 16 (local, real engine), vitest 5.1.2; NOT Cloud SQL, NOT staging
Total 58 | passed 58 | failed 0

| Test ID | Description | Status |
|---|---|---|
| SYNC-ARCHIVE-010 | relay stores NDJSON, advances archived_rev only to the stored head, verification advances verified_rev | VERIFIED |
| SYNC-ARCHIVE-011 | storage outage: nothing is marked archived, lag is reported, no data loss after recovery | VERIFIED |
| SYNC-ARCHIVE-012 | crash after store write but before archive_complete: re-claim detects identical object and completes (idempotent) | VERIFIED |
| SYNC-ARCHIVE-013 | a corrupted stored object is detected by verification and verified_rev does not advance past it | VERIFIED |
| SYNC-ARCHIVE-014 | refuses to mark a differing pre-existing object as archived | VERIFIED |
| SYNC-ARCHIVE-015 | archive_complete without a generation is rejected (ack is not stored) | VERIFIED |
| SYNC-ARCHIVE-016 | contiguousRuns splits holes (checkpoint must not skip a missing rev) | VERIFIED |
| SYNC-ARCHIVE-017 | hole in archive: checkpoint stays before the hole | VERIFIED |
| SEC-DBROLE-001 | no application role is superuser, BYPASSRLS, CREATEROLE or owns tables | VERIFIED |
| SEC-DBROLE-002 | no login role is member of cloudsqlsuperuser-like or owner roles | VERIFIED |
| SEC-DBROLE-003 | PUBLIC has no privilege on schemas, tables or functions | VERIFIED |
| SEC-DBROLE-004 | c2s_app cannot write financial tables, internal tables or membership directly | VERIFIED |
| SEC-DBROLE-005 | c2s_app cannot read provider token or token hash columns | VERIFIED |
| SEC-DBROLE-006 | role cannot escalate with SET ROLE | VERIFIED |
| SEC-DBROLE-007 | c2s_archiver/c2s_analytics/c2s_ai_reader have no direct access to entity data | VERIFIED |
| SEC-RLS-001 | member reads own household rows only (cross-tenant read is empty) | VERIFIED |
| SEC-RLS-002 | without begin_request no row is visible (fail closed) | VERIFIED |
| SEC-RLS-003 | writing into another household is refused | VERIFIED |
| SEC-RLS-004 | a viewer member can read but not write | VERIFIED |
| SEC-RLS-005 | shared household: member can write and both see the same data | VERIFIED |
| SEC-RLS-006 | users: own row only, cannot change role or uid | VERIFIED |
| SEC-RLS-007 | WITH CHECK: profile insert for another uid is refused | VERIFIED |
| SEC-RLS-008 | FORCE RLS is on for every data table | VERIFIED |
| SEC-RLS-009 | connection-pool identity leak guard: second begin_request on same tx/connection is refused; identity does not survive COMMIT | VERIFIED |
| SEC-RLS-010 | SQL injection via entity id / payload is stored as data, never executed | VERIFIED |
| SEC-RLS-011 | AI role sees only own month summary view and only own consented profile | VERIFIED |
| SYNC-JOURNAL-001 | each applied change writes data + journal + outbox + gapless rev in one transaction | VERIFIED |
| SYNC-JOURNAL-002 | replaying the same event_id is idempotent (no second row, no new rev) | VERIFIED |
| SYNC-JOURNAL-003 | parallel duplicates of one event apply exactly once | VERIFIED |
| SYNC-JOURNAL-004 | parallel different writers keep rev gapless and unique | VERIFIED |
| SYNC-JOURNAL-005 | unknown field in payload is rejected (replaces firestore hasOnly) | VERIFIED |
| SYNC-JOURNAL-006 | negative/oversized values rejected by constraints (money is numeric, not float) | VERIFIED |
| SYNC-JOURNAL-007 | failed write leaves no partial journal/outbox rows (atomic) | VERIFIED |
| SYNC-CONFLICT-001 | update with current base_rev applies; stale base_rev becomes conflict and is NOT applied | VERIFIED |
| SYNC-CONFLICT-002 | client update without base_rev is rejected | VERIFIED |
| SYNC-CONFLICT-003 | delete creates a permanent tombstone; re-create and update are blocked (no resurrection) | VERIFIED |
| SYNC-ROUTE-001 | write to a household still served by Firestore is refused | VERIFIED |
| SYNC-ROUTE-002 | illegal transition is refused; epoch must match | VERIFIED |
| SYNC-ROUTE-003 | flip to Postgres requires a clean record-level reconciliation after entering DRAIN | VERIFIED |
| SYNC-ROUTE-004 | stale epoch is fenced after a flip; frozen household refuses writes | VERIFIED |
| SYNC-ROUTE-005 | rollback to Firestore blocked while PG changed after verification or archive behind | VERIFIED |
| SYNC-LEGACY-001 | shadow writes use Firestore server time; late/older event is ignored; replay is idempotent | VERIFIED |
| SYNC-LEGACY-002 | shadow without fs_update_time is refused (never device time) | VERIFIED |
| SYNC-LEGACY-003 | shadow/backfill refused once household is on Postgres; legacy_firestore accepted only then | VERIFIED |
| SYNC-LEGACY-004 | client entry point refuses replica sources; replica entry point is not executable by c2s_app | VERIFIED |
| SYNC-ARCHIVE-001 | only a stored generation makes a segment durable; continuity report reflects lag and gaps | VERIFIED |
| SYNC-ARCHIVE-002 | request roles cannot call archive functions | VERIFIED |
| SYNC-ARCHIVE-003 | prune_journal never removes unarchived entries | VERIFIED |
| PRIV-ANALYTICS-001 | segment view hides groups smaller than k and non-consenting users | VERIFIED |
| PRIV-ANALYTICS-002 | analytics role cannot lower k and cannot read raw profile rows | VERIFIED |
| SEC-BILLING-001 | webhook idempotency key is unique; billing role cannot read household data | VERIFIED |
| SEC-BILLING-002 | client cannot grant itself a subscription | VERIFIED |
| SYNC-RECONCILE-001 | identical sets: zero diffs; money 12.5 vs "12.50" equal; key order and null/absent ignored | VERIFIED |
| SYNC-RECONCILE-002 | missing, extra and changed records are all reported as unexplained | VERIFIED |
| SYNC-RECONCILE-003 | tombstoned ids are an explained difference only when listed | VERIFIED |
| SYNC-RECONCILE-004 | float rounding noise does not hide a real 1-agora difference | VERIFIED |
| SYNC-RECONCILE-005 | canonical() is deterministic | VERIFIED |
| SYNC-REPLAY-001 | after creates, updates, deletes and rejected resurrections, replay(journal) == current table (record-level) | VERIFIED |
