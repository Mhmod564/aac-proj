import { useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { Copy, FolderOpen, Plus } from 'lucide-react'
import { Action, Gate, Pager, ReadState } from '../components/Common'
import { api, ApiError, errorLabel, query } from '../core/api'
import { go, useRead } from '../core/hooks'
import { useUi } from '../core/ui'
import type { Board, BoardView, Page, Word } from '../core/types'
import type { EditAction, Operation, PendingEdit } from '../core/operations'
import type { Label } from '../core/i18n'
export function Boards() {
  const { t, scope, user, editable, prefs, notice } = useUi()
  const [offset, setOffset] = useState(0),
    [busy, setBusy] = useState(false)
  const boards = useRead<Page<Board>>(user ? query(scope + '/boards', { limit: 24, offset }) : null)
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget),
      title = String(f.get('title')).trim()
    const copy = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'copy'
    setBusy(true)
    try {
      const board = copy
        ? await api<Board>(scope + '/starter-boards/basics/copy', 'POST', { title, locale: prefs.words })
        : await api<Board>(scope + '/boards', 'POST', {
            title,
            rows: Number(f.get('rows')),
            columns: Number(f.get('columns')),
            locale: prefs.words,
            direction: prefs.words === 'en' ? 'LTR' : 'RTL',
          })
      go('/editor/' + board.id)
    } catch (err) {
      notice(errorLabel(err))
    } finally {
      setBusy(false)
    }
  }
  if (!user) return <Gate />
  return (
    <>
      <h1>{t('My boards')}</h1>
      <section className="panel">
        <ReadState state={boards} empty={boards.data?.items.length === 0} />
        {boards.data?.items.map((b) => (
          <div key={b.id} className="row-item">
            <strong dir="auto">{b.title}</strong>
            <span>
              {b.rows} × {b.columns}
            </span>
            <a className="btn" href={'#/board/' + b.id}>
              <FolderOpen />
              {t('Open board')}
            </a>
            {editable && (
              <a className="btn" href={'#/editor/' + b.id}>
                {t('Edit')}
              </a>
            )}
          </div>
        ))}
        <Pager offset={offset} next={boards.data?.nextOffset} set={setOffset} />
      </section>
      {editable && (
        <form className="panel" onSubmit={create}>
          <h2>{t('Create board')}</h2>
          <div className="fields">
            <label>
              {t('Board title')}
              <input name="title" required maxLength={160} />
            </label>
            <Dimensions rows={2} columns={3} />
          </div>
          <div className="actions">
            <button className="primary" disabled={busy} value="create">
              <Plus />
              {t('Create board')}
            </button>
            <button disabled={busy} value="copy">
              <Copy />
              {t('Copy starter')}
            </button>
          </div>
        </form>
      )}
    </>
  )
}
function Dimensions({ rows, columns }: { rows: number; columns: number }) {
  const { t } = useUi()
  return (
    <>
      {(['rows', 'columns'] as const).map((k) => (
        <label key={k}>
          {t(k === 'rows' ? 'Rows' : 'Columns')}
          <input
            name={k}
            type="number"
            required
            min={1}
            max={32}
            defaultValue={k === 'rows' ? rows : columns}
          />
        </label>
      ))}
    </>
  )
}
const types = {
  addTile: 'Add tile',
  replaceEntry: 'Replace word',
  moveTile: 'Move tile',
  swapTiles: 'Swap tiles',
  removeTile: 'Remove tile',
} as const
type TileType = keyof typeof types
const operation = (action: EditAction, baseRevision: number): Operation => ({
  action,
  baseRevision,
  issuedAt: new Date().toISOString(),
  operationId: crypto.randomUUID(),
})
export function Editor({ id }: { id: string }) {
  const { t, user, editable, scope, prefs, notice, drafts, setDraft } = useUi()
  const path = scope + '/boards/' + id,
    read = useRead<BoardView>(user && editable ? query(path, { locale: prefs.words }) : null)
  const pending = drafts[id]
  const setPending = (draft: PendingEdit | null) => setDraft(id, draft)
  const [issue, setIssue] = useState<Label | null>(null),
    [busy, setBusy] = useState(false)
  const active = useRef(false)
  async function send(op: Operation) {
    if (active.current) return
    active.current = true
    setBusy(true)
    setIssue(null)
    setPending({ op, conflict: false })
    try {
      await api(path + '/operations', 'POST', op)
      setPending(null)
      read.retry()
      notice('Saved')
    } catch (err) {
      setIssue(errorLabel(err))
      if (err instanceof ApiError && err.status < 500) {
        if (['STALE_REVISION', 'OPERATION_EXPIRED', 'OPERATION_ID_REUSED'].includes(err.message)) {
          setPending({ op, conflict: true })
          read.retry()
        } else {
          setPending(null)
          if (err.status === 404) read.retry()
        }
      }
    } finally {
      active.current = false
      setBusy(false)
    }
  }
  if (!user) return <Gate />
  if (!editable) return <div role="status">{t('View only')}</div>
  const b = read.data
  return (
    <>
      <h1>{t('Board editor')}</h1>
      <ReadState state={read} />
      {issue && (
        <p className="notice" role="alert">
          {t(issue)}
        </p>
      )}
      {pending && (
        <section className="panel">
          <h2>
            {t(
              pending.op.action.type === 'updateBoard' ? 'Board editor' : types[pending.op.action.type],
            )}
          </h2>
          <p dir="auto">
            {pending.op.action.type === 'updateBoard'
              ? [
                  pending.op.action.changes.title,
                  pending.op.action.changes.rows + ' × ' + pending.op.action.changes.columns,
                ].join(' · ')
              : [
                  'row' in pending.op.action
                    ? t('Position') +
                      ' ' +
                      (pending.op.action.row + 1) +
                      ', ' +
                      (pending.op.action.column + 1)
                    : '',
                  'tileId' in pending.op.action
                    ? b?.tiles.find(
                        (tile) => 'tileId' in pending.op.action && tile.id === pending.op.action.tileId,
                      )?.entry?.label
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          <div className="actions">
            {pending.conflict ? (
              <button
                disabled={busy || !b}
                onClick={() => b && send(operation(pending.op.action, b.revision))}
              >
                {t('Reapply')}
              </button>
            ) : (
              <button disabled={busy} onClick={() => send(pending.op)}>
                {t('Retry same change')}
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => {
                setPending(null)
                setIssue(null)
              }}
            >
              {t('Discard')}
            </button>
          </div>
        </section>
      )}
      {b && (
        <EditorForm
          board={b}
          disabled={!!pending || busy}
          apply={(action) => send(operation(action, b.revision))}
        />
      )}
    </>
  )
}
function EditorForm({
  board: b,
  disabled,
  apply,
}: {
  board: BoardView
  disabled: boolean
  apply: (a: EditAction) => Promise<void>
}) {
  const { scope, t, prefs } = useUi(),
    path = scope + '/boards/' + b.id
  const [mode, setMode] = useState<TileType>('addTile'),
    [tile, setTile] = useState(''),
    [search, setSearch] = useState(''),
    [offset, setOffset] = useState(0)
  const catalog = useRead<Page<Word>>(
    query(scope + '/vocabulary', { locale: prefs.words, q: search.trim(), limit: 24, offset }),
  )
  const sameTile = tile || b.tiles[0]?.id || ''
  const options = b.tiles.map((item) => (
    <option key={item.id} value={item.id}>
      {item.row + 1}, {item.column + 1} · {item.entry?.label ?? t('Word unavailable')}
    </option>
  ))
  function edit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget),
      entryId = String(f.get('word')),
      row = Number(f.get('row')) - 1,
      column = Number(f.get('column')) - 1
    switch (mode) {
      case 'addTile':
        void apply({ type: mode, entryId, tileId: crypto.randomUUID(), row, column })
        break
      case 'moveTile':
        void apply({ type: mode, tileId: sameTile, row, column })
        break
      case 'swapTiles':
        void apply({ type: mode, tileId: sameTile, otherTileId: String(f.get('other')) })
        break
      case 'replaceEntry':
        void apply({ type: mode, tileId: sameTile, entryId })
        break
      case 'removeTile':
        void apply({ type: mode, tileId: sameTile })
        break
    }
  }
  const metadata = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    void apply({
      type: 'updateBoard',
      changes: {
        title: String(form.get('title')).trim(),
        rows: Number(form.get('rows')),
        columns: Number(form.get('columns')),
      },
    })
  }
  return (
    <fieldset disabled={disabled}>
      <section className="panel">
        <h2 dir="auto">{b.title}</h2>
        <a className="btn" href={'#/board/' + b.id}>
          {t('Open board')}
        </a>
        <form onSubmit={metadata}>
          <div className="fields">
            <label>
              {t('Board title')}
              <input name="title" defaultValue={b.title} required maxLength={160} />
            </label>
            <Dimensions rows={b.rows} columns={b.columns} />
          </div>
          <button>{t('Save')}</button>
        </form>
      </section>
      <section className="panel">
        <div className="physical-scroll">
          <div
            className="physical-grid"
            style={{ '--columns': b.columns, '--rows': b.rows } as CSSProperties}
          >
            {b.tiles.map((v) => (
              <button
                key={v.id}
                style={{ gridRow: v.row + 1, gridColumn: v.column + 1 }}
                aria-pressed={v.id === sameTile}
                onClick={() => {
                  setTile(v.id!)
                  setMode('moveTile')
                }}
              >
                {v.entry?.label ?? t('Word unavailable')} ({v.row + 1}, {v.column + 1})
              </button>
            ))}
          </div>
        </div>
        <form onSubmit={edit}>
          <div className="fields">
            <label>
              {t('Edit')}
              <select value={mode} onChange={(e) => setMode(e.target.value as TileType)}>
                {(Object.keys(types) as TileType[]).map((k) => (
                  <option key={k} value={k}>
                    {t(types[k])}
                  </option>
                ))}
              </select>
            </label>
            {mode !== 'addTile' && (
              <label>
                {t('Selected tile')}
                <select required value={sameTile} onChange={(e) => setTile(e.target.value)}>
                  {options}
                </select>
              </label>
            )}
            {mode === 'swapTiles' && (
              <label>
                {t('Other tile')}
                <select required name="other">
                  {options.filter((o) => o.key !== sameTile)}
                </select>
              </label>
            )}
            {['addTile', 'replaceEntry'].includes(mode) && (
              <>
                <label>
                  {t('Search words')}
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
                  {t('Word')}
                  <select name="word" required>
                    {catalog.data?.items.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {['moveTile', 'addTile'].includes(mode) &&
              (['row', 'column'] as const).map((k) => (
                <label key={k}>
                  {t(k === 'row' ? 'Row' : 'Column')}
                  <input
                    required
                    name={k}
                    type="number"
                    min={1}
                    max={k === 'row' ? b.rows : b.columns}
                    defaultValue={1}
                  />
                </label>
              ))}
          </div>
          <button className="primary">{t('Apply')}</button>
        </form>
        {['addTile', 'replaceEntry'].includes(mode) && (
          <>
            <ReadState state={catalog} />
            <Pager offset={offset} next={catalog.data?.nextOffset} set={setOffset} />
          </>
        )}
      </section>
      <section className="panel">
        <div className="actions">
          <Action
            run={async () => {
              const copy = await api<Board>(path + '/duplicate', 'POST', {
                title: (b.title + ' · ' + t('Duplicate')).slice(0, 160),
              })
              go('/editor/' + copy.id)
            }}
          >
            {t('Duplicate')}
          </Action>
          <Action
            run={async () => {
              if (window.confirm(t('Delete this board?'))) {
                await api(path, 'DELETE', { revision: b.revision })
                go('/boards')
              }
            }}
          >
            {t('Delete')}
          </Action>
        </div>
      </section>
    </fieldset>
  )
}
