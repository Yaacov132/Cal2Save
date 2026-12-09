# dataconnect/ — Firebase SQL Connect experiment (staging only)

**Not deployed. Not wired into `cal2save-app/firebase.json`.** This folder has its own `firebase.json` + `.firebaserc`
pointing at the STAGING project, so `firebase deploy` from here can never touch production (`cal2save`).
Never copy `.firebaserc` or add `--project cal2save` here.

- `dataconnect/dataconnect.yaml` – service + Cloud SQL binding (instance does not exist yet: created only after approval).
- `dataconnect/schema/schema.gql` – intentionally empty: all access is Native SQL against `app.sc_*` (see `../db/migrations/0005_sql_connect.sql`).
- `dataconnect/connector/` – connector `app`, operations V1. Rules enforced by `npm run lint:dc`:
  - SEC-SC-001 every operation is `@auth(level: USER)`; no `insecureReason`, no PUBLIC/NO_ACCESS.
  - SEC-SC-003 exactly one native SQL field per operation, calling one `app.sc_*` function whose `$1` is `{_expr: "auth.uid"}`;
    no operation declares a uid-like variable; parameter count matches the function arity in 0005.
  - INT-SC-004 `contract.lock.json`: operations may be added, never removed or re-typed (a changed signature = a new `...V2` operation).
- Items marked `[verify]` are syntax/behaviour assumptions to confirm in the Go/No-Go experiment (plan §7).
