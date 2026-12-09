import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

import { standaloneDatabase } from './standalone.mjs'

const db = process.env.TEST_DATABASE_URL ? standaloneDatabase() : new PGlite()
const migration = new URL('../prisma/migrations/20261209000100_aac_foundation/migration.sql', import.meta.url)

before(async () => {
  if (!process.env.TEST_DATABASE_URL) await db.exec(await readFile(migration, 'utf8'))
})

after(() => db.close())

async function insertId(sql, params = []) {
  const { rows } = await db.query(sql + ' RETURNING id', params)
  return rows[0].id
}

const user = () => insertId('INSERT INTO users DEFAULT VALUES')
const entry = (owner = null) => insertId('INSERT INTO vocabulary_entries(owner_id) VALUES ($1)', [owner])
const board = (owner) => insertId(
  "INSERT INTO communication_boards(owner_id, title, locale, direction, rows, columns) VALUES ($1, 'Home', 'ar', 'RTL', 1, 2)",
  [owner],
)
const tile = (boardId, entryId, column) => insertId(
  'INSERT INTO board_items(board_id, entry_id, board_rows, board_columns, row, "column") VALUES ($1, $2, 1, 2, 0, $3)',
  [boardId, entryId, column],
)
const picture = (owner) => insertId(
  `INSERT INTO pictograms(owner_id, source, asset_key, sha256, creator, rights_holder, license)
   VALUES ($1, 'fixture', 'symbol', repeat('a', 64), 'Test author', 'Test owner', 'fixture')`, [owner],
)
const expectCode = (query, code) => assert.rejects(query, { code })

test('coordinates survive locale changes, atomic swaps and rejected resizes', async () => {
  const owner = await user()
  const boardId = await board(owner)
  const publicEntry = await entry()
  const first = await tile(boardId, publicEntry, 0)
  const second = await tile(boardId, await entry(owner), 1)
  await expectCode(tile(boardId, publicEntry, 0), '23505')
  await expectCode(tile(boardId, publicEntry, 2), '23514')
  await expectCode(db.query('UPDATE communication_boards SET columns = 1 WHERE id = $1', [boardId]), '23514')
  await db.query("UPDATE communication_boards SET locale = 'en' WHERE id = $1", [boardId])
  const order = async () => (await db.query('SELECT id FROM board_items WHERE board_id = $1 ORDER BY "column"', [boardId])).rows.map(r => r.id)
  assert.deepEqual(await order(), [first, second])
  await db.transaction(async tx => {
    await tx.exec('SET CONSTRAINTS board_item_slot DEFERRED')
    await tx.query('UPDATE board_items SET "column" = 1 WHERE id = $1', [first])
    await tx.query('UPDATE board_items SET "column" = 0 WHERE id = $1', [second])
  })
  assert.deepEqual(await order(), [second, first])
  await db.query('UPDATE communication_boards SET columns = 3 WHERE id = $1', [boardId])
  const sizes = await db.query('SELECT DISTINCT board_columns FROM board_items WHERE board_id = $1', [boardId])
  assert.deepEqual(sizes.rows, [{ board_columns: 3 }])
})

test('boards and categories accept public or own entries and reject foreign references on updates too', async () => {
  const alice = await user()
  const bob = await user()
  const boardId = await board(alice)
  const publicEntry = await entry()
  const privateEntry = await entry(bob)
  const tileId = await tile(boardId, publicEntry, 0)
  await expectCode(tile(boardId, privateEntry, 1), '23514')
  await expectCode(db.query('UPDATE board_items SET entry_id = $2 WHERE id = $1', [tileId, privateEntry]), '23514')
  await expectCode(db.query('UPDATE vocabulary_entries SET owner_id = NULL WHERE id = $1', [privateEntry]), '23514')
  await expectCode(db.query('UPDATE communication_boards SET owner_id = $2 WHERE id = $1', [boardId, bob]), '23514')
  await expectCode(db.query('DELETE FROM vocabulary_entries WHERE id = $1', [publicEntry]), '23503')

  const globalCategory = await insertId('INSERT INTO categories DEFAULT VALUES')
  const personalCategory = await insertId('INSERT INTO categories(owner_id) VALUES ($1)', [bob])
  const add = (category, value) => db.query('INSERT INTO category_entries(category_id, entry_id) VALUES ($1, $2)', [category, value])
  await add(personalCategory, privateEntry)
  await add(personalCategory, publicEntry)
  await expectCode(add(globalCategory, privateEntry), '23514')
  await expectCode(add(globalCategory, randomUUID()), '23503')
})

