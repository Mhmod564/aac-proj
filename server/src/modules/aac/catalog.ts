import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Locale, Prisma } from '../../../generated/prisma/client.js'
import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'
import type { openCatalogCache } from '../../infrastructure/cache.js'
import { categoryInput, vocabularyInput, categoryQuery, vocabularyQuery, windowOf } from './validation.js'

import { permittedPicture, providerName, licenseUrl } from '../arasaac/assets.js'

type Scope = string | null
export type CatalogCache = Pick<ReturnType<typeof openCatalogCache>, 'readThrough'>
export function visible(subject: Scope) {
  const published = { ownerId: null, published: true, translations: { some: {} } }
  return subject ? { OR: [published, { ownerId: subject }] } : published
}
type Translation = { locale: Locale, label: string, spokenText?: string | null }
export function localize(rows: Translation[], requestedLocale: Locale) {
  const priorities = [requestedLocale, 'en', 'ar', 'he']
  const translation = priorities.map(language => rows.find(row => row.locale === language)).find(Boolean)
  return { requestedLocale, resolvedLocale: translation?.locale ?? null, label: translation?.label ?? null,
    spokenText: translation?.spokenText ?? translation?.label ?? null }
}
const pictureSelect = { id: true, source: true, externalId: true, assetKey: true, sha256: true, creator: true,
  rightsHolder: true, license: true, sourceUrl: true, modificationNote: true,
  translations: { select: { locale: true, label: true } } } as const
const entrySelect = { id: true, ownerId: true, kind: true, pictogramId: true,
  translations: { select: { locale: true, label: true, spokenText: true }, orderBy: { locale: 'asc' } } } as const
type Entry = Prisma.VocabularyEntryGetPayload<{select: typeof entrySelect}>
type Picture = Prisma.PictogramGetPayload<{select: typeof pictureSelect}>
function pictureDto({translations, ...metadata}: Picture, language: Locale) {
  return { ...metadata, ...localize(translations, language) }
}
async function localizeEntries(tx: Tx, subject: Scope, rows: Entry[], language: Locale) {
  const ids = [...new Set(rows.flatMap(row => row.pictogramId ? [row.pictogramId] : []))]
  const published = { ownerId: null, entries: { some: visible(null) } }
  // Batch images after translations so related queries run sequentially on the transaction connection.
  const pictures = ids.length ? await tx.pictogram.findMany({ where: { id: { in: ids }, AND: permittedPicture,
    ...(subject ? { OR: [published, { ownerId: subject }] } : published) }, select: pictureSelect }) : []
  const byId = new Map(pictures.map(picture => [picture.id, pictureDto(picture, language)]))
  return rows.map(entry => ({ id: entry.id, scope: entry.ownerId === null ? 'public' : 'personal', kind: entry.kind,
    ...localize(entry.translations, language), pictogram: entry.pictogramId ? byId.get(entry.pictogramId) ?? null : null }))
}
export async function entryDetails(tx: Tx, subject: Scope, id: string, language: Locale) {
  const entry = await tx.vocabularyEntry.findFirst({ where: { id, ...visible(subject) }, select: entrySelect })
  if (!entry) throw missing()
  const categories = await tx.categoryEntry.findMany({ where: { entryId: id, category: visible(subject) },
    orderBy: { categoryId: 'asc' }, select: { categoryId: true } })
  const [dto] = await localizeEntries(tx, subject, [entry], language)
  return { ...dto, translations: entry.translations, categoryIds: categories.map(row => row.categoryId) }
}
export async function entriesById(tx: Tx, subject: Scope, ids: string[], language: Locale) {
  const rows = await tx.vocabularyEntry.findMany({ where: { ...visible(subject), id: { in: ids } }, select: entrySelect })
  const localized = await localizeEntries(tx, subject, rows, language)
  return new Map(localized.map(row => [row.id, row]))
}
export function vocabularyFilter(subject: Scope, query: z.infer<typeof vocabularyQuery>) {
  const { q, kind, categoryId } = query
  const term = q?.replace(/[\\%_]/g, '\\$&')
  return { ...visible(subject), kind,
    ...(categoryId && { categories: { some: { categoryId, category: visible(subject) } } }),
    ...(term && { AND: { translations: { some: { label: { contains: term, mode: 'insensitive' } } } } }),
  } satisfies Prisma.VocabularyEntryWhereInput
}
export async function vocabulary(tx: Tx, subject: Scope, query: z.infer<typeof vocabularyQuery>) {
  const { locale, offset, limit } = query
  const rows = await tx.vocabularyEntry.findMany({ where: vocabularyFilter(subject,query), select: entrySelect,
    orderBy: { id:'asc' }, skip:offset, take:limit+1 })
  return windowOf(await localizeEntries(tx, subject, rows, locale), query)
}
export async function categories(tx: Tx, subject: Scope, query: z.infer<typeof categoryQuery>) {
  const rows = await tx.category.findMany({ where: { ...visible(subject), parentId: query.parentId === 'root' ? null : query.parentId },
    select: { id: true, parentId: true, ownerId: true, translations: { select: { locale: true, label: true } } },
    orderBy: { id: 'asc' }, skip: query.offset, take: query.limit + 1 })
  return windowOf(rows.map(row => ({ id: row.id, parentId: row.parentId, scope: row.ownerId ? 'personal' : 'public',
    ...localize(row.translations, query.locale) })), query)
}
export async function addCategory(tx: Tx, subject: string, body: z.infer<typeof categoryInput>) {
  if (body.parentId && !await tx.category.count({ where: { id: body.parentId, ...visible(subject) } })) throw missing()
  return tx.category.create({ data: { ownerId: subject, parentId: body.parentId,
    translations: { create: body.translations } }, select: { id: true } })
}
export async function addVocabulary(tx: Tx, subject: string, body: z.infer<typeof vocabularyInput>) {
  await checkReferences(tx, subject, body)
  return tx.vocabularyEntry.create({ data: { ownerId: subject, kind: body.kind, pictogramId: body.pictogramId,
    translations: { create: body.translations }, categories: { create: body.categoryIds.map(categoryId => ({ categoryId })) } },
    select: { id: true } })
}
async function checkReferences(tx: Tx, subject: string, body: z.infer<typeof vocabularyInput>) {
  // Public categories cannot acquire private membership rows.
  if (body.categoryIds.length !== await tx.category.count({ where: { id: { in: body.categoryIds }, ownerId: subject } })) throw missing()
  if (body.pictogramId && !await tx.pictogram.count({ where: { id: body.pictogramId, AND: permittedPicture, OR: [
    { ownerId: subject }, { ownerId: null, entries: { some: visible(null) } },
  ] } })) throw missing()
}
export async function editVocabulary(tx: Tx, subject: string, id: string, body: z.infer<typeof vocabularyInput>) {
  const locked = await tx.$queryRaw<{id:string}[]>`SELECT id FROM vocabulary_entries WHERE owner_id=${subject}::uuid AND id=${id}::uuid FOR UPDATE`
  if (!locked.length) throw missing()
  await checkReferences(tx, subject, body)
  await tx.vocabularyTranslation.deleteMany({ where: { entryId: id } })
  await tx.categoryEntry.deleteMany({ where: { entryId: id } })
  return tx.vocabularyEntry.update({ where: { id, ownerId: subject },
    data: { kind: body.kind, pictogramId: body.pictogramId ?? null, translations: { create: body.translations },
      categories: { create: body.categoryIds.map(categoryId => ({ categoryId })) } }, select: { id: true } })
}
export async function setMembership(tx: Tx, subject: string, categoryId: string, entryId: string, add: boolean) {
  if (!await tx.category.count({ where: { id: categoryId, ownerId: subject } }) ||
      !await tx.vocabularyEntry.count({ where: { ...visible(subject), id: entryId } })) throw missing()
  if (add) await tx.categoryEntry.createMany({ data: [{ categoryId, entryId }], skipDuplicates: true })
  else await tx.categoryEntry.deleteMany({ where: { categoryId, entryId } })
}
export const cachedPicture = z.strictObject({ id: z.uuid(), source: z.string(), externalId: z.string().nullable(),
  assetKey: z.string(), sha256: z.string(), creator: z.string(), rightsHolder: z.string(), license: z.string(),
  sourceUrl: z.string().nullable(), modificationNote: z.string().nullable(), requestedLocale: z.enum(['ar','he','en']),
  resolvedLocale: z.enum(['ar','he','en']).nullable(), label: z.string().nullable(), spokenText: z.string().nullable() })
