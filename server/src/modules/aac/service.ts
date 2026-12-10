import type { Principal } from '../auth/security.js'
import type { AuthService, Tx } from '../auth/service.js'
import { requireBoardAccess, requireOwner } from '../users/permissions.js'

export function withSubjectAccess<T>(auth: AuthService, actor: Principal, subject: string,
  scope: 'board' | 'owner', write: boolean, work: (tx: Tx) => Promise<T>) {
  return auth.authorized(actor, async tx => {
    if (scope === 'owner') requireOwner(actor.sub, subject)
    else await requireBoardAccess(tx, actor.sub, subject, write)
    return work(tx)
  }, !write)
}
