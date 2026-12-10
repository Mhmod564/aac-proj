import type { Prisma, PrismaClient, Role } from '../../../generated/prisma/client.js'
import { ApiError, digest, hashPassword, secretToken, sessionSeconds, tokenKeys, unauthorized, verifyPassword } from './security.js'
import type { Principal } from './security.js'

export type Tx = Prisma.TransactionClient
export type AuthService = ReturnType<typeof authService>

export async function requireSession(tx: Tx, actor: Principal) {
  const rows = await tx.$queryRaw<{id: string}[]>`
    SELECT id FROM auth_sessions WHERE id=${actor.sid}::uuid AND user_id=${actor.sub}::uuid
      AND revoked_at IS NULL AND expires_at > clock_timestamp() FOR SHARE`
  if (!rows.length) throw unauthorized()
}

async function issueRefresh(tx: Tx, sessionId: string) {
  const token = secretToken()
  await tx.refreshToken.create({ data: { sessionId, digest: digest(token) } })
  return token
}

export function authService(db: PrismaClient, secret: string) {
  const keys = tokenKeys(secret)
  async function exchange(token: string, logout: boolean) {
    const result = await db.$transaction(async tx => {
      const hash = digest(token)
      const rows = await tx.$queryRaw<{id: string, user_id: string}[]>`
        SELECT s.id, s.user_id FROM auth_sessions s JOIN refresh_tokens t ON s.id=t.session_id
        WHERE t.digest=${hash} AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp() FOR UPDATE OF s`
      if (!rows.length) return null
      const { id, user_id: sub } = rows[0]
      // Read consumption after acquiring the family lock, including after a competing rotation.
      const saved = await tx.refreshToken.findUniqueOrThrow({ where: { digest: hash } })
      if (logout || saved.consumedAt) {
        await tx.authSession.update({ where: { id }, data: { revokedAt: new Date() } })
        return null
      }
      await tx.refreshToken.update({ where: { id: saved.id }, data: { consumedAt: new Date() } })
      return { access: await keys.sign({ sub, sid: id }), refresh: await issueRefresh(tx, id) }
    })
    return result
  }
  return {
    verify: keys.verify,
    async limit(scope: string, value: string, maximum: number) {
      const bucket = keys.fingerprint(scope, value)
      // Fixed windows are shared by all replicas. Bound expired-row cleanup per request.
      await db.$executeRaw`DELETE FROM auth_rate_limits WHERE bucket IN (
        SELECT bucket FROM auth_rate_limits WHERE expires_at <= now() LIMIT 64 FOR UPDATE SKIP LOCKED)`
      const rows = await db.$queryRaw<{hits: number}[]>`
        INSERT INTO auth_rate_limits(bucket,hits,expires_at) VALUES (${bucket},1,now()+interval '10 minutes')
        ON CONFLICT(bucket) DO UPDATE SET
          hits=CASE WHEN auth_rate_limits.expires_at <= now() THEN 1 ELSE least(auth_rate_limits.hits+1,${maximum+1}::int) END,
          expires_at=CASE WHEN auth_rate_limits.expires_at <= now() THEN excluded.expires_at ELSE auth_rate_limits.expires_at END
        RETURNING hits`
      if (rows[0].hits > maximum) throw new ApiError(429, 'RATE_LIMITED')
    },
    async register(username: string, password: string, recovery: string, role: Exclude<Role, 'ADMIN'>) {
      const passwordHash = await hashPassword(password)
      try {
        await db.user.create({ data: { roles: { create: { role } }, loginIdentity: { create: {
          username, passwordHash, recoveryDigest: digest(recovery),
        } } } })
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'P2002')) throw error
      }
    },
    async login(username: string, password: string) {
      const identity = await db.loginIdentity.findUnique({ where: { username } })
      const valid = await verifyPassword(password, identity?.passwordHash)
      if (!valid || !identity) throw unauthorized()
      return db.$transaction(async tx => {
        const locked = await tx.$queryRaw<{id:string}[]>`SELECT id FROM login_identities
          WHERE id=${identity.id}::uuid AND password_hash=${identity.passwordHash} FOR SHARE`
        if (!locked.length) throw unauthorized()
        await tx.$executeRaw`DELETE FROM auth_sessions WHERE id IN (SELECT id FROM auth_sessions
          WHERE expires_at <= now() LIMIT 64 FOR UPDATE SKIP LOCKED)`
        const session = await tx.authSession.create({ data: { userId: identity.userId,
          expiresAt: new Date(Date.now() + sessionSeconds * 1000) } })
        return { access: await keys.sign({ sub: identity.userId, sid: session.id }), refresh: await issueRefresh(tx, session.id) }
      })
    },
    async refresh(token: string) {
      const bundle = await exchange(token, false)
      if (!bundle) throw unauthorized()
      return bundle
    },
    async logout(token: string, access: string) {
      if (token) await exchange(token, true)
      const actor = await keys.verify(access).catch(() => null)
      if (actor) await db.authSession.updateMany({ where: { id: actor.sid, userId: actor.sub, revokedAt: null }, data: { revokedAt: new Date() } })
    },
    async recover(username: string, recovery: string, password: string, replacement: string) {
      const passwordHash = await hashPassword(password)
      await db.$transaction(async tx => {
        const rows = await tx.$queryRaw<{user_id: string}[]>`UPDATE login_identities
          SET password_hash=${passwordHash}, recovery_digest=${digest(replacement)}
          WHERE username=${username} AND recovery_digest=${digest(recovery)} RETURNING user_id`
        if (rows.length) await tx.authSession.updateMany({ where: { userId: rows[0].user_id, revokedAt: null }, data: { revokedAt: new Date() } })
      })
    },
    operationDigest: (canonical: string) => keys.fingerprint('aac-board-operation-v1', canonical),
    authorized<T>(actor: Principal, work: (tx: Tx) => Promise<T>, snapshot = false) {
      return db.$transaction(async tx => { await requireSession(tx, actor); return work(tx) },
        snapshot ? { isolationLevel: 'RepeatableRead' } : undefined)
    },
  }
}
