import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import request from 'supertest'
import { pino } from 'pino'
import { connectDatabase } from '../dist/src/infrastructure/database.js'
import { openCatalogCache } from '../dist/src/infrastructure/cache.js'
import { createApp } from '../dist/src/app.js'
import { authService } from '../dist/src/modules/auth/service.js'
import { arasaacProvider } from '../dist/src/modules/arasaac/provider.js'
import { stage, publish, withdraw } from '../dist/src/modules/arasaac/import.js'
import { starterWords } from '../dist/src/modules/arasaac/starter.js'
import { json, png, record } from './provider-fixtures.mjs'

const runtimeUrl=new URL(process.env.DATABASE_URL), curatorUrl=new URL(process.env.MIGRATION_DATABASE_URL)
assert.match(runtimeUrl.pathname,/^\/aac_phase6_test_[0-9_]+$/)
assert.equal(curatorUrl.pathname,runtimeUrl.pathname)
assert.equal(curatorUrl.host,runtimeUrl.host)
assert.equal(runtimeUrl.username,'aac_app')
assert.equal(curatorUrl.username,'aac_migrate')
const runtime=connectDatabase(runtimeUrl.href), curator=connectDatabase(curatorUrl.href)
const db=runtime.prisma, admin=curator.prisma
const logger=pino({level:'silent'})
const cache=openCatalogCache(process.env.REDIS_URL,120,logger)
const expected=process.env.EXPECTED_REDIS
assert.ok(['ready','unavailable'].includes(expected))
before(async()=>{
  const deadline=Date.now()+5000
  while(await cache.status()!==expected && Date.now()<deadline) await delay(50)
  assert.equal(await cache.status(),expected)
})
after(async()=>{cache.close(); await runtime.close(); await curator.close()})
const stats={hits:0,loads:0}
const observed={readThrough:(key,decode,load)=>cache.readThrough(key,value=>{
  const dto=decode(value); stats.hits++; return dto
},async()=>{stats.loads++; return load()})}
const service=authService(db,randomBytes(32).toString('hex'))
const api=request(createApp({database:runtime.ready,cache:cache.status,draining:()=>false},logger,
  {service,origin:'https://aac.test'},{db,cache:observed}))
const pub='/api/v1/public'
const yes=starterWords[0]
const bytes=png()
function fixture(word, image=bytes) {
  return arasaacProvider(async url=>{
    if(url.hostname==='static.arasaac.org') return new Response(image,{headers:{'content-type':'image/png'}})
    const language=url.pathname.split('/').at(-2)
    return language==='he' ? new Response(null,{status:404}) : json(record(word.providerId,[word.labels[language]]))
  })
}
const allowed=(word,sha256)=>[{entryId:word.id,providerId:word.providerId,sha256,decision:'Synthetic fixture in disposable database'}]

