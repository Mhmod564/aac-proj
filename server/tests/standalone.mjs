import pg from 'pg'

export function testPool() {
  const url = new URL(process.env.TEST_DATABASE_URL)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !/^\/aac_phase3_test_[0-9_]+$/.test(url.pathname)) {
    throw new Error('Standalone tests require a disposable aac_phase3_test_<number> database')
  }
  return new pg.Pool({ connectionString: url.href, max: 5, connectionTimeoutMillis: 4000,
    statement_timeout: 8000, idle_in_transaction_session_timeout: 12000 })
}

export function standaloneDatabase() {
  const pool = testPool()
  return {
    query: (sql, params) => pool.query(sql, params),
    close: () => pool.end(),
    async transaction(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await work({ query: (sql, params) => client.query(sql, params), exec: sql => client.query(sql) })
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally { client.release() }
    },
  }
}
