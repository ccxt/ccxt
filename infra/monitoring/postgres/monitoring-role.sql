-- Read-only monitoring role for router-postgres, used by the collector's postgresql receiver.
--
-- Run as the container's superuser (POSTGRES_USER of router-postgres, usually "postgres"):
--   docker cp postgres/monitoring-role.sql router-postgres:/tmp/monitoring-role.sql
--   docker exec -it router-postgres psql -U postgres -f /tmp/monitoring-role.sql   # -it: prompts
--   docker exec router-postgres rm /tmp/monitoring-role.sql
-- or paste it into `docker exec -it router-postgres psql -U postgres`.
--
-- The password is read at a prompt, so it never lands in git, shell history or `ps`. Put the same
-- value in POSTGRES_MONITOR_PASSWORD in /root/ccxt-otelcol.env.
--
-- pg_monitor grants read access to the pg_stat_* views and nothing else: the role cannot read
-- table contents, write, or create anything.

\prompt 'Password for otel_monitor: ' otel_password

CREATE ROLE otel_monitor
    WITH LOGIN
    PASSWORD :'otel_password'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
    CONNECTION LIMIT 3
    IN ROLE pg_monitor;

-- Belt and braces: every session of this role is read-only.
ALTER ROLE otel_monitor SET default_transaction_read_only = on;

-- Per-database stats need CONNECT. PUBLIC has it by default; if it was revoked on a database,
-- grant it explicitly (repeat per database):
--   GRANT CONNECT ON DATABASE <dbname> TO otel_monitor;

-- To rotate the password later:
--   \prompt 'New password: ' otel_password
--   ALTER ROLE otel_monitor PASSWORD :'otel_password';
-- To remove the role:
--   DROP ROLE otel_monitor;
