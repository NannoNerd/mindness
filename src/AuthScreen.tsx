import { useState, type FormEvent } from 'react'
import { backend } from './data'
import { Brand, Icon, Loading } from './ui'

type Mode = 'login' | 'request-reset' | 'new-password'

const copy = {
  login: {
    title: 'Acesse seu consultório.',
    description: 'Entre com seu e-mail e senha.',
    button: 'Entrar',
  },
  'request-reset': {
    title: 'Recupere seu acesso.',
    description: 'Informe o e-mail da sua conta para receber um link de redefinição.',
    button: 'Enviar link',
  },
  'new-password': {
    title: 'Crie uma nova senha.',
    description: 'Use pelo menos 10 caracteres.',
    button: 'Salvar nova senha',
  },
} satisfies Record<Mode, { title: string; description: string; button: string }>

export function PasswordField({ label, name, autoComplete }: {
  label: string
  name: string
  autoComplete: 'current-password' | 'new-password'
}) {
  const [visible, setVisible] = useState(false)
  const visibilityLabel = name === 'confirm-password' ? 'senha de confirmação' : label.toLowerCase()
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="field-with-icon">
        <Icon name="lock" />
        <input
          id={name}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          minLength={autoComplete === 'new-password' ? 10 : undefined}
          placeholder="••••••••••"
          required
        />
        <button
          type="button"
          className="icon-button password-toggle"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${visibilityLabel}`}
          aria-pressed={visible}
        >
          <Icon name={visible ? 'eye-slash' : 'eye'} />
        </button>
      </div>
    </div>
  )
}

export function AuthScreen({ loading, recovering, badRecoveryLink, startDemo, finishRecovery }: {
  loading: boolean
  recovering: boolean
  badRecoveryLink: boolean
  startDemo: (() => void) | undefined
  finishRecovery: (signedIn: boolean) => Promise<void>
}) {
  const [mode, setMode] = useState<Exclude<Mode, 'new-password'>>(badRecoveryLink ? 'request-reset' : 'login')
  const [message, setMessage] = useState(badRecoveryLink ? 'Este link não pôde ser aberto. Solicite um novo no navegador em que você vai usá-lo.' : '')
  const [error, setError] = useState(badRecoveryLink)
  const [busy, setBusy] = useState(false)
  const current = recovering ? 'new-password' : mode
  const content = copy[current]
  const demoAvailable = import.meta.env.DEV && import.meta.env.MODE === 'demo' && Boolean(startDemo)

  function changeMode(next: typeof mode) {
    setMode(next)
    setMessage('')
    setError(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !backend) return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    if (current === 'new-password' && password !== fields.get('confirm-password')) {
      setError(true)
      setMessage('As duas senhas precisam ser iguais.')
      return
    }

    setBusy(true)
    setMessage('')
    setError(false)
    try {
      if (current === 'request-reset') {
        const redirect = new URL('/?recuperar=1', window.location.origin)
        const { error: authError } = await backend.auth.resetPasswordForEmail(email, { redirectTo: redirect.href })
        if (authError) throw authError
        setMessage('Se o e-mail estiver cadastrado, você receberá um link. Abra-o neste mesmo navegador.')
      } else if (current === 'new-password') {
        const { error: authError } = await backend.auth.updateUser({ password })
        if (authError) throw authError
        await finishRecovery(true)
      } else {
        const { error: authError } = await backend.auth.signInWithPassword({ email, password })
        if (authError) throw authError
      }
    } catch (cause) {
      const code = typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : null
      const messages = {
        login: code === 'invalid_credentials' || code === 'email_not_confirmed'
          ? 'Não foi possível entrar com esse e-mail e senha.'
          : 'Não foi possível entrar agora. Tente novamente.',
        'request-reset': 'Não foi possível enviar o link agora. Tente novamente em instantes.',
        'new-password': code === 'same_password'
          ? 'Escolha uma senha diferente da anterior.'
          : 'Não foi possível salvar a nova senha. Tente novamente ou solicite outro link.',
      }
      setError(true)
      setMessage(messages[current])
    } finally {
      setBusy(false)
    }
  }

  async function leaveRecovery() {
    setBusy(true)
    try {
      await finishRecovery(false)
      changeMode('login')
    } catch {
      setError(true)
      setMessage('Não foi possível encerrar a redefinição. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-layout">
      <div className="auth-main">
        <header className="auth-brand"><Brand /></header>
        <section className="auth-content" aria-labelledby="auth-title">
          <div className="auth-eyebrow"><span />GESTÃO DO CONSULTÓRIO</div>
          <h1 id="auth-title">{content.title}</h1>
          <p className="auth-intro">{content.description}</p>

          {loading ? <Loading label="Verificando seu acesso…" /> : (
            <>
              <form className="auth-form" key={current} onSubmit={submit}>
                {current !== 'new-password' && (
                  <div className="field">
                    <label htmlFor="email">E-mail</label>
                    <div className="field-with-icon">
                      <Icon name="envelope" />
                      <input id="email" name="email" type="email" autoComplete="username" placeholder="voce@exemplo.com" required />
                    </div>
                  </div>
                )}
                {current !== 'request-reset' && (
                  <PasswordField
                    name="password"
                    label={current === 'new-password' ? 'Nova senha' : 'Senha'}
                    autoComplete={current === 'new-password' ? 'new-password' : 'current-password'}
                  />
                )}
                {current === 'new-password' && (
                  <PasswordField name="confirm-password" label="Confirme a nova senha" autoComplete="new-password" />
                )}
                {current === 'login' && (
                  <button type="button" className="text-button forgot-password" onClick={() => changeMode('request-reset')} disabled={busy}>
                    Esqueci minha senha
                  </button>
                )}
                {message && <p className={`notice ${error ? 'notice-error' : ''}`} role={error ? 'alert' : 'status'}>{message}</p>}
                {!backend && <p className="notice"><Icon name="info-circle" />{demoAvailable ? 'Prévia disponível com dados fictícios.' : 'Aguardando a configuração do acesso ao consultório.'}</p>}
                <button className="button button-primary auth-submit" disabled={busy || !backend}>
                  {busy ? 'Aguarde…' : content.button}
                  {!busy && <Icon name="arrow-right" />}
                </button>
                {current === 'request-reset' && (
                  <button className="text-button auth-back" type="button" onClick={leaveRecovery} disabled={busy}>
                    <Icon name="arrow-left" /> Voltar para o login
                  </button>
                )}
                {current === 'new-password' && (
                  <button className="text-button auth-back" type="button" onClick={leaveRecovery} disabled={busy}>
                    <Icon name="arrow-left" /> Voltar para o login
                  </button>
                )}
              </form>
              {demoAvailable && current === 'login' && (
                <button className={`button ${backend ? 'button-secondary' : 'button-primary'} demo-button`} onClick={startDemo}>
                  <Icon name="play-circle" /> Explorar demonstração
                </button>
              )}
            </>
          )}
        </section>
        <div className="auth-footer"><Icon name="shield-lock" /> Acesso exclusivo do profissional</div>
      </div>
      <div className="auth-photo" aria-hidden="true" />
    </main>
  )
}
