import { useState } from 'react'
import { Keyboard as KeyboardIcon, Volume2 } from 'lucide-react'
import { Action, Gate, Pager, ReadState } from '../components/Common'
import { api, query } from '../core/api'
import { useRead } from '../core/hooks'
import { useUi } from '../core/ui'
import type { Favorite, Page, Phrase } from '../core/types'
const keys = {
  en: 'qwertyuiopasdfghjklzxcvbnm',
  he: 'קראטוןםפשדגכעיחלךףזסבהנמצתץ',
  ar: 'ضصثقفغعهخحجدشسيبلاتنمكطئءؤرلىةوزظأإآ',
}
export function KeyboardScreen() {
  const { prefs, t, owner, scope, speak, stop, notice, remember, version } = useUi()
  const [text, setText] = useState(''),
    [keyboard, setKeyboard] = useState(false)
  const suggestions = useRead<Page<Phrase>>(owner ? scope + '/phrases?limit=8' : null, version)
  return (
    <>
      <h1>{t('Speech keyboard')}</h1>
      <section className="panel">
        <label className="control">
          {t('Message')}
          <textarea dir="auto" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary" disabled={!text.trim()} onClick={() => speak(text)}>
            <Volume2 />
            {t('Speak')}
          </button>
          <button onClick={stop}>{t('Stop')}</button>
          <button onClick={() => setText('')}>{t('Clear')}</button>
          {owner && (
            <Action
              disabled={!text.trim()}
              run={async () => {
                remember(
                  await api<Phrase>(scope + '/phrases', 'POST', {
                    text: text.trim(),
                    locale: prefs.speech,
                  }),
                )
                notice('Saved')
              }}
            >
              {t('Save phrase')}
            </Action>
          )}
          <button aria-expanded={keyboard} onClick={() => setKeyboard(!keyboard)}>
            <KeyboardIcon />
            {t('Show keyboard')}
          </button>
        </div>
        {keyboard && (
          <div className="keyboard" lang={prefs.speech} dir={prefs.speech === 'en' ? 'ltr' : 'rtl'}>
            {Array.from(keys[prefs.speech]).map((c) => (
              <button key={c} onClick={() => setText((s) => (s + c).slice(0, 2000))}>
                {c}
              </button>
            ))}
            <button onClick={() => setText((s) => (s + ' ').slice(0, 2000))}>{t('Space')}</button>
            <button onClick={() => setText((s) => Array.from(s).slice(0, -1).join(''))}>
              {t('Delete letter')}
            </button>
          </div>
        )}
      </section>
      {owner && (
        <section className="panel">
          <h2>{t('Saved phrases')}</h2>
          <ReadState state={suggestions} empty={suggestions.data?.items.length === 0} />
          <div className="actions">
            {suggestions.data?.items.map((p) => (
              <button key={p.id} lang={p.locale} onClick={() => setText(p.text)}>
                {p.text}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
function PhraseRow({ phrase }: { phrase: Phrase }) {
  const { scope, changed, speak, t, notice } = useUi()
  const [editing, setEditing] = useState(false),
    [text, setText] = useState(phrase.text)
  return (
    <div className="row-item">
      {editing ? (
        <>
          <label>
            {t('Message')}
            <textarea maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <Action
            disabled={!text.trim()}
            run={async () => {
              await api(scope + '/phrases/' + phrase.id, 'PATCH', {
                revision: phrase.revision,
                locale: phrase.locale,
                text,
              })
              setEditing(false)
              changed()
              notice('Saved')
            }}
          >
            {t('Save')}
          </Action>
          <button onClick={() => setEditing(false)}>{t('Cancel')}</button>
        </>
      ) : (
        <>
          <strong lang={phrase.locale} dir="auto">
            {phrase.text}
          </strong>
          <button onClick={() => speak(phrase.text)}>{t('Listen')}</button>
          <button
            onClick={() => {
              setText(phrase.text)
              setEditing(true)
            }}
          >
            {t('Edit')}
          </button>
          <Action
            run={async () => {
              await api(scope + '/phrases/' + phrase.id, 'DELETE', { revision: phrase.revision })
              changed()
            }}
          >
            {t('Delete')}
          </Action>
        </>
      )}
    </div>
  )
}
function FavoriteRow({ item }: { item: Favorite }) {
  const { scope, changed, t, speak, notice } = useUi()
  const [position, setPosition] = useState(String(item.position))
  return (
    <div className="row-item">
      <strong dir="auto">{item.entry?.label ?? t('Word unavailable')}</strong>
      {item.entry?.spokenText && (
        <button onClick={() => speak(item.entry!.spokenText!)}>{t('Listen')}</button>
      )}
      <label>
        {t('Display order')}{' '}
        <input
          type="number"
          min={0}
          max={2147483647}
          value={position}
          onChange={(e) => setPosition(e.target.value)}
        />
      </label>
      <Action
        disabled={!/^\d+$/.test(position) || Number(position) > 2147483647}
        run={async () => {
          await api(scope + '/favorites/' + item.id, 'PATCH', { position: Number(position) })
          changed()
          notice('Saved')
        }}
      >
        {t('Save')}
      </Action>
      <Action
        run={async () => {
          await api(scope + '/favorites/' + item.id, 'DELETE')
          changed()
        }}
      >
        {t('Delete')}
      </Action>
    </div>
  )
}
export function Favorites() {
  const { owner, scope, t, prefs, version } = useUi()
  const [fo, setFo] = useState(0),
    [po, setPo] = useState(0)
  const favorites = useRead<Page<Favorite>>(
    owner ? query(scope + '/favorites', { locale: prefs.words, limit: 24, offset: fo }) : null,
    version,
  )
  const phrases = useRead<Page<Phrase>>(
    owner ? query(scope + '/phrases', { limit: 24, offset: po }) : null,
    version,
  )
  if (!owner) return <Gate />
  return (
    <>
      <h1>{t('Favorites')}</h1>
      <section className="panel">
        <h2>{t('Favorite words')}</h2>
        <ReadState state={favorites} empty={favorites.data?.items.length === 0} />
        {favorites.data?.items.map((f) => (
          <FavoriteRow key={f.id + ':' + f.position} item={f} />
        ))}
        <Pager offset={fo} next={favorites.data?.nextOffset} set={setFo} />
        <a className="btn" href="#/vocabulary">
          {t('Add favorite')}
        </a>
      </section>
      <section className="panel">
        <h2>{t('Saved phrases')}</h2>
        <ReadState state={phrases} empty={phrases.data?.items.length === 0} />
        {phrases.data?.items.map((p) => (
          <PhraseRow key={p.id} phrase={p} />
        ))}
        <Pager offset={po} next={phrases.data?.nextOffset} set={setPo} />
        <a className="btn" href="#/keyboard">
          {t('Save phrase')}
        </a>
      </section>
    </>
  )
}
