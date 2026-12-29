import { addDays, capitalized, dayOf, describeShortDay, describeTimeRange, describeWeek, describeWeekday } from '../dates'
import type { Appointment, Patient } from '../model'
import { Avatar, EmptyState, Icon, Loading, Status } from '../ui'
import { canOpen } from './protocol'
import './visit.css'

export function Telemedicine({ appointments, patients, pending, error, doctor, week, today, add, goToWeek, edit, open, retry }: {
  appointments: Appointment[]
  patients: Map<string, Patient>
  pending: boolean
  error: boolean
  doctor: boolean
  week: string
  today: string
  add: () => void
  goToWeek: (day: string) => void
  edit: (row: Appointment) => void
  open: (row: Appointment) => void
  retry: () => void
}) {
  const online = appointments.filter(session => session.format === 'online')
  return (
    <>
      <div className="page-heading tele-heading">
        <h1>Telemedicina</h1>
        <button className="button button-primary" onClick={add}><Icon name="plus-lg" /> Nova sessão online</button>
      </div>
      <section className="tele-intro">
        <span className="stage-icon"><Icon name="camera-video" /></span>
        <div>
          <h2>Atendimentos por vídeo</h2>
          <p>{doctor ? 'Abra uma sala, copie o convite privado e admita o paciente quando ele chegar.' :
            'Agende e edite os horários. Somente a médica pode abrir a sala e consultar resumos.'}</p>
        </div>
      </section>
      <section className="card tele-list" aria-label="Sessões online">
        <header className="agenda-toolbar">
          <div className="week-controls">
            <button className="icon-button" aria-label="Semana anterior" onClick={() => goToWeek(addDays(week, -7))}><Icon name="chevron-left" /></button>
            <button className="icon-button" aria-label="Próxima semana" onClick={() => goToWeek(addDays(week, 7))}><Icon name="chevron-right" /></button>
            <strong>{describeWeek(week)}</strong>
          </div>
          <button className="button button-secondary button-small" onClick={() => goToWeek(today)}>Hoje</button>
        </header>
        {error ? <EmptyState icon="exclamation-circle" title="Não foi possível buscar as sessões" action={<button className="text-button" onClick={retry}>Tentar novamente</button>} /> :
          pending && !online.length ? <Loading /> :
            !online.length ? <EmptyState icon="calendar4-week" title="Nenhuma sessão online nesta semana" copy="Escolha outra semana ou agende um atendimento por vídeo." /> :
              online.map(row => {
                const name = patients.get(row.patient_id)?.name ?? 'Paciente'
                const date = dayOf(row.starts_at)
                const available = canOpen(row, Date.now())
                return (
                  <article className="tele-item" key={row.id}>
                    <div className="person">
                      <Avatar name={name} seed={row.patient_id} />
                      <div><strong>{name}</strong>
                        <span>{date === today ? 'Hoje' : capitalized(describeWeekday(date)) + ', ' + describeShortDay(date)} · {describeTimeRange(row.starts_at, row.ends_at)}</span>
                      </div>
                    </div>
                    <Status state={row.status} />
                    <div className="visit-actions">
                      {doctor && row.status !== 'canceled' && (
                        <button className={`button button-small ${available ? 'button-primary' : 'button-secondary'}`} onClick={() => open(row)}>
                          <Icon name={available ? 'camera-video' : 'journal-text'} /> {available ? 'Abrir sala' : 'Ver resumo'}
                        </button>
                      )}
                      <button className="icon-button" aria-label={`Editar sessão de ${name}`} onClick={() => edit(row)}><Icon name="pencil" /></button>
                    </div>
                  </article>
                )
              })}
      </section>
    </>
  )
}
