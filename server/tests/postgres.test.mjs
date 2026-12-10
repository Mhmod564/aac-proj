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
    const { rows } = await client.query('SELECT checksum, finished_at, rolled_back_at FROM public._prisma_migrations WHERE migration_name = $1', [migrationName])
    assert.equal(rows.length, 1)
    assert.ok(rows[0].finished_at)
    assert.equal(rows[0].rolled_back_at, null)
    assert.equal(rows[0].checksum, createHash('sha256').update(reviewed).digest('hex'))
    const deployed = await catalog(client, 'public')
    await client.query('CREATE SCHEMA aac_reference')
    await client.query('SET search_path TO aac_reference, pg_catalog')
    await client.query(reviewed)
    await client.query(authenticationSql)
    const expected = await catalog(client, 'aac_reference')
    assert.deepEqual(deployed, expected)
    const counts = Object.groupBy(deployed, row => row.kind)
    t.diagnostic(Object.entries(counts).map(([kind, values]) => values.length + ' ' + kind).join(', '))
  } finally {
    // Catalog comparison changes the session search path.
    client.release(true)
  }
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
