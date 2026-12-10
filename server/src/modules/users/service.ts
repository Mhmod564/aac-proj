import type { Principal } from '../auth/security.js'
import { ApiError, missing } from '../auth/security.js'
import type { AuthService } from '../auth/service.js'
import { requireBoardAccess, requireOwner } from './permissions.js'

type Invitation = {
  delegateId: string
  delegateRole: 'CAREGIVER' | 'THERAPIST'
  level: 'VIEW' | 'EDIT'
  expiresAt?: string
}
const boardFields = { id: true, title: true, locale: true, direction: true, rows: true, columns: true, revision: true } as const

export function userService(auth: AuthService) {
  return {
    me(actor: Principal) {
      return auth.authorized(actor, async tx => {
        const roles = await tx.userRole.findMany({ where: { userId: actor.sub, disabledAt: null },
          select: { role: true }, orderBy: { role: 'asc' } })
        return { id: actor.sub, roles: roles.map(row => row.role) }
      })
    },
    boardAccess(actor: Principal, subject: string) {
      return auth.authorized(actor, async tx => ({
        level: await requireBoardAccess(tx, actor.sub, subject, false),
      }))
    },
    board(actor: Principal, subject: string, id: string) {
      return auth.authorized(actor, async tx => {
        await requireBoardAccess(tx, actor.sub, subject, false)
        const result = await tx.communicationBoard.findFirst({ where: { id, ownerId: subject }, select: boardFields })
        if (!result) throw missing()
        return result
      })
    },
    renameBoard(actor: Principal, subject: string, id: string, title: string, revision: number) {
      return auth.authorized(actor, async tx => {
        await requireBoardAccess(tx, actor.sub, subject, true)
        const scope = { id, ownerId: subject }
        const changed = await tx.communicationBoard.updateMany({ where: { ...scope, revision },
          data: { title, revision: { increment: 1 } } })
        if (!changed.count) {
          if (!await tx.communicationBoard.count({ where: scope })) throw missing()
          throw new ApiError(409, 'REVISION_CONFLICT')
        }
        return { revision: revision + 1 }
      })
    },
    invite(actor: Principal, subject: string, invitation: Invitation) {
      return auth.authorized(actor, async tx => {
        requireOwner(actor.sub, subject)
        if (subject === invitation.delegateId || (invitation.expiresAt && Date.parse(invitation.expiresAt) <= Date.now())) {
          throw new ApiError(400, 'INVALID_REQUEST')
        }
        const assignments = await tx.userRole.count({ where: { disabledAt: null, OR: [
          { userId: subject, role: 'AAC_USER' }, { userId: invitation.delegateId, role: invitation.delegateRole },
        ] } })
        if (assignments !== 2) throw missing()
        return tx.careGrant.create({ data: { subjectId: subject, ...invitation }, select: { id: true } })
      })
    },
    accept(actor: Principal, subject: string, grant: string) {
      return auth.authorized(actor, async tx => {
        const count = await tx.$executeRaw`UPDATE care_grants SET accepted_at=clock_timestamp()
          WHERE id=${grant}::uuid AND subject_id=${subject}::uuid AND delegate_id=${actor.sub}::uuid
          AND accepted_at IS NULL AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > clock_timestamp())`
        if (!count) throw missing()
      })
    },
    revoke(actor: Principal, subject: string, grant: string) {
      return auth.authorized(actor, async tx => {
        requireOwner(actor.sub, subject)
        const count = await tx.$executeRaw`UPDATE care_grants SET revoked_at=clock_timestamp()
          WHERE id=${grant}::uuid AND subject_id=${subject}::uuid AND revoked_at IS NULL`
        if (!count) throw missing()
      })
    },
  }
}
