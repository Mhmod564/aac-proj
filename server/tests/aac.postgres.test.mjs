import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import request from 'supertest'
import { pino } from 'pino'
import { createApp } from '../dist/src/app.js'
import { authService } from '../dist/src/modules/auth/service.js'
import { connectDatabase } from '../dist/src/infrastructure/database.js'
import { openCatalogCache } from '../dist/src/infrastructure/cache.js'

const url = new URL(process.env.DATABASE_URL)
assert.match(url.pathname, /^\/aac_phase5_test_[0-9_]+$/)
assert.equal(url.username, 'aac_app')
const database = connectDatabase(url.href)
const db = database.prisma
const messages = []
const logger = pino({}, { write: line => messages.push(line) })
const cache = openCatalogCache(process.env.REDIS_URL, 30, logger)
after(async () => { cache.close(); await database.close() })
const service = authService(db, randomBytes(32).toString('hex'))
const origin = 'https://aac.test'
const api = request(createApp({ database:database.ready, cache:cache.status, draining:()=>false },logger,{service,origin},{db,cache}))
const publicApi = '/api/v1/public'
const yes = 'a6b94808-c38d-4658-be37-aca057f4a581'
const no = '434a530c-fecf-4882-a8bf-63703c5af28d'
async function account(role = 'AAC_USER') {
  const username = 'aac_' + randomBytes(8).toString('hex')
  const secret = randomBytes(24).toString('hex')
  await service.register(username,secret,randomBytes(32).toString('base64url'),role)
  const { access } = await service.login(username,secret)
  const { sub:id } = await service.verify(access)
  return { id, cookie:'__Host-aac-access='+access, path:'/api/v1/subjects/'+id }
}
function call(actor, method, path) {
  return api[method](path).set('Origin',origin).set('X-AAC-Request','1').set('Cookie',actor.cookie)
}
const metadata = { title:'Test board', direction:'RTL', locale:'he', rows:2, columns:3 }
async function board(actor) {
  const result = await call(actor,'post',actor.path+'/boards').send(metadata).expect(201)
  return actor.path+'/boards/'+result.body.id
}
const command = (baseRevision,action) => ({ operationId:randomUUID(),issuedAt:new Date().toISOString(),baseRevision,action })

test('guest starter, personal copy, independent duplicate and scoped board lifecycle', async () => {
  const starter = (await api.get(publicApi+'/starter-boards/basics?locale=ar').expect(200)).body
  assert.deepEqual(starter.tiles.map(t=>t.entry.label),['نعم','لا','مساعدة'])
  assert.equal((await api.get(publicApi+'/starter-boards').expect(200)).body.items.length,1)
  const a = await account(), b = await account()
  const { body:copy } = await call(a,'post',a.path+'/starter-boards/basics/copy').send({title:'My words',locale:'ar'}).expect(201)
  const path = a.path+'/boards/'+copy.id
  await api.get(path).expect(401)
  await call(b,'get',path).expect(404)
  await call(b,'get',b.path+'/boards/'+copy.id).expect(404)
  const tiles = (await call(a,'get',path+'?locale=he').expect(200)).body.tiles
  assert.deepEqual(tiles.map(t=>t.entry.label),['כן','לא','עזרה'])
  assert.deepEqual(tiles.map(t=>t.column),[0,1,2])
  const { body:duplicate } = await call(a,'post',path+'/duplicate').send({title:'Independent'}).expect(201)
  const cloned = (await call(a,'get',a.path+'/boards/'+duplicate.id).expect(200)).body
  assert.deepEqual(cloned.tiles.map(t=>t.entryId),tiles.map(t=>t.entryId))
  assert.ok(cloned.tiles.every((t,i)=>t.id !== tiles[i].id))
  const list = await call(a,'get',a.path+'/boards?limit=1').expect(200)
  assert.equal(list.body.nextOffset,1)
  await call(a,'patch',path).send({revision:1,changes:{columns:1}}).expect(409)
  await call(a,'patch',path).send({revision:1,changes:{rows:2,title:'My board'}}).expect(200)
  await call(a,'delete',path).send({revision:1}).expect(409)
  await call(a,'delete',path).send({revision:2}).expect(204)
  await call(a,'get',path).expect(404)
  await call(a,'post',a.path+'/boards').send({...metadata, ownerId:b.id}).expect(400)
})

