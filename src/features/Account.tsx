import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, errorLabel, recoveryCode, login, uuid } from '../core/api'
import { go } from '../core/hooks'
import { useUi } from '../core/ui'
import { Action, Gate } from '../components/Common'
export function Account({ logout, locked }: { logout: () => Promise<void>; locked: boolean }) {
  const { user, signIn, t, notice } = useUi()
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [code, setCode] = useState(''),
    [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const label = mode === 'login' ? 'Sign in' : mode === 'register' ? 'Register' : 'Reset password'
  const change = (next: typeof mode) => {
    setMode(next)
    setCode(next === 'login' ? '' : recoveryCode())
    setSaved(false)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget),
      username = String(form.get('username')),
      password = String(form.get('password'))
    setBusy(true)
    try {
      if (mode === 'login') {
        const me = await login(username, password)
        signIn(me)
        go('/home')
      } else {
        if (!saved) return
        if (mode === 'register')
          await api('/auth/register', 'POST', {
            username,
            password,
            role: form.get('role'),
            recoveryCode: code,
          })
        else
          await api('/auth/password-reset', 'POST', {
            username,
            newPassword: password,
            newRecoveryCode: code,
            recoveryCode: form.get('old'),
          })
        change('login')
        notice('Request received. Sign in to continue.')
      }
    } catch (err) {
      notice(errorLabel(err))
    } finally {
      setBusy(false)
    }
  }
  if (user || locked)
    return (
      <>
        <h1>{t('Session')}</h1>
        <section className="panel">
          {user && (
            <p>
              {t('Account ID')} <code>{user.id}</code>
            </p>
          )}
          <Action run={logout}>{t('Sign out')}</Action>
        </section>
      </>
    )
  return (
    <>
      <h1>{t(label)}</h1>
      <section className="panel">
        <form key={mode} className="form-stack" onSubmit={submit}>
          <label>
            {t('Username')}
            <input
              name="username"
              required
              pattern="[A-Za-z0-9_]{3,64}"
              maxLength={64}
              autoComplete="username"
            />
            {mode !== 'login' && <small>{t('Use 3–64 letters, digits or underscores.')}</small>}
          </label>
          <label>
            {t(mode === 'reset' ? 'New password' : 'Password')}
            <input
              type="password"
              name="password"
              minLength={mode === 'login' ? 1 : 15}
              maxLength={128}
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            {mode !== 'login' && <small>{t('Use at least 15 characters.')}</small>}
          </label>
          {mode === 'register' && (
            <label>
              {t('Role')}
              <select name="role">
                <option value="AAC_USER">{t('AAC user')}</option>
                <option value="CAREGIVER">{t('Caregiver')}</option>
                <option value="THERAPIST">{t('Speech-language therapist')}</option>
              </select>
            </label>
          )}
          {mode === 'reset' && (
            <label>
              {t('Recovery code')}
              <input
                name="old"
                type="password"
                required
                pattern="[A-Za-z0-9_\-]{43}"
                autoComplete="off"
              />
            </label>
          )}
          {mode !== 'login' && (
            <>
              <h3>{t('New recovery code')}</h3>
              <p>{t('Save this code offline before continuing.')}</p>
              <code className="secret">{code}</code>
              <label className="check">
                <input
                  type="checkbox"
                  checked={saved}
                  onChange={(e) => setSaved(e.target.checked)}
                  required
                />
                {t('I saved my code')}
              </label>
            </>
          )}
          <button className="primary" disabled={busy || (mode !== 'login' && !saved)}>
            {t(label)}
          </button>
        </form>
        <div className="actions">
          {mode !== 'login' && <button onClick={() => change('login')}>{t('Sign in')}</button>}
          {mode !== 'register' && <button onClick={() => change('register')}>{t('Register')}</button>}
          {mode !== 'reset' && <button onClick={() => change('reset')}>{t('Reset password')}</button>}
        </div>
      </section>
    </>
  )
}
export function Shared() {
  const { user, t, notice, switchSubject, subject, editable } = useUi()
  const [owner, setOwner] = useState(''),
    [grant, setGrant] = useState(''),
    [delegate, setDelegate] = useState(''),
    [role, setRole] = useState('CAREGIVER'),
    [level, setLevel] = useState('VIEW')
  if (!user) return <Gate />
  const canDelegate = user.roles.some((r) => ['CAREGIVER', 'THERAPIST'].includes(r))
  return (
    <>
      <h1>{t('Shared workspace')}</h1>
      <section className="panel">
        <p>
          {t('Account ID')} <code>{user.id}</code>
        </p>
        {subject && subject !== user.id && (
          <div className="actions">
            <strong>{t(editable ? 'Can edit' : 'View only')}</strong>
            <button onClick={() => switchSubject(null)}>{t('My workspace')}</button>
          </div>
        )}
      </section>
      {canDelegate && (
        <section className="panel">
          <div className="fields">
            <label>
              {t('Owner ID')}
              <input value={owner} onChange={(e) => setOwner(e.target.value.trim())} />
            </label>
            <label>
              {t('Invitation ID')}
              <input value={grant} onChange={(e) => setGrant(e.target.value.trim())} />
            </label>
          </div>
          <div className="actions">
            <Action
              disabled={!uuid.test(owner) || !uuid.test(grant)}
              run={async () => {
                await api('/users/' + owner + '/grants/' + grant + '/accept', 'POST')
                notice('Saved')
              }}
            >
              {t('Accept invitation')}
            </Action>
            <Action
              disabled={!uuid.test(owner) || owner === user.id}
              run={async () => {
                await api('/users/' + owner + '/board-access')
                switchSubject(owner)
                go('/boards')
              }}
            >
              {t('Open workspace')}
            </Action>
          </div>
        </section>
      )}
      {user.roles.includes('AAC_USER') && (!subject || subject === user.id) && (
        <section className="panel">
          <h2>{t('Grant access')}</h2>
          <div className="fields">
            <label>
              {t('Delegate ID')}
              <input value={delegate} onChange={(e) => setDelegate(e.target.value.trim())} />
            </label>
            <label>
              {t('Role')}
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="CAREGIVER">{t('Caregiver')}</option>
                <option value="THERAPIST">{t('Speech-language therapist')}</option>
              </select>
            </label>
            <label>
              {t('Permission')}
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="VIEW">{t('View only')}</option>
                <option value="EDIT">{t('Can edit')}</option>
              </select>
            </label>
          </div>
          <Action
            disabled={!uuid.test(delegate)}
            run={async () => {
              const result = await api<{ id: string }>('/users/' + user.id + '/grants', 'POST', {
                delegateId: delegate,
                delegateRole: role,
                level,
              })
              setGrant(result.id)
              notice('Saved')
            }}
          >
            {t('Grant access')}
          </Action>
          <div className="fields">
            <label>
              {t('Invitation ID')}
              <input value={grant} onChange={(e) => setGrant(e.target.value.trim())} />
            </label>
            <Action
              disabled={!uuid.test(grant)}
              run={async () => {
                await api('/users/' + user.id + '/grants/' + grant, 'DELETE')
                setGrant('')
                notice('Saved')
              }}
            >
              {t('Revoke')}
            </Action>
          </div>
        </section>
      )}
    </>
  )
}
