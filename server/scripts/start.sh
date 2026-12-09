#!/bin/sh
set -eu
# Prisma serializes migrate deploy with PostgreSQL advisory locking.
DATABASE_URL="$MIGRATION_DATABASE_URL" ./node_modules/.bin/prisma migrate deploy
node scripts/grant-runtime.mjs
unset MIGRATION_DATABASE_URL
exec node dist/src/main.js