test('atomic tile edits, replay races, conflict details and rollback', async () => {
  const a = await account(), path = await board(a)
  const send = op => call(a,'post',path+'/operations').send(op)
  const first = randomUUID(), second = randomUUID()
  const add = command(1,{type:'addTile',tileId:first,entryId:yes,row:0,column:0})
  const responses = await Promise.all([send(add),send(add)])
  assert.deepEqual(responses.map(r=>[r.status,r.body.revision]),[[200,2],[200,2]])
  await send({...add,action:{...add.action,entryId:no}}).expect(409)
  const addSecond = command(2,{type:'addTile',tileId:second,entryId:no,row:0,column:1})
  await send({...addSecond,action:{...addSecond.action,column:0}}).expect(409)
  await send({...addSecond,action:{...addSecond.action,column:3}}).expect(400)
  await send(addSecond).expect(200)
  await send(command(3,{type:'swapTiles',tileId:first,otherTileId:second})).expect(200)
  const original = (await call(a,'get',path+'?locale=en').expect(200)).body
  const translated = (await call(a,'get',path+'?locale=he').expect(200)).body
  const coords = result => result.tiles.map(({id,row,column})=>[id,row,column])
  assert.deepEqual(coords(original),[[second,0,0],[first,0,1]])
  assert.deepEqual(coords(translated),coords(original))
  const edit = () => send(command(4,{type:'moveTile',tileId:second,row:1,column:2}))
  const race = await Promise.all([edit(),edit()])
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
  assert.equal(race.find(r=>r.status===409).body.error.currentRevision,5)
  await send(command(5,{type:'replaceEntry',tileId:first,entryId:no})).expect(200)
  await send(command(6,{type:'removeTile',tileId:second})).expect(200)
  const another = await board(a)
  await call(a,'post',another+'/operations').send(add).expect(409)
  await send({...command(7,{type:'updateBoard',changes:{direction:'LTR'}}),issuedAt:'2000-01-01T00:00:00Z'}).expect(409)
  assert.equal((await call(a,'get',path)).body.revision,7)
  assert.equal(await db.mutationReceipt.count({where:{actorId:a.id}}),6)
})

