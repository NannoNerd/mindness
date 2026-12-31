import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { atTime, dayOf, timeOf } from './dates'
import {
  dataError, formatLabels, statusLabels, type Appointment, type Patient,
  type PatientInput, type SessionFormat, type SessionInput, type SessionStatus,
} from './model'
import { canOpen } from './video/protocol'
import { EmptyState, Icon, Loading } from './ui'

function EditorDialog({ title, busy, dismiss, children }: {
  title: string
  busy: boolean
  dismiss: () => void
  children: ReactNode
}) {
  const element = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = element.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={element}
      className="editor"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) dismiss()
      }}
    >
      <div className="editor-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={dismiss} disabled={busy}><Icon name="x-lg" /></button>
      </div>
      {children}
    </dialog>
  )
}

function EditorActions({ dismiss, busy }: { dismiss: () => void; busy: boolean }) {
  return (
    <div className="editor-actions">
      <button type="button" className="button button-secondary" onClick={dismiss} disabled={busy}>Cancelar</button>
      <button className="button button-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
    </div>
  )
}

export function PatientEditor({ patient, dismiss, save }: {
  patient: Patient | undefined
  dismiss: () => void
  save: (input: PatientInput) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name') ?? '').trim()
    if (!name) {
      setError('Informe o nome do paciente.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await save({
        name,
        email: String(fields.get('email') ?? '').trim() || null,
        phone: String(fields.get('phone') ?? '').trim() || null,
        active: fields.get('active') === 'on',
      })
    } catch (cause) {
      setError(dataError(cause))
      setBusy(false)
    }
  }

  return (
    <EditorDialog title={patient ? 'Editar paciente' : 'Novo paciente'} dismiss={dismiss} busy={busy}>
      <form className="editor-form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="patient-name">Nome</label>
          <input id="patient-name" name="name" autoComplete="off" defaultValue={patient?.name} maxLength={120} required autoFocus />
        </div>
        <div className="field">
          <label htmlFor="patient-email">E-mail <span>opcional</span></label>
          <input id="patient-email" name="email" type="email" autoComplete="off" defaultValue={patient?.email ?? ''} maxLength={254} />
        </div>
        <div className="field">
          <label htmlFor="patient-phone">Telefone <span>opcional</span></label>
          <input id="patient-phone" name="phone" type="tel" autoComplete="off" defaultValue={patient?.phone ?? ''} maxLength={32} />
        </div>
        <label className="checkbox-field">
          <input name="active" type="checkbox" defaultChecked={patient?.active ?? true} /> Paciente ativo
        </label>
        {error && <p role="alert" className="notice notice-error">{error}</p>}
        <EditorActions dismiss={dismiss} busy={busy} />
      </form>
    </EditorDialog>
  )
}

