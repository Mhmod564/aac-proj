import { randomUUID } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { ApiError } from './modules/auth/security.js'
import { authRoutes, browserPolicy } from './modules/auth/http.js'
import { userRoutes } from './modules/users/routes.js'
import { publicRoutes, subjectRoutes, type AacInfrastructure } from './modules/aac/routes.js'
import type { AuthService } from './modules/auth/service.js'
import helmet from 'helmet'
import type { Logger } from 'pino'
import { healthRoutes, type HealthChecks } from './modules/health/routes.js'

export function createApp(checks: HealthChecks, logger: Logger, auth?: { service: AuthService, origin: string }, aac?: AacInfrastructure) {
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
  if (auth) {
    app.use('/api/v1', browserPolicy(auth.origin))
    app.use('/api/v1/auth', authRoutes(auth.service))
    app.use('/api/v1/users', userRoutes(auth.service))
    if (aac) {
      app.use('/api/v1/public', publicRoutes(aac))
      app.use('/api/v1/subjects/:subject', subjectRoutes(auth.service))
    }
  }
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', requestId: res.locals.requestId } })
  })
  const errors: ErrorRequestHandler = (_err, _req, res, next) => {
    if (res.headersSent) return next(_err)
    const status = _err instanceof ApiError ? _err.status
      : _err instanceof ZodError || _err?.type === 'entity.parse.failed' ? 400
      : _err?.type === 'entity.too.large' ? 413
      : _err?.type === 'encoding.unsupported' || _err?.type === 'charset.unsupported' ? 415
      : ['P2002', 'P2003', 'P2034'].includes(_err?.code) ? 409 : 500
    if (status !== 500) {
      const code = _err instanceof ApiError ? _err.code : status === 409 ? 'CONFLICT' : 'INVALID_REQUEST'
      if (status === 429) res.set('Retry-After', '600')
      res.status(status).json({ error: { code, requestId: res.locals.requestId,
        ...(_err instanceof ApiError && _err.currentRevision !== undefined && { currentRevision: _err.currentRevision }) } })
      return
    }
    logger.error({ requestId: res.locals.requestId }, 'Request failed')
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', requestId: res.locals.requestId } })
  }
  app.use(errors)
  return app
}
