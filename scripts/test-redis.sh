#!/bin/sh
# Outage drill for the local development stack. Restores Redis on exit.
set -eu
check_ready() {
  docker compose exec -T frontend node --input-type=module - "$1" <<'JS'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const expected = process.argv[2]
const deadline = Date.now() + 20000
for (;;) {
  const res = await fetch('http://localhost:5173/health/ready')
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.postgres, 'ready')
  if (body.redis === expected) break
  assert.ok(Date.now() < deadline, 'Redis readiness transition timed out')
  await delay(200)
}
console.log('Readiness through frontend proxy:', expected)
JS
}
check_ready ready
docker compose exec -T backend node tests/cache-probe.mjs ready
backend_id=$(docker compose ps -q backend)
trap 'docker compose start redis >/dev/null' EXIT
docker compose stop redis
check_ready unavailable
docker compose exec -T backend node tests/cache-probe.mjs unavailable
docker compose start redis
check_ready ready
test "$backend_id" = "$(docker compose ps -q backend)"
docker compose exec -T backend node tests/cache-probe.mjs ready
