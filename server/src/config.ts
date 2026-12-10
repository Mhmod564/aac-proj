import { z } from 'zod'

const connection = (schemes: string[]) => z.url().refine(value => URL.canParse(value) && schemes.includes(new URL(value).protocol))
const settings = z.object({
  AUTH_SECRET: z.string().regex(/^[a-f0-9]{64}$/i),
  APP_ORIGIN: z.url().refine(value => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return value === url.origin && (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  }),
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
