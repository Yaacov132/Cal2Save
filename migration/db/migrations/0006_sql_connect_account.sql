-- 0006_sql_connect_account.sql  (run as the DB administrator, like 0001/0005; objects are created as c2s_owner)
-- SQL Connect wrappers for everything that is NOT household data: profile, consents, ingestion tokens, subscription status,
-- advisor links/tasks, device registration. Same contract as 0005 (FIREBASE_SQL_CONNECT_PLAN.md §2.3-2.4):
--   * p_uid text is ALWAYS the first parameter and the first statement is PERFORM app.begin_request(p_uid) (lint-enforced by the tests);
--   * c2s_sc gets EXECUTE on these sc_* and nothing else; every function returns jsonb {ok, code, ...} for expected failures;
--   * these functions run as c2s_owner (SECURITY DEFINER), and the owner policy on every table is USING (true): row RLS does NOT protect
--     anything inside them. Every statement below therefore filters by p_uid / app.current_uid() / membership helpers explicitly.
--   * additive only: a changed signature is a NEW function (sc_xxx_v2), never an edit.
-- Not exposed on purpose: subscription writes (billing role only), provider_token_enc, token_hash, role changes, advisor registration
-- (admin-assisted), anything about other users' rows.
SET ROLE c2s_owner;

-- ---------- fix for 0003: app.advisor_client_month was declared STABLE but UPDATEs advisor_links.advisor_activity_at, so every call failed with
-- "UPDATE is not allowed in a non-volatile function". Attribute change only (same signature, same body); safe to re-run.
ALTER FUNCTION app.advisor_client_month(uuid, text) VOLATILE;

-- ---------- device registry (GCP migration V2 §12: version reporting) ----------
CREATE TABLE app.client_devices (
  uid            text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE,
  device_id      text NOT NULL CHECK (length(device_id) BETWEEN 8 AND 64),
  platform       text NOT NULL CHECK (platform IN ('web','ios','android')),
  app_version    text NOT NULL CHECK (length(app_version) BETWEEN 1 AND 32),
  build          text CHECK (build IS NULL OR length(build) <= 32),
  first_seen_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (uid, device_id)
);
ALTER TABLE app.client_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.client_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_all ON app.client_devices FOR ALL TO c2s_owner USING (true) WITH CHECK (true);
REVOKE ALL ON app.client_devices FROM PUBLIC;

