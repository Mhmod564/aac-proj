import type { Locale } from '../../../generated/prisma/client.js'
import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'
import { entriesById } from './catalog.js'

// Published layout for the three rights-cleared text entries in prisma/seed.mjs.
const slots = [
  'a6b94808-c38d-4658-be37-aca057f4a581',
  '434a530c-fecf-4882-a8bf-63703c5af28d',
  '86851e39-7311-4b73-b770-4a8f1a240602',
]
export async function basics(tx: Tx, language: Locale) {
  const entries = await entriesById(tx, null, slots, language)
  if (entries.size !== slots.length) return null
  return { id: 'basics', title: { en: 'Basics', ar: 'أساسيات', he: 'מילים בסיסיות' }[language],
    rows: 1, columns: slots.length, locale: language, direction: 'LTR' as const,
    tiles: slots.map((id, column) => ({ row: 0, column, entry: entries.get(id)! })) }
}
export async function requireBasics(tx: Tx, language: Locale) {
  const result = await basics(tx, language)
  if (!result) throw missing()
  return result
}
