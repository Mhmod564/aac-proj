import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { api, ApiError, identify, reauthKey, sessionLock, setActor, uuid } from './core/api'
import { go, useRoute } from './core/hooks'
import { translate } from './core/i18n'
import type { Label } from './core/i18n'
import { defaults } from './core/types'
import type { Phrase, Preferences, User, Word } from './core/types'
import type { PendingEdit } from './core/operations'
import { UiContext } from './core/ui'
import { useSpeech } from './core/speech'
import { Navigation } from './components/Navigation'
import { Home } from './features/Home'
import { BoardScreen } from './features/Board'
import { Vocabulary } from './features/Vocabulary'
import { KeyboardScreen, Favorites } from './features/Personal'
import { Account, Shared } from './features/Account'
import { Boards, Editor } from './features/Editor'
import { Settings } from './features/Settings'

const lockKey = 'saywell-logout-pending' // Boolean only. Prevent silent sign-in after an offline logout.
function broadcast(message: 'signin' | 'lock' | 'logout') {
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('saywell-session')
    channel.postMessage(message)
    channel.close()
  }
}
export default function App() {
  const [user, setUser] = useState<User | null>(null),
    [delegated, setDelegated] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<Preferences>(defaults),
    [locked, setLocked] = useState(() => localStorage.getItem(lockKey) === '1')
  const [message, setMessage] = useState<{ label: Label; id: number } | null>(null)
  const [access, setAccess] = useState<{ subject: string; level: 'VIEW' | 'EDIT' } | null>(null)
  const generation = useRef(0),
    actor = useRef<string | null>(null)
  const notice = useCallback((label: Label) => setMessage({ label, id: Date.now() }), [])
  const t = useCallback((key: Label) => translate(prefs.ui, key), [prefs.ui])
  const update = useCallback((next: User | null) => {
    generation.current++
    if (actor.current !== next?.id || !next) {
      actor.current = next?.id ?? null
      setActor(actor.current)
      setDelegated(null)
      setAccess(null)
      window.speechSynthesis?.cancel()
    }
    setUser(next)
  }, [])
  useEffect(() => {
    let live = true
    async function restore() {
      if (localStorage.getItem(lockKey)) return
      const gen = generation.current
      try {
        const me = await identify()
        if (live && gen === generation.current) update(me)
      } catch (err) {
        if (
          live &&
          gen === generation.current &&
          err instanceof ApiError &&
          err.status === 401 &&
          actor.current
        ) {
          update(null)
          notice('Sign in again to continue.')
        }
      }
    }
    function expire() {
      update(null)
      notice('Sign in again to continue.')
      go('/account')
    }
    function visibility() {
      if (document.visibilityState === 'visible' && actor.current) void restore()
    }
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel('saywell-session') : null
    if (channel)
      channel.onmessage = (e) => {
        if (e.data === 'signin') {
          update(null)
          setLocked(false)
          void restore()
        }
        if (e.data === 'lock' || e.data === 'logout') {
          update(null)
          setLocked(e.data === 'lock')
          go('/home')
        }
      }
    function storage(e: StorageEvent) {
      if (e.key === reauthKey && e.newValue && actor.current) expire()
      if (e.key === lockKey) {
        update(null)
        setLocked(e.newValue === '1')
      }
    }
    void restore()
    window.addEventListener('aac-expired', expire)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('storage', storage)
    return () => {
      live = false
      channel?.close()
      window.removeEventListener('aac-expired', expire)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('storage', storage)
    }
  }, [update, notice])
  useEffect(() => {
    if (!delegated || !user) return
    let live = true,
      sequence = 0
    const verify = async () => {
      const check = ++sequence
      try {
        const data = await api<{ level: 'VIEW' | 'EDIT' }>('/users/' + delegated + '/board-access')
        if (live && check === sequence) setAccess({ subject: delegated, level: data.level })
      } catch {
        if (live && check === sequence) {
          setDelegated(null)
          setAccess(null)
          notice('Access or content is unavailable.')
          go('/shared')
        }
      }
    }
    void verify()
    const timer = window.setInterval(verify, 15000)
    window.addEventListener('focus', verify)
    window.addEventListener('aac-scope-denied', verify)
    return () => {
      live = false
      clearInterval(timer)
      window.removeEventListener('focus', verify)
      window.removeEventListener('aac-scope-denied', verify)
    }
  }, [delegated, user, notice])
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [message])
  useEffect(() => {
    document.documentElement.lang = prefs.ui
    document.documentElement.dir = prefs.ui === 'en' ? 'ltr' : 'rtl'
  }, [prefs.ui])
  function signIn(me: User) {
    update(me)
    setLocked(false)
    setMessage(null)
    broadcast('signin')
  }
  async function logout() {
    if (!locked && !window.confirm(t('Sign out to end this session?'))) return
    localStorage.setItem(lockKey, '1')
    setLocked(true)
    update(null)
    broadcast('lock')
    try {
      await sessionLock(() => api('/auth/logout', 'POST'))
      localStorage.removeItem(reauthKey)
      localStorage.removeItem(lockKey)
      setLocked(false)
      broadcast('logout')
      go('/home')
    } catch {
      notice('Sign-out could not be confirmed. Retry online.')
      go('/account')
    }
  }
  const owner = !!user && !delegated
  const ready = !delegated || access?.subject === delegated
  return (
    <>
      <Workspace
        key={(user?.id ?? 'guest') + '/' + (delegated ?? 'own')}
        {...{ user, prefs, setPrefs, t, notice, owner, signIn, logout, locked, ready }}
        subject={delegated ?? user?.id ?? null}
        switchSubject={(id) => {
          setAccess(null)
          setDelegated(id)
        }}
        editable={owner || !!(ready && access?.level === 'EDIT')}
      />
      {message && (
        <div className="toast" key={message.id} role="status">
          {t(message.label)}
        </div>
      )}
    </>
  )
}
type WorkspaceProps = Pick<
  import('./core/ui').Ui,
  | 'user'
  | 'prefs'
  | 'setPrefs'
  | 't'
  | 'notice'
  | 'owner'
  | 'signIn'
  | 'subject'
  | 'switchSubject'
  | 'editable'