-- ---------- profile ----------
CREATE FUNCTION app.sc_profile_get(p_uid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  SELECT to_jsonb(c) - 'uid' INTO v FROM app.customer_profiles c WHERE c.uid = p_uid;
  RETURN jsonb_build_object('ok', true, 'profile', v);       -- profile is null before the first save
END $$;

-- Partial update: only the keys present in p_profile are written (an explicit null clears the field). Unknown keys are ignored,
-- uid / version / updated_at / consent_at are never taken from the client; consent_at is stamped by the server.
CREATE FUNCTION app.sc_profile_upsert(p_uid text, p_profile jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE r app.customer_profiles%ROWTYPE; v jsonb; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF p_profile IS NULL OR jsonb_typeof(p_profile) <> 'object' THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.uid = p_uid AND u.deleted_at IS NULL) THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;
  r := jsonb_populate_record(NULL::app.customer_profiles, p_profile);       -- a wrong type raises 22xxx -> INVALID
  IF GREATEST(COALESCE(length(r.age_range),0), COALESCE(length(r.family_status),0), COALESCE(length(r.region),0), COALESCE(length(r.occupation),0),
              COALESCE(length(r.occupation_field),0), COALESCE(length(r.housing),0), COALESCE(length(r.income_range),0), COALESCE(length(r.main_goal),0)) > 100 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22001');
  END IF;
  INSERT INTO app.customer_profiles AS c (uid, age_range, family_status, children_count, region, occupation, occupation_field, housing, income_range, main_goal,
                                          consent_insights, consent_at, completed_at, dismissed_at, snoozed_until)
  VALUES (p_uid, r.age_range, r.family_status, r.children_count, r.region, r.occupation, r.occupation_field, r.housing, r.income_range, r.main_goal,
          r.consent_insights, CASE WHEN p_profile ? 'consent_insights' THEN now() END, r.completed_at, r.dismissed_at, r.snoozed_until)
  ON CONFLICT (uid) DO UPDATE SET
    age_range        = CASE WHEN p_profile ? 'age_range'        THEN EXCLUDED.age_range        ELSE c.age_range        END,
    family_status    = CASE WHEN p_profile ? 'family_status'    THEN EXCLUDED.family_status    ELSE c.family_status    END,
    children_count   = CASE WHEN p_profile ? 'children_count'   THEN EXCLUDED.children_count   ELSE c.children_count   END,
    region           = CASE WHEN p_profile ? 'region'           THEN EXCLUDED.region           ELSE c.region           END,
    occupation       = CASE WHEN p_profile ? 'occupation'       THEN EXCLUDED.occupation       ELSE c.occupation       END,
    occupation_field = CASE WHEN p_profile ? 'occupation_field' THEN EXCLUDED.occupation_field ELSE c.occupation_field END,
    housing          = CASE WHEN p_profile ? 'housing'          THEN EXCLUDED.housing          ELSE c.housing          END,
    income_range     = CASE WHEN p_profile ? 'income_range'     THEN EXCLUDED.income_range     ELSE c.income_range     END,
    main_goal        = CASE WHEN p_profile ? 'main_goal'        THEN EXCLUDED.main_goal        ELSE c.main_goal        END,
    consent_insights = CASE WHEN p_profile ? 'consent_insights' THEN EXCLUDED.consent_insights ELSE c.consent_insights END,
    consent_at       = CASE WHEN p_profile ? 'consent_insights' THEN now()                     ELSE c.consent_at       END,
    completed_at     = CASE WHEN p_profile ? 'completed_at'     THEN EXCLUDED.completed_at     ELSE c.completed_at     END,
    dismissed_at     = CASE WHEN p_profile ? 'dismissed_at'     THEN EXCLUDED.dismissed_at     ELSE c.dismissed_at     END,
    snoozed_until    = CASE WHEN p_profile ? 'snoozed_until'    THEN EXCLUDED.snoozed_until    ELSE c.snoozed_until    END,
    version          = c.version + 1;
  SELECT to_jsonb(c2) - 'uid' INTO v FROM app.customer_profiles c2 WHERE c2.uid = p_uid;
  RETURN jsonb_build_object('ok', true, 'profile', v);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- ---------- consents (append-only history; a revoke stamps revoked_at, never deletes) ----------
CREATE FUNCTION app.sc_consents_list(p_uid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'purpose', c.purpose, 'version', c.version, 'text_hash', c.text_hash, 'granted_at', c.granted_at,
         'revoked_at', c.revoked_at, 'source', c.source) ORDER BY c.granted_at DESC, c.id), '[]'::jsonb) INTO v FROM app.consents c WHERE c.uid = p_uid;
  RETURN jsonb_build_object('ok', true, 'consents', v);
END $$;

CREATE FUNCTION app.sc_consent_grant(p_uid text, p_purpose text, p_version int, p_text_hash text, p_source text DEFAULT 'app') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_id uuid; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.uid = p_uid AND u.deleted_at IS NULL) THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('consent:' || p_uid || ':' || COALESCE(p_purpose, ''), 0));
  SELECT c.id INTO v_id FROM app.consents c WHERE c.uid = p_uid AND c.purpose = p_purpose AND c.version = p_version AND c.text_hash = p_text_hash AND c.revoked_at IS NULL LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'id', v_id, 'already', true); END IF;     -- idempotent replay of the same grant
  INSERT INTO app.consents (uid, purpose, version, text_hash, source) VALUES (p_uid, p_purpose, p_version, p_text_hash, COALESCE(p_source, 'app')) RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'already', false);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

