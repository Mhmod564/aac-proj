import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { testPool } from './standalone.mjs'

const pool = testPool()
after(() => pool.end())
const migrationName = '20261209000100_aac_foundation'
const authenticationSql = await readFile(new URL('../prisma/migrations/20261210000100_authentication/migration.sql', import.meta.url), 'utf8')
const aacSql = await readFile(new URL('../prisma/migrations/20261210000200_aac_services/migration.sql', import.meta.url), 'utf8')
const providerSql = await readFile(new URL('../prisma/migrations/20261210000300_provider_assets/migration.sql', import.meta.url), 'utf8')
const reviewed = await readFile(new URL('../prisma/migrations/' + migrationName + '/migration.sql', import.meta.url), 'utf8')

// Use PostgreSQL's own deparser on both schemas so constraint and index definitions,
// trigger enablement, function bodies and foreign key actions are compared in full.
async function catalog(client, schema) {
  await client.query("SELECT set_config('search_path', $1, false)", [schema + ',pg_catalog'])
  const { rows } = await client.query(`
    SELECT 'constraint' AS kind, relname AS parent, conname AS name,
           pg_get_constraintdef(c.oid, true) || ':' || convalidated AS definition
      FROM pg_constraint c JOIN pg_class t ON t.oid = conrelid
      WHERE t.relnamespace = $1::regnamespace AND relname <> '_prisma_migrations'
    UNION ALL
    SELECT 'index', t.relname, i.relname, pg_get_indexdef(i.oid) || ':' || indisvalid
      FROM pg_index x JOIN pg_class i ON i.oid = indexrelid JOIN pg_class t ON t.oid = indrelid
      WHERE t.relnamespace = $1::regnamespace AND t.relname <> '_prisma_migrations'
    UNION ALL
    SELECT 'trigger', t.relname, tgname, pg_get_triggerdef(g.oid, true) || ':' || tgenabled::text
      FROM pg_trigger g JOIN pg_class t ON t.oid = tgrelid
      WHERE t.relnamespace = $1::regnamespace AND NOT tgisinternal
    UNION ALL
    SELECT 'function', '', proname, pg_get_functiondef(p.oid)
      FROM pg_proc p WHERE pronamespace = $1::regnamespace
    ORDER BY 1, 2, 3`, [schema])
  return rows.map(row => ({ ...row, definition: row.definition.replaceAll(schema + '.', '<schema>.') }))
}

test('Prisma ledger and all database constraint, index and trigger definitions match the reviewed SQL', async t => {
  const client = await pool.connect()
  try {
    const sqlByName = new Map([[migrationName,reviewed],['20261210000100_authentication',authenticationSql],
      ['20261210000200_aac_services',aacSql],['20261210000300_provider_assets',providerSql]])
    const { rows } = await client.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations')
    assert.equal(rows.length,sqlByName.size)
    for (const row of rows) {
      assert.ok(row.finished_at)
      assert.equal(row.rolled_back_at,null)
      assert.equal(row.checksum,createHash('sha256').update(sqlByName.get(row.migration_name)).digest('hex'))
    }
    const deployed = await catalog(client, 'public')
    await client.query('CREATE SCHEMA aac_reference')
    await client.query('SET search_path TO aac_reference, pg_catalog')
    await client.query(reviewed)
    await client.query(authenticationSql)
    await client.query(aacSql)
    await client.query(providerSql)
    const expected = await catalog(client, 'aac_reference')
    assert.deepEqual(deployed, expected)
    const counts = Object.groupBy(deployed, row => row.kind)
    t.diagnostic(Object.entries(counts).map(([kind, values]) => values.length + ' ' + kind).join(', '))
  } finally {
    // Catalog comparison changes the session search path.
    client.release(true)
  }
})

test('Phase 5 upgrades populated Phase 4 rows and enforces new ownership rules', async () => {
  const client = await pool.connect()
  try {
    await client.query('CREATE SCHEMA upgrade_fixture')
    await client.query('SET search_path TO upgrade_fixture, pg_catalog')
    await client.query(reviewed)
    await client.query(authenticationSql)
    const owner = (await client.query('INSERT INTO users DEFAULT VALUES RETURNING id')).rows[0].id
    const other = (await client.query('INSERT INTO users DEFAULT VALUES RETURNING id')).rows[0].id
    const legacy = (await client.query("INSERT INTO phrases(owner_id,locale,text) VALUES ($1,'en','Synthetic') RETURNING id",[owner])).rows[0].id
    await client.query('INSERT INTO favorites(owner_id,phrase_id) VALUES ($1,$2)',[owner,legacy])
    const curated = 'a6b94808-c38d-4658-be37-aca057f4a581'
    await client.query('INSERT INTO vocabulary_entries(id) VALUES ($1)',[curated])
    const privateEntry = (await client.query('INSERT INTO vocabulary_entries(owner_id) VALUES ($1) RETURNING id',[other])).rows[0].id
    const parent = (await client.query('INSERT INTO categories(owner_id) VALUES ($1) RETURNING id',[other])).rows[0].id
    await client.query(aacSql)
    assert.deepEqual((await client.query('SELECT entry_id,position,phrase_id FROM favorites')).rows,
      [{entry_id:null,position:0,phrase_id:legacy}])
    const lookup = async id => (await client.query('SELECT published,kind FROM vocabulary_entries WHERE id=$1',[id])).rows[0]
    assert.deepEqual(await lookup(curated),{published:true,kind:'CORE'})
    assert.deepEqual(await lookup(privateEntry),{published:false,kind:'FRINGE'})
    for (const [sql,params] of [
      ['INSERT INTO categories(owner_id,parent_id) VALUES ($1,$2)',[owner,parent]],
      ['UPDATE categories SET parent_id=id WHERE id=$1',[parent]],
      ['UPDATE vocabulary_entries SET published=true WHERE id=$1',[privateEntry]],
      ['INSERT INTO favorites(owner_id,entry_id) VALUES ($1,$2)',[owner,privateEntry]],
    ]) await assert.rejects(client.query(sql,params),{code:'23514'})
  } finally { client.release(true) }
})

