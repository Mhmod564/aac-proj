#!/bin/sh
# Run from the project root against the development Compose stack.
set -eu
database="aac_phase3_test_$(date +%s)_$$"
docker compose exec -T postgres createdb -U postgres -O aac_migrate "$database"
cleanup() { docker compose exec -T postgres dropdb -U postgres --if-exists "$database"; }
trap cleanup EXIT
docker compose exec -T backend sh -ec '
  export TEST_DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/$1"
  export DATABASE_URL="$TEST_DATABASE_URL"
  ./node_modules/.bin/prisma migrate deploy
  ./node_modules/.bin/prisma migrate deploy
  ./node_modules/.bin/prisma migrate status
  node --test tests/schema.test.mjs tests/postgres.test.mjs
' sh "$database"
