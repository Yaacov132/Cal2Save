import { describe, it, expect } from 'vitest';
// @ts-ignore plain ESM tool
import { lintConnector, loadProject, lockOf, scSignatures } from '../tools/dc_lint.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const real = loadProject(root);
const lint = (gql: Record<string, string>, lock = real.lock) => lintConnector({ gql, sql: real.sql, lock }) as string[];
const all = () => Object.values(real.gql).join('\n');
const mutate = (from: string | RegExp, to: string) => { const t = all(); const r = t.replace(from, to); expect(r, 'mutation did not change anything').not.toBe(t); return { 'x.gql': r }; };

describe('SEC-SC-001 / SEC-SC-003 / INT-SC-004: connector lint (static, no cloud)', () => {
  it('the real connector is clean, and every sc_* function in 0005/0006 is known or knowingly not', () => {
    expect(lint(real.gql)).toEqual([]);
    expect(Object.keys(scSignatures(real.sql)).sort()).toEqual(['sc_advisor_client_month', 'sc_advisor_link_create', 'sc_advisor_link_update', 'sc_advisor_links_list', 'sc_advisor_lookup', 'sc_advisor_task_create', 'sc_advisor_task_delete', 'sc_advisor_task_update', 'sc_advisor_tasks_list', 'sc_api_token_create', 'sc_api_token_revoke', 'sc_api_tokens_list', 'sc_apply_change', 'sc_bootstrap', 'sc_changes_since', 'sc_consent_grant', 'sc_consent_revoke', 'sc_consents_list', 'sc_get_route', 'sc_household_head', 'sc_profile_get', 'sc_profile_upsert', 'sc_register_device', 'sc_snapshot_page', 'sc_subscription_status']);
  });
  it('SEC-SC-001 refuses PUBLIC, NO_ACCESS, expr-based and insecureReason auth, and a missing @auth', () => {
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER)', 'query RoutingV1($householdId: UUID!) @auth(level: PUBLIC)')).join()).toMatch(/SEC-SC-001 RoutingV1/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER)', 'query RoutingV1($householdId: UUID!) @auth(level: NO_ACCESS)')).join()).toMatch(/SEC-SC-001 RoutingV1/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER)', 'query RoutingV1($householdId: UUID!) @auth(level: USER, insecureReason: "x")')).join()).toMatch(/SEC-SC-001 RoutingV1/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER)', 'query RoutingV1($householdId: UUID!) @auth(expr: "true")')).join()).toMatch(/SEC-SC-001 RoutingV1/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER)', 'query RoutingV1($householdId: UUID!)')).join()).toMatch(/SEC-SC-001 RoutingV1/);
  });
  it('SEC-SC-003 refuses a client-supplied uid: variable named uid, or $1 not auth.uid, or auth.uid elsewhere', () => {
    expect(lint(mutate('query RoutingV1($householdId: UUID!)', 'query RoutingV1($householdId: UUID!, $uid: String!)')).join()).toMatch(/SEC-SC-003 RoutingV1: variable \$uid/);
    expect(lint(mutate('params: [{_expr: "auth.uid"}, $householdId]\n  )\n}\n\nquery ChangesSinceV1', 'params: [$householdId, $householdId]\n  )\n}\n\nquery ChangesSinceV1')).join()).toMatch(/SEC-SC-003 RoutingV1: first param/);
    expect(lint(mutate('{_expr: "auth.uid"}, $householdId, $entity, $cursor, $limit', '{_expr: "auth.token.email"}, $householdId, $entity, $cursor, $limit')).join()).toMatch(/SEC-SC-003 SnapshotPageV1: first param/);
    expect(lint(mutate('{_expr: "auth.uid"}, {_expr: "auth.token.email"}', '{_expr: "auth.uid"}, {_expr: "auth.uid"}')).join()).toMatch(/auth.uid may only be the first param/);
  });
  it('SEC-SC-003 refuses any SQL other than one app.sc_* call, extra fields, @table-style CRUD and arity mismatches', () => {
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT * FROM app.transactions')).join()).toMatch(/SEC-SC-003 RoutingV1: sql must be exactly/);
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT app.sc_get_route($1, $2) AS r; DROP TABLE app.users')).join()).toMatch(/SEC-SC-003 RoutingV1: sql must be exactly/);
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT app.begin_request($1, $2) AS r')).join()).toMatch(/SEC-SC-003 RoutingV1: sql must be exactly/);
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT app.sc_does_not_exist($1, $2) AS r')).join()).toContain('does not exist in the *_sql_connect*.sql migrations');
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT app.sc_get_route($1) AS r')).join()).toMatch(/SEC-SC-003 RoutingV1: 1 placeholders but 2 params|takes 2..2 args/);
    expect(lint(mutate('SELECT app.sc_get_route($1, $2) AS r', 'SELECT app.sc_get_route($1, $2, $3) AS r')).join()).toMatch(/SEC-SC-003 RoutingV1/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!) @auth(level: USER) {\n  result: _selectFirst(', 'query RoutingV1($householdId: UUID!) @auth(level: USER) {\n  other: _selectFirst(sql: "SELECT app.sc_get_route($1, $2) AS r", params: [{_expr: "auth.uid"}, $householdId])\n  result: _selectFirst(')).join()).toMatch(/exactly one field per operation/);
    expect(lint(mutate('mutation BootstrapV1 @auth(level: USER) {\n  result: _executeReturningFirst(', 'mutation BootstrapV1 @auth(level: USER) {\n  result: _selectFirst(')).join()).toMatch(/SEC-SC-003 BootstrapV1: mutation must use native SQL/);
  });
  it('INT-SC-004 refuses removing an operation, retyping a variable, or adding a REQUIRED variable; allows new operations and optional variables', () => {
    const gone = all().replace(/query RoutingV1[\s\S]*?\n}\n/, '');
    expect(lint({ 'x.gql': gone }).join()).toMatch(/INT-SC-004 RoutingV1: published operation was removed/);
    expect(lint(mutate('$epoch: Int64!', '$epoch: Int!')).join()).toMatch(/INT-SC-004 ApplyChangeV1: variable \$epoch retyped Int64! -> Int!/);
    expect(lint(mutate('query RoutingV1($householdId: UUID!)', 'query RoutingV1($householdId: UUID!, $extra: String!)')).join()).toMatch(/INT-SC-004 RoutingV1: new REQUIRED variable \$extra/);
    expect(lint(mutate('mutation ApplyChangeV1($householdId: UUID!,', 'mutation ApplyChangeV1($note: String, $householdId: UUID!,'))).toEqual([]);
    const added = all() + '\nquery RoutingV2($householdId: UUID!) @auth(level: USER) { result: _selectFirst(sql: "SELECT app.sc_get_route($1, $2) AS r", params: [{_expr: "auth.uid"}, $householdId]) }\n';
    expect(lint({ 'x.gql': added })).toEqual([]);
  });
  it('the committed lock file matches the connector (no unreviewed drift)', () => {
    expect(lockOf(real.gql)).toEqual(real.lock);
  });
});
