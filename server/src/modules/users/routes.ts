import { Router } from 'express'
import { z } from 'zod'
import { authenticate, jsonBody } from '../auth/http.js'
import type { AuthService } from '../auth/service.js'
import { userService } from './service.js'

const invitation = z.strictObject({ delegateId: z.uuid(), delegateRole: z.enum(['CAREGIVER', 'THERAPIST']),
  level: z.enum(['VIEW', 'EDIT']), expiresAt: z.iso.datetime().optional() })
const edit = z.strictObject({ title: z.string().trim().min(1).max(160), revision: z.int().positive().max(2147483646) })
const boardPath = z.object({ subject: z.uuid(), board: z.uuid() })
const grantPath = z.object({ subject: z.uuid(), grant: z.uuid() })

export function userRoutes(auth: AuthService) {
  const router = Router()
  const users = userService(auth)
  router.use(authenticate(auth))
  router.get('/me', async (_req, res) => {
    res.json(await users.me(res.locals.actor))
  })
  router.get('/:subject/board-access', async (req, res) => {
    res.json(await users.boardAccess(res.locals.actor, z.uuid().parse(req.params.subject)))
  })
  router.get('/:subject/boards/:board', async (req, res) => {
    const { subject, board } = boardPath.parse(req.params)
    res.json(await users.board(res.locals.actor, subject, board))
  })
  router.patch('/:subject/boards/:board', jsonBody, async (req, res) => {
    const { subject, board } = boardPath.parse(req.params)
    const { title, revision } = edit.parse(req.body)
    res.json(await users.renameBoard(res.locals.actor, subject, board, title, revision))
  })
  router.post('/:subject/grants', jsonBody, async (req, res) => {
    const subject = z.uuid().parse(req.params.subject)
    res.status(201).json(await users.invite(res.locals.actor, subject, invitation.parse(req.body)))
  })
  router.post('/:subject/grants/:grant/accept', async (req, res) => {
    const { subject, grant } = grantPath.parse(req.params)
    await users.accept(res.locals.actor, subject, grant)
    res.sendStatus(204)
  })
  router.delete('/:subject/grants/:grant', async (req, res) => {
    const { subject, grant } = grantPath.parse(req.params)
    await users.revoke(res.locals.actor, subject, grant)
    res.sendStatus(204)
  })
  return router
}
