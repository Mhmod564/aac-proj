#!/bin/sh
# Run from the repository root against an isolated development Compose project.
set -eu
database="aac_phase5_test_$(date +%s)_$$"
docker compose exec -T postgres createdb -U postgres -O aac_migrate "$database"
cleanup() { docker compose exec -T postgres dropdb -U postgres --if-exists "$database"; }
trap cleanup EXIT
docker compose exec -T backend sh -ec '
  export MIGRATION_DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/$1"
  export DATABASE_URL="${DATABASE_URL%/*}/$1"
  DATABASE_URL="$MIGRATION_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
  node scripts/grant-runtime.mjs
  unset MIGRATION_DATABASE_URL
  node prisma/seed.mjs
  npm run test:aac
' sh "$database"
