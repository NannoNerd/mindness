import { useState } from 'react'
import { AccountScreen } from './AccountScreen'
import type { Account } from './account'
import { Brand, Icon } from './ui'

export function AccessScreen({ kind, account, retry, signOut }: {
  kind: 'patient' | 'unavailable'
  account?: Account
  retry?: () => void
  signOut: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [inAccount, setInAccount] = useState(false)
  const [error, setError] = useState(false)
  const patient = kind === 'patient'

  async function leave() {
    setBusy(true)
    setError(false)
    try {
      await signOut()
    } catch {
      setError(true)
      setBusy(false)
    }
  }

  if (patient && account && inAccount) {
    return <AccountScreen account={account} onBack={() => setInAccount(false)} />
  }

  return (
    <main className="auth-layout">
      <div className="auth-main">
        <header className="auth-brand"><Brand /></header>
        <section className="auth-content" aria-labelledby="access-title">
          <div className="auth-eyebrow"><span />ACESSO MINDNESS</div>
          <h1 id="access-title">{patient ? 'Conta de paciente.' : 'Acesso indisponível.'}</h1>
          <p className="auth-intro">
            {patient
              ? 'Esta conta foi cadastrada como paciente. As funções de gestão do consultório são exclusivas da médica e da administração.'
              : 'Não foi possível confirmar o papel desta conta. Tente novamente ou saia da conta.'}
          </p>
          {error && <p className="notice notice-error" role="alert">Não foi possível sair. Tente novamente.</p>}
          <div className="auth-form">
            {patient && account && (
              <button type="button" className="button button-secondary patient-account" onClick={() => setInAccount(true)} disabled={busy}>
                <Icon name="person-circle" /> <span>Minha conta · {account.email || account.name}</span> <Icon name="chevron-right" />
              </button>
            )}
            {retry && (
              <button type="button" className="button button-primary auth-submit" onClick={retry} disabled={busy}>
                Tentar novamente <Icon name="arrow-repeat" />
              </button>
            )}
            <button type="button" className={`button ${retry ? 'button-secondary' : 'button-primary'} auth-submit`} onClick={leave} disabled={busy}>
              {busy ? 'Saindo…' : 'Sair da conta'} {!busy && <Icon name="box-arrow-right" />}
            </button>
          </div>
        </section>
        <div className="auth-footer"><Icon name="shield-lock" /> {patient ? 'Acesso de paciente' : 'Acesso protegido'}</div>
      </div>
      <div className="auth-photo" aria-hidden="true" />
    </main>
  )
}
