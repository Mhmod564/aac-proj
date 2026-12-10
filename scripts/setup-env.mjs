import { randomBytes } from 'node:crypto'
import { appendFile, readFile, writeFile } from 'node:fs/promises'

const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8')
const content = template.replace(/^(POSTGRES_PASSWORD|MIGRATION_PASSWORD|APP_DB_PASSWORD|REDIS_PASSWORD|AUTH_SECRET)=$/gm,
  (_, key) => key + '=' + randomBytes(32).toString('hex'))
try {
  await writeFile(new URL('../.env', import.meta.url), content, { flag: 'wx', mode: 0o600 })
  console.log('Created local .env.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  const file = new URL('../.env', import.meta.url)
  const existing = await readFile(file, 'utf8')
  if (!/^AUTH_SECRET=/m.test(existing)) {
    await appendFile(file, '\nAUTH_SECRET=' + randomBytes(32).toString('hex') + '\n')
    console.log('Added a local authentication secret.')
  } else {
    console.log('Using existing .env.')
  }
}
