import { useCallback, useEffect, useState } from 'react'
import { backend } from '../data'
import { practiceTimeZone, capitalized, dayOf, describeDay, describeTimeRange } from '../dates'
import { formatLabels, type Patient } from '../model'
import { Brand, Icon, Loading } from '../ui'
import { useResource } from '../useResource'
import { canJoin, type MySession, type PatientAccess } from './protocol'
import { Visit } from './Visit'
import './session.css'

type LinkStatus = PatientAccess | 'error' | 'loading'

export function ProfileLink({ patient, changed }: { patient: Patient; changed: boolean }) {
  const [state, setState] = useState<LinkStatus>('loading')
  const email = patient.email
  const id = patient.id
  const update = useCallback(async (action: 'link' | 'unlink' | 'status', signal?: AbortSignal) => {
    if (!backend) return
    setState('loading')
    try {
      const result = await backend.rpc('patient_access', { p_patient: id, p_action: action, p_email: email })
        .abortSignal(signal ?? AbortSignal.timeout(12000))
      if (!signal?.aborted) setState(result.data?.state ?? 'error')
    } catch { if (!signal?.aborted) setState('error') }
  }, [email, id])
  useEffect(() => {
    const controller = new AbortController()
    if (email && patient.active && !changed) void update('status', controller.signal)
    return () => controller.abort()
  }, [changed, update, email, patient.active])
  if (!backend) return null
  const message = {
    loading: 'Conferindo o acesso…',
    unavailable: 'Atualize o cadastro antes de vincular o perfil.',
    error: 'Não foi possível conferir o acesso.',
    duplicate: 'Já existe outro vínculo ou cadastro com esse e-mail. Confira os dados.',
    missing: 'Ainda não há uma conta de paciente confirmada com esse e-mail. Crie ou confirme a conta em Usuários na Lovable Cloud.',
    linked: 'Perfil vinculado. O paciente pode acessar as próprias sessões.',
    unlinked: 'Conta confirmada encontrada. Confira a identidade antes de liberar as sessões.',
  }
  const available = patient.active && email && !changed
  return (
    <div className="profile-link">
      <strong><Icon name="person-check" /> Acesso do paciente</strong>
      <p role="status">{changed ? 'Salve as mudanças e reabra o cadastro. Alterar o e-mail ou inativar o paciente remove o vínculo anterior.' :
        available ? message[state] : 'Para vincular o perfil, salve um e-mail e mantenha o paciente ativo.'}</p>
      {available && (state === 'unlinked' || state === 'linked') &&
        <button type="button" className="text-button" onClick={() => {
          const link = state === 'unlinked'
          if (window.confirm(link ? 'Liberar as sessões de ' + patient.name + ' para a conta ' + email + '?' :
            'Remover o acesso deste perfil às sessões? Os links de convite já enviados continuam válidos.')) {
            void update(link ? 'link' : 'unlink')
          }
        }}>{state === 'linked' ? 'Desvincular perfil' : 'Vincular perfil'}</button>}
      {available && ['error', 'missing', 'duplicate'].includes(state) &&
        <button type="button" className="text-button" onClick={() => void update('status')}>Conferir novamente</button>}
    </div>
  )
}

async function loadSessions(signal: AbortSignal) {
  if (!backend) throw Error('unavailable')
  const result = await backend.rpc('my_sessions', {}).abortSignal(signal)
  if (result.error || !result.data) throw Error('unavailable')
  return result.data
}

export function PatientPortal({ accountLabel, openAccount, busy, error, leave }: {
  accountLabel: string; openAccount: () => void; busy: boolean; error: boolean; leave: () => void
}) {
  const [visit, setVisit] = useState<MySession | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  const { data, error: failure, pending } = useResource(loadSessions, revision, !visit)
  useEffect(() => {
    if (visit) return
    const check = () => { if (!document.hidden) refresh() }
    window.addEventListener('focus', check)
    const timer = window.setInterval(check, 20000)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', check) }
  }, [visit, refresh])

  if (visit) return <Visit target={{ kind: 'profile', appointment: visit }} onBack={() => { refresh(); setVisit(null) }} />
  const now = Date.now()
  return (
    <div className="portal">
      <header className="topbar"><Brand />
        <button className="button button-secondary button-small" onClick={leave} disabled={busy}>Sair da conta <Icon name="box-arrow-right" /></button>
      </header>
      <main>
        <div className="portal-title">
          <div><span>Conta de paciente.</span><h1>Minhas sessões</h1></div>
          <button className="button button-secondary" onClick={openAccount}><Icon name="person-circle" /> Minha conta · {accountLabel}</button>
        </div>
        {error && <p role="alert">Não foi possível sair. Tente novamente.</p>}
        <section className="card portal-list">
          <header><h2>Próximos atendimentos</h2>
            <button type="button" className="text-button" onClick={refresh}><Icon name="arrow-clockwise" /> Atualizar</button>
          </header>
          {pending ? <Loading /> : failure ? <p role="alert">Não foi possível consultar as sessões. Tente atualizar.</p>
            : !data?.linked ? <p>Seu perfil ainda não está vinculado ao cadastro do consultório. Peça à equipe para conferir seu e-mail e vincular a conta.</p>
            : !data.sessions.length ? <p>Você ainda não tem sessões agendadas.</p>
            : data.sessions.map((session, i) => {
              const online = session.format === 'online'
              const enabled = canJoin(session, now)
              return <details key={session.id} open={i === 0 || enabled}>
                <summary>
                  <Icon name={online ? 'camera-video' : 'geo-alt'} />
                  <span><strong>{capitalized(describeDay(dayOf(session.starts_at)))}</strong>
                    <small>{describeTimeRange(session.starts_at,session.ends_at)} · {formatLabels[session.format]}</small></span>
                  <Icon name="chevron-down" />
                </summary>
                {online ? <div className="join-actions">
                  <p>{enabled ? 'Confira a câmera e o microfone. A equipe autoriza sua entrada na sala.' : 'A entrada abre 30 minutos antes do horário agendado.'}</p>
                  <button className="button button-primary" disabled={!enabled} onClick={() => setVisit(session)}>
                    <Icon name="camera-video" /> Entrar na videochamada</button>
                </div> : <p>Seu atendimento será presencial.</p>}
              </details>
            })}
        </section>
        <p className="session-hint">Horários do consultório · {Intl.DateTimeFormat('pt-BR', { timeZone: practiceTimeZone, timeZoneName: 'long' }).formatToParts(now).find(p => p.type === 'timeZoneName')?.value}</p>
      </main>
    </div>
  )
}
