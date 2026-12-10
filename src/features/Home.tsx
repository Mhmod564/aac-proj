import { ArrowRight, ChevronRight, Heart, Keyboard, LayoutGrid, MessageCircle, Sun } from 'lucide-react'
import { useUi } from '../core/ui'
import type { Page, Phrase } from '../core/types'
import { useRead } from '../core/hooks'
import { ReadState } from '../components/Common'
import { collections } from './collections'
const shortcuts = [
  { path: '/keyboard', label: 'Speech keyboard', detail: 'Type a message', Icon: Keyboard },
  { path: '/favorites', label: 'Favorites', detail: 'Your saved words and phrases', Icon: Heart },
  { path: '/boards', label: 'My boards', detail: 'Open or edit a board', Icon: LayoutGrid },
] as const
export function Home() {
  const { t, owner, recent, speak, scope, version } = useUi()
  const saved = useRead<Page<Phrase>>(owner ? scope + '/phrases?limit=5' : null, version)
  const phrases = recent.length ? recent : saved.data?.items ?? []
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="welcome">
            <Sun size={17} />
            {t('Welcome to Saywell')}
          </p>
          <h1>{t('What would you like to say?')}</h1>
          <p>{t('Choose words, build a sentence, and speak at your own pace.')}</p>
          <a className="btn primary" href="#/board">
            <MessageCircle />
            {t('Start communicating')}
            <ArrowRight size={16} />
          </a>
        </div>
        <img className="hero-art" src="/art/welcome.svg" alt="" />
      </section>
      <div className="section-head">
        <h2>{t('Explore categories')}</h2>
        <a href="#/vocabulary">
          {t('View vocabulary')} <ArrowRight size={16} />
        </a>
      </div>
      <div className="collection-grid">
        {collections.map((c) => (
          <a key={c.slug} className={'collection ' + c.slug} href={'#/vocabulary/' + c.slug}>
            <img src={'/art/' + c.slug + '.svg'} alt="" />
            <span>{t(c.label)}</span>
            <ChevronRight className="card-arrow" size={17} />
          </a>
        ))}
      </div>
      <div className="section-head">
        <h2>{t('Quick access')}</h2>
      </div>
      <div className="quick-grid">
        {shortcuts.map(({ path, label, detail, Icon }) => (
          <a key={path} href={'#' + path} className="quick">
            <span className="quick-icon">
              <Icon />
            </span>
            <span>
              <strong>{t(label)}</strong>
              <small>{t(detail)}</small>
            </span>
            <ChevronRight size={16} />
          </a>
        ))}
      </div>
      {owner && <ReadState state={saved} />}
      {owner && phrases.length > 0 && (
        <section className="panel">
          <h2>{t(recent.length ? 'Saved this session' : 'Saved phrases')}</h2>
          {phrases.map((p) => (
            <button key={p.id} lang={p.locale} onClick={() => speak(p.text)}>
              {p.text}
            </button>
          ))}
        </section>
      )}
    </>
  )
}
