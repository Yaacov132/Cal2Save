-- 0005_sql_connect.sql  (run as the DB administrator, like 0001; objects are created as c2s_owner)
-- Firebase SQL Connect API layer: "Postgres functions are the API" (FIREBASE_SQL_CONNECT_PLAN.md §2.3).
-- SQL Connect connects as ONE service account and has no per-user Postgres identity. Therefore:
--   * the service account is a member of the NOLOGIN role c2s_sc and nothing else;
--   * c2s_sc has USAGE on schema app + EXECUTE on app.sc_* ONLY: no table privilege, no begin_request, no apply_change;
--   * every sc_* takes the caller's uid as $1 (the connector always passes {_expr: "auth.uid"}), calls app.begin_request(uid)
--     (transaction-local identity, refuses a second identity on the same transaction = pool-leak guard), then calls the EXISTING function;
--   * every sc_* returns jsonb {ok, code, ...} instead of raising for expected failures, so the client does not depend on how
--     SQL Connect surfaces Postgres errors. Unexpected errors are re-raised (never masked).
-- Result codes: FROZEN, STALE_EPOCH, ROUTED_TO_FIRESTORE, FORBIDDEN, NOT_FOUND, GONE, CONFLICT, INVALID, RETRY.
-- Rule: ONE sc_* call per transaction (= one field per SQL Connect operation). A second call fails with C2I01 on purpose.
-- Additive only: a changed signature is a NEW function (sc_apply_change_v2), never an edit; old app versions keep calling the old one.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'c2s_sc') THEN
    CREATE ROLE c2s_sc NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;
DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO c2s_sc', current_database()); END $$;

SET ROLE c2s_owner;
GRANT USAGE ON SCHEMA app TO c2s_sc;

-- maps a SQLSTATE raised by the existing functions to a client-facing code; NULL = unexpected (caller re-raises)
CREATE FUNCTION app._sc_map_error(p_sqlstate text) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN p_sqlstate = 'C2F01' THEN jsonb_build_object('ok', false, 'code', 'FROZEN')              -- household frozen during a migration step: keep in outbox, retry later
    WHEN p_sqlstate = 'C2E01' THEN jsonb_build_object('ok', false, 'code', 'STALE_EPOCH')         -- routing changed: reload the route, then retry
    WHEN p_sqlstate = 'C2R01' THEN jsonb_build_object('ok', false, 'code', 'ROUTED_TO_FIRESTORE')
    WHEN p_sqlstate = '42501' THEN jsonb_build_object('ok', false, 'code', 'FORBIDDEN')           -- also for a household that does not exist (no existence oracle)
    WHEN p_sqlstate = 'C2N01' THEN jsonb_build_object('ok', false, 'code', 'NOT_FOUND')
    WHEN left(p_sqlstate, 2) IN ('22', '23') THEN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', p_sqlstate)   -- bad payload / constraint
    WHEN p_sqlstate IN ('40001', '40P01', '55P03') THEN jsonb_build_object('ok', false, 'code', 'RETRY')                    -- serialization, deadlock, lock timeout
    ELSE NULL END $$;

-- ---------- write: one change ----------
CREATE FUNCTION app.sc_apply_change(
  p_uid text, p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb,
  p_event_id uuid, p_base_rev bigint, p_epoch bigint, p_device text, p_client_ts timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);          -- OUTSIDE the handler block: a soft failure below must not roll the identity back (a 2nd sc_* in this txn must still be refused)
  BEGIN
  v := app.apply_change(p_household, p_entity, p_entity_id, p_op, p_payload, p_event_id, p_base_rev, p_epoch, p_device, p_client_ts, 'client');
  RETURN CASE v->>'status'
    WHEN 'applied'   THEN jsonb_build_object('ok', true) || v
    WHEN 'duplicate' THEN jsonb_build_object('ok', true) || v                       -- idempotent replay of an event that was already applied
    WHEN 'gone'      THEN jsonb_build_object('ok', false, 'code', 'GONE') || v      -- tombstone: the entity was deleted, resurrection blocked
    WHEN 'conflict'  THEN jsonb_build_object('ok', false, 'code', 'CONFLICT') || v  -- NOT applied; v carries kind + the server copy
    ELSE jsonb_build_object('ok', false, 'code', 'UNEXPECTED_STATUS') END;
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;    -- unexpected: fail loudly, never masked
    RETURN v_err;                           -- this block's sub-transaction is rolled back: no partial data/journal/outbox
  END;