CREATE FUNCTION app.sc_consent_revoke(p_uid text, p_purpose text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE n int;
BEGIN
  PERFORM app.begin_request(p_uid);
  IF p_purpose IS NULL OR p_purpose NOT IN ('ai_advisor','insights_analytics','advisor_sharing','ai_memory','marketing') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023');
  END IF;
  UPDATE app.consents c SET revoked_at = now() WHERE c.uid = p_uid AND c.purpose = p_purpose AND c.revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'revoked', n);
END $$;

-- ---------- ingestion tokens: the server generates the secret, stores only its SHA-256, and returns it exactly once ----------
-- token = 'c2s_' + 64 hex chars from two random UUIDs (CSPRNG); token_hash = sha256(utf8(token)), the same value app.resolve_api_token(hash) expects.
-- 'ref' (first 12 hex chars of the hash) is the only handle the client keeps; it cannot be used to authenticate.
CREATE FUNCTION app.sc_api_token_create(p_uid text, p_household uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_token text; v_hash bytea;
BEGIN
  PERFORM app.begin_request(p_uid);
  IF NOT app.can_write(p_household) THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('token:' || p_uid, 0));
  IF (SELECT count(*) FROM app.api_tokens t WHERE t.uid = p_uid AND t.active AND t.revoked_at IS NULL) >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CONFLICT', 'reason', 'TOKEN_LIMIT');
  END IF;
  v_token := 'c2s_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_hash := sha256(convert_to(v_token, 'UTF8'));
  INSERT INTO app.api_tokens (token_hash, uid, household_id) VALUES (v_hash, p_uid, p_household);
  RETURN jsonb_build_object('ok', true, 'token', v_token, 'ref', left(encode(v_hash, 'hex'), 12));
END $$;

CREATE FUNCTION app.sc_api_tokens_list(p_uid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('ref', left(encode(t.token_hash, 'hex'), 12), 'household_id', t.household_id, 'active', t.active AND t.revoked_at IS NULL,
         'created_at', t.created_at, 'last_used_at', t.last_used_at, 'revoked_at', t.revoked_at) ORDER BY t.created_at DESC), '[]'::jsonb)
    INTO v FROM app.api_tokens t WHERE t.uid = p_uid;
  RETURN jsonb_build_object('ok', true, 'tokens', v);
END $$;