test('a vocabulary entry preserves three independent labels and spoken forms', async () => {
  const id = await entry()
  const labels = [['ar', 'ماء', 'أريد ماء'], ['he', 'מים', 'אני רוצה מים'], ['en', 'Water', 'I want water']]
  const add = ([locale, label, speech]) => db.query(
    'INSERT INTO vocabulary_translations(entry_id, locale, label, spoken_text) VALUES ($1, $2, $3, $4)', [id, locale, label, speech],
  )
  for (const row of labels) await add(row)
  const saved = await db.query('SELECT locale, label, spoken_text FROM vocabulary_translations WHERE entry_id = $1 ORDER BY locale', [id])
  assert.deepEqual(saved.rows.map(r => [r.locale, r.label, r.spoken_text]), labels)
  await expectCode(add(labels[0]), '23505')
  await expectCode(add(['fr', 'Eau', 'Eau']), '22P02')
})

test('favorites have one accessible target and private pictograms cannot enter public vocabulary', async () => {
  const alice = await user()
  const bob = await user()
  const privateImage = await picture(bob)
  const publicImage = await picture(null)
  const phrase = await insertId("INSERT INTO phrases(owner_id, locale, text) VALUES ($1, 'en', 'Hello')", [alice])
  const favorite = (owner, phraseId, pictureId) => db.query(
    'INSERT INTO favorites(owner_id, phrase_id, pictogram_id) VALUES ($1, $2, $3)', [owner, phraseId, pictureId],
  )
  await favorite(alice, null, publicImage)
  await favorite(alice, phrase, null)
  await expectCode(favorite(alice, null, publicImage), '23505')
  await expectCode(favorite(alice, null, null), '23514')
  await expectCode(favorite(alice, phrase, publicImage), '23514')
  await expectCode(favorite(alice, null, privateImage), '23514')
  await expectCode(favorite(bob, phrase, null), '23514')
  await expectCode(db.query('INSERT INTO vocabulary_entries(pictogram_id) VALUES ($1)', [privateImage]), '23514')
  await db.query('INSERT INTO vocabulary_entries(owner_id, pictogram_id) VALUES ($1, $2)', [bob, privateImage])
})

test('grant terms and participants are fixed; disabled role assignments revoke access permanently', async () => {
  const subject = await user()
  const delegate = await user()
  const role = (id, kind) => db.query('INSERT INTO user_roles(user_id, role) VALUES ($1, $2)', [id, kind])
  await role(subject, 'AAC_USER')
  await role(subject, 'CAREGIVER')
  await role(delegate, 'THERAPIST')
  const invite = (person, kind) => insertId(
    "INSERT INTO care_grants(subject_id, delegate_id, delegate_role, level) VALUES ($1, $2, $3, 'VIEW')", [subject, person, kind],
  )
  await expectCode(invite(subject, 'CAREGIVER'), '23514')
  await expectCode(invite(delegate, 'CAREGIVER'), '23514')
  const id = await invite(delegate, 'THERAPIST')
  await expectCode(invite(delegate, 'THERAPIST'), '23505')
  await db.query('UPDATE care_grants SET accepted_at = now() WHERE id = $1', [id])
  await expectCode(db.query("UPDATE care_grants SET level = 'EDIT' WHERE id = $1", [id]), '23514')
  await db.query("UPDATE user_roles SET disabled_at = now() WHERE user_id = $1 AND role = 'THERAPIST'", [delegate])
  const grant = await db.query('SELECT revoked_at IS NOT NULL AS revoked FROM care_grants WHERE id = $1', [id])
  assert.equal(grant.rows[0].revoked, true)
  await expectCode(invite(delegate, 'THERAPIST'), '23514')
  await db.query('UPDATE user_roles SET disabled_at = NULL WHERE user_id = $1', [delegate])
  await expectCode(db.query('UPDATE care_grants SET revoked_at = NULL WHERE id = $1', [id]), '23514')
  await invite(delegate, 'THERAPIST')
})

test('operation IDs are unique per actor and a stale board revision rolls back the receipt', async () => {
  const actor = await user()
  const target = await board(actor)
  const reserve = (client, operation) => client.query(
    `INSERT INTO mutation_receipts(actor_id, subject_id, operation_id, target_id, request_digest, expires_at)
     VALUES ($1, $1, $2, $3, repeat('b', 64), now() + interval '31 days')`, [actor, operation, target],
  )
  async function edit(id, base) {
    return db.transaction(async tx => {
      await reserve(tx, id)
      const changed = await tx.query('UPDATE communication_boards SET revision = revision + 1 WHERE id = $1 AND revision = $2 RETURNING revision', [target, base])
      if (!changed.rows.length) throw new Error('stale revision')
      await tx.query('UPDATE mutation_receipts SET result_revision = $3 WHERE actor_id = $1 AND operation_id = $2', [actor, id, changed.rows[0].revision])
    })
  }
  const saved = randomUUID()
  const stale = randomUUID()
  await edit(saved, 1)
  await expectCode(edit(saved, 2), '23505')
  await assert.rejects(edit(stale, 1), /stale revision/)
  const receipts = await db.query('SELECT operation_id, result_revision FROM mutation_receipts WHERE actor_id = $1', [actor])
  assert.deepEqual(receipts.rows, [{ operation_id: saved, result_revision: 2 }])
})