test('provider migration preserves a populated Phase 5 board, tile, favorite and completed receipt', async () => {
  const connection = await pool.connect()
  try {
    await connection.query('CREATE SCHEMA provider_upgrade_fixture')
    await connection.query('SET search_path TO provider_upgrade_fixture, pg_catalog')
    await connection.query(reviewed)
    await connection.query(authenticationSql)
    await connection.query(aacSql)
    const fixture = async (sql, params=[]) => (await connection.query(sql,params)).rows[0].id
    const owner = await fixture('INSERT INTO users DEFAULT VALUES RETURNING id')
    const word = await fixture('INSERT INTO vocabulary_entries(published) VALUES(true) RETURNING id')
    const board = await fixture("INSERT INTO communication_boards(owner_id,title,locale,direction,rows,columns,revision) VALUES ($1,'Fixture','he','RTL',2,2,7) RETURNING id",[owner])
    await fixture('INSERT INTO board_items(board_id,board_rows,board_columns,row,"column",entry_id) VALUES ($1,2,2,1,0,$2) RETURNING id',[board,word])
    await fixture('INSERT INTO favorites(owner_id,entry_id,position) VALUES ($1,$2,2) RETURNING id',[owner,word])
    await fixture("INSERT INTO mutation_receipts(actor_id,subject_id,operation_id,target_id,request_digest,result_revision,expires_at) VALUES ($1,$1,$2,$3,repeat('a',64),7,now()+interval '31 days') RETURNING id",[owner,randomUUID(),board])
    const snapshot = async () => (await connection.query(`SELECT to_jsonb(b) AS board,to_jsonb(i) AS tile,
      to_jsonb(f) AS favorite,to_jsonb(r) AS receipt FROM communication_boards b JOIN board_items i ON i.board_id=b.id
      JOIN favorites f ON f.entry_id=i.entry_id JOIN mutation_receipts r ON r.target_id=b.id`)).rows
    const original = await snapshot()
    assert.equal(original.length,1)
    await connection.query(providerSql)
    assert.deepEqual(await snapshot(),original)
    assert.equal((await connection.query('SELECT count(*)::int AS n FROM pictogram_assets')).rows[0].n,0)
  } finally { connection.release(true) }
})

// Wait for the second backend to be blocked by the first before releasing the winner.
async function contend(first, second, verify) {
  const a = await pool.connect()
  const b = await pool.connect()
  let competing
  try {
    await a.query('BEGIN')
    await b.query('BEGIN')
    await first(a)
    const pid = (await b.query('SELECT pg_backend_pid() AS id')).rows[0].id
    competing = second(b).then(value => ({ value }), error => ({ error }))
    const deadline = Date.now() + 4000
    while (true) {
      const locked = await pool.query('SELECT cardinality(pg_blocking_pids($1)) > 0 AS waiting', [pid])
      if (locked.rows[0].waiting) break
      assert.ok(Date.now() < deadline, 'expected contention between two database sessions')
      await delay(15)
    }
    await a.query('COMMIT')
    const result = await competing
    verify(result)
    await b.query(result.error ? 'ROLLBACK' : 'COMMIT')
  } finally {
    await a.query('ROLLBACK')
    if (competing) await competing
    await b.query('ROLLBACK')
    a.release()
    b.release()
  }
}

test('concurrent board edits accept one revision and reject the stale edit', async () => {
  const owner = (await pool.query('INSERT INTO users DEFAULT VALUES RETURNING id')).rows[0].id
  const board = (await pool.query("INSERT INTO communication_boards(owner_id,title,locale,direction,rows,columns) VALUES ($1,'Initial','en','LTR',1,2) RETURNING id", [owner])).rows[0].id
  const edit = (client, title) => client.query('UPDATE communication_boards SET revision=revision+1,title=$2 WHERE id=$1 AND revision=1', [board,title])
  await contend(a => edit(a, 'First'), b => edit(b, 'Second'), result => assert.equal(result.value.rowCount, 0))
  assert.deepEqual((await pool.query('SELECT title,revision FROM communication_boards WHERE id=$1', [board])).rows, [{ title: 'First', revision: 2 }])
})

test('racing offline operation reservations produce a single receipt', async () => {
  const actor = (await pool.query('INSERT INTO users DEFAULT VALUES RETURNING id')).rows[0].id
  const operation = randomUUID()
  const target = randomUUID()
  const reserve = client => client.query(`INSERT INTO mutation_receipts(actor_id,subject_id,operation_id,target_id,request_digest,result_revision,expires_at)
    VALUES ($1,$1,$2,$3,repeat('a',64),2,now()+interval '31 days')`, [actor,operation,target])
  await contend(reserve, reserve, result => assert.equal(result.error.code, '23505'))
  assert.equal((await pool.query('SELECT id FROM mutation_receipts WHERE actor_id=$1 AND operation_id=$2',[actor,operation])).rowCount, 1)
})
