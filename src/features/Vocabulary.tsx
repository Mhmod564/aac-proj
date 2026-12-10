import { useState } from 'react'
import { Heart, Plus, Search, Volume2 } from 'lucide-react'
import { Action, Language, Pager, ReadState, SymbolArt, WordLabel } from '../components/Common'
import { api, query } from '../core/api'
import { useRead } from '../core/hooks'
import { useUi } from '../core/ui'
import type { Category, Page, Word } from '../core/types'
import { collections } from './collections'
function WordCard({ word }: { word: Word }) {
  const { t, words, compose, notice, owner, scope, speak, changed } = useUi()
  const add = () => {
    compose([...words, word])
    notice('Add to sentence')
  }
  return (
    <article className="word-card">
      <SymbolArt word={word} />
      <button disabled={!word.label} className="word-main" onClick={add}>
        <WordLabel word={word} />
      </button>
      <footer>
        <button
          disabled={!word.label}
          aria-label={t('Add to sentence') + ' · ' + word.label}
          onClick={add}
        >
          <Plus />
        </button>
        <button
          disabled={!word.label}
          aria-label={t('Listen') + ' · ' + word.label}
          onClick={() => speak(word.spokenText ?? word.label ?? '')}
        >
          <Volume2 />
        </button>
        {owner && (
          <Action
            run={async () => {
              await api(scope + '/favorites', 'POST', { entryId: word.id })
              changed()
              notice('Saved')
            }}
          >
            <Heart />
            {t('Add favorite')}
          </Action>
        )}
      </footer>
    </article>
  )
}
function CollectionWord({ id }: { id: string }) {
  const { scope, prefs } = useUi()
  const read = useRead<Word>(query(scope + '/vocabulary/' + id, { locale: prefs.words }))
  return read.data ? <WordCard word={read.data} /> : <ReadState state={read} />
}
export function Vocabulary({ slug }: { slug?: string }) {
  const { scope, prefs, setPrefs, t, words } = useUi()
  const [search, setSearch] = useState(''),
    [kind, setKind] = useState(''),
    [parents, setParents] = useState<Category[]>([])
  const [offset, setOffset] = useState(0),
    [catOffset, setCatOffset] = useState(0)
  const group = collections.find((c) => c.slug === slug)
  const parent = parents.at(-1)
  const catalog = useRead<Page<Word>>(
    group
      ? null
      : query(scope + '/vocabulary', {
          locale: prefs.words,
          q: search.trim(),
          kind,
          categoryId: parent?.id,
          offset,
          limit: 24,
        }),
  )
  const categories = useRead<Page<Category>>(
    group
      ? null
      : query(scope + '/categories', {
          locale: prefs.words,
          parentId: parent?.id ?? 'root',
          offset: catOffset,
          limit: 24,
        }),
  )
  const select = (next: Category[]) => {
    setParents(next)
    setOffset(0)
    setCatOffset(0)
  }
  return (
    <>
      <h1>{t(group?.label ?? 'Vocabulary')}</h1>
      <section className="panel">
        <div className="toolbar">
          {!group && (
            <>
              <label>
                <span>
                  <Search size={16} className="inline" /> {t('Search words')}
                </span>
                <input
                  type="search"
                  maxLength={80}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setOffset(0)
                  }}
                />
              </label>
              <label>
                {t('Word type')}
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value)
                    setOffset(0)
                  }}
                >
                  <option value="">{t('All words')}</option>
                  <option value="CORE">{t('Core')}</option>
                  <option value="FRINGE">{t('Fringe')}</option>
                </select>
              </label>
            </>
          )}
          <Language
            label="Word language"
            value={prefs.words}
            onChange={(words) => {
              setPrefs((p) => ({ ...p, words }))
              setOffset(0)
            }}
          />
        </div>
        {!group && (
          <>
            <h3>{t(parent ? 'Subcategories' : 'Categories')}</h3>
            <div className="filters">
              {parent && (
                <button onClick={() => select(parents.slice(0, -1))}>
                  {t('Back')} · {parent.label}
                </button>
              )}
              {categories.data?.items.map((c) => (
                <button
                  key={c.id}
                  lang={c.resolvedLocale ?? undefined}
                  onClick={() => select([...parents, c])}
                >
                  {c.label ?? t('Unavailable')}
                </button>
              ))}
            </div>
            <ReadState state={categories} />
            <Pager offset={catOffset} next={categories.data?.nextOffset} set={setCatOffset} />
          </>
        )}
        {group && (
          <a className="btn" href="#/vocabulary">
            {t('All words')}
          </a>
        )}
      </section>
      <ReadState state={catalog} />
      {catalog.data && !catalog.data.items.length && <p role="status">{t('No matching words.')}</p>}
      <div className="word-list">
        {group
          ? group.ids.map((id) => <CollectionWord key={id} id={id} />)
          : catalog.data?.items.map((w) => <WordCard key={w.id} word={w} />)}
      </div>
      <Pager offset={offset} next={catalog.data?.nextOffset} set={setOffset} />
      <div className="actions">
        <a className="btn primary" href="#/board">
          {t('Your sentence')} ({words.length})
        </a>
      </div>
    </>
  )
}
