import { z } from 'zod'

export const id = z.uuid().toLowerCase()
export const locale = z.enum(['ar', 'he', 'en'])
export const kind = z.enum(['CORE', 'FRINGE'])
const label = z.string().trim().min(1).max(160)
const text = z.string().trim().min(1).max(2000)
const dimension = z.int().min(1).max(32)
const coordinate = z.int().min(0).max(32766)
export const revision = z.int().positive().max(2147483646)
export const page = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
})
export type Page = z.infer<typeof page>
export const language = z.strictObject({ locale: locale.optional() })
export const categoryQuery = page.extend({ locale: locale.default('en'), parentId: z.union([id, z.literal('root')]).optional() })
export const vocabularyQuery = page.extend({ locale: locale.default('en'), categoryId: id.optional(), kind: kind.optional(),
  q: z.string().trim().min(1).max(80).optional() })
const categoryLabel = z.strictObject({ locale, label })
const entryLabel = categoryLabel.extend({ spokenText: text.optional() })
const uniqueLocales = (rows: {locale: string}[]) => new Set(rows.map(row => row.locale)).size === rows.length
export const categoryInput = z.strictObject({ parentId: id.optional(),
  translations: z.array(categoryLabel).min(1).max(3).refine(uniqueLocales) })
export const vocabularyInput = z.strictObject({ kind,
  translations: z.array(entryLabel).min(1).max(3).refine(uniqueLocales),
  categoryIds: z.array(id).max(32).refine(ids => new Set(ids).size === ids.length).default([]),
  pictogramId: id.optional(),
})
export const boardInput = z.strictObject({ title: label, rows: dimension, columns: dimension,
  locale, direction: z.enum(['RTL','LTR']) })
export const copyInput = z.strictObject({ title: label })
export const boardEdit = boardInput.partial().refine(body => Object.keys(body).length > 0)
export const revisionInput = z.strictObject({ revision })
const position = { row: coordinate, column: coordinate }
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('updateBoard'), changes: boardEdit }),
  z.strictObject({ type: z.literal('addTile'), tileId: id, entryId: id, ...position }),
  z.strictObject({ type: z.literal('replaceEntry'), tileId: id, entryId: id }),
  z.strictObject({ type: z.literal('removeTile'), tileId: id }),
  z.strictObject({ type: z.literal('moveTile'), tileId: id, ...position }),
  z.strictObject({ type: z.literal('swapTiles'), tileId: id, otherTileId: id }),
])
export const operation = z.strictObject({ operationId: id, issuedAt: z.iso.datetime(), baseRevision: revision, action })
export type BoardOperation = z.infer<typeof operation>
export const phraseInput = z.strictObject({ locale, text })
export const phraseEdit = phraseInput.extend({ revision })
export const favoriteOrder = z.strictObject({ position: z.int().min(0).max(2147483647) })
export const membership = z.strictObject({ entryId: id })
export const favoriteInput = z.strictObject({ entryId: id, position: favoriteOrder.shape.position.default(0) })
export function windowOf<T>(rows: T[], {limit, offset}: Page) {
  return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
}
