import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { SignJWT } from 'jose'
import { hashPassword, verifyPassword, tokenKeys } from '../dist/src/modules/auth/security.js'

test('Argon2id uses independent salts and verifies passwords', async () => {
  const pass = 'synthetic passphrase'
  const hash = await hashPassword(pass)
  assert.match(hash, /^\$argon2id\$v=19\$/)
  assert.notEqual(hash, await hashPassword(pass))
  assert.equal(await verifyPassword(pass, hash), true)
  assert.equal(await verifyPassword('incorrect', hash), false)
})

test('JWT validation binds signature, expiration, audience, issuer and token type', async () => {
  const secret = randomBytes(32)
  const keys = tokenKeys(secret.toString('hex'))
  const actor = { sub: randomUUID(), sid: randomUUID() }
  const raw = await keys.sign(actor)
  assert.deepEqual(await keys.verify(raw), actor)
  await assert.rejects(tokenKeys(randomBytes(32).toString('hex')).verify(raw))
  for (const [issuer, audience, expiry, type] of [
    ['aac-api','aac-web','-1s','at+jwt'], ['untrusted','aac-web','5m','at+jwt'],
    ['aac-api','other','5m','at+jwt'], ['aac-api','aac-web','5m','JWT'],
  ]) {
    const token = await new SignJWT(actor).setProtectedHeader({ alg: 'HS256', typ: type })
      .setIssuedAt().setIssuer(issuer).setAudience(audience).setExpirationTime(expiry).sign(secret)
    await assert.rejects(keys.verify(token))
  }
})
