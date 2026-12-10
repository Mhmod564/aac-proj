import type { Label } from './i18n'
import type { User } from './types'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, code: string) {
    super(code)
    this.status = status
  }
}
export function errorLabel(error: unknown): Label {
  if (!(error instanceof ApiError)) return 'Could not connect. Try again.'
  if (error.message === 'STALE_REVISION') return 'The board changed. Review the latest layout.'
  if (error.status === 409) return 'The change conflicts with existing content.'
  if (error.status === 404 || error.status === 403) return 'Access or content is unavailable.'
  if (error.status === 429) return 'Too many requests. Try later.'
  if (error.status === 401 || error.status === 400) return 'Check your details and try again.'
  return 'Could not connect. Try again.'
}
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function query(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== '') params.set(key, String(value))
  return path + '?' + params
}
let actor: string | null = null
let epoch = 0
export function setActor(id: string | null) {
  actor = id
  epoch++
}
const transport = (path: string, method = 'GET', body?: unknown) =>
  fetch('/api/v1' + path, {
    method,
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers:
      method === 'GET'
        ? {}
        : {
            'X-AAC-Request': '1',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
async function decode<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(response.status, data?.error?.code ?? 'REQUEST_FAILED')
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
export const sessionLock = <T>(work: () => Promise<T>) =>
  navigator.locks ? navigator.locks.request('saywell-session', work) : work()
export const reauthKey = 'saywell-signin-required'
let pending: Promise<User> | null = null
async function currentIdentity() {
  if (localStorage.getItem(reauthKey)) throw new ApiError(401, 'SIGN_IN_REQUIRED')
  let response = await transport('/users/me')
  if (response.status === 401 && navigator.locks) {
    try {
      await decode(await transport('/auth/refresh', 'POST'))
    } catch (error) {
      // The server may have consumed the credential before delivery failed.
      if (!(error instanceof ApiError) || error.status >= 500) {
        localStorage.setItem(reauthKey, '1')
        throw new ApiError(401, 'REFRESH_UNCONFIRMED')
      }
      throw error
    }
    response = await transport('/users/me')
  }
  return decode<User>(response)
}
export function identify() {
  pending ??= sessionLock(currentIdentity).finally(() => {
    pending = null
  })
  return pending
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const version = epoch
  const secured = path.startsWith('/subjects/') || path.startsWith('/users/')
  let response = await transport(path, method, body)
  if (secured && response.status === 401 && version === epoch) {
    try {
      const user = await identify()
      if (version !== epoch || user.id !== actor) throw new ApiError(401, 'SESSION_CHANGED')
    } catch (error) {
      if (version === epoch && error instanceof ApiError && error.status === 401)
        window.dispatchEvent(new Event('aac-expired'))
      throw error
    }
    // A 401 is returned before the request reaches the protected service.
    response = await transport(path, method, body)
  }
  if (secured && version !== epoch) throw new ApiError(401, 'SESSION_CHANGED')
  if (secured && response.status === 401) window.dispatchEvent(new Event('aac-expired'))
  if (response.status === 404 && path.startsWith('/subjects/'))
    window.dispatchEvent(new Event('aac-scope-denied'))
  return decode<T>(response)
}
export function login(username: string, password: string) {
  return sessionLock(async () => {
    await decode(await transport('/auth/login', 'POST', { username, password }))
    const user = await decode<User>(await transport('/users/me'))
    localStorage.removeItem(reauthKey)
    return user
  })
}
export function recoveryCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