export async function assetDescriptor(tx: Tx, cache: CatalogCache, id: string, language: Locale) {
  const picture = await publicPicture(tx,cache,id,language)
  const managed = picture.source === providerName
  return { ...picture, imageUrl: managed ? '/api/v1/public/pictograms/'+id+'/image' : null,
    licenseUrl: managed ? licenseUrl : null,
    attribution: [picture.creator,picture.source,picture.rightsHolder,picture.license,picture.modificationNote].filter(Boolean).join(' · ') }
}
export async function publicPicture(tx: Tx, cache: CatalogCache, id: string, language: Locale) {
  // Authoritative visibility and versions are read in the same snapshot as the cache loader.
  const rows = await tx.$queryRaw<{version: string, labels: string[]}[]>`SELECT current_database() AS db, p.xmin::text AS version, a.xmin::text AS approval,
    ARRAY(SELECT t.id::text || ':' || t.xmin::text FROM pictogram_translations t WHERE t.pictogram_id=p.id ORDER BY t.id) AS labels
    FROM pictograms p LEFT JOIN pictogram_assets a ON a.pictogram_id=p.id WHERE (p.source <> 'ARASAAC' OR a.approved_at IS NOT NULL) AND p.id=${id}::uuid AND p.owner_id IS NULL AND EXISTS
      (SELECT FROM vocabulary_entries e WHERE e.pictogram_id=p.id AND e.owner_id IS NULL AND e.published
       AND EXISTS (SELECT FROM vocabulary_translations t WHERE t.entry_id=e.id))`
  if (!rows.length) throw missing()
  const revision = createHash('sha256').update(JSON.stringify(rows[0])).digest('hex')
  return cache.readThrough({ kind: 'pictogram', revision, id, locale: language }, value => {
    const parsed = cachedPicture.parse(value)
    if (parsed.id !== id || parsed.requestedLocale !== language) throw Error('Invalid cache entry')
    return parsed
  }, async () => pictureDto(await tx.pictogram.findUniqueOrThrow({ where: { id }, select: pictureSelect }), language))
}
