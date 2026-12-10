import { pino } from 'pino'
import { authService } from './modules/auth/service.js'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { connectDatabase } from './infrastructure/database.js'
import { openCatalogCache } from './infrastructure/cache.js'

const config = readConfig(process.env)
const logger = pino({ level: config.LOG_LEVEL })
const database = connectDatabase(config.DATABASE_URL)
const cache = openCatalogCache(config.REDIS_URL, config.CACHE_TTL_SECONDS, logger)
let draining = false
const app = createApp({ database: database.ready, cache: cache.status, draining: () => draining }, logger, {
  service: authService(database.prisma, config.AUTH_SECRET), origin: config.APP_ORIGIN,
}, { db: database.prisma, cache })
const server = app.listen(config.PORT, '0.0.0.0', () => logger.info({ port: config.PORT }, 'Backend listening'))
server.requestTimeout = 15000
server.headersTimeout = 10000

function shutdown() {
  if (draining) return
  draining = true
  logger.info('Draining backend')
  const timeout = setTimeout(() => process.exit(1), 9000)
  timeout.unref()
  server.close(async () => {
    cache.close()
    try { await database.close() }
    catch { logger.error('Database shutdown failed'); process.exitCode = 1 }
    finally { clearTimeout(timeout) }
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
