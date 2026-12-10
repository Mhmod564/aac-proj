import { useState } from 'react'
import {
  BookOpen,
  CircleUserRound,
  FolderOpen,
  Globe2,
  Heart,
  House,
  Keyboard,
  LayoutGrid,
  Menu,
  PanelTop,
  Settings2,
  Users,
  X,
} from 'lucide-react'
import { useUi } from '../core/ui'
import { languages } from '../core/i18n'
import type { Locale } from '../core/i18n'
const groups = [
  {
    label: 'Workspace',
    items: [
      ['/home', 'Home', House],
      ['/board', 'Communication board', LayoutGrid],
      ['/vocabulary', 'Vocabulary', BookOpen],
      ['/keyboard', 'Speech keyboard', Keyboard],
    ],
  },
  {
    label: 'Personal',
    items: [
      ['/favorites', 'Favorites', Heart],
      ['/boards', 'My boards', FolderOpen],
      ['/shared', 'Shared workspace', Users],
      ['/settings', 'Settings', Settings2],
    ],
  },
] as const
export function Navigation({ path }: { path: string }) {
  const { t, prefs, setPrefs, user } = useUi()
  const [open, setOpen] = useState(false)
  const title =
    groups.flatMap((g) => [...g.items]).find(([p]) => p === path)?.[1] ??
    (path === '/editor' ? 'Board editor' : path === '/account' ? 'Session' : 'Home')
  return (
    <>
      <a
        className="skip"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        {t('Skip to content')}
      </a>
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <a className="brand" href="#/home" onClick={() => setOpen(false)}>
          <img src="/saywell.svg" alt="" />
          <span>
            Saywell<small>{t('Communication space')}</small>
          </span>
        </a>
        <button
          className="nav-toggle"
          aria-label={t('Menu')}
          aria-expanded={open}
          aria-controls="navigation"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav id="navigation">
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <p>{t(g.label)}</p>
              {g.items.map(([p, label, Icon]) => (
                <a
                  key={p}
                  href={'#' + p}
                  aria-current={p === path ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon />
                  {t(label)}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <header className="topbar">
        <span className="crumb">
          <PanelTop size={17} />
          {t(title)}
        </span>
        <div>
          <label className="language-pill">
            <Globe2 size={16} />
            <select
              aria-label={t('App language')}
              value={prefs.ui}
              onChange={(e) => setPrefs((p) => ({ ...p, ui: e.target.value as Locale }))}
            >
              {Object.entries(languages).map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <a className="session-link" href="#/account">
            <CircleUserRound size={18} />
            {t(user ? 'Session' : 'Sign in')}
          </a>
        </div>
      </header>
    </>
  )
}
