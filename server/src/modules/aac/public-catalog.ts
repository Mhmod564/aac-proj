import { createHash } from 'node:crypto'
import { z } from 'zod'
import { Prisma, type Locale } from '../../../generated/prisma/client.js'
import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'
import { cachedPicture, entriesById, entryDetails, vocabularyFilter, type CatalogCache } from './catalog.js'
import { id, kind, locale, vocabularyQuery, windowOf } from './validation.js'

const entry = z.strictObject({ id, scope:z.literal('public'), kind, requestedLocale:locale, resolvedLocale:locale.nullable(),
  label:z.string().nullable(), spokenText:z.string().nullable(), pictogram:cachedPicture.nullable() })
const detail = entry.extend({ categoryIds:z.array(id), translations:z.array(z.strictObject({locale,label:z.string(),spokenText:z.string().nullable()})) })
const page = z.strictObject({ items:z.array(entry).max(100), nextOffset:z.int().nullable() })

// Use one repeatable-read snapshot for visibility, the dependency token and the miss loader.
// A page is bounded before collecting versions. Searches and private category IDs never enter Redis.
async function revision(tx: Tx, ids: string[], includeCategories: boolean) {
  const values = Prisma.join(ids.map(value => Prisma.sql`${value}::uuid`))
  const categories = includeCategories ? Prisma.sql`ARRAY(SELECT c.id::text FROM category_entries ce
    JOIN categories c ON c.id=ce.category_id WHERE ce.entry_id=e.id AND c.owner_id IS NULL AND c.published
      AND EXISTS (SELECT FROM category_translations ct WHERE ct.category_id=c.id) ORDER BY c.id)` : Prisma.sql`NULL::text[]`
  const rows = await tx.$queryRaw<{id:string}[]>`SELECT current_database() AS db, e.id, e.xmin::text AS word,
    ARRAY(SELECT t.id::text || ':' || t.xmin::text FROM vocabulary_translations t WHERE t.entry_id=e.id ORDER BY t.id) AS labels,
    p.id AS picture, p.xmin::text AS picture_version, a.xmin::text AS approval_version,
    ARRAY(SELECT t.id::text || ':' || t.xmin::text FROM pictogram_translations t WHERE t.pictogram_id=p.id ORDER BY t.id) AS picture_labels,
    ${categories} AS categories
    FROM vocabulary_entries e LEFT JOIN pictograms p ON p.id=e.pictogram_id AND p.owner_id IS NULL
    LEFT JOIN pictogram_assets a ON a.pictogram_id=p.id
    WHERE e.id IN (${values}) AND e.owner_id IS NULL AND e.published
      AND EXISTS (SELECT FROM vocabulary_translations t WHERE t.entry_id=e.id)
    ORDER BY e.id`
  if (rows.length !== ids.length) throw missing()
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex')
}
export async function publicWord(tx: Tx, cache: CatalogCache, wordId: string, language: Locale) {
  const stamp = await revision(tx,[wordId],true)
  return cache.readThrough({kind:'vocabulary',revision:stamp,id:'entry-'+wordId,locale:language}, value => {
    const result = detail.parse(value)
    if (result.id !== wordId || result.requestedLocale !== language) throw Error('Invalid public entry')
    return result
  }, async () => detail.parse(await entryDetails(tx,null,wordId,language)))
}
export async function publicVocabulary(tx: Tx, cache: CatalogCache, query: z.infer<typeof vocabularyQuery>) {
  const rows = await tx.vocabularyEntry.findMany({where:vocabularyFilter(null,query),select:{id:true},
    orderBy:{id:'asc'},skip:query.offset,take:query.limit+1})
  const {items,nextOffset} = windowOf(rows,query)
  if (!items.length) return {items:[],nextOffset}
  const ids = items.map(row=>row.id)
  const stamp = await revision(tx,ids,false)
  return cache.readThrough({kind:'vocabulary',revision:stamp,id:'page-'+(nextOffset ?? 'end'),locale:query.locale}, value => {
    const result = page.parse(value)
    if (result.nextOffset !== nextOffset || result.items.length !== ids.length ||
      result.items.some((row,i)=>row.id !== ids[i] || row.requestedLocale !== query.locale)) throw Error('Invalid public page')
    return result
  }, async () => {
    const localized = await entriesById(tx,null,ids,query.locale)
    return page.parse({items:ids.map(id=>localized.get(id)),nextOffset})
  })
}