test('category hierarchy, multilingual search, fallback, publication and cross-owner filtering', async () => {
  const a = await account(), b = await account()
  const payload = { translations:[{locale:'he',label:'בית'}] }
  const categories = a.path+'/categories'
  const parent = (await call(a,'post',categories).send(payload).expect(201)).body.id
  const child = (await call(a,'post',categories).send({...payload,parentId:parent}).expect(201)).body.id
  assert.deepEqual((await call(a,'get',categories+'?parentId='+parent).expect(200)).body.items.map(x=>x.id),[child])
  await call(b,'post',b.path+'/categories').send({...payload,parentId:parent}).expect(404)
  const privateWord = {kind:'FRINGE',categoryIds:[child],translations:[{locale:'en',label:'%word',spokenText:'private speech'}]}
  const entry = (await call(a,'post',a.path+'/vocabulary').send(privateWord).expect(201)).body.id
  const search = '?locale=ar&kind=FRINGE&categoryId='+child+'&q=%25'
  const { body:{items:[result]} } = await call(a,'get',a.path+'/vocabulary'+search).expect(200)
  assert.deepEqual([result.id,result.label,result.requestedLocale,result.resolvedLocale,result.spokenText],[entry,'%word','ar','en','private speech'])
  for (const path of [b.path+'/vocabulary',publicApi+'/vocabulary']) {
    assert.deepEqual((await call(b,'get',path+search).expect(200)).body.items,[])
  }
  const details = await call(a,'get',a.path+'/vocabulary/'+entry+'?locale=ar').expect(200)
  assert.deepEqual(details.body.categoryIds,[child])
  assert.deepEqual(details.body.translations,privateWord.translations)
  await api.get(publicApi+'/vocabulary/'+entry).expect(404)
  await call(b,'get',b.path+'/vocabulary/'+entry).expect(404)
  assert.equal((await api.get(publicApi+'/vocabulary/'+yes).expect(200)).body.translations.length,3)
  const pathA = await board(a)
  await call(a,'post',pathA+'/operations').send(command(1,{type:'addTile',tileId:randomUUID(),entryId:entry,row:0,column:0})).expect(200)
  const before = (await call(a,'get',pathA).expect(200)).body
  await call(a,'patch',a.path+'/vocabulary/'+entry).send({...privateWord,translations:payload.translations}).expect(200)
  const after = (await call(a,'get',pathA).expect(200)).body
  assert.deepEqual([after.revision,after.tiles[0].id],[before.revision,before.tiles[0].id])
  assert.notEqual(after.contentDigest,before.contentDigest)
  await call(b,'patch',b.path+'/vocabulary/'+entry).send(privateWord).expect(404)
  const membership = categories+'/'+child+'/entries'
  await call(a,'post',membership).send({entryId:yes}).expect(204)
  assert.equal((await call(a,'get',a.path+'/vocabulary?kind=CORE&categoryId='+child)).body.items[0].id,yes)
  await call(a,'delete',membership+'/'+yes).expect(204)
  const draft = await db.vocabularyEntry.create({data:{translations:{create:{locale:'en',label:'hidden-draft'}}}})
  assert.equal((await api.get(publicApi+'/vocabulary?q=hidden-draft').expect(200)).body.items.length,0)
  await call(a,'post',a.path+'/favorites').send({entryId:draft.id}).expect(404)
  const path = await board(b)
  await call(b,'post',path+'/operations').send(command(1,{type:'addTile',tileId:randomUUID(),entryId:entry,row:0,column:0})).expect(404)
  await api.get(publicApi+'/vocabulary?limit=0').expect(400)
  assert.equal((await api.get(publicApi+'/vocabulary?locale=he&kind=CORE&limit=1').expect(200)).body.nextOffset,1)
})

test('VIEW, EDIT, admin, expiry, owner-only phrases and revoked replay', async () => {
  const owner = await account(), viewer = await account('CAREGIVER'), therapist = await account('THERAPIST'), admin = await account()
  await db.userRole.create({data:{userId:admin.id,role:'ADMIN'}})
  const path = await board(owner)
  const op = command(1,{type:'updateBoard',changes:{title:'By delegate'}})
  const access = '/api/v1/users/'+owner.id+'/board-access'
  await call(owner,'get',access).expect(200,{level:'EDIT'})
  await call(admin,'get',access).expect(404)
  await call(admin,'get',path).expect(404)
  for (const [delegate,role,level] of [[viewer,'CAREGIVER','VIEW'],[therapist,'THERAPIST','EDIT']]) {
    const grants = '/api/v1/users/'+owner.id+'/grants'
    const invite = await call(owner,'post',grants).send({delegateId:delegate.id,delegateRole:role,level}).expect(201)
    const grant = grants+'/'+invite.body.id
    await call(delegate,'get',path).expect(404)
    await call(delegate,'get',access).expect(404)
    await call(delegate,'post',grant+'/accept').expect(204)
    await call(delegate,'get',access).expect(200,{level})
    await call(delegate,'get',path).expect(200)
    await call(delegate,'get',owner.path+'/vocabulary').expect(200)
    await call(delegate,'get',owner.path+'/phrases').expect(404)
    await call(delegate,'get',owner.path+'/favorites').expect(404)
    await call(delegate,'post',path+'/operations').send(op).expect(level==='VIEW'?404:200)
    await call(delegate,'post',owner.path+'/categories').send({translations:[{locale:'en',label:'test'}]}).expect(level==='VIEW'?404:201)
    await call(owner,'delete',grant).expect(204)
    await call(delegate,'get',access).expect(404)
    await call(delegate,'post',path+'/operations').send(op).expect(404)
    await call(delegate,'get',path).expect(404)
  }
  const earlier = delta => new Date(Date.now()-delta)
  await db.careGrant.create({data:{subjectId:owner.id,delegateId:viewer.id,delegateRole:'CAREGIVER',level:'EDIT',
    createdAt:earlier(60000),acceptedAt:earlier(45000),expiresAt:earlier(10000)}})
  await call(viewer,'get',access).expect(404)
  await call(viewer,'get',owner.path+'/vocabulary').expect(404)
})

