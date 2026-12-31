export type SessionStatus = 'scheduled' | 'completed' | 'canceled'
export type SessionFormat = 'in_person' | 'online'
export type UserRole = 'admin' | 'doctor' | 'patient'

export type PatientInput = {
  name: string
  email: string | null
  phone: string | null
  active: boolean
}

export interface Patient extends PatientInput {
  id: string
}

export type SessionInput = {
  patient_id: string
  starts_at: string
  ends_at: string
  format: SessionFormat
  status: SessionStatus
}

export interface Appointment extends SessionInput {
  id: string
}

export function canManagePractice(role: UserRole | null | undefined): role is 'admin' | 'doctor' {
  return role === 'admin' || role === 'doctor'
}

export type Page = 'overview' | 'agenda' | 'patients' | 'telemedicine'

export const pages = [
  { id: 'overview', label: 'Visão geral', icon: 'grid' },
  { id: 'agenda', label: 'Agenda', icon: 'calendar4-week' },
  { id: 'patients', label: 'Pacientes', icon: 'people' },
  { id: 'telemedicine', label: 'Telemedicina', icon: 'camera-video' },
] as const

export const statusLabels: Record<SessionStatus, string> = {
  scheduled: 'Agendada',
  completed: 'Realizada',
  canceled: 'Cancelada',
}

export const formatLabels: Record<SessionFormat, string> = {
  in_person: 'Presencial',
  online: 'Online',
}

export interface PracticeData {
  listPatients: (signal: AbortSignal) => Promise<Patient[]>
  listAppointments: (start: string, end: string, signal: AbortSignal) => Promise<Appointment[]>
  nextAppointment: (now: string, signal: AbortSignal) => Promise<Appointment | null>
  savePatient: (id: string | undefined, input: PatientInput) => Promise<void>
  saveAppointment: (id: string | undefined, input: SessionInput) => Promise<Appointment>
}

export function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase('pt-BR')
}

export function normalizedSearch(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
}

export function dataError(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === '23P01') return 'Já existe uma sessão nesse horário. Escolha outro horário.'
  if (code === '23514') return 'Confira os dados. Sessões com anotações ou resumo não podem mudar de paciente.'
  if (code === '23503') return 'O paciente selecionado não está disponível. Atualize a página e tente novamente.'
  if (code === '42501' || code === 'PGRST116') return 'Seu acesso a este registro mudou. Atualize a página e tente novamente.'
  return 'Não foi possível salvar. Tente novamente.'
}
