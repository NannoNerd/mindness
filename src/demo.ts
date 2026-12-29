import { addDays, atTime, dayOf, startOfWeek } from './dates'
import type { Appointment, Patient, PracticeData, SessionFormat, SessionStatus } from './model'

const names = ['Clara Monteiro', 'Rafael Lima', 'Beatriz Alves', 'Lucas Martins', 'Mariana Costa', 'Bruno Reis', 'Júlia Dias', 'Elisa Gomes']

export function createDemo(): PracticeData {
  const today = dayOf(new Date())
  const week = startOfWeek(today)
  const patients: Patient[] = names.map((name, index) => ({
    id: String(index + 1),
    name,
    email: `paciente${index + 1}@example.com`,
    phone: null,
    active: index < 7,
  }))

  function appointment(
    index: number, day: string, time: string, status: SessionStatus, format: SessionFormat,
  ): Appointment {
    const startsAt = atTime(day, time)
    return {
      id: `demo-${index + 1}`,
      patient_id: patients[index]!.id,
      starts_at: startsAt.toISOString(),
      ends_at: new Date(startsAt.getTime() + 50 * 60_000).toISOString(),
      status,
      format,
    }
  }

  const sessions = [
    appointment(0, addDays(today, 1), '10:00', 'scheduled', 'online'),
    appointment(1, week, '09:00', 'completed', 'in_person'),
    appointment(2, week, '10:30', 'completed', 'online'),
    appointment(3, addDays(week, 2), '14:00', 'scheduled', 'in_person'),
    appointment(4, addDays(week, 3), '11:00', 'scheduled', 'online'),
    appointment(5, addDays(week, 4), '15:30', 'canceled', 'in_person'),
    appointment(6, addDays(week, 5), '09:00', 'scheduled', 'online'),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  return {
    async listPatients() {
      return [...patients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    },
    async listAppointments(start, end) {
      return sessions.filter((session) => session.starts_at >= start && session.starts_at < end)
    },
    async nextAppointment(now) {
      return sessions.find((session) => session.status === 'scheduled' && session.starts_at >= now) ?? null
    },
    async savePatient(id, input) {
      const index = patients.findIndex((patient) => patient.id === id)
      const patient = { id: id ?? crypto.randomUUID(), ...input }
      if (index < 0) patients.push(patient)
      else patients[index] = patient
    },
    async saveAppointment(id, input) {
      const overlaps = sessions.some((session) => session.id !== id
        && session.status !== 'canceled'
        && input.starts_at < session.ends_at
        && input.ends_at > session.starts_at)
      if (input.status !== 'canceled' && overlaps) throw { code: '23P01' }
      const index = sessions.findIndex((session) => session.id === id)
      const session = { id: id ?? crypto.randomUUID(), ...input }
      if (index < 0) sessions.push(session)
      else sessions[index] = session
      sessions.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      return session
    },
  }
}
