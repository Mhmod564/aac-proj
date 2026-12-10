#!/bin/sh
# Use only in an isolated development Compose project. Checks require a fresh seeded database.
set -eu
mode="${1:-ready}"
case "$mode" in ready|unavailable) ;; *) exit 2;; esac
database="aac_phase6_test_$(date +%s)_$$"
docker compose exec -T postgres createdb -U postgres -O aac_migrate "$database"
cleanup() { docker compose exec -T postgres dropdb -U postgres --if-exists "$database"; }
trap cleanup EXIT
docker compose exec -T backend sh -ec '
  export MIGRATION_DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/$1"
  export DATABASE_URL="${DATABASE_URL%/*}/$1"
  export EXPECTED_REDIS="$2"
  DATABASE_URL="$MIGRATION_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
  node scripts/grant-runtime.mjs
  node prisma/seed.mjs
  node prisma/seed.mjs
  npm run test:provider
' sh "$database" "$mode"
