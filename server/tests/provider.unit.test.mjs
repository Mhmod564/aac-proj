import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { arasaacProvider } from '../dist/src/modules/arasaac/provider.js'
import { validatePng, maxAssetBytes } from '../dist/src/modules/arasaac/png.js'
import { png, record, json } from './provider-fixtures.mjs'

test('search and lookup select provider fields, supported locale and a fixed destination',async () => {
  const requests=[]
  const client=arasaacProvider(async (url,options)=>{
    requests.push(url)
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    const row=record(123,['ماء'])
    return json(url.pathname.includes('/search/')?[row,{...row,sex:true}]:row)
  })
  assert.deepEqual(await client.search('ar','ماء'),[{providerId:123,labels:['ماء']}])
  assert.deepEqual(await client.lookup('ar',123),['ماء'])
  assert.ok(requests.every(url=>url.origin==='https://api.arasaac.org'))
  assert.equal(decodeURIComponent(requests[0].pathname),'/v1/pictograms/ar/search/ماء')
  for(const value of ['https://other.invalid','..','a/b','a?b','x'.repeat(65)]) await assert.rejects(client.search('en',value))
  await assert.rejects(client.lookup('fr',123))
  await assert.rejects(client.image(-2))
  assert.equal(requests.length,2)
})

test('missing words stay absent and malformed metadata fails closed', async ()=>{
  assert.deepEqual(await arasaacProvider(async()=>new Response(null,{status:404})).lookup('he',123),[])
  assert.deepEqual(await arasaacProvider(async()=>json(record(123,[]))).lookup('he',123),[])
  for(const result of [()=>json(record(222,['test'])),()=>json({keywords:[]}),()=>json({...record(123,['test']),violence:true}),
    ()=>new Response('<html>'),()=>new Response('bad',{headers:{'content-type':'application/json'}}),
    ()=>new Response('x'.repeat(131073),{headers:{'content-type':'application/json'}})]) {
    await assert.rejects(arasaacProvider(async()=>result()).lookup('he',123),{reason:'invalid_response'})
  }
})
test('upstream timeout, rate limit, redirect and temporary outage have bounded failure behavior',async ()=>{
  const limited=arasaacProvider(async()=>new Response(null,{status:429,headers:{'retry-after':'120'}}))
  await assert.rejects(limited.search('en','water'),{reason:'rate_limited',retryAfterSeconds:120})
  for(const status of [302,503]) {
    await assert.rejects(arasaacProvider(async()=>new Response(null,{status})).lookup('en',123),{reason:'unavailable'})
  }
  const slow=arasaacProvider(async (_url,options)=>{await delay(200,undefined,{signal:options.signal});return json({})},10)
  await assert.rejects(slow.lookup('en',123),{reason:'timeout'})
})
test('PNG profile checks MIME, length, CRC, bounded raster data and the final image boundary',async ()=>{
  const bytes=png()
  const image=arasaacProvider(async url=>{
    assert.equal(url.href,'https://static.arasaac.org/pictograms/123/123_300.png')
    return new Response(bytes,{headers:{'content-type':'image/png'}})
  })
  assert.deepEqual(await image.image(123),bytes)
  const corrupt=Buffer.from(bytes)
  corrupt[40]^=1
  for(const bad of [corrupt,bytes.subarray(0,40),Buffer.concat([bytes,Buffer.from('x')]),png(0,301),
    png(0,1,Buffer.alloc(20000)),png(0,1,Buffer.from([9,0])),Buffer.alloc(maxAssetBytes+1)]) {
    assert.throws(()=>validatePng(bad))
  }
  for(const response of [()=>new Response(bytes,{headers:{'content-type':'image/svg+xml'}}),
    ()=>new Response('garbage',{headers:{'content-type':'image/png'}})]) {
    await assert.rejects(arasaacProvider(async()=>response()).image(123),{reason:'invalid_response'})
  }
})
