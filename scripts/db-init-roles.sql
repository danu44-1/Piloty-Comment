-- scripts/db-init-roles.sql
-- Penerapan Least Privilege pada PostgreSQL (Pekan 10 KKS, Mitigasi T-06 & T-09)
-- Dijalankan oleh pemilik skema (app_owner) setelah `prisma migrate deploy`:
--   psql -U app_owner -d piloty -v runtime_pw="$DB_RUNTIME_PW" -f scripts/db-init-roles.sql

SELECT set_config('app.runtime_pw', :'runtime_pw', false);

DO $$
DECLARE
  pw text := current_setting('app.runtime_pw');
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('CREATE ROLE app_runtime LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', pw);
  ELSE
    EXECUTE format('ALTER ROLE app_runtime WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', pw);
  END IF;
END
$$;

REVOKE ALL ON DATABASE piloty FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE piloty TO app_runtime;
GRANT USAGE ON SCHEMA public TO app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;

ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;
