import type { Tx } from '../auth/service.js'
import { missing } from '../auth/security.js'

export function requireOwner(actor: string, subject: string) {
  if (actor !== subject) throw missing()
}
export async function requireBoardAccess(tx: Tx, actor: string, subject: string, edit: boolean) {
  if (actor === subject) return 'EDIT' as const
  const grants = await tx.$queryRaw<{level: 'VIEW' | 'EDIT'}[]>`
    SELECT g.level FROM care_grants g
    JOIN user_roles s ON s.user_id=g.subject_id AND s.role=g.subject_role
    JOIN user_roles d ON d.user_id=g.delegate_id AND d.role=g.delegate_role
    WHERE g.subject_id=${subject}::uuid AND g.delegate_id=${actor}::uuid
      AND g.accepted_at IS NOT NULL AND g.accepted_at <= clock_timestamp() AND g.revoked_at IS NULL
      AND (g.expires_at IS NULL OR g.expires_at > clock_timestamp())
      AND s.disabled_at IS NULL AND d.disabled_at IS NULL
      AND (NOT ${edit} OR g.level='EDIT') FOR SHARE OF g,s,d`
  if (!grants.length) throw missing()
  return grants[0].level
}