test('explicit phrase CRUD and idempotent organized favorites keep communication out of logs', async () => {
  const a = await account(), b = await account()
  const text = 'private sentence marker'
  assert.equal((await call(a,'get',a.path+'/phrases').expect(200)).body.items.length,0)
  const { body:p } = await call(a,'post',a.path+'/phrases').send({locale:'en',text}).expect(201)
  const path = a.path+'/phrases/'+p.id
  assert.equal((await call(a,'get',path).expect(200)).body.text,text)
  await call(b,'get',b.path+'/phrases/'+p.id).expect(404)
  await call(a,'patch',path).send({revision:1,text:'new',locale:'he'}).expect(200)
  await call(a,'patch',path).send({revision:1,text:'stale',locale:'ar'}).expect(409)
  await call(a,'delete',path).send({revision:2}).expect(204)
  await call(a,'get',path).expect(404)
  const favs = a.path+'/favorites'
  const add = () => call(a,'post',favs).send({entryId:yes,position:2}).expect(200)
  const [x,y] = await Promise.all([add(),add()])
  assert.equal(x.body.id,y.body.id)
  const f = favs+'/'+x.body.id
  await call(a,'get',f).expect(200)
  await call(a,'post',favs).send({entryId:no,position:1}).expect(200)
  assert.deepEqual((await call(a,'get',favs+'?locale=he').expect(200)).body.items.map(v=>v.entry.label),['לא','כן'])
  await call(a,'patch',f).send({position:0}).expect(200)
  assert.equal((await call(a,'get',favs).expect(200)).body.items[0].entryId,yes)
  await call(b,'patch',b.path+'/favorites/'+x.body.id).send({position:4}).expect(404)
  await call(a,'delete',f).expect(204)
  await call(a,'delete',f).expect(204)
  assert.ok(!messages.join('').includes(text))
})

test('pictogram provenance and translation revisions remain current through public cache reads', async () => {
  const p = await db.pictogram.create({data:{source:'fixture',assetKey:'fixture.svg',sha256:'a'.repeat(64),
    creator:'Fixture author',rightsHolder:'Fixture author',license:'CC0',translations:{create:{locale:'en',label:'Original'}}}})
  const route = publicApi+'/pictograms/'+p.id+'?locale=he'
  await api.get(route).expect(404)
  const e = await db.vocabularyEntry.create({data:{published:true,pictogramId:p.id,translations:{create:{locale:'en',label:'Fixture'}}}})
  const get = async () => (await api.get(route).expect(200)).body
  assert.equal((await get()).license,'CC0')
  assert.equal((await get()).label,'Original')
  await db.pictogramTranslation.update({where:{pictogramId_locale:{pictogramId:p.id,locale:'en'}},data:{label:'Revised'}})
  assert.equal((await get()).label,'Revised')
  const owner = await account()
  const { body:personal } = await call(owner,'post',owner.path+'/vocabulary').send({kind:'FRINGE',pictogramId:p.id,
    translations:[{locale:'en',label:'personal fixture'}]}).expect(201)
  const details = () => call(owner,'get',owner.path+'/vocabulary/'+personal.id).expect(200)
  assert.equal((await details()).body.pictogram.id,p.id)
  await db.vocabularyEntry.update({where:{id:e.id},data:{published:false}})
  assert.equal((await details()).body.pictogram,null)
  await api.get(route).expect(404)
})
