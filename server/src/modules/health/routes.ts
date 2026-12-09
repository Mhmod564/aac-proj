import { Router } from 'express'

export interface HealthChecks {
  database: () => Promise<boolean>
  cache: () => Promise<string>
  draining: () => boolean
}

export function healthRoutes(checks: HealthChecks) {
  const router = Router()
  router.get('/live', (_req, res) => { res.json({ status: 'live' }) })
  router.get('/ready', async (_req, res) => {
    const [database, redis] = await Promise.all([
      checks.database().catch(() => false),
      checks.cache().catch(() => 'unavailable'),
    ])
    const ready = database && !checks.draining()
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'unavailable',
      postgres: database ? 'ready' : 'unavailable',
      redis,
    })
  })
  return router
}
