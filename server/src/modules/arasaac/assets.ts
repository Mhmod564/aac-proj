import { createHash } from 'node:crypto'
import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'

export const providerName = 'ARASAAC'
export const licenseUrl = 'https://creativecommons.org/licenses/by-nc-sa/4.0/'
export const permittedPicture = { OR: [
  { source: { not: providerName } },
  { source: providerName, ownerId: null, asset: { is: { approvedAt: { not: null } } } },
] }
export async function publicImage(tx: Tx, id: string) {
  // The runtime role also has a row policy binding the approved asset to its published target.
  const rows = await tx.$queryRaw<{content:Uint8Array, sha256:string}[]>`SELECT a.content,a.sha256
    FROM pictogram_assets a JOIN pictograms p ON p.id=a.pictogram_id
    JOIN vocabulary_entries e ON e.id=a.entry_id AND e.pictogram_id=p.id
    WHERE p.id=${id}::uuid AND p.owner_id IS NULL AND p.source='ARASAAC' AND p.sha256=a.sha256
      AND a.approved_at IS NOT NULL AND e.owner_id IS NULL AND e.published
      AND EXISTS (SELECT FROM vocabulary_translations t WHERE t.entry_id=e.id)`
  const row = rows[0]
  if (!row) throw missing()
  const bytes = Buffer.from(row.content)
  if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw Error('Stored image integrity failure')
  return bytes
}
