import { z } from 'zod'
import { connectDatabase } from '../dist/src/infrastructure/database.js'
import { arasaacProvider, ProviderError } from '../dist/src/modules/arasaac/provider.js'
import { stage, publish, withdraw } from '../dist/src/modules/arasaac/import.js'

const [action, ...args] = process.argv.slice(2)
const provider = arasaacProvider()
let db
try {
  const language = z.enum(['ar','he','en'])
  const id = z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.int().max(2147483647))
  if (action === 'search' || action === 'lookup') {
    const [locale,value] = z.tuple([language,z.string()]).parse(args)
    const result = action === 'search' ? await provider.search(locale,value) : await provider.lookup(locale,id.parse(value))
    console.log(JSON.stringify(result))
  } else {
    const operation = z.enum(['stage','publish','withdraw']).parse(action)
    const [key] = z.tuple([id]).parse(args)
    if (!process.env.MIGRATION_DATABASE_URL) throw Error('Curator connection required')
    db = connectDatabase(process.env.MIGRATION_DATABASE_URL)
    const result = operation === 'stage' ? await stage(db.prisma,key)
      : operation === 'publish' ? await publish(db.prisma,key) : await withdraw(db.prisma,key)
    console.log(JSON.stringify(result ?? {completed:true}))
  }
} catch (error) {
  if (error instanceof ProviderError) console.error(error.reason, error.retryAfterSeconds ?? '')
  else console.error('Catalog command failed. Check arguments, release approval, database and provider availability.')
  process.exitCode = 1
} finally { await db?.close() }