test('ten stable text entries and the original three physical starter slots survive repeat seeding',async()=>{
  const words=await api.get(pub+'/vocabulary?limit=10').expect(200)
  assert.deepEqual(words.body.items.map(row=>row.id).sort(),starterWords.map(word=>word.id).sort())
  assert.ok(words.body.items.every(row=>row.pictogram===null))
  assert.equal(await db.vocabularyTranslation.count(),30)
  assert.equal((await api.get(pub+'/vocabulary?kind=FRINGE').expect(200)).body.items.length,3)
  for(const locale of ['en','ar','he']){
    const board=await api.get(pub+'/starter-boards/basics?locale='+locale).expect(200)
    assert.deepEqual(board.body.tiles.map(t=>[t.column,t.row,t.entry.id]),starterWords.slice(0,3).map((w,i)=>[i,0,w.id]))
  }
})
test('staging is atomic under failure, concurrency and retries, without changing a personal board',async()=>{
  const owner=await db.user.create({data:{}})
  const board=await db.communicationBoard.create({data:{ownerId:owner.id,title:'Original',locale:'he',direction:'RTL',rows:1,columns:2,
    items:{create:{row:0,column:1,entryId:yes.id}}},include:{items:true}})
  const failed={...fixture(yes),image:async()=>{throw Error('temporary outage')}}
  await assert.rejects(stage(admin,yes.providerId,failed))
  assert.equal(await admin.pictogram.count(),0)
  // Exercise a failure inside the SQL transaction after new pictogram and byte rows have been written.
  const invalidLabel={...fixture(yes),lookup:async l=>[l==='en'?'Yes':'x'.repeat(161)]}
  await assert.rejects(stage(admin,yes.providerId,invalidLabel))
  assert.equal(await admin.pictogram.count(),0)
  assert.equal(await admin.pictogramAsset.count(),0)
  const [first,second]=await Promise.all([stage(admin,yes.providerId,fixture(yes)),stage(admin,yes.providerId,fixture(yes))])
  assert.deepEqual(first,second)
  assert.equal(first.entryId,yes.id)
  assert.equal(await admin.pictogram.count(),1)
  const original=await admin.pictogram.findUniqueOrThrow({where:{id:first.pictogramId}})
  await stage(admin,yes.providerId,fixture(yes))
  assert.deepEqual(await admin.pictogram.findUniqueOrThrow({where:{id:first.pictogramId}}),original)
  assert.equal(await db.pictogramAsset.count(),0)
  await assert.rejects(db.pictogramAsset.updateMany({data:{approvedAt:new Date()}}))
  await assert.rejects(publish(admin,yes.providerId),/No approved release/)
  await assert.rejects(publish(admin,yes.providerId,allowed(yes,'a'.repeat(64))),/does not match/)
  await assert.rejects(stage(admin,yes.providerId,fixture(yes,png(123))),/changed/)
  await assert.rejects(admin.pictogramAsset.update({where:{entryId:yes.id},data:{content:png(123)}}))
  const noImage=await api.get(pub+'/vocabulary/'+yes.id).expect(200)
  assert.equal(noImage.body.pictogram,null)
  await api.get(pub+'/pictograms/'+first.pictogramId).expect(404)
  await api.get(pub+'/pictograms/'+first.pictogramId+'/image').expect(404)
  await publish(admin,yes.providerId,allowed(yes,first.sha256))
  const picture=(await api.get(pub+'/vocabulary/'+yes.id+'?locale=he').expect(200)).body.pictogram
  assert.deepEqual([picture.id,picture.resolvedLocale,picture.label],[first.pictogramId,'en','Yes'])
  assert.equal(picture.externalId,String(yes.providerId))
  assert.equal('imageUrl' in picture,false)
  const descriptor=(await api.get(pub+'/pictograms/'+picture.id+'/asset?locale=he').expect(200)).body
  assert.equal(descriptor.licenseUrl,'https://creativecommons.org/licenses/by-nc-sa/4.0/')
  assert.ok(descriptor.attribution.includes('Sergio Palao'))
  const response=await api.get(descriptor.imageUrl).expect('Content-Type',/image\/png/).expect(200)
  assert.equal(response.headers['cache-control'],'no-store')
  assert.deepEqual(response.body,bytes)
  assert.equal(createHash('sha256').update(response.body).digest('hex'),picture.sha256)
  await withdraw(admin,yes.providerId)
  assert.deepEqual(await db.communicationBoard.findUnique({where:{id:board.id},include:{items:true}}),board)
  assert.equal((await api.get(pub+'/vocabulary/'+yes.id+'?locale=he').expect(200)).body.pictogram,null)
  await api.get(descriptor.imageUrl).expect(404)
  await api.get(pub+'/pictograms/'+picture.id+'/asset').expect(404)
})
test('public cache hits, scope filters, dependency revisions and asset withdrawal follow PostgreSQL',async()=>{
  const word=starterWords[5]
  const staged=await stage(admin,word.providerId,fixture(word))
  await publish(admin,word.providerId,allowed(word,staged.sha256))
  const details=pub+'/vocabulary/'+word.id+'?locale=ar'
  const page=pub+'/vocabulary?q=Water&locale=ar'
  const picture=pub+'/pictograms/'+staged.pictogramId+'?locale=ar'
  const paths=[details,page,picture]
  for(const path of paths) await api.get(path).expect(200)
  const before={...stats}
  for(const path of paths) await api.get(path).expect(200)
  assert.equal(stats.hits-before.hits,expected==='ready'?3:0)
  assert.equal(stats.loads-before.loads,expected==='ready'?0:3)
  await admin.pictogramTranslation.update({where:{pictogramId_locale:{pictogramId:staged.pictogramId,locale:'ar'}},data:{label:'Revised fixture'}})
  assert.equal((await api.get(page)).body.items[0].pictogram.label,'Revised fixture')
  await admin.vocabularyTranslation.update({where:{entryId_locale:{entryId:word.id,locale:'ar'}},data:{label:'Changed word'}})
  assert.equal((await api.get(details)).body.label,'Changed word')
  const group=await admin.category.create({data:{published:true,translations:{create:{locale:'en',label:'Group'}},entries:{create:{entryId:word.id}}}})
  assert.ok((await api.get(details)).body.categoryIds.includes(group.id))
  await admin.category.update({where:{id:group.id},data:{published:false}})
  assert.ok(!(await api.get(details)).body.categoryIds.includes(group.id))
  await admin.vocabularyEntry.update({where:{id:word.id},data:{published:false}})
  await api.get(details).expect(404)
  assert.equal((await api.get(page)).body.items.length,0)
  await api.get(picture).expect(404)
  await api.get(pub+'/pictograms/'+staged.pictogramId+'/image').expect(404)
  await admin.vocabularyEntry.update({where:{id:word.id},data:{published:true}})
  await withdraw(admin,word.providerId)
  assert.equal((await api.get(page)).body.items[0].pictogram,null)
  await api.get(picture).expect(404)
})
test('authenticated personal vocabulary and boards bypass Redis and remain inaccessible to guests',async()=>{
  const name='phase6_fixture',password=randomBytes(20).toString('hex')
  await service.register(name,password,randomBytes(32).toString('base64url'),'AAC_USER')
  const session=await service.login(name,password)
  const {sub:subject}=await service.verify(session.access)
  const personal=await db.vocabularyEntry.create({data:{ownerId:subject,translations:{create:{locale:'en',label:'private fixture'}}}})
  const saved={...stats}
  for(const suffix of ['/vocabulary','/vocabulary/'+personal.id,'/boards','/favorites']){
    const path='/api/v1/subjects/'+subject+suffix
    await api.get(path).set('Cookie','__Host-aac-access='+session.access).expect(200)
    await api.get(path).expect(401)
  }
  await api.get(pub+'/vocabulary/'+personal.id).expect(404)
  assert.deepEqual(stats,saved)
})