CREATE FUNCTION app.sc_api_token_revoke(p_uid text, p_ref text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE n int;
BEGIN
  PERFORM app.begin_request(p_uid);
  IF p_ref IS NULL OR p_ref !~ '^[0-9a-f]{12}$' THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  UPDATE app.api_tokens t SET active = false, revoked_at = now()
   WHERE t.uid = p_uid AND left(encode(t.token_hash, 'hex'), 12) = p_ref AND t.revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;      -- also for somebody else's token (no oracle)
  RETURN jsonb_build_object('ok', true, 'revoked', n);
END $$;

-- ---------- subscription status (read only; whitelisted columns, never provider_token_enc) ----------
CREATE FUNCTION app.sc_subscription_status(p_uid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  SELECT jsonb_build_object('plan_id', s.plan_id, 'status', s.status, 'valid_until', s.valid_until, 'source', s.source, 'auto_renew', s.auto_renew,
         'current_period_end', s.current_period_end) INTO v FROM app.subscriptions s WHERE s.uid = p_uid;
  RETURN jsonb_build_object('ok', true, 'subscription', COALESCE(v, jsonb_build_object('plan_id', NULL, 'status', 'none', 'valid_until', NULL, 'source', NULL, 'auto_renew', false, 'current_period_end', NULL)));
END $$;

-- ---------- device registration / version reporting ----------
CREATE FUNCTION app.sc_register_device(p_uid text, p_device text, p_platform text, p_app_version text, p_build text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.uid = p_uid AND u.deleted_at IS NULL) THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('device:' || p_uid, 0));
  IF NOT EXISTS (SELECT 1 FROM app.client_devices d WHERE d.uid = p_uid AND d.device_id = p_device)
     AND (SELECT count(*) FROM app.client_devices d WHERE d.uid = p_uid) >= 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CONFLICT', 'reason', 'DEVICE_LIMIT');
  END IF;
  INSERT INTO app.client_devices AS d (uid, device_id, platform, app_version, build) VALUES (p_uid, p_device, p_platform, p_app_version, p_build)
  ON CONFLICT (uid, device_id) DO UPDATE SET platform = EXCLUDED.platform, app_version = EXCLUDED.app_version, build = EXCLUDED.build, last_seen_at = now();
  RETURN jsonb_build_object('ok', true);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- ---------- advisors ----------
CREATE FUNCTION app.sc_advisor_lookup(p_uid text, p_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  SELECT jsonb_build_object('code', a.code, 'firm', a.firm) INTO v FROM app.advisors a WHERE a.code = upper(COALESCE(p_code, ''));
  RETURN jsonb_build_object('ok', true, 'advisor', v);              -- null = no such code
END $$;

-- the CALLER (client) links to an advisor by code. Re-linking after an unlink reactivates the same row (UNIQUE advisor+client).
CREATE FUNCTION app.sc_advisor_link_create(p_uid text, p_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE a app.advisors%ROWTYPE; l app.advisor_links%ROWTYPE; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.users u WHERE u.uid = p_uid AND u.deleted_at IS NULL) THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;
  SELECT * INTO a FROM app.advisors x WHERE x.code = upper(COALESCE(p_code, ''));
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); END IF;
  IF a.uid = p_uid THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'reason', 'SELF_LINK'); END IF;
  SELECT * INTO l FROM app.advisor_links k WHERE k.advisor_uid = a.uid AND k.client_uid = p_uid FOR UPDATE;
  IF FOUND THEN
    IF l.active THEN RETURN jsonb_build_object('ok', true, 'link_id', l.id, 'already', true); END IF;
    UPDATE app.advisor_links k SET active = true, unlinked_at = NULL WHERE k.id = l.id;
    RETURN jsonb_build_object('ok', true, 'link_id', l.id, 'already', false, 'reactivated', true);
  END IF;
  INSERT INTO app.advisor_links (advisor_uid, client_uid, advisor_code) VALUES (a.uid, p_uid, a.code) RETURNING id INTO l.id;
  RETURN jsonb_build_object('ok', true, 'link_id', l.id, 'already', false);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- p_role 'client' = links where the caller is the client; 'advisor' = links where the caller is the advisor. Active links only.
CREATE FUNCTION app.sc_advisor_links_list(p_uid text, p_role text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  IF p_role IS NULL OR p_role NOT IN ('client', 'advisor') THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id, 'advisor_code', l.advisor_code, 'firm', a.firm, 'active', l.active, 'share_history', l.share_history,
         'share_months', l.share_months, 'share_categories', l.share_categories, 'share_transactions', l.share_transactions, 'advisor_notes', l.advisor_notes,
         'linked_at', l.linked_at, 'client_seen_advisor_at', l.client_seen_advisor_at, 'advisor_activity_at', l.advisor_activity_at,
         'client_name', CASE WHEN p_role = 'advisor' THEN u.display_name END) ORDER BY l.linked_at DESC, l.id), '[]'::jsonb)
    INTO v
    FROM app.advisor_links l JOIN app.advisors a ON a.code = l.advisor_code JOIN app.users u ON u.uid = l.client_uid
   WHERE l.active AND CASE WHEN p_role = 'client' THEN l.client_uid = p_uid ELSE l.advisor_uid = p_uid END;
  RETURN jsonb_build_object('ok', true, 'links', v);
END $$;

