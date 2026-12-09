import { Redis } from 'ioredis'
import type { Logger } from 'pino'

export interface CatalogKey {
  kind: 'categories' | 'pictogram' | 'vocabulary'
  revision: string
  locale: 'en' | 'ar' | 'he'
  id: string
}

function cacheKey(key: CatalogKey) {
  return ['aac', 'v1', 'public', key.kind, key.revision, key.locale, key.id].map(encodeURIComponent).join(':')
}

export function openCatalogCache(url: string | undefined, ttl: number, logger: Logger) {
  const client = url ? new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: 350,
    connectTimeout: 800,
    retryStrategy: attempt => Math.min(250 * attempt, 3000),
  }) : undefined
  let online = false
  client?.on('ready', () => { online = true; logger.info('Public catalog cache connected') })
  client?.on('close', () => {
    if (online) logger.warn('Public catalog cache disconnected')
    online = false
  })
  client?.on('error', () => { /* ioredis reconnects; readiness probes report the outage. */ })
  void client?.connect().catch(() => undefined)

  return {
    async status() {
      if (!client) return 'disabled'
      if (client.status !== 'ready') return 'unavailable'
      try { return await client.ping() === 'PONG' ? 'ready' : 'unavailable' }
      catch { return 'unavailable' }
    },
    async readThrough<T>(key: CatalogKey, decode: (value: unknown) => T, load: () => Promise<T>): Promise<T> {
      const name = cacheKey(key)
      if (client?.status === 'ready') {
        try {
          const stored = await client.get(name)
          if (stored !== null) return decode(JSON.parse(stored))
        } catch { /* Miss, invalid cached data or transport failure. */ }
      }
      const value = await load()
      if (client?.status === 'ready') {
        try { await client.set(name, JSON.stringify(value), 'EX', ttl) }
        catch { /* The source of truth already supplied the value. */ }
      }
      return value
    },
    async invalidate(key: CatalogKey) {
      if (client?.status === 'ready') {
        try { await client.del(cacheKey(key)) }
        catch { /* New catalog revisions use different keys; TTL bounds stale entries. */ }
      }
    },
    close() { client?.disconnect() },
  }
}
