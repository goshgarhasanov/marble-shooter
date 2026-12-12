-- Run once as the postgres superuser:
--   sudo -u postgres psql -v owner_pw="'...'" -v app_pw="'...'" -f deploy/postgres.sql
-- (setup-ubuntu.sh generates both passwords and does this for you.)
--
-- Two roles, least privilege:
--   marble_owner  owns the schema; used ONLY by the deploy step `--migrate-only`.
--   marble_app    the running API: rows only. No DDL, no TRUNCATE, no superuser,
--                 cannot create roles or databases, limited connections.

SET password_encryption = 'scram-sha-256';

CREATE ROLE marble_owner LOGIN PASSWORD :owner_pw NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE marble_app   LOGIN PASSWORD :app_pw   NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT CONNECTION LIMIT 20;

CREATE DATABASE marble OWNER marble_owner;
\connect marble

-- Nobody but the owner may create objects in public; no default access for PUBLIC.
REVOKE ALL ON DATABASE marble FROM PUBLIC;
GRANT CONNECT ON DATABASE marble TO marble_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO marble_owner;
GRANT USAGE ON SCHEMA public TO marble_app;

-- Tables created later by marble_owner automatically grant row access to the app.
ALTER DEFAULT PRIVILEGES FOR ROLE marble_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO marble_app;
ALTER DEFAULT PRIVILEGES FOR ROLE marble_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO marble_app;
-- Exception: admin_log (the operators' audit trail) is append-only for the
-- app role: INSERT and SELECT, no UPDATE/DELETE/TRUNCATE. The table does
-- not exist yet here, so the schema migration (server/db.ts, run by
-- `--migrate-only` as marble_owner) revokes the rest on every deploy.

-- Guard rails for the app role.
ALTER ROLE marble_app SET statement_timeout = '5s';
ALTER ROLE marble_app SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE marble_app SET lock_timeout = '3s';
