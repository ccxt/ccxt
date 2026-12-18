-- Read-only monitoring role for router-postgres, used by the collector's postgresql receiver.
--
-- Run as the container's superuser (POSTGRES_USER of router-postgres; on the docs box it is "router"):
--   docker cp postgres/monitoring-role.sql router-postgres:/tmp/monitoring-role.sql
--   docker exec -it router-postgres psql -U router -f /tmp/monitoring-role.sql   # -it: prompts
--   docker exec router-postgres rm /tmp/monitoring-role.sql
-- or paste it into `docker exec -it router-postgres psql -U router`.
--
-- The password is read at a prompt, so it never lands in git, shell history or `ps`. Put the same
-- value in POSTGRES_MONITOR_PASSWORD in /root/ccxt-otelcol.env.
--
-- pg_monitor grants read access to the pg_stat_* views and nothing else: the role cannot read
-- table contents, write, or create anything.

-- CONNECTION LIMIT 6: the receiver opens one connection per database it scrapes plus one for the
-- cluster-wide stats; with 3 it failed on the live box (two databases) with "too many connections
-- for role". 6 leaves room for a third database and a manual test login.

\prompt 'Password for otel_monitor: ' otel_password

CREATE ROLE otel_monitor
    WITH LOGIN
    PASSWORD :'otel_password'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
    CONNECTION LIMIT 6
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
