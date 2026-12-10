import { useState } from 'react'
import { SessionRow } from './Agenda'
import {
  addDays, addMonths, capitalized, dayNumber, dayOf, describeDay, describeMonth, describeShortDay,
  describeTimeRange, describeWeek, greeting, startOfWeek,
} from './dates'
import { formatLabels, type Appointment, type Patient } from './model'
import { EmptyState, Icon, Loading } from './ui'

function MonthCalendar({ today, goTo }: { today: string; goTo: (day: string) => void }) {
  const [month, setMonth] = useState(() => `${today.slice(0, 7)}-01`)
  const first = startOfWeek(month)
  const days = Array.from({ length: 42 }, (_, index) => addDays(first, index))

  return (
    <section className="card calendar-card" aria-labelledby="calendar-title">
      <div className="card-header">
        <h2 id="calendar-title">Calendário</h2>
        <div className="month-controls">
          <button className="icon-button" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}><Icon name="chevron-left" /></button>
          <button className="icon-button" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}><Icon name="chevron-right" /></button>
        </div>
      </div>
      <div className="month-label" aria-live="polite">{capitalized(describeMonth(month))}</div>
      <div className="month-grid">
        {['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'].map((label) => <span className="month-weekday" key={label}>{label}</span>)}
        {days.map((day) => (
          <button
            key={day}
            className={`month-day ${day.slice(0, 7) !== month.slice(0, 7) ? 'other-month' : ''}`}
            aria-label={describeDay(day)}
            aria-current={day === today ? 'date' : undefined}
            onClick={() => goTo(day)}
          >
            <span>{dayNumber(day)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function Overview({ name, now, today, week, appointments, nextAppointment, patients, sessionsPending, nextPending, patientsPending, sessionsError, nextError, patientsError, add, goToAgenda, open, retry }: {
  name: string
  now: Date
  today: string
  week: string
  appointments: Appointment[]
  nextAppointment: Appointment | null
  patients: Map<string, Patient>
  sessionsPending: boolean
  nextPending: boolean
  patientsPending: boolean
  sessionsError: boolean
  nextError: boolean
  patientsError: boolean
  add: () => void
  goToAgenda: (day?: string) => void
  open: (appointment: Appointment) => void
  retry: () => void
}) {
  const nextDay = nextAppointment ? dayOf(nextAppointment.starts_at) : today
  const relativeDate = nextDay === today ? 'Hoje' : nextDay === addDays(today, 1) ? 'Amanhã' : describeShortDay(nextDay)
  const firstName = name.split(/\s+/)[0]
  const stats = [
    { label: 'Sessões na semana', icon: 'calendar4-week', tone: 'green', value: appointments.length, pending: sessionsPending, error: sessionsError },
    { label: 'Realizadas na semana', icon: 'check2-circle', tone: 'sand', value: appointments.filter(({ status }) => status === 'completed').length, pending: sessionsPending, error: sessionsError },
    { label: 'Pacientes ativos', icon: 'people', tone: 'rose', value: [...patients.values()].filter(({ active }) => active).length, pending: patientsPending, error: patientsError },
  ]

  return (
    <>
      <div className="page-heading overview-heading">
        <div>
          <p className="page-date">{capitalized(describeDay(today))}</p>
          <h1>{greeting(now)}{firstName ? `, ${firstName}` : ''}.</h1>
        </div>
        <button className="button button-primary" onClick={add}><Icon name="plus-lg" /> Nova sessão</button>
      </div>
      <section className="next-session" aria-label="Próxima sessão">
        <div className="next-photo" aria-hidden="true" />
        <div className="next-content">
          <div className="next-label"><span aria-hidden="true" /> PRÓXIMA SESSÃO</div>
          {nextError ? (
            <>
              <h2>Agenda indisponível</h2>
              <button className="next-link" onClick={retry}>Tentar novamente <Icon name="arrow-right" /></button>
            </>
          ) : nextAppointment ? (
            <>
              <h2>{patients.get(nextAppointment.patient_id)?.name ?? 'Sessão agendada'}</h2>
              <div className="next-details">
                <span><Icon name="clock" /> {relativeDate}, {describeTimeRange(nextAppointment.starts_at, nextAppointment.ends_at)}</span>
                <span><Icon name={nextAppointment.format === 'online' ? 'camera-video' : 'geo-alt'} /> {formatLabels[nextAppointment.format]}</span>
              </div>
              <button className="next-link" onClick={() => open(nextAppointment)}>Ver sessão <Icon name="arrow-right" /></button>
            </>
          ) : nextPending ? (
            <Loading label="Carregando próxima sessão…" />
          ) : (
            <>
              <h2>Nenhuma sessão futura</h2>
              <button className="next-link" onClick={add}>Agendar sessão <Icon name="arrow-right" /></button>
            </>
          )}
        </div>
      </section>
      <div className="stats">
        {stats.map(({ label, icon, tone, value, pending, error }) => (
          <div className="card stat" key={label}>
            <span className={`stat-icon ${tone}`}><Icon name={icon} /></span>
            <div>
              <span className="stat-label">{label}</span>
              <strong>{error || pending ? '—' : value}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <section className="card weekly-card" aria-labelledby="weekly-title">
          <div className="card-header">
            <div>
              <h2 id="weekly-title">Sessões da semana</h2>
              <p>{describeWeek(week)}</p>
            </div>
            <button className="text-button link-with-icon" onClick={() => goToAgenda()}>Ver agenda <Icon name="arrow-up-right" /></button>
          </div>
          {sessionsError ? (
            <EmptyState icon="exclamation-circle" title="Não foi possível carregar as sessões" action={<button className="button button-secondary" onClick={retry}>Tentar novamente</button>} />
          ) : sessionsPending && !appointments.length ? (
            <Loading label="Carregando sessões…" />
          ) : appointments.length ? (
            <ul className="session-list">
              {appointments.slice(0, 5).map((appointment) => (
                <SessionRow key={appointment.id} appointment={appointment} patient={patients.get(appointment.patient_id)} onOpen={open} showDay />
              ))}
            </ul>
          ) : (
            <EmptyState icon="calendar4-week" title="Nenhuma sessão nesta semana" />
          )}
        </section>
        <MonthCalendar today={today} goTo={goToAgenda} />
      </div>
    </>
  )
}
