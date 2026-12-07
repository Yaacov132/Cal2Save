-- 0002_core_tables.sql   (runs as c2s_owner)
SET ROLE c2s_owner;
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION c2s_owner;
CREATE SCHEMA IF NOT EXISTS ai AUTHORIZATION c2s_owner;
CREATE SCHEMA IF NOT EXISTS analytics AUTHORIZATION c2s_owner;
-- money: numeric(14,2) only. Never float.

CREATE TABLE app.users (
  uid            text PRIMARY KEY CHECK (length(uid) BETWEEN 6 AND 128),   -- Firebase UID, unchanged
  email          text CHECK (email IS NULL OR length(email) <= 320),
  username       text CHECK (username IS NULL OR username ~ '^[a-z0-9_.]{3,30}$'),
  display_name   text CHECK (display_name IS NULL OR length(display_name) <= 120),
  photo_url      text CHECK (photo_url IS NULL OR length(photo_url) <= 2048),
  phone          text CHECK (phone IS NULL OR length(phone) <= 32),
  recovery_email text CHECK (recovery_email IS NULL OR length(recovery_email) <= 320),
  role           text NOT NULL DEFAULT 'user' CHECK (role IN ('user','advisor','admin')),   -- not client-writable
  auth_provider  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz,
  deleted_at     timestamptz
);
CREATE UNIQUE INDEX users_username_uq ON app.users (username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX users_email_uq ON app.users (lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE app.households (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL DEFAULT 'משק הבית שלי' CHECK (length(name) BETWEEN 1 AND 120),
  created_by text NOT NULL REFERENCES app.users(uid),
  rev        bigint NOT NULL DEFAULT 0 CHECK (rev >= 0),      -- server-side revision, gapless per household
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.household_members (
  household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  uid          text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner','member','viewer')),
  joined_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, uid)
);
CREATE INDEX household_members_uid_idx ON app.household_members (uid);

-- one source of truth per household at any moment
CREATE TABLE app.household_routing (
  household_id uuid PRIMARY KEY REFERENCES app.households(id) ON DELETE CASCADE,
  backend      text NOT NULL DEFAULT 'firestore' CHECK (backend IN ('firestore','postgres')),
  state        text NOT NULL DEFAULT 'FS_ACTIVE' CHECK (state IN ('FS_ACTIVE','PREPARING','FREEZE','DRAIN','PG_ACTIVE','ROLLBACK_FREEZE','REPLAY','VERIFY')),
  epoch        bigint NOT NULL DEFAULT 1 CHECK (epoch >= 1),
  cutover_rev  bigint,
  fs_watermark timestamptz,
  entered_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routing_backend_matches_state CHECK (
    (backend = 'firestore' AND state IN ('FS_ACTIVE','PREPARING','FREEZE','DRAIN')) OR
    (backend = 'postgres'  AND state IN ('PG_ACTIVE','ROLLBACK_FREEZE','REPLAY','VERIFY')))
);
CREATE TABLE app.route_transitions (from_state text NOT NULL, to_state text NOT NULL, flips_backend boolean NOT NULL DEFAULT false, PRIMARY KEY (from_state, to_state));
INSERT INTO app.route_transitions VALUES
 ('FS_ACTIVE','PREPARING',false),('PREPARING','FS_ACTIVE',false),('PREPARING','FREEZE',false),
 ('FREEZE','DRAIN',false),('FREEZE','FS_ACTIVE',false),('DRAIN','FS_ACTIVE',false),('DRAIN','PG_ACTIVE',true),
 ('PG_ACTIVE','ROLLBACK_FREEZE',false),('ROLLBACK_FREEZE','PG_ACTIVE',false),('ROLLBACK_FREEZE','REPLAY',false),
 ('REPLAY','PG_ACTIVE',false),('REPLAY','VERIFY',false),('VERIFY','PG_ACTIVE',false),('VERIFY','FS_ACTIVE',true);

CREATE TABLE app.customer_profiles (
  uid text PRIMARY KEY REFERENCES app.users(uid) ON DELETE CASCADE,
  version int NOT NULL DEFAULT 1,
  age_range text, family_status text, children_count int CHECK (children_count IS NULL OR children_count BETWEEN 0 AND 30),
  region text, occupation text, occupation_field text, housing text, income_range text, main_goal text,
  consent_insights boolean, consent_at timestamptz, completed_at timestamptz, dismissed_at timestamptz, snoozed_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.consents (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uid        text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE,
  purpose    text NOT NULL CHECK (purpose IN ('ai_advisor','insights_analytics','advisor_sharing','ai_memory','marketing')),
  version    int  NOT NULL CHECK (version >= 1),
  text_hash  text NOT NULL CHECK (length(text_hash) BETWEEN 8 AND 128),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  source     text NOT NULL DEFAULT 'app'
);
CREATE INDEX consents_uid_purpose_idx ON app.consents (uid, purpose, granted_at DESC);

-- ---- entity tables (written ONLY through app.apply_change / app.apply_replica_change) ----
-- common managed columns on each: rev, created_at, updated_at, deleted_at, created_by, last_fs_update_time
CREATE TABLE app.transactions (
  household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  type text NOT NULL CHECK (type IN ('income','expense')),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0 AND amount < 1000000000),
  currency char(3) NOT NULL DEFAULT 'ILS',
  category text NOT NULL CHECK (length(category) BETWEEN 1 AND 100),
  is_fixed boolean NOT NULL DEFAULT false,
  tx_date date NOT NULL,
  occurred_at timestamptz, captured_at timestamptz,
  payment_method text CHECK (payment_method IS NULL OR length(payment_method) <= 60),
  merchant text CHECK (merchant IS NULL OR length(merchant) <= 200),
  note text CHECK (note IS NULL OR length(note) <= 1000),
  card_id text, card_last4 char(4),
  source text CHECK (source IN ('manual','wallet','android','bank','sms','card_app')),
  auto_channel text CHECK (auto_channel IN ('wallet','sms','card_app')),
  event_id text CHECK (event_id IS NULL OR length(event_id) <= 200),
  trip_id text, travel_category_id text, trip_meta jsonb,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id)
);
CREATE UNIQUE INDEX transactions_event_uq ON app.transactions (household_id, event_id) WHERE event_id IS NOT NULL;
CREATE INDEX transactions_date_idx ON app.transactions (household_id, tx_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX transactions_rev_idx ON app.transactions (household_id, rev);
CREATE INDEX transactions_trip_idx ON app.transactions (household_id, trip_id) WHERE trip_id IS NOT NULL;

CREATE TABLE app.income_sources (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120), amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  frequency text NOT NULL CHECK (frequency IN ('monthly','weekly','biweekly','yearly','once')), pay_day int CHECK (pay_day BETWEEN 1 AND 31), active boolean NOT NULL DEFAULT true,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.categories (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100), kind text CHECK (kind IN ('income','expense')), icon text CHECK (icon IS NULL OR length(icon) <= 40), color text CHECK (color IS NULL OR length(color) <= 20),
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.payment_cards (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80), last4 char(4) CHECK (last4 ~ '^[0-9]{4}$'), wallet_label text CHECK (wallet_label IS NULL OR length(wallet_label) <= 60),
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.budgets (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  category text NOT NULL CHECK (length(category) BETWEEN 1 AND 100), monthly_limit numeric(14,2) NOT NULL CHECK (monthly_limit >= 0),
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.goals (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160), target_amount numeric(14,2) CHECK (target_amount IS NULL OR target_amount >= 0), saved_amount numeric(14,2) CHECK (saved_amount IS NULL OR saved_amount >= 0),
  target_date date, data jsonb,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.shifts (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  shift_date date NOT NULL, hours numeric(5,2) NOT NULL CHECK (hours >= 0 AND hours <= 48), rate numeric(10,2) NOT NULL CHECK (rate >= 0), total numeric(14,2) NOT NULL CHECK (total >= 0),
  description text CHECK (description IS NULL OR length(description) <= 300), start_time text, end_time text, break_minutes int CHECK (break_minutes IS NULL OR break_minutes BETWEEN 0 AND 1440), transaction_id text,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.trips (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160), destination text, start_date date, end_date date, budget numeric(14,2) CHECK (budget IS NULL OR budget >= 0), currency char(3), meta jsonb,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.trip_documents (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  trip_id text NOT NULL, storage_path text NOT NULL CHECK (storage_path ~ '^[A-Za-z0-9_./ -]{1,500}$' AND storage_path NOT LIKE '%..%'), mime_type text, size_bytes int CHECK (size_bytes IS NULL OR size_bytes >= 0), title text,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.loans (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160), lender text, kind text NOT NULL DEFAULT 'mortgage' CHECK (kind IN ('mortgage','loan','other')),
  total_remaining numeric(14,2) CHECK (total_remaining IS NULL OR total_remaining >= 0), monthly_payment numeric(14,2) CHECK (monthly_payment IS NULL OR monthly_payment >= 0),
  interest_rate numeric(7,4) CHECK (interest_rate IS NULL OR interest_rate BETWEEN 0 AND 100), next_payment_date date, payment_day int CHECK (payment_day IS NULL OR payment_day BETWEEN 1 AND 31),
  original_amount numeric(14,2) CHECK (original_amount IS NULL OR original_amount >= 0), tracks jsonb, is_demo boolean NOT NULL DEFAULT false,
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));
CREATE TABLE app.user_documents (household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, id text NOT NULL CHECK (id IN ('portfolio','wishlist')),
  data jsonb NOT NULL CHECK (pg_column_size(data) < 900000),
  rev bigint NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, last_fs_update_time timestamptz,
  PRIMARY KEY (household_id, id));

CREATE TABLE app.entity_registry (
  entity text PRIMARY KEY, table_name text NOT NULL UNIQUE, allowed_columns text[] NOT NULL, client_updatable boolean NOT NULL DEFAULT true
);
INSERT INTO app.entity_registry (entity, table_name, allowed_columns) VALUES
 ('transaction','transactions', ARRAY['type','amount','currency','category','is_fixed','tx_date','occurred_at','captured_at','payment_method','merchant','note','card_id','card_last4','source','auto_channel','event_id','trip_id','travel_category_id','trip_meta']),
 ('income_source','income_sources', ARRAY['name','amount','frequency','pay_day','active']),
 ('category','categories', ARRAY['name','kind','icon','color']),
 ('card','payment_cards', ARRAY['name','last4','wallet_label']),
 ('budget','budgets', ARRAY['category','monthly_limit']),
 ('goal','goals', ARRAY['title','target_amount','saved_amount','target_date','data']),
 ('shift','shifts', ARRAY['shift_date','hours','rate','total','description','start_time','end_time','break_minutes','transaction_id']),
 ('trip','trips', ARRAY['name','destination','start_date','end_date','budget','currency','meta']),
 ('trip_document','trip_documents', ARRAY['trip_id','storage_path','mime_type','size_bytes','title']),
 ('loan','loans', ARRAY['title','lender','kind','total_remaining','monthly_payment','interest_rate','next_payment_date','payment_day','original_amount','tracks','is_demo']),
 ('document','user_documents', ARRAY['data']);

-- ---- migration journal, transactional outbox, tombstones, archive ----
CREATE TABLE app.change_journal (
  household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  rev bigint NOT NULL CHECK (rev >= 1),
  event_id uuid NOT NULL,
  entity text NOT NULL REFERENCES app.entity_registry(entity),
  entity_id text NOT NULL,
  op text NOT NULL CHECK (op IN ('create','update','delete')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  base_rev bigint,
  source text NOT NULL CHECK (source IN ('client','ingest_applepay','ingest_android','legacy_firestore','shadow_firestore','backfill','rollback_replay','system')),
  actor_uid text, device_id text,
  client_ts timestamptz,             -- informational only, never used for ordering
  clock_suspect boolean NOT NULL DEFAULT false,
  fs_event_id text, fs_update_time timestamptz,
  server_ts timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, rev),
  UNIQUE (household_id, event_id)
);
CREATE INDEX change_journal_entity_idx ON app.change_journal (household_id, entity, entity_id, rev);
CREATE INDEX change_journal_ts_idx ON app.change_journal (server_ts);

CREATE TABLE app.tombstones (          -- permanent: a deleted id can never be recreated or updated
  household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  entity text NOT NULL, entity_id text NOT NULL, deleted_rev bigint NOT NULL, deleted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, entity, entity_id)
);
CREATE TABLE app.outbox (              -- written in the SAME transaction as the data change
  household_id uuid NOT NULL, rev bigint NOT NULL, enqueued_at timestamptz NOT NULL DEFAULT now(),
  claimed_by text, claimed_until timestamptz, archived_at timestamptz,
  PRIMARY KEY (household_id, rev),
  FOREIGN KEY (household_id, rev) REFERENCES app.change_journal(household_id, rev) ON DELETE CASCADE
);
CREATE INDEX outbox_pending_idx ON app.outbox (enqueued_at) WHERE archived_at IS NULL;
CREATE TABLE app.archive_segments (    -- a segment is durable only when stored_generation is set (object written to the vault bucket)
  id bigserial PRIMARY KEY, object_name text NOT NULL, household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  from_rev bigint NOT NULL, to_rev bigint NOT NULL, event_count int NOT NULL, sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  bytes int NOT NULL, stored_generation text NOT NULL, stored_at timestamptz NOT NULL DEFAULT now(), verified_at timestamptz,
  CHECK (from_rev <= to_rev AND event_count = to_rev - from_rev + 1),
  UNIQUE (household_id, from_rev)
);
CREATE TABLE app.archive_checkpoint (
  household_id uuid PRIMARY KEY REFERENCES app.households(id) ON DELETE CASCADE,
  archived_rev bigint NOT NULL DEFAULT 0,    -- highest rev such that 1..archived_rev are ALL stored (contiguous)
  verified_rev bigint NOT NULL DEFAULT 0,    -- highest contiguous rev re-read and checksummed from the vault
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.sync_conflicts (
  id bigserial PRIMARY KEY, household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  entity text NOT NULL, entity_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('stale_update','stale_delete','resurrection_blocked','create_mismatch','legacy_update_not_applied','update_missing')),
  source text NOT NULL, event_id uuid, incoming jsonb, current jsonb, base_rev bigint, current_rev bigint,
  resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_conflicts_open_idx ON app.sync_conflicts (household_id) WHERE resolved_at IS NULL;
CREATE TABLE app.reconcile_checkpoints (
  id bigserial PRIMARY KEY, household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('forward','rollback','nightly')),
  rev bigint NOT NULL, ok boolean NOT NULL, diff_count int NOT NULL DEFAULT 0, unexplained_diff_count int NOT NULL DEFAULT 0,
  fs_watermark timestamptz, report_sha256 text, checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.migration_audit (id bigserial PRIMARY KEY, household_id uuid, kind text NOT NULL, detail jsonb NOT NULL DEFAULT '{}'::jsonb, actor text, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE app.month_summaries (
  household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE, month char(7) NOT NULL CHECK (month ~ '^[0-9]{4}-[0-9]{2}$'),
  total_income numeric(14,2) NOT NULL DEFAULT 0, total_expenses numeric(14,2) NOT NULL DEFAULT 0, fixed_expenses numeric(14,2) NOT NULL DEFAULT 0,
  tx_count int NOT NULL DEFAULT 0, by_category jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, month)
);

-- ---- advisors, subscriptions, ingestion tokens ----
CREATE TABLE app.advisors (code text PRIMARY KEY CHECK (code ~ '^[A-Z0-9_-]{3,32}$'), uid text NOT NULL UNIQUE REFERENCES app.users(uid) ON DELETE CASCADE,
  firm text CHECK (firm IS NULL OR length(firm) <= 120), phone text, template_storage_path text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE app.advisor_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advisor_uid text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE, client_uid text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE,
  advisor_code text NOT NULL REFERENCES app.advisors(code),
  active boolean NOT NULL DEFAULT true,
  -- advisor permissions (granted by the CLIENT)
  share_history boolean NOT NULL DEFAULT false, share_months int NOT NULL DEFAULT 3 CHECK (share_months BETWEEN 0 AND 36), share_categories boolean NOT NULL DEFAULT true, share_transactions boolean NOT NULL DEFAULT false,
  advisor_notes text NOT NULL DEFAULT '' CHECK (length(advisor_notes) <= 5000),
  linked_at timestamptz NOT NULL DEFAULT now(), unlinked_at timestamptz, client_seen_advisor_at timestamptz, advisor_activity_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (advisor_uid, client_uid), CHECK (advisor_uid <> client_uid)
);
CREATE TABLE app.advisor_tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), link_id uuid NOT NULL REFERENCES app.advisor_links(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120), details text CHECK (details IS NULL OR length(details) <= 1000), target_amount numeric(14,2) CHECK (target_amount IS NULL OR target_amount >= 0),
  category text, due_date date, status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done')), progress_note text CHECK (progress_note IS NULL OR length(progress_note) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE app.subscriptions (uid text PRIMARY KEY REFERENCES app.users(uid) ON DELETE CASCADE, plan_id text, status text NOT NULL DEFAULT 'none' CHECK (status IN ('none','trial','active','past_due','cancelled','expired')),
  valid_until timestamptz, source text, auto_renew boolean NOT NULL DEFAULT false, current_period_end timestamptz, failed_attempts int NOT NULL DEFAULT 0, provider_token_enc bytea, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE app.subscription_orders (id text PRIMARY KEY, uid text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE, amount numeric(10,2) NOT NULL CHECK (amount >= 0), currency char(3) NOT NULL DEFAULT 'ILS', status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE app.subscription_events (provider_event_id text PRIMARY KEY, uid text, received_at timestamptz NOT NULL DEFAULT now(), payload jsonb);   -- idempotency of webhooks
CREATE TABLE app.checkout_sessions (id text PRIMARY KEY, uid text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE, expires_at timestamptz NOT NULL, used_at timestamptz, payload jsonb);
CREATE TABLE app.api_tokens (token_hash bytea PRIMARY KEY CHECK (length(token_hash) = 32), uid text NOT NULL REFERENCES app.users(uid) ON DELETE CASCADE, household_id uuid NOT NULL REFERENCES app.households(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz, revoked_at timestamptz);

-- ---- AI (only what the gateway needs now; the rest is an extension point, see database-architecture skill) ----
CREATE TABLE ai.usage_events (id bigserial PRIMARY KEY, request_id uuid NOT NULL UNIQUE, uid text NOT NULL, household_id uuid, ts timestamptz NOT NULL DEFAULT now(),
  feature text NOT NULL, model text NOT NULL, input_tokens int NOT NULL DEFAULT 0 CHECK (input_tokens >= 0), output_tokens int NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_micros bigint NOT NULL DEFAULT 0 CHECK (cost_micros >= 0), status text NOT NULL DEFAULT 'ok');
CREATE INDEX ai_usage_ts_idx ON ai.usage_events (ts);
CREATE TABLE ai.quota_usage (uid text NOT NULL, period char(7) NOT NULL, credits_micros bigint NOT NULL DEFAULT 0 CHECK (credits_micros >= 0), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (uid, period));
RESET ROLE;