-- client: active, share_* (unlinked_at is stamped by the server), client_seen_advisor_at (stamped by the server when the key is present)
-- advisor: advisor_notes only (advisor_activity_at is stamped by the server). Any other key => FORBIDDEN. A non-party or unknown link => FORBIDDEN.
CREATE FUNCTION app.sc_advisor_link_update(p_uid text, p_link uuid, p_changes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE l app.advisor_links%ROWTYPE; r app.advisor_links%ROWTYPE; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  SELECT * INTO l FROM app.advisor_links k WHERE k.id = p_link AND p_uid IN (k.client_uid, k.advisor_uid) FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  r := jsonb_populate_record(NULL::app.advisor_links, p_changes);
  IF l.client_uid = p_uid THEN
    IF (p_changes - ARRAY['active','share_history','share_months','share_categories','share_transactions','client_seen_advisor_at']) <> '{}'::jsonb THEN
      RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
    END IF;
    UPDATE app.advisor_links k SET
      active                 = CASE WHEN p_changes ? 'active'             THEN COALESCE(r.active, k.active)                 ELSE k.active END,
      unlinked_at            = CASE WHEN p_changes ? 'active'             THEN CASE WHEN COALESCE(r.active, k.active) THEN NULL ELSE COALESCE(k.unlinked_at, now()) END ELSE k.unlinked_at END,
      share_history          = CASE WHEN p_changes ? 'share_history'      THEN COALESCE(r.share_history, k.share_history)   ELSE k.share_history END,
      share_months           = CASE WHEN p_changes ? 'share_months'       THEN COALESCE(r.share_months, k.share_months)     ELSE k.share_months END,
      share_categories       = CASE WHEN p_changes ? 'share_categories'   THEN COALESCE(r.share_categories, k.share_categories) ELSE k.share_categories END,
      share_transactions     = CASE WHEN p_changes ? 'share_transactions' THEN COALESCE(r.share_transactions, k.share_transactions) ELSE k.share_transactions END,
      client_seen_advisor_at = CASE WHEN p_changes ? 'client_seen_advisor_at' THEN now() ELSE k.client_seen_advisor_at END
    WHERE k.id = p_link;
  ELSE
    IF (p_changes - ARRAY['advisor_notes']) <> '{}'::jsonb THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
    UPDATE app.advisor_links k SET advisor_notes = COALESCE(r.advisor_notes, k.advisor_notes), advisor_activity_at = now() WHERE k.id = p_link;
  END IF;
  RETURN jsonb_build_object('ok', true);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- advisor reads the shared aggregates of one client month (the existing function enforces share_* and the allowed month window)
CREATE FUNCTION app.sc_advisor_client_month(p_uid text, p_link uuid, p_month text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  RETURN jsonb_build_object('ok', true) || app.advisor_client_month(p_link, p_month);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- ---------- advisor tasks ----------
CREATE FUNCTION app.sc_advisor_tasks_list(p_uid text, p_link uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  IF app.link_party(p_link) IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'link_id' ORDER BY t.created_at DESC, t.id), '[]'::jsonb) INTO v FROM app.advisor_tasks t WHERE t.link_id = p_link;
  RETURN jsonb_build_object('ok', true, 'tasks', v);
END $$;

CREATE FUNCTION app.sc_advisor_task_create(p_uid text, p_link uuid, p_task jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE r app.advisor_tasks%ROWTYPE; v_id uuid; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF app.link_party(p_link) IS DISTINCT FROM 'advisor' OR NOT app.link_is_active(p_link) THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  IF p_task IS NULL OR jsonb_typeof(p_task) <> 'object' THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  r := jsonb_populate_record(NULL::app.advisor_tasks, p_task);
  INSERT INTO app.advisor_tasks (link_id, title, details, target_amount, category, due_date)
  VALUES (p_link, r.title, r.details, r.target_amount, r.category, r.due_date) RETURNING id INTO v_id;      -- title NULL => 23502 => INVALID
  UPDATE app.advisor_links k SET advisor_activity_at = now() WHERE k.id = p_link;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

-- advisor: title/details/target_amount/category/due_date/status/progress_note; client: status/progress_note only. Any other key => FORBIDDEN.
CREATE FUNCTION app.sc_advisor_task_update(p_uid text, p_task uuid, p_changes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE t app.advisor_tasks%ROWTYPE; r app.advisor_tasks%ROWTYPE; v_party text; v_err jsonb;
BEGIN
  PERFORM app.begin_request(p_uid);
  BEGIN
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN RETURN jsonb_build_object('ok', false, 'code', 'INVALID', 'sqlstate', '22023'); END IF;
  SELECT * INTO t FROM app.advisor_tasks x WHERE x.id = p_task FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  v_party := app.link_party(t.link_id);
  IF v_party IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  IF (p_changes - CASE WHEN v_party = 'advisor' THEN ARRAY['title','details','target_amount','category','due_date','status','progress_note'] ELSE ARRAY['status','progress_note'] END) <> '{}'::jsonb THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  END IF;
  r := jsonb_populate_record(NULL::app.advisor_tasks, p_changes);
  UPDATE app.advisor_tasks k SET
    title         = CASE WHEN p_changes ? 'title'         THEN r.title         ELSE k.title END,
    details       = CASE WHEN p_changes ? 'details'       THEN r.details       ELSE k.details END,
    target_amount = CASE WHEN p_changes ? 'target_amount' THEN r.target_amount ELSE k.target_amount END,
    category      = CASE WHEN p_changes ? 'category'      THEN r.category      ELSE k.category END,
    due_date      = CASE WHEN p_changes ? 'due_date'      THEN r.due_date      ELSE k.due_date END,
    status        = CASE WHEN p_changes ? 'status'        THEN r.status        ELSE k.status END,
    progress_note = CASE WHEN p_changes ? 'progress_note' THEN r.progress_note ELSE k.progress_note END
  WHERE k.id = p_task;
  RETURN jsonb_build_object('ok', true);
  EXCEPTION WHEN OTHERS THEN
    v_err := app._sc_map_error(SQLSTATE);
    IF v_err IS NULL THEN RAISE; END IF;
    RETURN v_err;
  END;
END $$;

CREATE FUNCTION app.sc_advisor_task_delete(p_uid text, p_task uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE n int;
BEGIN
  PERFORM app.begin_request(p_uid);
  DELETE FROM app.advisor_tasks t WHERE t.id = p_task AND app.link_party(t.link_id) = 'advisor';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- ---------- grants: EXECUTE on the new sc_* only ----------
REVOKE ALL ON FUNCTION app.sc_profile_get(text), app.sc_profile_upsert(text, jsonb), app.sc_consents_list(text), app.sc_consent_grant(text, text, int, text, text),
  app.sc_consent_revoke(text, text), app.sc_api_token_create(text, uuid), app.sc_api_tokens_list(text), app.sc_api_token_revoke(text, text),
  app.sc_subscription_status(text), app.sc_register_device(text, text, text, text, text), app.sc_advisor_lookup(text, text), app.sc_advisor_link_create(text, text),
  app.sc_advisor_links_list(text, text), app.sc_advisor_link_update(text, uuid, jsonb), app.sc_advisor_client_month(text, uuid, text), app.sc_advisor_tasks_list(text, uuid),
  app.sc_advisor_task_create(text, uuid, jsonb), app.sc_advisor_task_update(text, uuid, jsonb), app.sc_advisor_task_delete(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.sc_profile_get(text), app.sc_profile_upsert(text, jsonb), app.sc_consents_list(text), app.sc_consent_grant(text, text, int, text, text),
  app.sc_consent_revoke(text, text), app.sc_api_token_create(text, uuid), app.sc_api_tokens_list(text), app.sc_api_token_revoke(text, text),
  app.sc_subscription_status(text), app.sc_register_device(text, text, text, text, text), app.sc_advisor_lookup(text, text), app.sc_advisor_link_create(text, text),
  app.sc_advisor_links_list(text, text), app.sc_advisor_link_update(text, uuid, jsonb), app.sc_advisor_client_month(text, uuid, text), app.sc_advisor_tasks_list(text, uuid),
  app.sc_advisor_task_create(text, uuid, jsonb), app.sc_advisor_task_update(text, uuid, jsonb), app.sc_advisor_task_delete(text, uuid) TO c2s_sc;
RESET ROLE;
