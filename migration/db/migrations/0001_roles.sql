-- 0001_roles.sql  (run as the DB administrator: `postgres` on Cloud SQL, a superuser locally)
-- Creates NOLOGIN privilege roles. No application role is a superuser, cloudsqlsuperuser member, object owner or BYPASSRLS.
-- Login identities (Cloud SQL IAM users of service accounts) are granted membership in these roles afterwards.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['c2s_owner','c2s_app','c2s_sync','c2s_archiver','c2s_ai_reader','c2s_billing','c2s_analytics'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', r);
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'c2s_migrator') THEN
    -- LOGIN is set by the operator (password from Secret Manager); here it is created without one
    CREATE ROLE c2s_migrator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;
GRANT c2s_owner TO c2s_migrator;
-- allow the administrator to SET ROLE c2s_owner while running migrations
DO $$ BEGIN EXECUTE format('GRANT c2s_owner TO %I', current_user); EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- close default exposure
DO $$ BEGIN EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()); END $$;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
DO $$ BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO c2s_owner, c2s_migrator, c2s_app, c2s_sync, c2s_archiver, c2s_ai_reader, c2s_billing, c2s_analytics', current_database());
  EXECUTE format('GRANT CREATE ON DATABASE %I TO c2s_owner', current_database());
END $$;
