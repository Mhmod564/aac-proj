import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import request from 'supertest'
import { pino } from 'pino'
import { connectDatabase } from '../dist/src/infrastructure/database.js'
import { createApp } from '../dist/src/app.js'
import { authService } from '../dist/src/modules/auth/service.js'

const url = new URL(process.env.DATABASE_URL)
assert.match(url.pathname, /^\/aac_phase4_test_[0-9_]+$/)
assert.equal(url.username, 'aac_app')
const database = connectDatabase(url.href)
after(() => database.close())
const db = database.prisma
const origin = 'https://aac.test'
const marker = 'secret synthetic password marker'
const code = () => randomBytes(32).toString('base64url')
let logs = ''
const logger = pino({}, { write: line => { logs += line } })
const service = authService(db, randomBytes(32).toString('hex'))
const app = createApp({ database: database.ready, cache: async () => 'unavailable', draining: () => false },
  logger, { service, origin })
const api = request(app)
const auth = '/api/v1/auth/'
const users = '/api/v1/users/'
function write(method, route, cookies = '') {
  return api[method](route).set('Origin', origin).set('X-AAC-Request', '1').set('Cookie', cookies)
}
function cookies(res) { return res.headers['set-cookie'].map(cookie => cookie.split(';')[0]).join('; ') }
async function account(role = 'AAC_USER') {
  const username = 'test_' + randomBytes(8).toString('hex')
  const recoveryCode = code()
  await write('post', auth+'register').send({ username, recoveryCode, role, password: marker }).expect(204)
  const session = await write('post', auth+'login').send({ username, password: marker }).expect(204)
  for (const cookie of session.headers['set-cookie']) {
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    assert.match(cookie, /SameSite=Strict/)
  }
  const cookie = cookies(session)
  const me = await api.get(users+'me').set('Cookie', cookie).expect(200)
  assert.deepEqual(me.body.roles, [role])
  return { username, recoveryCode, cookie, id: me.body.id }
}

test('registration, browser boundary, invalid credentials, and safe errors', async () => {
  const a = await account()
  await write('post', auth+'register').send({ username: a.username, recoveryCode: code(), password: marker }).expect(204)
  await write('post', auth+'register').send({ username: 'attacker', recoveryCode: code(), password: marker, role: 'ADMIN' }).expect(400)
  const known = await write('post', auth+'login').send({ username: a.username, password: 'invalid' }).expect(401)
  const unknown = await write('post', auth+'login').send({ username: 'unused', password: 'invalid' }).expect(401)
  assert.equal(known.body.error.code, unknown.body.error.code)
  await api.get(users+'me').expect(401)
  await api.post(auth+'logout').set('Origin', origin).set('Cookie', a.cookie).expect(403)
  await write('post', auth+'refresh', a.cookie).set('Origin', 'https://other.test').expect(403)
  const preflight = await api.options(auth+'login').set('Origin', origin).expect(204)
  assert.equal(preflight.headers['access-control-allow-origin'], origin)
  await write('post', auth+'login').send({ username: a.username, password: 'x'.repeat(5000) }).expect(413)
  assert.ok(!logs.includes(marker) && !logs.includes(a.username) && !logs.includes(a.recoveryCode))
  for (const value of a.cookie.split('; ')) assert.ok(!logs.includes(value.split('=')[1]))
})

test('concurrent refresh and replay revoke the whole family, independent sessions survive', async () => {
  const a = await account()
  const other = cookies(await write('post', auth+'login').send({ username: a.username, password: marker }).expect(204))
  const results = await Promise.all([write('post', auth+'refresh', a.cookie), write('post', auth+'refresh', a.cookie)])
  assert.deepEqual(results.map(x => x.status).sort(), [204,401])
  const rotated = cookies(results.find(x => x.status === 204))
  assert.notEqual(rotated, a.cookie)
  for (const cookie of [a.cookie, rotated]) {
    await api.get(users+'me').set('Cookie', cookie).expect(401)
    await write('post', auth+'refresh', cookie).expect(401)
  }
  const replacement = cookies(await write('post', auth+'refresh', other).expect(204))
  await api.get(users+'me').set('Cookie', replacement).expect(200)
  await write('post', auth+'logout', replacement).expect(204)
  await api.get(users+'me').set('Cookie', replacement).expect(401)
  await write('post', auth+'refresh', replacement).expect(401)
})

