-- 0003_functions.sql  (runs as c2s_owner). All write paths for financial entities live here.
SET ROLE c2s_owner;
-- functions are NOT executable by PUBLIC unless granted explicitly
-- NOTE: the IN SCHEMA form cannot remove the implicit PUBLIC EXECUTE; the global form is required
ALTER DEFAULT PRIVILEGES FOR ROLE c2s_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- error codes: C2A01 no identity | C2E01 stale epoch | C2F01 household frozen | C2R01 served by firestore | C2R02 served by postgres
--              C2T01 illegal transition | C2V01..03 verification/archive gate failed | C2N01 not found | C2I01 identity already set (pool leak)

CREATE FUNCTION app.current_uid() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.uid', true), '') $$;

-- Must be the first statement of every request transaction. Refuses to run if an identity is already present (connection-pool leak guard).
CREATE FUNCTION app.begin_request(p_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_uid IS NULL OR length(p_uid) < 6 THEN RAISE EXCEPTION 'invalid uid' USING ERRCODE = 'C2A01'; END IF;
  IF app.current_uid() IS NOT NULL THEN RAISE EXCEPTION 'identity already set on this connection' USING ERRCODE = 'C2I01'; END IF;
  IF pg_catalog.txid_current_if_assigned() IS NULL AND false THEN NULL; END IF;
  PERFORM set_config('app.uid', p_uid, true);   -- true = transaction-local only
END $$;

CREATE FUNCTION app.is_member(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT EXISTS (SELECT 1 FROM app.household_members m WHERE m.household_id = h AND m.uid = app.current_uid()) $$;
CREATE FUNCTION app.can_write(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT EXISTS (SELECT 1 FROM app.household_members m WHERE m.household_id = h AND m.uid = app.current_uid() AND m.role IN ('owner','member')) $$;
CREATE FUNCTION app.is_owner(h uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT EXISTS (SELECT 1 FROM app.household_members m WHERE m.household_id = h AND m.uid = app.current_uid() AND m.role = 'owner') $$;
CREATE FUNCTION app.advisor_code_matches(p_code text, p_uid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT EXISTS (SELECT 1 FROM app.advisors a WHERE a.code = p_code AND a.uid = p_uid) $$;
CREATE FUNCTION app.link_party(p_link uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT CASE WHEN l.client_uid = app.current_uid() THEN 'client' WHEN l.advisor_uid = app.current_uid() THEN 'advisor' END FROM app.advisor_links l WHERE l.id = p_link $$;
CREATE FUNCTION app.link_is_active(p_link uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT COALESCE((SELECT l.active FROM app.advisor_links l WHERE l.id = p_link), false) $$;

CREATE FUNCTION app.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER users_touch BEFORE UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER customer_profiles_touch BEFORE UPDATE ON app.customer_profiles FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER advisor_links_touch BEFORE UPDATE ON app.advisor_links FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER advisor_tasks_touch BEFORE UPDATE ON app.advisor_tasks FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE FUNCTION app.immutable_columns() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF to_jsonb(NEW) -> c IS DISTINCT FROM to_jsonb(OLD) -> c THEN RAISE EXCEPTION 'column % is immutable', c USING ERRCODE = '42501'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER users_immutable BEFORE UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.immutable_columns('uid','role','created_at');
CREATE TRIGGER advisor_links_immutable BEFORE UPDATE ON app.advisor_links FOR EACH ROW EXECUTE FUNCTION app.immutable_columns('id','advisor_uid','client_uid','advisor_code','linked_at','created_at');
CREATE TRIGGER advisor_tasks_immutable BEFORE UPDATE ON app.advisor_tasks FOR EACH ROW EXECUTE FUNCTION app.immutable_columns('id','link_id','created_at');

-- who may change which advisor_links columns
CREATE FUNCTION app.advisor_links_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v text := app.current_uid();
BEGIN
  IF v = OLD.client_uid THEN
    IF NEW.advisor_notes IS DISTINCT FROM OLD.advisor_notes OR NEW.advisor_activity_at IS DISTINCT FROM OLD.advisor_activity_at THEN
      RAISE EXCEPTION 'client cannot change advisor-owned fields' USING ERRCODE = '42501'; END IF;
  ELSIF v = OLD.advisor_uid THEN
    IF (NEW.active, NEW.share_history, NEW.share_months, NEW.share_categories, NEW.share_transactions, NEW.unlinked_at, NEW.client_seen_advisor_at)
       IS DISTINCT FROM (OLD.active, OLD.share_history, OLD.share_months, OLD.share_categories, OLD.share_transactions, OLD.unlinked_at, OLD.client_seen_advisor_at) THEN
      RAISE EXCEPTION 'advisor cannot change client-owned fields or permissions' USING ERRCODE = '42501'; END IF;
  ELSE RAISE EXCEPTION 'not a party of this link' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER advisor_links_guard BEFORE UPDATE ON app.advisor_links FOR EACH ROW EXECUTE FUNCTION app.advisor_links_guard();
CREATE FUNCTION app.advisor_tasks_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_party text := app.link_party(OLD.link_id);
BEGIN
  IF v_party = 'client' THEN
    IF (NEW.title, NEW.details, NEW.target_amount, NEW.category, NEW.due_date) IS DISTINCT FROM (OLD.title, OLD.details, OLD.target_amount, OLD.category, OLD.due_date) THEN
      RAISE EXCEPTION 'client may only change task status/progress' USING ERRCODE = '42501'; END IF;
  ELSIF v_party IS DISTINCT FROM 'advisor' THEN RAISE EXCEPTION 'not a party of this link' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER advisor_tasks_guard BEFORE UPDATE ON app.advisor_tasks FOR EACH ROW EXECUTE FUNCTION app.advisor_tasks_guard();

-- ---------- derived monthly summary (kept in the same transaction as the data change) ----------
CREATE FUNCTION app.recompute_month_summary(p_household uuid, p_month text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_start date := to_date(p_month || '-01', 'YYYY-MM-DD');
BEGIN
  INSERT INTO app.month_summaries (household_id, month, total_income, total_expenses, fixed_expenses, tx_count, by_category, updated_at)
  SELECT p_household, p_month,
         COALESCE(sum(amount) FILTER (WHERE type='income'),0), COALESCE(sum(amount) FILTER (WHERE type='expense'),0),
         COALESCE(sum(amount) FILTER (WHERE type='expense' AND is_fixed),0), count(*)::int,
         COALESCE((SELECT jsonb_object_agg(category, total) FROM (SELECT category, sum(amount) AS total FROM app.transactions
                   WHERE household_id=p_household AND deleted_at IS NULL AND type='expense' AND tx_date >= v_start AND tx_date < (v_start + interval '1 month') GROUP BY category) c), '{}'::jsonb),
         now()
  FROM app.transactions WHERE household_id=p_household AND deleted_at IS NULL AND tx_date >= v_start AND tx_date < (v_start + interval '1 month')
  ON CONFLICT (household_id, month) DO UPDATE SET total_income=EXCLUDED.total_income, total_expenses=EXCLUDED.total_expenses, fixed_expenses=EXCLUDED.fixed_expenses,
    tx_count=EXCLUDED.tx_count, by_category=EXCLUDED.by_category, updated_at=now();
END $$;

-- ---------- the single write path ----------
-- modes: client (strict optimistic concurrency) | replica (Firestore is the source of truth, ordered by Firestore updateTime) | legacy (old client writing Firestore after cutover)
CREATE FUNCTION app._apply_core(
  p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb, p_event_id uuid, p_base_rev bigint,
  p_source text, p_actor text, p_device text, p_client_ts timestamptz, p_fs_event_id text, p_fs_update_time timestamptz, p_mode text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE
  v_reg app.entity_registry%ROWTYPE; v_hh_rev bigint; v_new_rev bigint; v_prior app.change_journal%ROWTYPE;
  v_cur jsonb; v_cur_rev bigint; v_cur_fs timestamptz; v_op text := p_op; v_cutover bigint;
  v_cols text; v_sets text; v_rcols text; v_sql text; v_key text; v_months text[] := '{}'; v_m text; v_conflict text;
BEGIN
  SELECT rev INTO v_hh_rev FROM app.households WHERE id = p_household FOR UPDATE;       -- serialises writers of one household
  IF NOT FOUND THEN RAISE EXCEPTION 'household not found' USING ERRCODE = 'C2N01'; END IF;
  SELECT * INTO v_prior FROM app.change_journal WHERE household_id = p_household AND event_id = p_event_id;
  IF FOUND THEN RETURN jsonb_build_object('status','duplicate','rev',v_prior.rev,'op',v_prior.op); END IF;      -- idempotency

  SELECT * INTO v_reg FROM app.entity_registry WHERE entity = p_entity;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown entity %', p_entity USING ERRCODE = '22023'; END IF;
  IF p_op NOT IN ('create','update','delete') THEN RAISE EXCEPTION 'unknown op %', p_op USING ERRCODE = '22023'; END IF;
  IF p_op <> 'delete' THEN
    IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR p_payload = '{}'::jsonb THEN RAISE EXCEPTION 'payload must be a non-empty object' USING ERRCODE = '22023'; END IF;
    FOR v_key IN SELECT jsonb_object_keys(p_payload) LOOP                       -- closed field list (replaces hasOnly in firestore.rules)
      IF NOT (v_key = ANY (v_reg.allowed_columns)) THEN RAISE EXCEPTION 'field % is not allowed for entity %', v_key, p_entity USING ERRCODE = '22023'; END IF;
    END LOOP;
  END IF;

  IF EXISTS (SELECT 1 FROM app.tombstones WHERE household_id = p_household AND entity = p_entity AND entity_id = p_entity_id) THEN
    IF p_op = 'delete' THEN RETURN jsonb_build_object('status','duplicate','rev',v_hh_rev,'note','already_deleted'); END IF;
    INSERT INTO app.sync_conflicts (household_id, entity, entity_id, kind, source, event_id, incoming) VALUES (p_household, p_entity, p_entity_id, 'resurrection_blocked', p_source, p_event_id, p_payload);
    RETURN jsonb_build_object('status','gone','rev',v_hh_rev);
  END IF;

  EXECUTE format('SELECT to_jsonb(t), t.rev, t.last_fs_update_time FROM app.%I t WHERE household_id = $1 AND id = $2', v_reg.table_name)
    INTO v_cur, v_cur_rev, v_cur_fs USING p_household, p_entity_id;

  IF p_fs_update_time IS NOT NULL AND v_cur_fs IS NOT NULL AND v_cur_fs >= p_fs_update_time THEN
    RETURN jsonb_build_object('status','stale_ignored','rev',v_hh_rev);      -- an older/equal Firestore event arrived late
  END IF;

  IF p_mode = 'client' THEN
    IF p_op = 'create' THEN
      IF v_cur IS NOT NULL THEN
        IF v_cur @> p_payload THEN RETURN jsonb_build_object('status','duplicate','rev',v_cur_rev,'note','same_content'); END IF;
        v_conflict := 'create_mismatch';
      END IF;
    ELSIF v_cur IS NULL AND p_op = 'update' THEN v_conflict := 'update_missing';
    ELSIF v_cur IS NOT NULL THEN
      IF p_base_rev IS NULL THEN RAISE EXCEPTION 'base_rev is required for % by clients', p_op USING ERRCODE = '22023'; END IF;
      IF p_base_rev IS DISTINCT FROM v_cur_rev THEN v_conflict := CASE WHEN p_op = 'delete' THEN 'stale_delete' ELSE 'stale_update' END; END IF;
    END IF;
  ELSIF p_mode = 'legacy' THEN
    SELECT cutover_rev INTO v_cutover FROM app.household_routing WHERE household_id = p_household;
    IF p_op IN ('create','update') AND v_cur IS NULL THEN v_op := 'create';
    ELSIF v_cur IS NOT NULL THEN
      IF v_cur @> COALESCE(p_payload,'{}'::jsonb) AND p_op <> 'delete' THEN RETURN jsonb_build_object('status','duplicate','rev',v_cur_rev,'note','same_content'); END IF;
      IF v_cur_rev > COALESCE(v_cutover, 0) THEN                                   -- modified by a new client after cutover: never overwrite silently
        v_conflict := CASE WHEN p_op = 'delete' THEN 'stale_delete' ELSE 'legacy_update_not_applied' END;
      ELSIF p_op = 'create' THEN v_op := 'update'; END IF;
    END IF;
  ELSE  -- replica: Firestore is the source of truth
    IF p_op IN ('create','update') THEN v_op := CASE WHEN v_cur IS NULL THEN 'create' ELSE 'update' END; END IF;
  END IF;

  IF v_conflict IS NOT NULL THEN
    INSERT INTO app.sync_conflicts (household_id, entity, entity_id, kind, source, event_id, incoming, current, base_rev, current_rev)
    VALUES (p_household, p_entity, p_entity_id, v_conflict, p_source, p_event_id, p_payload, v_cur, p_base_rev, v_cur_rev);
    RETURN jsonb_build_object('status','conflict','kind',v_conflict,'rev',v_hh_rev,'server', v_cur);   -- NOT applied
  END IF;

  v_new_rev := v_hh_rev + 1;
  IF v_op = 'delete' THEN
    IF v_cur IS NOT NULL THEN
      EXECUTE format('UPDATE app.%I SET deleted_at = now(), rev = $3, updated_at = now(), last_fs_update_time = COALESCE($4, last_fs_update_time) WHERE household_id = $1 AND id = $2', v_reg.table_name)
        USING p_household, p_entity_id, v_new_rev, p_fs_update_time;
    END IF;
    INSERT INTO app.tombstones (household_id, entity, entity_id, deleted_rev) VALUES (p_household, p_entity, p_entity_id, v_new_rev) ON CONFLICT DO NOTHING;
  ELSIF v_cur IS NULL THEN
    SELECT string_agg(format('%I', k), ', '), string_agg(format('r.%I', k), ', ') INTO v_cols, v_rcols FROM jsonb_object_keys(p_payload) AS k;
    v_sql := format('INSERT INTO app.%1$I (household_id, id, %2$s, rev, created_by, last_fs_update_time) SELECT $1, $2, %3$s, $3, $4, $5 FROM jsonb_populate_record(NULL::app.%1$I, $6) r',
                    v_reg.table_name, v_cols, v_rcols);
    EXECUTE v_sql USING p_household, p_entity_id, v_new_rev, p_actor, p_fs_update_time, p_payload;
  ELSE
    SELECT string_agg(format('%1$I = r.%1$I', k), ', ') INTO v_sets FROM jsonb_object_keys(p_payload) AS k;
    v_sql := format('UPDATE app.%1$I t SET %2$s, rev = $3, updated_at = now(), last_fs_update_time = COALESCE($4, t.last_fs_update_time) FROM jsonb_populate_record(NULL::app.%1$I, $5) r WHERE t.household_id = $1 AND t.id = $2',
                    v_reg.table_name, v_sets);
    EXECUTE v_sql USING p_household, p_entity_id, v_new_rev, p_fs_update_time, p_payload;
  END IF;

  INSERT INTO app.change_journal (household_id, rev, event_id, entity, entity_id, op, payload, base_rev, source, actor_uid, device_id, client_ts, clock_suspect, fs_event_id, fs_update_time)
  VALUES (p_household, v_new_rev, p_event_id, p_entity, p_entity_id, v_op, CASE WHEN v_op = 'delete' THEN '{}'::jsonb ELSE p_payload END, p_base_rev, p_source, p_actor, p_device, p_client_ts,
          (p_client_ts IS NOT NULL AND p_client_ts > now() + interval '5 minutes'), p_fs_event_id, p_fs_update_time);
  INSERT INTO app.outbox (household_id, rev) VALUES (p_household, v_new_rev);                  -- same transaction = transactional outbox
  UPDATE app.households SET rev = v_new_rev, updated_at = now() WHERE id = p_household;

  IF p_entity = 'transaction' THEN
    IF v_cur IS NOT NULL AND v_cur->>'tx_date' IS NOT NULL THEN v_months := v_months || to_char((v_cur->>'tx_date')::date, 'YYYY-MM'); END IF;
    IF p_payload ? 'tx_date' THEN v_months := v_months || to_char((p_payload->>'tx_date')::date, 'YYYY-MM'); END IF;
    FOR v_m IN SELECT DISTINCT unnest(v_months) LOOP PERFORM app.recompute_month_summary(p_household, v_m); END LOOP;
  END IF;
  RETURN jsonb_build_object('status','applied','rev',v_new_rev,'op',v_op);
END $$;

-- client / ingestion entry point (role c2s_app)
CREATE FUNCTION app.apply_change(
  p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb, p_event_id uuid, p_base_rev bigint, p_epoch bigint,
  p_device text DEFAULT NULL, p_client_ts timestamptz DEFAULT NULL, p_source text DEFAULT 'client'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_uid text := app.current_uid(); v_rt app.household_routing%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'no request identity' USING ERRCODE = 'C2A01'; END IF;
  IF p_source NOT IN ('client','ingest_applepay','ingest_android') THEN RAISE EXCEPTION 'source not allowed for this entry point' USING ERRCODE = '22023'; END IF;
  IF NOT app.can_write(p_household) THEN RAISE EXCEPTION 'not allowed to write this household' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_rt FROM app.household_routing WHERE household_id = p_household FOR SHARE;   -- blocks route_transition until this write commits
  IF NOT FOUND OR v_rt.backend <> 'postgres' THEN RAISE EXCEPTION 'household is served by firestore' USING ERRCODE = 'C2R01'; END IF;
  IF v_rt.state <> 'PG_ACTIVE' THEN RAISE EXCEPTION 'household is frozen' USING ERRCODE = 'C2F01'; END IF;
  IF p_epoch IS DISTINCT FROM v_rt.epoch THEN RAISE EXCEPTION 'stale routing epoch' USING ERRCODE = 'C2E01'; END IF;
  RETURN app._apply_core(p_household, p_entity, p_entity_id, p_op, p_payload, p_event_id, p_base_rev, p_source, v_uid, p_device, p_client_ts, NULL, NULL, 'client');
END $$;

-- migration engine entry point (role c2s_sync): shadow sync, backfill, legacy bridge
CREATE FUNCTION app.apply_replica_change(
  p_household uuid, p_entity text, p_entity_id text, p_op text, p_payload jsonb, p_event_id uuid, p_source text,
  p_fs_event_id text, p_fs_update_time timestamptz, p_actor text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_rt app.household_routing%ROWTYPE;
BEGIN
  IF p_source NOT IN ('shadow_firestore','backfill','legacy_firestore') THEN RAISE EXCEPTION 'source not allowed for this entry point' USING ERRCODE = '22023'; END IF;
  IF p_fs_update_time IS NULL THEN RAISE EXCEPTION 'fs_update_time is required (ordering uses Firestore server time, never device time)' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_rt FROM app.household_routing WHERE household_id = p_household FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no routing row' USING ERRCODE = 'C2N01'; END IF;
  IF p_source IN ('shadow_firestore','backfill') THEN
    IF v_rt.backend <> 'firestore' THEN RAISE EXCEPTION 'household is served by postgres; use legacy_firestore' USING ERRCODE = 'C2R02'; END IF;
    RETURN app._apply_core(p_household, p_entity, p_entity_id, p_op, p_payload, p_event_id, NULL, p_source, p_actor, NULL, NULL, p_fs_event_id, p_fs_update_time, 'replica');
  END IF;
  IF v_rt.backend <> 'postgres' THEN RAISE EXCEPTION 'household is served by firestore' USING ERRCODE = 'C2R01'; END IF;
  IF v_rt.state <> 'PG_ACTIVE' THEN RAISE EXCEPTION 'household is frozen' USING ERRCODE = 'C2F01'; END IF;
  RETURN app._apply_core(p_household, p_entity, p_entity_id, p_op, p_payload, p_event_id, NULL, p_source, p_actor, NULL, NULL, p_fs_event_id, p_fs_update_time, 'legacy');
END $$;

-- ---------- routing state machine ----------
CREATE FUNCTION app.route_transition(p_household uuid, p_to text, p_expected_epoch bigint, p_actor text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_rt app.household_routing%ROWTYPE; v_flip boolean; v_ck app.reconcile_checkpoints%ROWTYPE; v_hh_rev bigint; v_arch bigint; v_backend text; v_cutover bigint;
BEGIN
  SELECT * INTO v_rt FROM app.household_routing WHERE household_id = p_household FOR UPDATE;   -- waits for in-flight writers (they hold FOR SHARE)
  IF NOT FOUND THEN RAISE EXCEPTION 'no routing row' USING ERRCODE = 'C2N01'; END IF;
  IF p_expected_epoch IS DISTINCT FROM v_rt.epoch THEN RAISE EXCEPTION 'stale routing epoch' USING ERRCODE = 'C2E01'; END IF;
  SELECT flips_backend INTO v_flip FROM app.route_transitions WHERE from_state = v_rt.state AND to_state = p_to;
  IF NOT FOUND THEN RAISE EXCEPTION 'illegal transition % -> %', v_rt.state, p_to USING ERRCODE = 'C2T01'; END IF;
  SELECT rev INTO v_hh_rev FROM app.households WHERE id = p_household;
  v_backend := v_rt.backend; v_cutover := v_rt.cutover_rev;
  IF v_flip THEN
    SELECT * INTO v_ck FROM app.reconcile_checkpoints WHERE household_id = p_household AND direction = CASE WHEN p_to = 'PG_ACTIVE' THEN 'forward' ELSE 'rollback' END ORDER BY id DESC LIMIT 1;
    IF NOT FOUND OR NOT v_ck.ok OR v_ck.unexplained_diff_count <> 0 OR v_ck.checked_at < v_rt.entered_at THEN
      RAISE EXCEPTION 'a clean record-level reconciliation after entering % is required before flipping', v_rt.state USING ERRCODE = 'C2V01'; END IF;
    IF p_to = 'FS_ACTIVE' THEN
      IF v_ck.rev <> v_hh_rev THEN RAISE EXCEPTION 'postgres changed after verification (verified rev %, current %)', v_ck.rev, v_hh_rev USING ERRCODE = 'C2V02'; END IF;
      SELECT archived_rev INTO v_arch FROM app.archive_checkpoint WHERE household_id = p_household;
      IF COALESCE(v_arch, 0) < v_hh_rev THEN RAISE EXCEPTION 'journal archive is behind (archived %, head %)', COALESCE(v_arch,0), v_hh_rev USING ERRCODE = 'C2V03'; END IF;
      v_backend := 'firestore';
    ELSE v_backend := 'postgres'; v_cutover := v_hh_rev; END IF;
  END IF;
  UPDATE app.household_routing SET state = p_to, backend = v_backend, cutover_rev = v_cutover, entered_at = now(), updated_at = now(),
         epoch = CASE WHEN v_flip THEN epoch + 1 ELSE epoch END WHERE household_id = p_household RETURNING * INTO v_rt;
  INSERT INTO app.migration_audit (household_id, kind, detail, actor) VALUES (p_household, 'route_transition', jsonb_build_object('to', p_to, 'epoch', v_rt.epoch, 'backend', v_rt.backend, 'rev', v_hh_rev), p_actor);
  RETURN to_jsonb(v_rt);
END $$;

CREATE FUNCTION app.record_reconcile(p_household uuid, p_direction text, p_rev bigint, p_ok boolean, p_diff_count int, p_unexplained int, p_fs_watermark timestamptz, p_report_sha256 text) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  INSERT INTO app.reconcile_checkpoints (household_id, direction, rev, ok, diff_count, unexplained_diff_count, fs_watermark, report_sha256)
  VALUES (p_household, p_direction, p_rev, p_ok AND p_unexplained = 0, p_diff_count, p_unexplained, p_fs_watermark, p_report_sha256) RETURNING id $$;

CREATE FUNCTION app.get_route(p_household uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT jsonb_build_object('backend', backend, 'state', state, 'epoch', epoch, 'cutover_rev', cutover_rev) FROM app.household_routing WHERE household_id = p_household AND app.is_member(p_household) $$;

CREATE FUNCTION app.ensure_household(p_uid text, p_email text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_h uuid;
BEGIN
  INSERT INTO app.users (uid, email) VALUES (p_uid, p_email) ON CONFLICT (uid) DO NOTHING;
  SELECT m.household_id INTO v_h FROM app.household_members m WHERE m.uid = p_uid AND m.role = 'owner' ORDER BY m.joined_at LIMIT 1;
  IF v_h IS NULL THEN
    INSERT INTO app.households (created_by) VALUES (p_uid) RETURNING id INTO v_h;
    INSERT INTO app.household_members (household_id, uid, role) VALUES (v_h, p_uid, 'owner');
    INSERT INTO app.household_routing (household_id) VALUES (v_h);
    INSERT INTO app.archive_checkpoint (household_id) VALUES (v_h);
  END IF;
  RETURN v_h;
END $$;
-- self-service wrapper: a signed-in user can only ensure their OWN household
CREATE FUNCTION app.ensure_self_household(p_email text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
BEGIN IF app.current_uid() IS NULL THEN RAISE EXCEPTION 'no request identity' USING ERRCODE = 'C2A01'; END IF; RETURN app.ensure_household(app.current_uid(), p_email); END $$;

-- sync feed for clients: the journal IS the change feed
CREATE FUNCTION app.changes_since(p_household uuid, p_since bigint, p_limit int DEFAULT 500) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_min bigint; v_head bigint; v_events jsonb;
BEGIN
  IF NOT app.is_member(p_household) THEN RAISE EXCEPTION 'not a member' USING ERRCODE = '42501'; END IF;
  SELECT rev INTO v_head FROM app.households WHERE id = p_household;
  SELECT COALESCE(min(rev), v_head + 1) INTO v_min FROM app.change_journal WHERE household_id = p_household;
  IF p_since < v_min - 1 AND v_min > 1 THEN RETURN jsonb_build_object('resync_required', true, 'head_rev', v_head, 'min_rev', v_min, 'events', '[]'::jsonb); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('rev', rev, 'entity', entity, 'entity_id', entity_id, 'op', op, 'payload', payload, 'event_id', event_id, 'server_ts', server_ts) ORDER BY rev), '[]'::jsonb)
    INTO v_events FROM (SELECT * FROM app.change_journal WHERE household_id = p_household AND rev > p_since ORDER BY rev LIMIT LEAST(GREATEST(p_limit,1), 1000)) j;
  RETURN jsonb_build_object('resync_required', false, 'head_rev', v_head, 'min_rev', v_min, 'events', v_events);
END $$;

-- ---------- archive relay (role c2s_archiver). durable only after the object is stored in the vault ----------
CREATE FUNCTION app.archive_claim(p_worker text, p_limit int DEFAULT 500, p_lease interval DEFAULT interval '60 seconds')
RETURNS TABLE (household_id uuid, rev bigint, event_id uuid, entity text, entity_id text, op text, payload jsonb, base_rev bigint, source text, actor_uid text, server_ts timestamptz, fs_update_time timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  WITH c AS (SELECT o.household_id, o.rev FROM app.outbox o WHERE o.archived_at IS NULL AND (o.claimed_until IS NULL OR o.claimed_until < now())
             ORDER BY o.household_id, o.rev LIMIT LEAST(GREATEST(p_limit,1), 5000) FOR UPDATE SKIP LOCKED),
       u AS (UPDATE app.outbox o SET claimed_by = p_worker, claimed_until = now() + p_lease FROM c WHERE o.household_id = c.household_id AND o.rev = c.rev RETURNING o.household_id, o.rev)
  SELECT j.household_id, j.rev, j.event_id, j.entity, j.entity_id, j.op, j.payload, j.base_rev, j.source, j.actor_uid, j.server_ts, j.fs_update_time
  FROM u JOIN app.change_journal j ON j.household_id = u.household_id AND j.rev = u.rev ORDER BY j.household_id, j.rev $$;

-- p_ranges: [{household_id, from_rev, to_rev, sha256, bytes}]. Call ONLY after the object write returned success (generation known).
CREATE FUNCTION app.archive_complete(p_worker text, p_object text, p_generation text, p_ranges jsonb) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE r jsonb; v_h uuid; v_from bigint; v_to bigint; v_cur bigint; v_next bigint; n int := 0;
BEGIN
  IF p_generation IS NULL OR length(p_generation) = 0 THEN RAISE EXCEPTION 'a storage generation is required: an acknowledged publish is not a stored object' USING ERRCODE = '22023'; END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(p_ranges) LOOP
    v_h := (r->>'household_id')::uuid; v_from := (r->>'from_rev')::bigint; v_to := (r->>'to_rev')::bigint;
    INSERT INTO app.archive_segments (object_name, household_id, from_rev, to_rev, event_count, sha256, bytes, stored_generation)
    VALUES (p_object, v_h, v_from, v_to, (v_to - v_from + 1)::int, r->>'sha256', (r->>'bytes')::int, p_generation) ON CONFLICT (household_id, from_rev) DO NOTHING;   -- retry after a crash is harmless
    UPDATE app.outbox SET archived_at = now(), claimed_until = NULL WHERE household_id = v_h AND rev BETWEEN v_from AND v_to AND archived_at IS NULL;
    INSERT INTO app.archive_checkpoint (household_id) VALUES (v_h) ON CONFLICT DO NOTHING;
    SELECT archived_rev INTO v_cur FROM app.archive_checkpoint WHERE household_id = v_h FOR UPDATE;
    LOOP SELECT to_rev INTO v_next FROM app.archive_segments WHERE household_id = v_h AND from_rev = v_cur + 1; EXIT WHEN NOT FOUND; v_cur := v_next; END LOOP;   -- advance only over a contiguous run
    UPDATE app.archive_checkpoint SET archived_rev = v_cur, updated_at = now() WHERE household_id = v_h;
    n := n + (v_to - v_from + 1)::int;
  END LOOP;
  RETURN n;
END $$;

CREATE FUNCTION app.archive_mark_verified(p_household uuid, p_from_rev bigint, p_sha256 text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_cur bigint; v_next bigint; ok boolean;
BEGIN
  UPDATE app.archive_segments SET verified_at = now() WHERE household_id = p_household AND from_rev = p_from_rev AND sha256 = p_sha256;
  GET DIAGNOSTICS ok = ROW_COUNT;
  IF NOT ok THEN RETURN false; END IF;
  SELECT verified_rev INTO v_cur FROM app.archive_checkpoint WHERE household_id = p_household FOR UPDATE;
  LOOP SELECT to_rev INTO v_next FROM app.archive_segments WHERE household_id = p_household AND from_rev = v_cur + 1 AND verified_at IS NOT NULL; EXIT WHEN NOT FOUND; v_cur := v_next; END LOOP;
  UPDATE app.archive_checkpoint SET verified_rev = v_cur, updated_at = now() WHERE household_id = p_household;
  RETURN true;
END $$;

-- households whose archive is behind, has a hole, or has unverified data
CREATE FUNCTION app.archive_continuity_report(p_max_lag interval DEFAULT interval '5 minutes')
RETURNS TABLE (household_id uuid, head_rev bigint, archived_rev bigint, verified_rev bigint, lag_revs bigint, oldest_unarchived_age interval, has_gap boolean, lag_exceeded boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT h.id, h.rev, COALESCE(c.archived_rev,0), COALESCE(c.verified_rev,0), h.rev - COALESCE(c.archived_rev,0),
         (SELECT now() - min(o.enqueued_at) FROM app.outbox o WHERE o.household_id = h.id AND o.archived_at IS NULL),
         EXISTS (SELECT 1 FROM app.archive_segments s WHERE s.household_id = h.id AND s.from_rev > COALESCE(c.archived_rev,0) + 1),
         COALESCE((SELECT now() - min(o.enqueued_at) FROM app.outbox o WHERE o.household_id = h.id AND o.archived_at IS NULL) > p_max_lag, false)
  FROM app.households h LEFT JOIN app.archive_checkpoint c ON c.household_id = h.id
  WHERE h.rev > COALESCE(c.archived_rev,0) OR COALESCE(c.verified_rev,0) < COALESCE(c.archived_rev,0) $$;

-- bounded retention: only journal rows whose archive segment is VERIFIED can ever be pruned
CREATE FUNCTION app.prune_journal(p_older_than interval) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE n bigint;
BEGIN
  IF p_older_than < interval '30 days' THEN RAISE EXCEPTION 'retention below 30 days is not allowed' USING ERRCODE = '22023'; END IF;
  WITH d AS (DELETE FROM app.change_journal j USING app.archive_checkpoint c WHERE c.household_id = j.household_id AND j.rev <= c.verified_rev AND j.server_ts < now() - p_older_than RETURNING 1)
  SELECT count(*) INTO n FROM d;
  RETURN n;
END $$;

-- ---------- ingestion tokens, usernames, advisors ----------
CREATE FUNCTION app.resolve_api_token(p_hash bytea) RETURNS TABLE (uid text, household_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  UPDATE app.api_tokens SET last_used_at = now() WHERE token_hash = p_hash AND active AND revoked_at IS NULL RETURNING api_tokens.uid, api_tokens.household_id $$;
CREATE FUNCTION app.is_username_available(p_username text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT NOT EXISTS (SELECT 1 FROM app.users WHERE username = lower(p_username)) $$;
CREATE FUNCTION app.lookup_advisor(p_code text) RETURNS TABLE (code text, firm text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT a.code, a.firm FROM app.advisors a WHERE a.code = upper(p_code) AND app.current_uid() IS NOT NULL $$;

-- advisors never read raw tables: they get what the client shared, as aggregates (+ transactions only if the client allowed it)
CREATE FUNCTION app.advisor_client_month(p_link uuid, p_month text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE l app.advisor_links%ROWTYPE; v_h uuid; v_sum jsonb; v_tx jsonb := '[]'::jsonb; v_from date; v_oldest text;
BEGIN
  SELECT * INTO l FROM app.advisor_links WHERE id = p_link;
  IF NOT FOUND OR l.advisor_uid IS DISTINCT FROM app.current_uid() OR NOT l.active THEN RAISE EXCEPTION 'no active link' USING ERRCODE = '42501'; END IF;
  IF p_month !~ '^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'bad month' USING ERRCODE = '22023'; END IF;
  v_oldest := to_char(date_trunc('month', now()) - make_interval(months => CASE WHEN l.share_history THEN l.share_months ELSE 0 END), 'YYYY-MM');
  IF p_month < v_oldest OR p_month > to_char(now(), 'YYYY-MM') THEN RAISE EXCEPTION 'month not shared' USING ERRCODE = '42501'; END IF;
  SELECT household_id INTO v_h FROM app.household_members WHERE uid = l.client_uid AND role = 'owner' ORDER BY joined_at LIMIT 1;
  SELECT jsonb_build_object('month', month, 'total_income', total_income, 'total_expenses', total_expenses, 'fixed_expenses', fixed_expenses, 'tx_count', tx_count,
         'by_category', CASE WHEN l.share_categories THEN by_category ELSE NULL END) INTO v_sum FROM app.month_summaries WHERE household_id = v_h AND month = p_month;
  IF l.share_transactions THEN
    v_from := to_date(p_month || '-01', 'YYYY-MM-DD');
    SELECT COALESCE(jsonb_agg(jsonb_build_object('date', tx_date, 'type', type, 'amount', amount, 'category', category, 'merchant', merchant) ORDER BY tx_date DESC), '[]'::jsonb) INTO v_tx
    FROM (SELECT * FROM app.transactions WHERE household_id = v_h AND deleted_at IS NULL AND tx_date >= v_from AND tx_date < v_from + interval '1 month' ORDER BY tx_date DESC LIMIT 200) t;
  END IF;
  UPDATE app.advisor_links SET advisor_activity_at = now() WHERE id = p_link;
  RETURN jsonb_build_object('summary', v_sum, 'transactions', v_tx);
END $$;

-- ---------- AI gateway (read-only context + metered usage) ----------
CREATE VIEW ai.month_summary AS SELECT ms.household_id, ms.month, ms.total_income, ms.total_expenses, ms.fixed_expenses, ms.tx_count, ms.by_category FROM app.month_summaries ms WHERE app.is_member(ms.household_id);
CREATE FUNCTION ai.record_usage(p_request uuid, p_feature text, p_model text, p_in int, p_out int, p_cost_micros bigint, p_status text DEFAULT 'ok') RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, ai, app AS $$
DECLARE v_uid text := app.current_uid(); n int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'no request identity' USING ERRCODE = 'C2A01'; END IF;
  INSERT INTO ai.usage_events (request_id, uid, feature, model, input_tokens, output_tokens, cost_micros, status) VALUES (p_request, v_uid, p_feature, p_model, p_in, p_out, p_cost_micros, p_status) ON CONFLICT (request_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN false; END IF;                                  -- duplicate request: never double-count
  INSERT INTO ai.quota_usage (uid, period, credits_micros) VALUES (v_uid, to_char(now(), 'YYYY-MM'), p_cost_micros)
    ON CONFLICT (uid, period) DO UPDATE SET credits_micros = ai.quota_usage.credits_micros + EXCLUDED.credits_micros, updated_at = now();
  RETURN true;
END $$;

-- ---------- analytics (aggregates only, with k-anonymity) ----------
CREATE TABLE analytics.privacy_config (id boolean PRIMARY KEY DEFAULT true CHECK (id), k_sensitive int NOT NULL DEFAULT 20 CHECK (k_sensitive >= 5), k_ops int NOT NULL DEFAULT 5 CHECK (k_ops >= 3));
INSERT INTO analytics.privacy_config DEFAULT VALUES;
CREATE VIEW analytics.user_counts AS SELECT count(*)::int AS users_total FROM app.users WHERE deleted_at IS NULL;
CREATE VIEW analytics.segments_region_age AS
  SELECT region, age_range, count(*)::int AS users FROM app.customer_profiles WHERE consent_insights IS TRUE AND region IS NOT NULL AND age_range IS NOT NULL
  GROUP BY region, age_range HAVING count(*) >= (SELECT k_sensitive FROM analytics.privacy_config);
RESET ROLE;
