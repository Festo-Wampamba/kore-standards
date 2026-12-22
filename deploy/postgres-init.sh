#!/bin/sh
# Executed by the official Postgres entrypoint only for a new volume.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password KORE_APP_PASSWORD
CREATE ROLE kore LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEROLE NOCREATEDB;
ALTER DATABASE kore OWNER TO kore;
SQL
