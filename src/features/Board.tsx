import { useState } from 'react'
import { Delete, Eraser, Heart, MessageSquare, SlidersHorizontal, Undo2, Volume2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { api, query } from '../core/api'
import { useRead } from '../core/hooks'
import { useUi } from '../core/ui'
import type { BoardView, Phrase, Word } from '../core/types'
import { Action, Gate, Language, ReadState, SymbolArt, WordLabel } from '../components/Common'

export function Sentence() {
  const { t, words, compose, canUndo, undo, speak, stop, owner, scope, prefs, remember, notice } =
    useUi()
  const text = words.map((w) => w.label).join(' ')
  return (
    <section className="panel">
      <h2>{t('Your sentence')}</h2>
      <div className="sentence" aria-live="polite" dir="auto">
        {words.length
          ? words.map((w, i) => (
              <span key={i} lang={w.resolvedLocale ?? undefined}>
                {i > 0 ? ' ' : ''}
                {w.label}
              </span>
            ))
          : t('Choose a word to begin.')}
      </div>
      <div className="actions">
        <button
          className="primary"
          disabled={!words.length}
          onClick={() => speak(words.map((w) => w.spokenText ?? w.label).join(' '))}
        >
          <Volume2 />
          {t('Speak')}
        </button>
        <button onClick={stop}>{t('Stop')}</button>
        <button disabled={!canUndo} onClick={undo}>
          <Undo2 />
          {t('Undo')}
        </button>
        <button disabled={!words.length} onClick={() => compose(words.slice(0, -1))}>
          <Delete />
          {t('Remove last')}
        </button>
        <button disabled={!words.length} onClick={() => compose([])}>
          <Eraser />
          {t('Clear')}
        </button>
        {owner && (
          <Action
            disabled={!text.trim() || text.length > 2000}
            run={async () => {
              remember(await api<Phrase>(scope + '/phrases', 'POST', { text, locale: prefs.words }))
              notice('Saved')
            }}
          >
            <Heart />
            {t('Save phrase')}
          </Action>
        )}
      </div>
    </section>
  )
}
export function BoardScreen({ id }: { id?: string }) {
  const { prefs, setPrefs, scope, user, t, words, compose } = useUi()
  const data = useRead<BoardView>(
    id && !user
      ? null
      : query(id ? scope + '/boards/' + id : '/public/starter-boards/basics', { locale: prefs.words }),
  )
  const [settings, setSettings] = useState(false)
  if (id && !user) return <Gate />
  const b = data.data
  function append(w: Word | null) {
    if (w?.label) compose([...words, w])
  }
  return (
    <>
      <h1>{t('Communication board')}</h1>
      <Sentence />
      <section className="panel">
        <div className="section-head">
          <h2>{b?.title ?? t('Communication board')}</h2>
          <button
            aria-expanded={settings}
            aria-label={t('Board language and size')}
            onClick={() => setSettings(!settings)}
          >
            <SlidersHorizontal />
          </button>
        </div>
        {settings && (
          <div className="fields">
            <Language
              label="Word language"
              value={prefs.words}
              onChange={(words) => setPrefs((p) => ({ ...p, words }))}
            />
            {(['tile', 'text'] as const).map((k) => (
              <label key={k}>
                {t(k === 'tile' ? 'Tile size' : 'Text size')}
                <input
                  type="range"
                  min={k === 'tile' ? 75 : 90}
                  max={k === 'tile' ? 170 : 145}
                  value={prefs[k]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [k]: Number(e.target.value) }))}
                />
              </label>
            ))}
          </div>
        )}
        <ReadState state={data} empty={b?.tiles.length === 0} />
        {b && (
          <div className="physical-scroll">
            <div
              className="physical-grid"
              data-testid="physical-grid"
              style={{ '--columns': b.columns, '--rows': b.rows } as CSSProperties}
            >
              {b.tiles.map((tile) => (
                <div
                  dir={prefs.words === 'en' ? 'ltr' : 'rtl'}
                  key={tile.id ?? tile.column}
                  className="board-tile"
                  style={{ gridRow: tile.row + 1, gridColumn: tile.column + 1 }}
                >
                  {tile.entry && <SymbolArt word={tile.entry} />}
                  <button disabled={!tile.entry?.label} onClick={() => append(tile.entry)}>
                    {tile.entry ? <WordLabel word={tile.entry} /> : t('Word unavailable')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="actions">
          <a className="btn" href="#/vocabulary">
            <MessageSquare />
            {t('Browse words')}
          </a>
          {user && (
            <a className="btn" href="#/boards">
              {t('Select a board')}
            </a>
          )}
        </div>
      </section>
    </>
  )
}
