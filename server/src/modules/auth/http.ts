import type { Request, RequestHandler, Response } from 'express'
import express, { Router } from 'express'
import { z } from 'zod'
import type { AuthService } from './service.js'
import { accessSeconds, ApiError, sessionSeconds, unauthorized } from './security.js'

const names = { access: '__Host-aac-access', refresh: '__Host-aac-refresh' }
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict' as const, path: '/' }
function cookie(req: Request, name: string) {
  const values = (req.headers.cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith(name + '='))
  return values.length === 1 ? values[0].slice(name.length + 1) : ''
}
function setSession(res: Response, bundle: { access: string, refresh: string }) {
  res.cookie(names.access, bundle.access, { ...cookieOptions, maxAge: accessSeconds * 1000 })
  res.cookie(names.refresh, bundle.refresh, { ...cookieOptions, maxAge: sessionSeconds * 1000 })
  res.sendStatus(204)
}
export function authenticate(service: AuthService): RequestHandler {
  return async (req, res, next) => {
    res.locals.actor = await service.verify(cookie(req, names.access))
    next()
  }
}
export function browserPolicy(origin: string): RequestHandler {
  return (req, res, next) => {
    res.vary('Origin')
    const supplied = req.get('origin')
    if (supplied && supplied !== origin) throw new ApiError(403, 'ORIGIN_DENIED')
    if (supplied === origin) {
      res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' })
    }
    if (req.method === 'OPTIONS' && supplied === origin) {
      res.set({ 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE',
        'Access-Control-Allow-Headers': 'Content-Type, X-AAC-Request' }).sendStatus(204)
      return
    }
    if (!['GET', 'HEAD'].includes(req.method) && (supplied !== origin || req.get('X-AAC-Request') !== '1')) {
      throw new ApiError(403, 'ORIGIN_DENIED')
    }
    next()
  }
}
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,64}$/)
const password = z.string().min(15).max(128)
const recoveryCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const login = z.strictObject({ username, password: z.string().min(1).max(128) })
const register = z.strictObject({ username, password, recoveryCode,
  role: z.enum(['AAC_USER','CAREGIVER','THERAPIST']).default('AAC_USER') })
const reset = z.strictObject({ username, recoveryCode, newPassword: password, newRecoveryCode: recoveryCode })
  .refine(data => data.recoveryCode !== data.newRecoveryCode)
export const jsonBody = express.json({ limit: '4kb', inflate: false })
export function authRoutes(service: AuthService) {
  const router = Router()
  router.use(async (req, _res, next) => {
    await service.limit('auth-network', req.socket.remoteAddress ?? 'unknown', 120)
    next()
  })
  router.post('/register', jsonBody, async (req, res) => {
    const body = register.parse(req.body)
    await service.limit('register', req.socket.remoteAddress ?? 'unknown', 12)
    await service.register(body.username, body.password, body.recoveryCode, body.role)
    res.sendStatus(204)
  })
  router.post('/login', jsonBody, async (req, res) => {
    const body = login.parse(req.body)
    await service.limit('login', body.username, 12)
    setSession(res, await service.login(body.username, body.password))
  })
  router.post('/refresh', async (req, res) => {
    const token = cookie(req, names.refresh)
    if (!recoveryCode.safeParse(token).success) throw unauthorized()
    setSession(res, await service.refresh(token))
  })
  router.post('/logout', async (req, res) => {
    const token = cookie(req, names.refresh)
    await service.logout(token, cookie(req, names.access))
    res.clearCookie(names.access, cookieOptions).clearCookie(names.refresh, cookieOptions).sendStatus(204)
  })
  router.post('/password-reset', jsonBody, async (req, res) => {
    const body = reset.parse(req.body)
    await service.limit('recovery', body.username, 5)
    await service.recover(body.username, body.recoveryCode, body.newPassword, body.newRecoveryCode)
    res.sendStatus(204)
  })
  return router
}
