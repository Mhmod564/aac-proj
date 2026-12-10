import type { Locale } from '../../../generated/prisma/client.js'
import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'
import { checkRevision } from './boards.js'
import { entriesById, visible } from './catalog.js'
import { windowOf, type Page } from './validation.js'

const phraseFields = { id: true, text: true, locale: true, revision: true } as const
type PhraseInput = { text: string, locale: Locale }
export async function phrases(tx: Tx, ownerId: string, page: Page) {
  return windowOf(await tx.phrase.findMany({ where: { ownerId }, select: phraseFields, orderBy: { id: 'asc' },
    take: page.limit + 1, skip: page.offset }), page)
}
export async function phrase(tx: Tx, ownerId: string, id: string) {
  const row = await tx.phrase.findFirst({ where: { ownerId, id }, select: phraseFields })
  if (!row) throw missing()
  return row
}
export function savePhrase(tx: Tx, ownerId: string, input: PhraseInput) {
  return tx.phrase.create({ data: { ownerId, ...input }, select: phraseFields })
}
export async function changePhrase(tx: Tx, ownerId: string, id: string, revision: number, input?: PhraseInput) {
  await tx.$queryRaw`SELECT id FROM phrases WHERE owner_id=${ownerId}::uuid AND id=${id}::uuid FOR UPDATE`
  checkRevision((await phrase(tx, ownerId, id)).revision, revision)
  if (input) return tx.phrase.update({ where: { ownerId, id }, data: { ...input, revision: { increment: 1 } }, select: phraseFields })
  await tx.phrase.delete({ where: { ownerId, id } })
}
const favoriteFields = { id: true, position: true, entryId: true, phraseId: true, pictogramId: true } as const
export async function favorites(tx: Tx, ownerId: string, page: Page, locale: Locale) {
  const rows = await tx.favorite.findMany({ where: { ownerId }, select: favoriteFields,
    orderBy: [{ position: 'asc' }, { id: 'asc' }], take: page.limit + 1, skip: page.offset })
  const entries = await entriesById(tx, ownerId, rows.flatMap(row => row.entryId ? [row.entryId] : []), locale)
  return windowOf(rows.map(row => ({ ...row, entry: row.entryId ? entries.get(row.entryId) ?? null : null })), page)
}
export async function addFavorite(tx: Tx, ownerId: string, entryId: string, position: number) {
  if (!await tx.vocabularyEntry.count({ where: { id: entryId, ...visible(ownerId) } })) throw missing()
  await tx.favorite.createMany({ data: [{ ownerId, entryId, position }], skipDuplicates: true })
  return tx.favorite.findUniqueOrThrow({ where: { ownerId_entryId: { ownerId, entryId } }, select: favoriteFields })
}
export async function favorite(tx: Tx, ownerId: string, id: string) {
  const row = await tx.favorite.findFirst({ where: { ownerId, id }, select: favoriteFields })
  if (!row) throw missing()
  return row
}
export async function orderFavorite(tx: Tx, ownerId: string, id: string, position: number) {
  const result = await tx.favorite.updateMany({ where: { ownerId, id }, data: { position } })
  if (!result.count) throw missing()
  return favorite(tx, ownerId, id)
}
export async function removeFavorite(tx: Tx, ownerId: string, id: string) {
  await tx.favorite.deleteMany({ where: { ownerId, id } })
}