test('single-use recovery changes the password and revokes earlier sessions', async () => {
  const a = await account()
  const next = code()
  const reset = { username: a.username, recoveryCode: a.recoveryCode, newPassword: marker+' new', newRecoveryCode: next }
  await write('post', auth+'password-reset').send({ ...reset, username: 'absent' }).expect(204)
  await write('post', auth+'password-reset').send({ ...reset, recoveryCode: code() }).expect(204)
  await api.get(users+'me').set('Cookie', a.cookie).expect(200)
  await write('post', auth+'password-reset').send(reset).expect(204)
  await write('post', auth+'password-reset').send({ ...reset, newPassword: marker }).expect(204)
  await write('post', auth+'refresh', a.cookie).expect(401)
  await api.get(users+'me').set('Cookie', a.cookie).expect(401)
  await write('post', auth+'login').send({ username: a.username, password: marker }).expect(401)
  await write('post', auth+'login').send({ username: a.username, password: reset.newPassword }).expect(204)
})

test('owner-scoped board reads and edits require live accepted grants', async () => {
  const owner = await account()
  const stranger = await account()
  await db.userRole.create({ data: { userId: stranger.id, role: 'ADMIN' } })
  const board = await db.communicationBoard.create({ data: { ownerId: owner.id, title: 'Fixture', locale: 'he', direction: 'RTL', rows: 1, columns: 2 } })
  const resource = users+owner.id+'/boards/'+board.id
  const grants = users+owner.id+'/grants'
  await api.get(resource).expect(401)
  await api.get(resource).set('Cookie', owner.cookie).expect(200)
  await api.get(resource).set('Cookie', stranger.cookie).expect(404)
  await api.get(users+stranger.id+'/boards/'+board.id).set('Cookie', stranger.cookie).expect(404)
  for (const [role, level] of [['CAREGIVER','VIEW'], ['THERAPIST','EDIT']]) {
    const delegate = await account(role)
    const invite = { delegateId: delegate.id, delegateRole: role, level }
    await write('post', grants, stranger.cookie).send(invite).expect(404)
    const { body: grant } = await write('post', grants, owner.cookie).send(invite).expect(201)
    const path = grants+'/'+grant.id
    await api.get(resource).set('Cookie', delegate.cookie).expect(404)
    await write('post', path+'/accept', stranger.cookie).expect(404)
    await write('post', path+'/accept', delegate.cookie).expect(204)
    await api.get(resource).set('Cookie', delegate.cookie).expect(200)
    const update = { title: 'Edit', revision: 1 }
    await write('patch', resource, delegate.cookie).send(update).expect(level === 'EDIT' ? 200 : 404)
    if (level === 'EDIT') await write('patch', resource, delegate.cookie).send(update).expect(409)
    await write('delete', path, delegate.cookie).expect(404)
    await write('delete', path, owner.cookie).expect(204)
    await api.get(resource).set('Cookie', delegate.cookie).expect(404)
    await write('patch', resource, delegate.cookie).send(update).expect(404)
  }
})

test('expired grants and disabled assignments cannot authorize a board read', async () => {
  const owner = await account()
  const delegate = await account('CAREGIVER')
  const board = await db.communicationBoard.create({data:{ ownerId:owner.id, title:'Test', locale:'en', direction:'LTR', rows:1, columns:1 }})
  const resource = users+owner.id+'/boards/'+board.id
  const data = { subjectId: owner.id, delegateId: delegate.id, delegateRole: 'CAREGIVER', level: 'VIEW' }
  const past = milliseconds => new Date(Date.now() - milliseconds)
  const expired = await db.careGrant.create({ data: { ...data, createdAt:past(60000), acceptedAt:past(40000), expiresAt:past(20000) } })
  await api.get(resource).set('Cookie', delegate.cookie).expect(404)
  await db.careGrant.update({where:{id:expired.id},data:{revokedAt:new Date()}})
  await db.careGrant.create({data:{...data, createdAt:past(1000),acceptedAt:new Date()}})
  await db.userRole.update({where:{userId_role:{userId:delegate.id,role:'CAREGIVER'}},data:{disabledAt:new Date()}})
  await api.get(resource).set('Cookie', delegate.cookie).expect(404)
})

test('expired families and unauthenticated refresh attempts fail closed', async () => {
  const a = await account()
  await write('post', auth+'refresh', '__Host-aac-refresh='+code()).expect(401)
  await api.get(users+'me').set('Cookie', a.cookie).expect(200)
  await db.authSession.updateMany({where:{userId:a.id},data:{expiresAt:new Date(Date.now()-1000)}})
  await api.get(users+'me').set('Cookie', a.cookie).expect(401)
  await write('post', auth+'refresh', a.cookie).expect(401)
})

test('PostgreSQL persists login throttles during cache outage', async () => {
  const username = 'limited_account'
  for (let i=0; i<12; i++) await write('post', auth+'login').send({ username, password:'invalid' }).expect(401)
  const denied = await write('post', auth+'login').send({ username, password:'invalid' }).expect(429)
  assert.equal(denied.headers['retry-after'], '600')
})
