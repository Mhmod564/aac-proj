import { argon2, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { z } from 'zod'

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly currentRevision?: number) { super(code) }
}
export const unauthorized = () => new ApiError(401, 'UNAUTHENTICATED')
export const missing = () => new ApiError(404, 'NOT_FOUND')
export const accessSeconds = 300
export const sessionSeconds = 7 * 24 * 60 * 60
export const secretToken = () => randomBytes(32).toString('base64url')
export const digest = (secret: string) => createHash('sha256').update(secret).digest('hex')
const phcPrefix = '$argon2id$v=19$m=19456,t=2,p=1$'
const dummy = phcPrefix + Buffer.alloc(16).toString('base64') + '$' + Buffer.alloc(32).toString('base64')
let activeHashes = 0

async function derive(password: string, nonce: Buffer): Promise<Buffer> {
  if (activeHashes >= 8) throw new ApiError(429, 'RATE_LIMITED')
  activeHashes++
  try {
    return await new Promise<Buffer>((resolve, reject) => argon2('argon2id', {
      message: password, nonce, memory: 19456, passes: 2, parallelism: 1, tagLength: 32,
    }, (err, hash) => err ? reject(err) : resolve(hash)))
  } finally { activeHashes-- }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const hash = await derive(password, salt)
  return phcPrefix + salt.toString('base64').replace(/=+$/, '') + '$' + hash.toString('base64').replace(/=+$/, '')
}

export async function verifyPassword(password: string, stored = dummy) {
  if (!stored.startsWith(phcPrefix)) return false
  const [salt, hash] = stored.slice(phcPrefix.length).split('$')
  const actual = await derive(password, Buffer.from(salt, 'base64'))
  const expected = Buffer.from(hash, 'base64')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

const claims = z.object({ sub: z.uuid(), sid: z.uuid() })
export type Principal = z.infer<typeof claims>
export function tokenKeys(secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(secret)) throw Error('Invalid AUTH_SECRET')
  const key = Buffer.from(secret, 'hex')
  return {
    fingerprint(domain: string, value: string) {
      return createHmac('sha256', key).update(domain + '\0' + value).digest('hex')
    },
    sign(actor: Principal) {
      return new SignJWT({ sid: actor.sid }).setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
        .setIssuer('aac-api').setAudience('aac-web').setSubject(actor.sub).setIssuedAt()
        .setExpirationTime(accessSeconds + 's').sign(key)
    },
    async verify(token: string): Promise<Principal> {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], typ: 'at+jwt',
          issuer: 'aac-api', audience: 'aac-web', requiredClaims: ['iat', 'exp'], maxTokenAge: accessSeconds })
        return claims.parse(payload)
      } catch { throw unauthorized() }
    },
  }
}
