import express, { Router, type Request, type Response } from 'express'
import type { PrismaClient } from '../../../generated/prisma/client.js'
import { publicImage } from '../arasaac/assets.js'
import { publicVocabulary, publicWord } from './public-catalog.js'
import { authenticate } from '../auth/http.js'
import type { AuthService, Tx } from '../auth/service.js'
import { withSubjectAccess } from './service.js'
import * as boards from './boards.js'
import * as catalog from './catalog.js'
import * as personal from './personal.js'
import * as v from './validation.js'
import { basics, requireBasics } from './starters.js'

export type AacInfrastructure = { db: PrismaClient, cache: catalog.CatalogCache }
export function publicRoutes({ db, cache }: AacInfrastructure) {
  const r = Router()
  const read = <T>(work: (tx: Tx) => Promise<T>) => db.$transaction(work, { isolationLevel: 'RepeatableRead' })
  r.get('/categories', async (req, res) => res.json(await read(tx => catalog.categories(tx, null, v.categoryQuery.parse(req.query)))))
  r.get('/vocabulary', async (req, res) => res.json(await read(tx => publicVocabulary(tx, cache, v.vocabularyQuery.parse(req.query)))))
  r.get('/vocabulary/:id', async (req, res) => res.json(await read(tx => publicWord(tx, cache,
    v.id.parse(req.params.id), v.language.parse(req.query).locale ?? 'en'))))
  r.get('/pictograms/:id', async (req, res) => res.json(await read(tx => catalog.publicPicture(tx, cache, v.id.parse(req.params.id), v.language.parse(req.query).locale ?? 'en'))))
  r.get('/pictograms/:id/asset', async (req, res) => res.json(await read(tx =>
    catalog.assetDescriptor(tx,cache,v.id.parse(req.params.id),v.language.parse(req.query).locale ?? 'en'))))
  r.get('/pictograms/:id/image', async (req, res) => {
    const bytes = await read(tx => publicImage(tx,v.id.parse(req.params.id)))
    res.type('image/png').send(bytes)
  })
  r.get('/starter-boards', async (req, res) => {
    const board = await read(tx => basics(tx, v.language.parse(req.query).locale ?? 'en'))
    res.json({ items: board ? [board] : [] })
  })
  r.get('/starter-boards/basics', async (req, res) => res.json(await read(tx => requireBasics(tx, v.language.parse(req.query).locale ?? 'en'))))
  return r
}
export function subjectRoutes(auth: AuthService) {
  const r = Router({ mergeParams: true })
  r.use(authenticate(auth))
  r.use(express.json({ limit: '32kb', inflate: false }))
  type Work = (req: Request, tx: Tx, subject: string, actorId: string) => Promise<unknown>
  function handle(scope: 'board' | 'owner', run: Work, status = 200) {
    return async (req: Request, res: Response) => {
      const subject = v.id.parse(req.params.subject)
      const actor = res.locals.actor
      const write = req.method !== 'GET' && req.method !== 'HEAD'
      const result = await withSubjectAccess(auth, actor, subject, scope, write,
        tx => run(req, tx, subject, actor.sub))
      if (status === 204) res.sendStatus(204)
      else res.status(status).json(result)
    }
  }
  const key = (req: Request) => v.id.parse(req.params.id)
  r.get('/boards', handle('board', (req, tx, subject) => boards.listBoards(tx, subject, v.page.parse(req.query))))
  r.post('/boards', handle('board', (req, tx, subject) => boards.createBoard(tx, subject, v.boardInput.parse(req.body)), 201))
  r.get('/boards/:id', handle('board', (req, tx, subject) => boards.getBoard(tx, subject, key(req), v.language.parse(req.query).locale)))
  r.patch('/boards/:id', handle('board', (req, tx, subject) => {
    const { revision, changes } = v.revisionInput.extend({ changes: v.boardEdit }).parse(req.body)
    return boards.editBoard(tx, subject, key(req), revision, changes)
  }))
  r.delete('/boards/:id', handle('board', (req, tx, subject) => boards.deleteBoard(tx, subject, key(req), v.revisionInput.parse(req.body).revision), 204))
  r.post('/boards/:id/duplicate', handle('board', (req, tx, subject) => boards.duplicateBoard(tx, subject, key(req), v.copyInput.parse(req.body).title), 201))
  r.post('/starter-boards/basics/copy', handle('board', (req, tx, subject) => {
    const { title, locale } = v.copyInput.extend({ locale: v.locale.default('en') }).parse(req.body)
    return boards.copyStarter(tx, subject, title, locale)
  }, 201))
  r.post('/boards/:id/operations', handle('board', (req, tx, subject, actor) => {
    const op = v.operation.parse(req.body)
    const id = key(req)
    return boards.replay(tx, actor, subject, id, op, auth.operationDigest(JSON.stringify([actor, subject, id, op])))
  }))
  r.get('/categories', handle('board', (req, tx, subject) => catalog.categories(tx, subject, v.categoryQuery.parse(req.query))))
  r.post('/categories', handle('board', (req, tx, subject) => catalog.addCategory(tx, subject, v.categoryInput.parse(req.body)), 201))
  r.get('/vocabulary', handle('board', (req, tx, subject) => catalog.vocabulary(tx, subject, v.vocabularyQuery.parse(req.query))))
  r.post('/vocabulary', handle('board', (req, tx, subject) => catalog.addVocabulary(tx, subject, v.vocabularyInput.parse(req.body)), 201))
  r.get('/vocabulary/:id', handle('board', (req, tx, subject) =>
    catalog.entryDetails(tx, subject, key(req), v.language.parse(req.query).locale ?? 'en')))
  r.patch('/vocabulary/:id', handle('board', (req, tx, subject) => catalog.editVocabulary(tx, subject, key(req), v.vocabularyInput.parse(req.body))))
  r.post('/categories/:id/entries', handle('board', (req, tx, subject) =>
    catalog.setMembership(tx, subject, key(req), v.membership.parse(req.body).entryId, true), 204))
  r.delete('/categories/:id/entries/:entry', handle('board', (req, tx, subject) =>
    catalog.setMembership(tx, subject, key(req), v.id.parse(req.params.entry), false), 204))
  r.get('/phrases', handle('owner', (req, tx, subject) => personal.phrases(tx, subject, v.page.parse(req.query))))
  r.post('/phrases', handle('owner', (req, tx, subject) => personal.savePhrase(tx, subject, v.phraseInput.parse(req.body)), 201))
  r.get('/phrases/:id', handle('owner', (req, tx, subject) => personal.phrase(tx, subject, key(req))))
  r.patch('/phrases/:id', handle('owner', (req, tx, subject) => {
    const { revision, ...input } = v.phraseEdit.parse(req.body)
    return personal.changePhrase(tx, subject, key(req), revision, input)
  }))
  r.delete('/phrases/:id', handle('owner', (req, tx, subject) => personal.changePhrase(tx, subject, key(req), v.revisionInput.parse(req.body).revision), 204))
  r.get('/favorites', handle('owner', (req, tx, subject) => {
    const query = v.page.extend({ locale: v.locale.default('en') }).parse(req.query)
    return personal.favorites(tx, subject, query, query.locale)
  }))
  r.post('/favorites', handle('owner', (req, tx, subject) => {
    const { position, entryId } = v.favoriteInput.parse(req.body)
    return personal.addFavorite(tx, subject, entryId, position)
  }))
  r.get('/favorites/:id', handle('owner', (req, tx, subject) => personal.favorite(tx, subject, key(req))))
  r.patch('/favorites/:id', handle('owner', (req, tx, subject) => personal.orderFavorite(tx, subject, key(req), v.favoriteOrder.parse(req.body).position)))
  r.delete('/favorites/:id', handle('owner', (req, tx, subject) => personal.removeFavorite(tx, subject, key(req)), 204))
  return r
}
