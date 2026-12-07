-- 0004_rls_grants.sql  (runs as c2s_owner via SET ROLE) -- Row Level Security + explicit least-privilege grants.
-- Principles: FORCE RLS everywhere (owner included, via an explicit owner policy so SECURITY DEFINER functions keep working);
-- app roles own nothing and never bypass RLS; financial entity tables are READ-only for c2s_app (writes only via app.apply_change);
-- internal tables (journal, outbox, tombstones, archive, conflicts, routing) are not readable by any request-facing role.
SET ROLE c2s_owner;

GRANT USAGE ON SCHEMA app TO c2s_app, c2s_sync, c2s_archiver, c2s_ai_reader, c2s_billing;
GRANT USAGE ON SCHEMA ai TO c2s_app, c2s_ai_reader, c2s_analytics, c2s_billing;
GRANT USAGE ON SCHEMA analytics TO c2s_analytics;
REVOKE ALL ON ALL TABLES IN SCHEMA app, ai, analytics FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app, ai, analytics FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app, ai, analytics FROM PUBLIC;

-- ---------- RLS on: owner policy + FORCE ----------
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'app' AND c.relkind = 'r' AND c.relname <> 'household_members' AND c.relname <> 'entity_registry' AND c.relname <> 'route_transitions' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY owner_all ON app.%I FOR ALL TO c2s_owner USING (true) WITH CHECK (true)', t);
  END LOOP;
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'ai' AND c.relkind = 'r' LOOP
    EXECUTE format('ALTER TABLE ai.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE ai.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY owner_all ON ai.%I FOR ALL TO c2s_owner USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
-- household_members has no RLS on purpose (the membership helper functions read it); no request-facing role has any privilege on it.
REVOKE ALL ON app.household_members, app.entity_registry, app.route_transitions FROM c2s_app, c2s_sync, c2s_archiver, c2s_ai_reader, c2s_billing, c2s_analytics;

-- consent check as a definer helper so the AI role needs no direct privilege on app.consents
CREATE FUNCTION app.has_consent(p_purpose text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT EXISTS (SELECT 1 FROM app.consents c WHERE c.uid = app.current_uid() AND c.purpose = p_purpose AND c.revoked_at IS NULL) $$;

-- the archiver's verification pass needs to list unverified segments without any table privilege
CREATE FUNCTION app.archive_unverified(p_household uuid) RETURNS TABLE (object_name text, from_rev bigint, sha256 text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS
$$ SELECT s.object_name, s.from_rev, s.sha256 FROM app.archive_segments s WHERE s.household_id = p_household AND s.verified_at IS NULL ORDER BY s.from_rev $$;

-- ---------- c2s_app : per-user / per-household policies ----------
CREATE POLICY users_self_select ON app.users FOR SELECT TO c2s_app USING (uid = app.current_uid());
CREATE POLICY users_self_update ON app.users FOR UPDATE TO c2s_app USING (uid = app.current_uid()) WITH CHECK (uid = app.current_uid());
CREATE POLICY hh_member_select  ON app.households FOR SELECT TO c2s_app USING (app.is_member(id));
CREATE POLICY hh_owner_update   ON app.households FOR UPDATE TO c2s_app USING (app.is_owner(id)) WITH CHECK (app.is_owner(id));

CREATE POLICY profile_self ON app.customer_profiles FOR ALL TO c2s_app USING (uid = app.current_uid()) WITH CHECK (uid = app.current_uid());
CREATE POLICY consents_self_select ON app.consents FOR SELECT TO c2s_app USING (uid = app.current_uid());
CREATE POLICY consents_self_insert ON app.consents FOR INSERT TO c2s_app WITH CHECK (uid = app.current_uid());
CREATE POLICY consents_self_update ON app.consents FOR UPDATE TO c2s_app USING (uid = app.current_uid()) WITH CHECK (uid = app.current_uid());

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['transactions','income_sources','categories','payment_cards','budgets','goals','shifts','trips','trip_documents','loans','user_documents','month_summaries'] LOOP
    EXECUTE format('CREATE POLICY member_select ON app.%I FOR SELECT TO c2s_app USING (app.is_member(household_id))', t);
  END LOOP;
END $$;
CREATE POLICY routing_member_select ON app.household_routing FOR SELECT TO c2s_app USING (app.is_member(household_id));

-- advisor space: parties of a link only; guard triggers restrict which columns each party may change
CREATE POLICY advisors_self ON app.advisors FOR ALL TO c2s_app USING (uid = app.current_uid()) WITH CHECK (uid = app.current_uid());
CREATE POLICY links_party_select ON app.advisor_links FOR SELECT TO c2s_app USING (app.current_uid() IN (advisor_uid, client_uid));
CREATE POLICY links_client_insert ON app.advisor_links FOR INSERT TO c2s_app WITH CHECK (client_uid = app.current_uid() AND app.advisor_code_matches(advisor_code, advisor_uid));
CREATE POLICY links_party_update ON app.advisor_links FOR UPDATE TO c2s_app USING (app.current_uid() IN (advisor_uid, client_uid)) WITH CHECK (app.current_uid() IN (advisor_uid, client_uid));
CREATE POLICY tasks_party_select ON app.advisor_tasks FOR SELECT TO c2s_app USING (app.link_party(link_id) IS NOT NULL);
CREATE POLICY tasks_advisor_ins  ON app.advisor_tasks FOR INSERT TO c2s_app WITH CHECK (app.link_party(link_id) = 'advisor' AND app.link_is_active(link_id));
CREATE POLICY tasks_party_update ON app.advisor_tasks FOR UPDATE TO c2s_app USING (app.link_party(link_id) IS NOT NULL) WITH CHECK (app.link_party(link_id) IS NOT NULL);
CREATE POLICY tasks_advisor_del  ON app.advisor_tasks FOR DELETE TO c2s_app USING (app.link_party(link_id) = 'advisor');

CREATE POLICY subs_self_select ON app.subscriptions FOR SELECT TO c2s_app USING (uid = app.current_uid());
CREATE POLICY orders_self_select ON app.subscription_orders FOR SELECT TO c2s_app USING (uid = app.current_uid());
CREATE POLICY tokens_self_select ON app.api_tokens FOR SELECT TO c2s_app USING (uid = app.current_uid());

-- c2s_billing: server-side payment processing (no household data)
CREATE POLICY billing_all_subs   ON app.subscriptions        FOR ALL TO c2s_billing USING (true) WITH CHECK (true);
CREATE POLICY billing_all_orders ON app.subscription_orders  FOR ALL TO c2s_billing USING (true) WITH CHECK (true);
CREATE POLICY billing_all_events ON app.subscription_events  FOR ALL TO c2s_billing USING (true) WITH CHECK (true);
CREATE POLICY billing_all_chk    ON app.checkout_sessions    FOR ALL TO c2s_billing USING (true) WITH CHECK (true);
CREATE POLICY billing_users_sel  ON app.users                FOR SELECT TO c2s_billing USING (true);

-- AI role: read-only through views/functions, usage rows only via ai.record_usage
CREATE POLICY ai_quota_self ON ai.quota_usage FOR SELECT TO c2s_ai_reader USING (uid = app.current_uid());
CREATE POLICY ai_usage_self ON ai.usage_events FOR SELECT TO c2s_ai_reader USING (uid = app.current_uid());
CREATE POLICY ai_profile_sel ON app.customer_profiles FOR SELECT TO c2s_ai_reader USING (uid = app.current_uid() AND app.has_consent('ai_advisor'));
CREATE POLICY ai_ms_sel ON app.month_summaries FOR SELECT TO c2s_ai_reader USING (app.is_member(household_id));

-- ---------- table / column grants ----------
GRANT SELECT ON app.users TO c2s_app;
GRANT UPDATE (email, username, display_name, photo_url, phone, recovery_email, last_login_at) ON app.users TO c2s_app;   -- NOT role / uid / deleted_at
GRANT SELECT ON app.households, app.household_routing TO c2s_app;
GRANT UPDATE (name) ON app.households TO c2s_app;
GRANT SELECT, INSERT, UPDATE ON app.customer_profiles TO c2s_app;
GRANT SELECT, INSERT ON app.consents TO c2s_app;
GRANT UPDATE (revoked_at) ON app.consents TO c2s_app;
GRANT SELECT ON app.transactions, app.income_sources, app.categories, app.payment_cards, app.budgets, app.goals, app.shifts, app.trips, app.trip_documents, app.loans, app.user_documents, app.month_summaries TO c2s_app;
GRANT SELECT, INSERT, UPDATE ON app.advisors TO c2s_app;
GRANT SELECT, INSERT ON app.advisor_links TO c2s_app;
GRANT UPDATE (active, share_history, share_months, share_categories, share_transactions, advisor_notes, unlinked_at, client_seen_advisor_at, advisor_activity_at) ON app.advisor_links TO c2s_app;
GRANT SELECT, INSERT, DELETE ON app.advisor_tasks TO c2s_app;
GRANT UPDATE (title, details, target_amount, category, due_date, status, progress_note) ON app.advisor_tasks TO c2s_app;
GRANT SELECT (uid, plan_id, status, valid_until, source, auto_renew, current_period_end) ON app.subscriptions TO c2s_app;   -- never provider_token_enc
GRANT SELECT ON app.subscription_orders TO c2s_app;
GRANT SELECT (uid, household_id, active, created_at, last_used_at, revoked_at) ON app.api_tokens TO c2s_app;               -- never token_hash

GRANT SELECT, INSERT, UPDATE ON app.subscriptions, app.subscription_orders TO c2s_billing;
GRANT SELECT, INSERT ON app.subscription_events, app.checkout_sessions TO c2s_billing;
GRANT UPDATE (used_at) ON app.checkout_sessions TO c2s_billing;
GRANT SELECT (uid, email, role) ON app.users TO c2s_billing;

GRANT SELECT ON ai.usage_events, ai.quota_usage TO c2s_ai_reader;
GRANT SELECT ON app.month_summaries TO c2s_ai_reader;
GRANT SELECT (uid, age_range, family_status, children_count, region, occupation_field, housing, income_range, main_goal) ON app.customer_profiles TO c2s_ai_reader;
GRANT SELECT ON ai.month_summary TO c2s_ai_reader;
GRANT SELECT ON analytics.user_counts, analytics.segments_region_age TO c2s_analytics;

-- ---------- function EXECUTE grants (explicit allow-list per role) ----------
GRANT EXECUTE ON FUNCTION app.current_uid(), app.begin_request(text) TO c2s_app, c2s_ai_reader;
GRANT EXECUTE ON FUNCTION app.has_consent(text) TO c2s_app, c2s_ai_reader;
GRANT EXECUTE ON FUNCTION app.is_member(uuid), app.can_write(uuid), app.is_owner(uuid), app.advisor_code_matches(text, text), app.link_party(uuid), app.link_is_active(uuid) TO c2s_app, c2s_ai_reader;
GRANT EXECUTE ON FUNCTION app.apply_change(uuid, text, text, text, jsonb, uuid, bigint, bigint, text, timestamptz, text) TO c2s_app;
GRANT EXECUTE ON FUNCTION app.ensure_self_household(text), app.changes_since(uuid, bigint, int), app.get_route(uuid), app.is_username_available(text), app.lookup_advisor(text), app.advisor_client_month(uuid, text), app.resolve_api_token(bytea) TO c2s_app;
GRANT EXECUTE ON FUNCTION app.advisor_links_guard(), app.advisor_tasks_guard(), app.touch_updated_at(), app.immutable_columns() TO c2s_app;
GRANT EXECUTE ON FUNCTION ai.record_usage(uuid, text, text, int, int, bigint, text) TO c2s_ai_reader;
GRANT EXECUTE ON FUNCTION app.apply_replica_change(uuid, text, text, text, jsonb, uuid, text, text, timestamptz, text),
  app.route_transition(uuid, text, bigint, text), app.record_reconcile(uuid, text, bigint, boolean, int, int, timestamptz, text),
  app.get_route(uuid), app.ensure_household(text, text), app.changes_since(uuid, bigint, int) TO c2s_sync;
GRANT EXECUTE ON FUNCTION app.archive_claim(text, int, interval), app.archive_complete(text, text, text, jsonb), app.archive_mark_verified(uuid, bigint, text),
  app.archive_continuity_report(interval), app.prune_journal(interval), app.archive_unverified(uuid) TO c2s_archiver;
RESET ROLE;
