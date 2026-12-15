import { useState } from 'react'
import {
  addDays, capitalized, dayNumber, dayOf, describeDay,
  describeTimeRange, describeWeek, describeWeekday, weekDays,
} from './dates'
import { formatLabels, statusLabels, type Appointment, type Patient, type SessionStatus } from './model'
import { Avatar, EmptyState, Icon, Loading, Status } from './ui'

export function SessionRow({ appointment, patient, onOpen, showDay = false }: {
  appointment: Appointment
  patient: Patient | undefined
  onOpen: (appointment: Appointment) => void
  showDay?: boolean
}) {
  const day = dayOf(appointment.starts_at)
  const name = patient?.name ?? 'Paciente'
  return (
    <li className="session-list-item">
      <button className="session-row" onClick={() => onOpen(appointment)}>
        <div className="session-time">
          {showDay && <span>{describeWeekday(day)}, {dayNumber(day)}</span>}
          <strong>{describeTimeRange(appointment.starts_at, appointment.ends_at)}</strong>
        </div>
        <div className="person">
          <Avatar name={name} seed={appointment.patient_id} />
          <div>
            <strong>{name}</strong>
            <span>{formatLabels[appointment.format]}</span>
          </div>
        </div>
        <Status state={appointment.status} />
        <Icon name="chevron-right" className="row-arrow" />
      </button>
    </li>
  )
}

export function Agenda({ week, today, selectedDay, appointments, patients, pending, error, goToWeek, selectDay, open, add, retry }: {
  week: string
  today: string
  selectedDay: string | null
  appointments: Appointment[]
  patients: Map<string, Patient>
  pending: boolean
  error: boolean
  goToWeek: (day: string) => void
  selectDay: (day: string | null) => void
  open: (appointment: Appointment) => void
  add: (day?: string) => void
  retry: () => void
}) {
  const [status, setStatus] = useState<SessionStatus | 'all'>('all')
  const days = weekDays(week)
  const matching = appointments.filter((appointment) => status === 'all' || status === appointment.status)
  const visible = days
    .filter((day) => !selectedDay || day === selectedDay)
    .map((day) => ({
      day,
      sessions: matching.filter((appointment) => dayOf(appointment.starts_at) === day),
    }))
    .filter(({ sessions }) => sessions.length)

  return (
    <>
      <div className="page-heading">
        <h1>Agenda</h1>
        <button className="button button-primary" onClick={() => add(selectedDay ?? (days.includes(today) ? today : week))}>
          <Icon name="plus-lg" /> Nova sessão
        </button>
      </div>
      <section className="card agenda-controls" aria-label="Filtros da agenda">
        <div className="agenda-toolbar">
          <div className="week-controls">
            <button className="icon-button" aria-label="Semana anterior" onClick={() => goToWeek(addDays(week, -7))}><Icon name="chevron-left" /></button>
            <button className="icon-button" aria-label="Próxima semana" onClick={() => goToWeek(addDays(week, 7))}><Icon name="chevron-right" /></button>
            <strong aria-live="polite">{describeWeek(week)}</strong>
          </div>
          <div className="toolbar-actions">
            <button className="button button-secondary button-small" onClick={() => goToWeek(today)}>Hoje</button>
            <select aria-label="Filtrar por situação" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option value="all">Todas as situações</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>
        <div className="week-strip" aria-label="Dias da semana">
          {days.map((day) => (
            <button
              className={`week-day ${day === today ? 'is-today' : ''}`}
              type="button"
              onClick={() => selectDay(selectedDay === day ? null : day)}
              aria-pressed={selectedDay === day}
              aria-current={day === today ? 'date' : undefined}
              aria-label={describeDay(day)}
              key={day}
            >
              <span>{describeWeekday(day)}</span>
              <strong>{dayNumber(day)}</strong>
              <i className={matching.some((session) => dayOf(session.starts_at) === day) ? 'has-sessions' : ''} aria-hidden="true" />
            </button>
          ))}
        </div>
        {selectedDay && (
          <button className="text-button clear-date" onClick={() => selectDay(null)}>
            <Icon name="x" /> Mostrar a semana inteira
          </button>
        )}
      </section>
      {error ? (
        <div className="card"><EmptyState icon="exclamation-circle" title="Não foi possível carregar a agenda" action={<button className="button button-secondary" onClick={retry}>Tentar novamente</button>} /></div>
      ) : pending && !appointments.length ? (
        <div className="card"><Loading label="Carregando agenda…" /></div>
      ) : !visible.length ? (
        <div className="card"><EmptyState icon="calendar4-week" title={selectedDay ? 'Nenhuma sessão neste dia' : 'Nenhuma sessão nesta semana'} {...(status !== 'all' ? { copy: 'Experimente mudar o filtro de situação.' } : {})} /></div>
      ) : (
        <div className="agenda-days">
          {visible.map(({ day, sessions }) => (
            <section className="card day-card" key={day} aria-label={describeDay(day)}>
              <h2>{capitalized(describeDay(day))}{day === today && <span>Hoje</span>}</h2>
              <ul className="session-list">
                {sessions.map((appointment) => (
                  <SessionRow key={appointment.id} appointment={appointment} patient={patients.get(appointment.patient_id)} onOpen={open} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