END $$;

-- ---------- first sign-in: household + routing + head ----------
CREATE FUNCTION app.sc_bootstrap(p_uid text, p_email text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_h uuid; v_head bigint; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  v_h := app.ensure_self_household(p_email);
  SELECT rev INTO v_head FROM app.households WHERE id = v_h;
  RETURN jsonb_build_object('ok', true, 'household_id', v_h, 'head_rev', v_head, 'route', app.get_route(v_h));
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- ---------- realtime head: tiny and cheap, the source for @refresh / subscribe ----------
CREATE FUNCTION app.sc_household_head(p_uid text, p_household uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_route jsonb; v_head bigint;
BEGIN
  PERFORM app.begin_request(p_uid);
  v_route := app.get_route(p_household);                 -- NULL for a non-member and for a household that does not exist
  IF v_route IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  SELECT rev INTO v_head FROM app.households WHERE id = p_household;
  RETURN jsonb_build_object('ok', true, 'rev', v_head, 'epoch', (v_route->>'epoch')::bigint, 'state', v_route->>'state', 'backend', v_route->>'backend');
END $$;

CREATE FUNCTION app.sc_get_route(p_uid text, p_household uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_route jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  v_route := app.get_route(p_household);
  IF v_route IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  RETURN jsonb_build_object('ok', true) || v_route;
END $$;

-- ---------- delta sync ----------
CREATE FUNCTION app.sc_changes_since(p_uid text, p_household uuid, p_since bigint, p_limit int DEFAULT 500) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  RETURN jsonb_build_object('ok', true) || app.changes_since(p_household, COALESCE(p_since, 0), COALESCE(p_limit, 500));
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- ---------- full load, paged by id. head_rev is read BEFORE the rows, so every row is at least as new as head_rev;
-- the client then runs sc_changes_since(head_rev), which is idempotent for rows that are already newer.
CREATE FUNCTION app.sc_snapshot_page(p_uid text, p_household uuid, p_entity text, p_cursor text DEFAULT NULL, p_limit int DEFAULT 200) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_reg app.entity_registry%ROWTYPE; v_head bigint; v_rows jsonb; v_n int; v_last text; v_lim int := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
BEGIN
  PERFORM app.begin_request(p_uid);
  IF NOT app.is_member(p_household) THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  SELECT * INTO v_reg FROM app.entity_registry WHERE entity = p_entity;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  SELECT rev INTO v_head FROM app.households WHERE id = p_household;
  EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(s) - ''last_fs_update_time'' ORDER BY s.id), ''[]''::jsonb), count(*)::int, max(s.id) FROM (SELECT * FROM app.%I t WHERE t.household_id = $1 AND t.deleted_at IS NULL AND ($2::text IS NULL OR t.id > $2::text) ORDER BY t.id LIMIT $3) s', v_reg.table_name)
    INTO v_rows, v_n, v_last USING p_household, p_cursor, v_lim;
  RETURN jsonb_build_object('ok', true, 'head_rev', v_head, 'entity', p_entity, 'rows', v_rows, 'next_cursor', CASE WHEN v_n = v_lim THEN v_last ELSE NULL END);
END $$;

-- ---------- grants: c2s_sc may EXECUTE the sc_* entry points and nothing else ----------
REVOKE ALL ON FUNCTION app._sc_map_error(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.sc_apply_change(text, uuid, text, text, text, jsonb, uuid, bigint, bigint, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.sc_bootstrap(text, text), app.sc_household_head(text, uuid), app.sc_get_route(text, uuid),
  app.sc_changes_since(text, uuid, bigint, int), app.sc_snapshot_page(text, uuid, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.sc_apply_change(text, uuid, text, text, text, jsonb, uuid, bigint, bigint, text, timestamptz),
  app.sc_bootstrap(text, text), app.sc_household_head(text, uuid), app.sc_get_route(text, uuid),
  app.sc_changes_since(text, uuid, bigint, int), app.sc_snapshot_page(text, uuid, text, text, int) TO c2s_sc;
RESET ROLE;
