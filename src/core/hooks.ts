import { useEffect, useState, useSyncExternalStore } from 'react'
import { api, errorLabel } from './api'
import type { Label } from './i18n'
export function useRead<T>(path: string | null, version = 0) {
  const [attempt, setAttempt] = useState(0)
  const key = JSON.stringify([path, version, attempt])
  const [result, setResult] = useState<{ key: string; data?: T; error?: Label }>()
  useEffect(() => {
    let live = true
    if (path)
      api<T>(path).then(
        (data) => {
          if (live) setResult({ key, data })
        },
        (err) => {
          if (live) setResult({ key, error: errorLabel(err) })
        },
      )
    return () => {
      live = false
    }
  }, [path, key])
  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    loading: !!path && result?.key !== key,
    retry: () => setAttempt((n) => n + 1),
  }
}
const route = () => window.location.hash.slice(1) || '/home'
const listen = (update: () => void) => {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}
export const useRoute = () => useSyncExternalStore(listen, route)
export const go = (path: string) => {
  window.location.hash = path
}
