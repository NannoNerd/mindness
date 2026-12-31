import { useCallback, useEffect, useMemo, useState } from 'react'
import { AccountScreen } from './AccountScreen'
import type { Account } from './account'
import { Visit } from './video/Visit'
import { Telemedicine } from './video/Telemedicine'
import { Agenda } from './Agenda'
import { backend } from './data'
import { watchPractice } from './live'
import { addDays, atTime, dayOf, startOfWeek } from './dates'
import { PatientEditor, SessionEditor } from './Editors'
import { pages, type Appointment, type Page, type Patient, type PracticeData } from './model'
import { Overview } from './Overview'
import { Patients } from './Patients'
import { Avatar, Brand, Icon } from './ui'
import { useResource } from './useResource'

type Editor = { kind: 'session'; date: string; appointment?: Appointment } | { kind: 'patient'; patient: Patient | undefined }

export function Workspace({ account, data, doctor = false, administrator = false, demo = false, signOut }: {
  account: Account
  data: PracticeData
  demo?: boolean
  doctor?: boolean
  administrator?: boolean
  signOut: () => Promise<void>
}) {
  const { name, email } = account
  const [inAccount, setInAccount] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [page, setPage] = useState<Page>('overview')
  const [agenda, setAgenda] = useState<{ week: string; day: string | null }>(() => ({
    week: startOfWeek(dayOf(now)), day: null,
  }))
  const [visit, setVisit] = useState<Appointment | null>(null)
  const [testingCall, setTestingCall] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [patientRevision, setPatientRevision] = useState(0)
  const [sessionRevision, setSessionRevision] = useState(0)
  const [confirmation, setConfirmation] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)
  const [connected, setConnected] = useState<boolean | null>(null)

  useEffect(() => {
    if (!backend || demo) return
    return watchPractice(backend, (scope) => {
      if (scope !== 'sessions') setPatientRevision((revision) => revision + 1)
      if (scope !== 'patients') setSessionRevision((revision) => revision + 1)
    }, setConnected)
  }, [demo])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!confirmation) return
    const timer = window.setTimeout(() => setConfirmation(''), 3800)
    return () => window.clearTimeout(timer)
  }, [confirmation])

  const today = dayOf(now)
  const currentWeek = startOfWeek(today)
  const shownWeek = (page === 'agenda' || page === 'telemedicine') ? agenda.week : currentWeek
  const loadSessions = useCallback((signal: AbortSignal) => data.listAppointments(
    atTime(shownWeek).toISOString(), atTime(addDays(shownWeek, 7)).toISOString(), signal,
  ), [data, shownWeek])
  const loadNext = useCallback((signal: AbortSignal) => data.nextAppointment(now.toISOString(), signal), [data, now])
  const patients = useResource(data.listPatients, patientRevision)
  const sessions = useResource(loadSessions, sessionRevision, page !== 'patients')
  const next = useResource(loadNext, sessionRevision, page === 'overview')
  const byId = useMemo(() => new Map(patients.data?.map((patient) => [patient.id, patient])), [patients.data])
  const pageTitle = pages.find(({ id }) => id === page)?.label

  function navigate(destination: Page) {
    if (destination === 'telemedicine' && page !== 'telemedicine') setAgenda({ week: page === 'agenda' ? agenda.week : currentWeek, day: null })
    setPage(destination)
    window.scrollTo(0, 0)
  }

  function goToAgenda(day?: string) {
    setAgenda({ week: day ? startOfWeek(day) : currentWeek, day: day ?? null })
    navigate('agenda')
  }

  function addSession(day = today) {
    setEditor({ kind: 'session', date: day })
  }

  function openSession(appointment: Appointment) {
    setEditor({ kind: 'session', date: dayOf(appointment.starts_at), appointment })
  }

  function openPatient(patient?: Patient) {
    setEditor({ kind: 'patient', patient })
  }

  function retry() {
    setPatientRevision((previous) => previous + 1)
    setSessionRevision((previous) => previous + 1)
  }

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError(false)
    try {
      await signOut()
    } catch {
      setSignOutError(true)
      setSigningOut(false)
    }
  }

  const startTest = administrator && !demo ? () => {
    setEditor(null)
    setTestingCall(true)
  } : undefined

  if (startTest && testingCall) {
    return <Visit target={{ kind: 'test' }} onBack={() => setTestingCall(false)} />
  }

  if (doctor && visit && !demo) {
    return <Visit target={{ kind: 'clinical', host: { session: visit, patient: byId.get(visit.patient_id)?.name ?? 'Paciente' } }}
      onBack={() => { setVisit(null); retry() }} />
  }

  if (inAccount && !demo) {
    return <AccountScreen account={account} onBack={() => setInAccount(false)} />
  }

  return (
    <div className="workspace">
      <a href="#main-content" className="skip-link">Ir para o conteúdo</a>
      <aside className="sidebar">
        <div className="sidebar-brand"><Brand /></div>
        <nav className="side-nav" aria-label="Navegação principal">
          <p className="nav-label">CONSULTÓRIO</p>
          {pages.filter(item => !demo || item.id !== 'telemedicine').map(({ id, label, icon }) => (
            <button className="nav-item" key={id} aria-current={id === page ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
        {!demo && (
          <button
            type="button"
            className="sidebar-account"
            title="Minha conta"
            aria-label={`Minha conta, ${name}, ${email}`}
            onClick={() => setInAccount(true)}
            disabled={signingOut}
          >
            <Avatar name={name} />
            <span className="sidebar-identity">
              <strong>{name}</strong>
              <span>{email || 'Minha conta'}</span>
            </span>
            <Icon name="chevron-right" />
          </button>
        )}
        <div className="sidebar-footer">
          <button className="sign-out" onClick={handleSignOut} disabled={signingOut}>
            <Icon name="box-arrow-right" />
            <span>{demo ? 'Sair da demonstração' : signingOut ? 'Saindo…' : 'Sair da conta'}</span>
          </button>
          {signOutError && <p className="sidebar-error" role="alert">Não foi possível sair. Tente novamente.</p>}
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Consultório</span><Icon name="chevron-right" /><strong>{pageTitle}</strong>
          </div>
          <div className={`workspace-access ${demo ? 'is-demo' : ''}`} role="status">
            <Icon name={demo ? 'beaker' : connected === false ? 'arrow-repeat' : 'shield-lock'} />
            {demo ? 'Dados fictícios' : connected === false ? 'Reconectando…' : connected ? 'Tempo real' : 'Espaço privado'}
          </div>
          <button className="icon-button mobile-sign-out" aria-label={demo ? 'Sair da demonstração' : 'Sair da conta'} onClick={handleSignOut} disabled={signingOut}>
            <Icon name="box-arrow-right" />
          </button>
        </header>
        <main className="content" id="main-content" tabIndex={-1}>
          {signOutError && <p className="notice notice-error mobile-error" role="alert">Não foi possível sair. Tente novamente.</p>}
          {page === 'overview' && (
            <Overview
              name={name}
              now={now}
              today={today}
              week={currentWeek}
              appointments={sessions.data ?? []}
              nextAppointment={next.data ?? null}
              patients={byId}
              sessionsPending={sessions.pending}
              nextPending={next.pending}
              patientsPending={patients.pending}
              sessionsError={sessions.error}
              nextError={next.error}
              patientsError={patients.error}
              add={() => addSession()}
              goToAgenda={goToAgenda}
              open={openSession}
              retry={retry}
            />
          )}
          {page === 'agenda' && (
            <Agenda
              week={agenda.week}
              today={today}
              selectedDay={agenda.day}
              appointments={sessions.data ?? []}
              patients={byId}
              pending={sessions.pending}
              error={sessions.error}
              goToWeek={(day) => setAgenda({ week: startOfWeek(day), day: null })}
              selectDay={(day) => setAgenda((current) => ({ ...current, day }))}
              open={openSession}
              add={addSession}
              retry={retry}
            />
          )}
          {page === 'telemedicine' && !demo && (
            <Telemedicine appointments={sessions.data ?? []} patients={byId} doctor={doctor} startTest={startTest}
              pending={sessions.pending || patients.pending} error={sessions.error || patients.error}
              week={agenda.week} today={today}
              goToWeek={day => setAgenda({ week: startOfWeek(day), day: null })}
              add={() => addSession(agenda.week === currentWeek ? today : agenda.week)}
              edit={openSession} open={setVisit} retry={retry} />
          )}
          {page === 'patients' && (
            <Patients patients={patients.data ?? []} pending={patients.pending} error={patients.error} open={openPatient} retry={retry} />
          )}
        </main>
      </div>
      {editor?.kind === 'patient' && (
        <PatientEditor
          patient={editor.patient}
          dismiss={() => setEditor(null)}
          save={async (input) => {
            await data.savePatient(editor.patient?.id, input)
            setPatientRevision((previous) => previous + 1)
            setEditor(null)
            setConfirmation(editor.patient ? 'Paciente atualizado.' : 'Paciente cadastrado.')
          }}
        />
      )}
      {editor?.kind === 'session' && (
        <SessionEditor
          date={editor.date}
          online={page === 'telemedicine'}
          startTest={startTest}
          openVideo={doctor && !demo ? row => { setEditor(null); setVisit(row) } : undefined}
          appointment={editor.appointment}
          patients={patients.data ?? []}
          patientsPending={patients.pending}
          patientsError={patients.error}
          addPatient={() => openPatient()}
          dismiss={() => setEditor(null)}
          save={async (input, startVideo) => {
            const saved = await data.saveAppointment(editor.appointment?.id, input)
            setSessionRevision((previous) => previous + 1)
            if (page === 'agenda' || page === 'telemedicine') {
              const savedDay = dayOf(input.starts_at)
              setAgenda({ week: startOfWeek(savedDay), day: agenda.day ? savedDay : null })
            }
            setEditor(null)
            if (startVideo && doctor && !demo && saved.format === 'online' && saved.status === 'scheduled') {
              setVisit(saved)
              return
            }
            setConfirmation(editor.appointment ? 'Sessão atualizada.' : input.format === 'online'
              ? doctor ? 'Sessão agendada. Use “Iniciar videochamada” em Telemedicina.' : 'Sessão agendada para a médica iniciar.'
              : 'Sessão agendada.')
          }}
        />
      )}
      <div className="confirmation-region" role="status" aria-live="polite">
        {confirmation && <div className="confirmation"><Icon name="check2-circle" />{confirmation}</div>}
      </div>
    </div>
  )
}
