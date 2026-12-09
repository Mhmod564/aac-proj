import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { pino } from 'pino'
import { openCatalogCache } from '../dist/src/infrastructure/cache.js'

const mode = process.argv[2]
assert.ok(['ready', 'unavailable'].includes(mode))
const cache = openCatalogCache(process.env.REDIS_URL, 1, pino({ level: 'silent' }))
try {
  if (mode === 'ready') {
    const deadline = Date.now() + 6000
    while (await cache.status() !== 'ready' && Date.now() < deadline) await delay(100)
  }
  assert.equal(await cache.status(), mode)
  const key = { kind: 'pictogram', revision: 'probe', locale: 'en', id: randomUUID() }
  let calls = 0
  const load = async () => ++calls
  const get = () => cache.readThrough(key, Number, load)
  assert.equal(await get(), 1)
  assert.equal(await get(), mode === 'ready' ? 1 : 2)
  if (mode === 'ready') {
    await cache.invalidate(key)
    assert.equal(await get(), 2)
    await delay(1200)
    assert.equal(await get(), 3)
  }
  console.log('Cache verified:', mode)
} finally { cache.close() }
