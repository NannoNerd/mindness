import { useEffect, useRef, useState, type FormEvent } from 'react'
import { accountError, changePassword, saveDisplayName, type Account } from './account'
import { PasswordField } from './AuthScreen'
import { backend } from './data'
import { Avatar, Brand, Icon } from './ui'

type Section = 'profile' | 'password'
type Feedback = { error: boolean; message: string }

function Notice({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null
  return (
    <p className={`notice ${feedback.error ? 'notice-error' : ''}`} role={feedback.error ? 'alert' : 'status'}>
      <Icon name={feedback.error ? 'exclamation-circle' : 'check2-circle'} />
      {feedback.message}
    </p>
  )
}

export function AccountScreen({ account, onBack }: { account: Account; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState<Section | null>(null)
  const [profileNotice, setProfileNotice] = useState<Feedback | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<Feedback | null>(null)
  const [passwordRevision, setPasswordRevision] = useState(0)
  const name = draft ?? account.name
  const busy = saving !== null

  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>, section: Section) {
    event.preventDefault()
    if (busy || !backend) return
    const profile = section === 'profile'
    const notice = profile ? setProfileNotice : setPasswordNotice
    const fields = new FormData(event.currentTarget)
    notice(null)
    setSaving(section)
    try {
      const error = profile
        ? await saveDisplayName(backend.auth, account.id, name)
        : await changePassword(backend.auth, account.id,
          String(fields.get('current-password') ?? ''),
          String(fields.get('password') ?? ''),
          String(fields.get('confirm-password') ?? ''))
      if (error) {
        notice({ error: true, message: error })
        return
      }
      if (profile) setDraft(null)
      else setPasswordRevision(revision => revision + 1)
      notice({ error: false, message: profile ? 'Nome de exibição atualizado.' : 'Senha alterada com sucesso.' })
    } catch (cause) {
      notice({ error: true, message: accountError(cause) })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="account-page">
      <header className="topbar">
        <Brand />
        <button className="button button-secondary button-small" type="button" disabled={busy} onClick={onBack}>
          <Icon name="arrow-left" /> Voltar
        </button>
      </header>
      <main className="content account-content" aria-labelledby="account-title">
        <div className="page-heading">
          <h1 id="account-title" tabIndex={-1} ref={heading}>Minha conta</h1>
        </div>
        <div className="account-grid">
          <form className="card account-form" onSubmit={event => submit(event, 'profile')} aria-labelledby="profile-title">
            <h2 id="profile-title"><Icon name="person" /> Perfil</h2>
            <div className="account-identity">
              <Avatar name={account.name} />
              <div>
                <strong>{account.name}</strong>
                <span>{account.email}</span>
              </div>
            </div>
            <div className="field">
              <label htmlFor="display-name">Nome de exibição</label>
              <input
                id="display-name"
                name="display-name"
                autoComplete="nickname"
                value={name}
                maxLength={100}
                required
                disabled={busy}
                onChange={event => { setDraft(event.target.value); setProfileNotice(null) }}
              />
            </div>
            <Notice feedback={profileNotice} />
            <button className="button button-primary" disabled={busy || name.trim() === account.name}>
              {saving === 'profile' ? 'Salvando…' : 'Salvar nome'}
            </button>
          </form>

          <form className="card account-form auth-form" onSubmit={event => submit(event, 'password')}
            onChange={() => setPasswordNotice(null)} aria-labelledby="password-title">
            <h2 id="password-title"><Icon name="shield-lock" /> Alterar senha</h2>
            <input type="text" hidden readOnly name="username" autoComplete="username" value={account.email} />
            <fieldset key={passwordRevision} disabled={busy}>
              <PasswordField label="Senha atual" name="current-password" autoComplete="current-password" />
              <PasswordField label="Nova senha" name="password" autoComplete="new-password" />
              <p className="account-hint">Use pelo menos 10 caracteres.</p>
              <PasswordField label="Confirmar nova senha" name="confirm-password" autoComplete="new-password" />
            </fieldset>
            <Notice feedback={passwordNotice} />
            <button className="button button-primary" disabled={busy}>
              {saving === 'password' ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </form>
        </div>
      </main>
    </div>
  )
}
