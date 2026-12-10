import test from 'node:test'
import assert from 'node:assert/strict'
import { localize } from '../dist/src/modules/aac/catalog.js'
import { receiptExpiry } from '../dist/src/modules/aac/boards.js'
import { vocabularyInput, boardInput } from '../dist/src/modules/aac/validation.js'

test('fallback keeps label and speech in the same resolved language', () => {
  const rows = [{ locale:'ar', label:'نعم' }, { locale:'he', label:'כן', spokenText:'כן בבקשה' }]
  assert.equal(localize(rows,'en').resolvedLocale, 'ar')
  assert.equal(localize(rows,'ar').spokenText, 'نعم')
  assert.equal(localize(rows,'he').spokenText, 'כן בבקשה')
  assert.equal(localize([], 'en').label, null)
})
test('offline retry horizon rejects expired or future operations', () => {
  const now = Date.now()
  const when = delta => new Date(now+delta).toISOString()
  assert.equal(+receiptExpiry(when(0),now), now+31*86400000)
  assert.throws(() => receiptExpiry(when(-30*86400000),now), /OPERATION_EXPIRED/)
  assert.throws(() => receiptExpiry(when(300001),now), /INVALID_OPERATION_TIME/)
})
test('resource inputs reject owner overrides, unsupported languages and duplicate translations', () => {
  const data = { kind:'CORE', translations:[{locale:'en',label:'x'}] }
  assert.ok(vocabularyInput.safeParse(data).success)
  assert.equal(vocabularyInput.safeParse({...data, translations:[...data.translations,...data.translations]}).success,false)
  assert.equal(vocabularyInput.safeParse({...data,ownerId:'override'}).success,false)
  assert.equal(boardInput.safeParse({title:'X',rows:1,columns:0,locale:'fr',direction:'RTL'}).success,false)
})