export function SessionEditor({ appointment, online, openVideo, startTest, date, patients, patientsPending, patientsError, dismiss, addPatient, save }: {
  appointment: Appointment | undefined
  online: boolean
  openVideo: ((row: Appointment) => void) | undefined
  startTest: (() => void) | undefined
  date: string
  patients: Patient[]
  patientsPending: boolean
  patientsError: boolean
  dismiss: () => void
  addPatient: () => void
  save: (input: SessionInput, startVideo: boolean) => Promise<void>
}) {
  const [format, setFormat] = useState<SessionFormat>(appointment?.format ?? (online ? 'online' : 'in_person'))
  const [status, setStatus] = useState<SessionStatus>(appointment?.status ?? 'scheduled')
  const [initialTime] = useState(() => appointment ? timeOf(appointment.starts_at)
    : online && date === dayOf(new Date()) ? timeOf(new Date()) : '09:00')
  const videoSession = format === 'online' && status === 'scheduled'
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const eligible = patients.filter((patient) => patient.active || patient.id === appointment?.patient_id)
  const duration = appointment
    ? Math.round((Date.parse(appointment.ends_at) - Date.parse(appointment.starts_at)) / 60_000)
    : 50

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const day = String(fields.get('date'))
    const hour = String(fields.get('time'))
    const length = Number(fields.get('duration'))
    const startsAt = atTime(day, hour)
    if (!Number.isFinite(startsAt.getTime()) || dayOf(startsAt) !== day || timeOf(startsAt) !== hour) {
      setError('Informe uma data e um horário válidos.')
      return
    }
    if (!Number.isInteger(length) || length < 15 || length > 180) {
      setError('Informe uma duração entre 15 e 180 minutos.')
      return
    }
    const launch = Boolean(openVideo && videoSession && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'video')
    const end = new Date(startsAt.getTime() + length * 60_000)
    if (launch && end.getTime() + 3600000 <= Date.now()) {
      setError('O horário dessa sala já passou. Atualize a data e o horário para iniciar a chamada.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await save({
        patient_id: String(fields.get('patient')),
        starts_at: startsAt.toISOString(),
        ends_at: end.toISOString(),
        format, status,
      }, launch)
    } catch (cause) {
      setError(dataError(cause))
      setBusy(false)
    }
  }

  let body: ReactNode
  if (patientsPending && !patients.length) {
    body = <Loading label="Carregando pacientes…" />
  } else if (patientsError && !patients.length) {
    body = <EmptyState icon="exclamation-circle" title="Não foi possível carregar os pacientes" copy="Feche a janela e tente novamente." />
  } else if (!eligible.length) {
    body = <EmptyState
      icon="person-plus"
      title="Cadastre um paciente primeiro"
      copy="A agenda usa os pacientes ativos do consultório."
      action={<button type="button" className="button button-primary" onClick={addPatient}>Cadastrar paciente</button>}
    />
  } else {
    body = (
      <form className="editor-form" onChange={() => setEdited(true)} onSubmit={submit}>
        <div className="field">
          <label htmlFor="session-patient">Paciente</label>
          <select id="session-patient" name="patient" defaultValue={appointment?.patient_id ?? ''} required autoFocus>
            <option value="" disabled>Selecione um paciente</option>
            {eligible.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="session-date">Data</label>
            <input id="session-date" name="date" type="date" min="1900-01-01" max="9999-12-31" defaultValue={appointment ? dayOf(appointment.starts_at) : date} required />
          </div>
          <div className="field">
            <label htmlFor="session-time">Horário</label>
            <input id="session-time" name="time" type="time" defaultValue={initialTime} required />
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="session-duration">Duração <span>minutos</span></label>
            <input id="session-duration" name="duration" type="number" min="15" max="180" step="1" defaultValue={duration} required />
          </div>
          <div className="field">
            <label htmlFor="session-format">Modalidade</label>
            <select id="session-format" name="format" value={format} onChange={e => setFormat(e.target.value as SessionFormat)}>
              {Object.entries(formatLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>
        {appointment && (
          <div className="field">
            <label htmlFor="session-status">Situação</label>
            <select id="session-status" name="status" value={status} onChange={e => setStatus(e.target.value as SessionStatus)}>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        )}
        {error && <p role="alert" className="notice notice-error">{error}</p>}
        {videoSession && openVideo && (
          <div className="launch-block">
            <button className="button button-primary" type="submit" value="video" disabled={busy}
              onClick={event => {
                if (appointment && !edited && canOpen(appointment, Date.now())) {
                  event.preventDefault()
                  openVideo(appointment)
                }
              }}>
              <Icon name="camera-video" />
              {appointment ? edited ? 'Salvar e iniciar videochamada' : 'Iniciar videochamada' : 'Agendar e iniciar videochamada'}
            </button>
            <p>Você entra na sala para testar a câmera e enviar o convite. O paciente só entra quando você admitir.</p>
          </div>
        )}
        {appointment?.format === 'online' && appointment.status === 'completed' && openVideo && !edited &&
          <button type="button" className="button button-secondary" onClick={() => openVideo(appointment)}>Ver resumo da sessão</button>}
        {videoSession && openVideo ? (
          <div className="editor-actions">
            <button type="button" className="text-button" onClick={dismiss} disabled={busy}>Cancelar</button>
            <button type="submit" className="button button-secondary" disabled={busy}>
              {busy ? 'Salvando…' : appointment ? 'Salvar alterações' : 'Apenas agendar'}
            </button>
          </div>
        ) : <EditorActions dismiss={dismiss} busy={busy} />}
      </form>
    )
  }

  return <EditorDialog title={appointment ? 'Editar sessão' : online ? 'Nova sessão online' : 'Nova sessão'} dismiss={dismiss} busy={busy}>
    {startTest && videoSession && !appointment && (
      <div className="launch-block test-launch">
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => {
          if (!edited || window.confirm('Abrir a sala de teste e sair sem salvar este agendamento?')) startTest()
        }}><Icon name="camera-video" /> Iniciar videochamada de teste</button>
        <p>O teste abre uma sala separada, sem paciente ou agendamento. Use o formulário para agendar uma consulta com a médica.</p>
      </div>
    )}
    {body}
  </EditorDialog>
}
