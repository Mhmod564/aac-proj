import { it, expect } from 'vitest'
import request from 'supertest'
import { pino } from 'pino'
import { createApp } from '../src/app.ts'
import { readConfig } from '../src/config.ts'
import { openCatalogCache } from '../src/infrastructure/cache.ts'

const quiet = pino({ level: 'silent' })
const healthy = { database: async () => true, cache: async () => 'ready', draining: () => false }

it('separates liveness, database readiness and optional Redis', async () => {
  const down = createApp({ ...healthy, database: async () => { throw Error('private details') } }, quiet)
  await request(down).get('/health/live').expect(200, { status: 'live' })
  await request(down).get('/health/ready').expect(503, { status: 'unavailable', postgres: 'unavailable', redis: 'ready' })
  const degraded = createApp({ ...healthy, cache: async () => 'unavailable' }, quiet)
  await request(degraded).get('/health/ready').expect(200, { status: 'ready', postgres: 'ready', redis: 'unavailable' })
  await request(createApp({ ...healthy, draining: () => true }, quiet)).get('/health/ready').expect(503)
})

it('uses opaque request IDs and excludes URL contents and errors from responses and logs', async () => {
  let output = ''
  const logger = pino({}, { write: line => { output += line } })
  const app = createApp({ ...healthy, draining: () => { throw Error('private-marker') } }, logger)
  const failed = await request(app).get('/health/ready?q=private-marker').expect(500)
  expect(failed.body.error).toEqual({ code: 'INTERNAL_ERROR', requestId: failed.headers['x-request-id'] })
  expect(failed.headers['cache-control']).toBe('no-store')
  await request(app).get('/private-marker').set('Authorization', 'private-marker').expect(404)
  expect(output).not.toContain('private-marker')
})

it('reports invalid configuration by field name and supplies bounded defaults', () => {
  const valid = readConfig({ DATABASE_URL: 'postgresql://localhost/aac', AUTH_SECRET: '1'.repeat(64), APP_ORIGIN: 'https://aac.example' })
  expect(valid.PORT).toBe(3000)
  expect(() => readConfig({ DATABASE_URL: 'private-marker', PORT: '0' })).toThrow('PORT')
  expect(() => readConfig({ DATABASE_URL: 'private-marker' })).toThrow('DATABASE_URL')
})

it('returns source values and propagates source failures when caching is disabled', async () => {
  const cache = openCatalogCache(undefined, 30, quiet)
  const key = { kind: 'categories', revision: '1', locale: 'en', id: 'all' }
  expect(await cache.status()).toBe('disabled')
  expect(await cache.readThrough(key, Number, async () => 4)).toBe(4)
  await expect(cache.readThrough(key, Number, async () => { throw Error('source unavailable') })).rejects.toThrow('source unavailable')
  await cache.invalidate(key)
  cache.close()
})
