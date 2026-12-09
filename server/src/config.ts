import { z } from 'zod'

const connection = (schemes: string[]) => z.url().refine(value => URL.canParse(value) && schemes.includes(new URL(value).protocol))
const settings = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: connection(['postgres:', 'postgresql:']),
  REDIS_URL: connection(['redis:', 'rediss:']).optional(),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(86400).default(900),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
})

export function readConfig(env: NodeJS.ProcessEnv) {
  const result = settings.safeParse(env)
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.'))
    throw new Error('Invalid configuration fields: ' + fields.join(', '))
  }
  return result.data
}
