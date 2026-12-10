import { useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Type } from 'lucide-react'
import { errorLabel, query, uuid } from '../core/api'
import { languages } from '../core/i18n'
import type { Label, Locale } from '../core/i18n'
import type { Asset, Word } from '../core/types'
import { useRead } from '../core/hooks'
import { useUi } from '../core/ui'

export function Language({
  label,
  value,
  onChange,
}: {
  label: Label
  value: Locale
  onChange: (value: Locale) => void
}) {
  const { t } = useUi()
  return (
    <label>
      {t(label)}
      <select value={value} onChange={(e) => onChange(e.target.value as Locale)}>
        {Object.entries(languages).map(([id, name]) => (
          <option key={id} value={id} lang={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
export function ReadState({
  state,
  empty = false,
}: {
  state: { loading: boolean; error?: Label; retry: () => void }
  empty?: boolean
}) {
  const { t } = useUi()
  if (state.error)
    return (
      <div className="notice" role="alert">
        {t(state.error)} <button onClick={state.retry}>{t('Try again')}</button>
      </div>
    )
  if (state.loading || empty)
    return (
      <p className="muted" role="status">
        {t(state.loading ? 'Loading…' : 'Nothing here yet.')}
      </p>
    )
  return null
}
export function Pager({
  offset,
  next,
  set,
  limit = 24,
}: {
  offset: number
  next?: number | null
  set: (n: number) => void
  limit?: number
}) {
  const { t } = useUi()
  if (!offset && next == null) return null
  return (
    <div className="actions">
      <button disabled={!offset} onClick={() => set(Math.max(0, offset - limit))}>
        <ArrowLeft />
        {t('Previous')}
      </button>
      <button disabled={next == null} onClick={() => next != null && set(next)}>
        {t('Next')}
        <ArrowRight />
      </button>
    </div>
  )
}
export function Gate() {
  const { t, user, switchSubject } = useUi()
  if (user)
    return (
      <section className="panel">
        <button onClick={() => switchSubject(null)}>{t('My workspace')}</button>
      </section>
    )
  return (
    <section className="panel">
      <p>{t('Sign in to open your personal workspace.')}</p>
      <a className="btn primary" href="#/account">
        {t('Sign in')}
      </a>
    </section>
  )
}
export function Action({
  children,
  run,
  disabled = false,
  primary = false,
}: {
  children: ReactNode
  run: () => Promise<unknown>
  disabled?: boolean
  primary?: boolean
}) {
  const { notice } = useUi()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className={primary ? 'primary' : ''}
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true)
        try {
          await run()
        } catch (err) {
          notice(errorLabel(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
    </button>
  )
}
function Picture({ id, locale }: { id: string; locale: Locale }) {
  const { t } = useUi()
  const asset = useRead<Asset>(
    uuid.test(id) ? query('/public/pictograms/' + id + '/asset', { locale }) : null,
  )
  const [failed, setFailed] = useState(false)
  const image = '/api/v1/public/pictograms/' + id + '/image'
  if (failed || asset.data?.imageUrl !== image) return <Type aria-hidden="true" className="type-mark" />
  const link = (url: string | null) => (url?.startsWith('https://') ? url : undefined)
  return (
    <figure>
      <img src={image} alt="" onError={() => setFailed(true)} />
      <figcaption>
        {asset.data.attribution} <a href={link(asset.data.sourceUrl)}>{t('Image credits')}</a>{' '}
        <a href={link(asset.data.licenseUrl)}>CC BY-NC-SA</a>
      </figcaption>
    </figure>
  )
}
export function SymbolArt({ word }: { word: Word }) {
  return word.pictogram ? (
    <Picture key={word.pictogram.id} id={word.pictogram.id} locale={word.requestedLocale} />
  ) : (
    <Type aria-hidden="true" className="type-mark" />
  )
}
export function WordLabel({ word }: { word: Word }) {
  const { t } = useUi()
  return (
    <>
      <b lang={word.resolvedLocale ?? undefined} dir="auto">
        {word.label ?? t('Word unavailable')}
      </b>
      {word.resolvedLocale && word.resolvedLocale !== word.requestedLocale && (
        <small>
          {t('Translation')} · {languages[word.resolvedLocale]}
        </small>
      )}
    </>
  )
}
