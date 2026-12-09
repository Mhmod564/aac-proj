#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv migrate_password MIGRATION_PASSWORD
\getenv app_password APP_DB_PASSWORD
CREATE ROLE aac_migrate LOGIN PASSWORD :'migrate_password';
CREATE ROLE aac_app LOGIN PASSWORD :'app_password';
GRANT CREATE, CONNECT ON DATABASE aac TO aac_migrate;
GRANT CONNECT ON DATABASE aac TO aac_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE, USAGE ON SCHEMA public TO aac_migrate;
GRANT USAGE ON SCHEMA public TO aac_app;
SQL