> & { logout: () => Promise<void>; locked: boolean; ready: boolean }
function Workspace(props: WorkspaceProps) {
  const { prefs, t, subject, notice, ready } = props
  const route = useRoute(),
    [, page = 'home', id] = route.split('/')
  const [composition, setComposition] = useState<{ words: Word[]; past: Word[][] }>({
    words: [],
    past: [],
  })
  const [recent, setRecent] = useState<Phrase[]>([]),
    [version, setVersion] = useState(0)
  const speech = useSpeech(prefs, notice)
  const changed = () => {
    setVersion((v) => v + 1)
    setRecent([])
  }
  const remember = (p: Phrase) => {
    setRecent((list) => [p, ...list.filter((i) => i.id !== p.id)].slice(0, 5))
    setVersion((v) => v + 1)
  }
  const compose = (words: Word[]) =>
    setComposition((s) => ({ words, past: [...s.past.slice(-19), s.words] }))
  const undo = () =>
    setComposition((s) => (s.past.length ? { words: s.past.at(-1)!, past: s.past.slice(0, -1) } : s))
  const [drafts, setDrafts] = useState<Record<string, PendingEdit>>({})
  const setDraft = (board: string, edit: PendingEdit | null) =>
    setDrafts((current) => {
      const next = { ...current }
      if (edit) next[board] = edit
      else delete next[board]
      return next
    })
  const unresolved = Object.keys(drafts).length > 0
  const mayLeave = () => !unresolved || window.confirm(t('Discard the pending edit?'))
  useEffect(() => {
    if (!unresolved) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unresolved])
  const lastRoute = useRef(route)
  useEffect(() => {
    document.title = (document.querySelector('main h1')?.textContent ?? 'AAC') + ' · Saywell'
    if (lastRoute.current !== route) {
      document.getElementById('main-content')?.focus()
      window.scrollTo(0, 0)
      lastRoute.current = route
    }
  }, [route, prefs.ui, ready])
  const content = () => {
    if (!ready) return <p role="status">{t('Loading…')}</p>
    switch (page) {
      case 'home':
        return <Home />
      case 'board':
        return !id || uuid.test(id) ? <BoardScreen id={id} /> : null
      case 'vocabulary':
        return <Vocabulary slug={id} />
      case 'keyboard':
        return <KeyboardScreen />
      case 'favorites':
        return <Favorites />
      case 'boards':
        return <Boards />
      case 'editor':
        return id && uuid.test(id) ? <Editor id={id} /> : <Boards />
      case 'shared':
        return <Shared />
      case 'account':
        return (
          <Account
            logout={async () => {
              if (mayLeave()) await props.logout()
            }}
            locked={props.locked}
          />
        )
      case 'settings':
        return <Settings />
      default:
        return (
          <p>
            {t('Access or content is unavailable.')}{' '}
            <a className="btn" href="#/home">
              {t('Home')}
            </a>
          </p>
        )
    }
  }
  return (
    <UiContext.Provider
      value={{
        ...props,
        ...speech,
        drafts,
        setDraft,
        switchSubject: (id) => {
          if (mayLeave()) props.switchSubject(id)
        },
        scope: subject ? '/subjects/' + subject : '/public',
        words: composition.words,
        compose,
        undo,
        canUndo: !!composition.past.length,
        remember,
        recent,
        version,
        changed,
      }}
    >
      <div
        className={'shell' + (prefs.contrast ? ' contrast' : '')}
        style={
          {
            '--text': prefs.text / 100,
            '--tile': prefs.tile + 'px',
            '--symbol': prefs.symbol + 'px',
          } as CSSProperties
        }
      >
        <Navigation path={'/' + page} />
        <main id="main-content" tabIndex={-1}>
          <div key={route} className="page">
            {content()}
          </div>
        </main>
      </div>
    </UiContext.Provider>
  )
}
