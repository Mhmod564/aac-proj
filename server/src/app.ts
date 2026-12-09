import { randomUUID } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import type { Logger } from 'pino'
import { healthRoutes, type HealthChecks } from './modules/health/routes.js'

export function createApp(checks: HealthChecks, logger: Logger) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use((req, res, next) => {
    const requestId = randomUUID()
    res.locals.requestId = requestId
    res.set({ 'X-Request-Id': requestId, 'Cache-Control': 'no-store' })
    const start = performance.now()
    res.on('finish', () => {
      logger.info({ requestId, method: req.method, status: res.statusCode,
        durationMs: Math.round(performance.now() - start) }, 'Request completed')
    })
    next()
  })
  app.use('/health', healthRoutes(checks))
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', requestId: res.locals.requestId } })
  })
  const errors: ErrorRequestHandler = (_err, _req, res, next) => {
    if (res.headersSent) return next(_err)
    logger.error({ requestId: res.locals.requestId }, 'Request failed')
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', requestId: res.locals.requestId } })
  }
  app.use(errors)
  return app
}
