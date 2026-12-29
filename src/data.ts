import type { VideoFunctions } from './video/protocol'
import { createClient } from '@supabase/supabase-js'
import type { PracticeData, SessionInput, PatientInput, UserRole } from './model'

type OwnedRow<Input> = Input & { id: string; owner_id: string; created_at: string }

type Table<Input> = {
  Row: OwnedRow<Input>
  Insert: Input
  Update: Partial<Input>
  Relationships: []
}

type RoleTable = {
  Row: { id: string; user_id: string; role: UserRole; created_at: string }
  Insert: { id?: string; user_id: string; role: UserRole; created_at?: string }
  Update: { role?: UserRole }
  Relationships: []
}

interface Database {
  public: {
    Tables: {
      patients: Table<PatientInput>
      sessions: Table<SessionInput>
      user_roles: RoleTable
    }
    Views: Record<never, never>
    Functions: VideoFunctions
  }
}

function createBackend() {
  if (typeof window === 'undefined' || import.meta.env.MODE === 'demo') return null
  const url = import.meta.env['VITE_SUPABASE_URL']
  const key = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] || import.meta.env['VITE_SUPABASE_ANON_KEY']
  if (!url || !key) return null
  try {
    return createClient<Database>(url, key, { auth: { flowType: 'pkce' } })
  } catch {
    return null
  }
}

export const backend = createBackend()

const patientColumns = 'id,name,email,phone,active'
const sessionColumns = 'id,patient_id,starts_at,ends_at,format,status'
const pageSize = 500

async function everyPage<Row>(
  read: (first: number, last: number) => PromiseLike<{ data: Row[] | null; error: unknown }>,
) {
  const rows: Row[] = []
  while (true) {
    const { data, error } = await read(rows.length, rows.length + pageSize - 1)
    if (error) throw error
    if (data === null) return rows
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
}

export function createPracticeData(client: NonNullable<typeof backend>): PracticeData {
  return {
    listPatients(signal) {
      return everyPage((first, last) => client.from('patients')
        .select(patientColumns)
        .order('name').order('id')
        .range(first, last).abortSignal(signal))
    },
    listAppointments(start, end, signal) {
      return everyPage((first, last) => client.from('sessions')
        .select(sessionColumns)
        .gte('starts_at', start).lt('starts_at', end)
        .order('starts_at').order('id')
        .range(first, last).abortSignal(signal))
    },
    async nextAppointment(now, signal) {
      const { data, error } = await client.from('sessions')
        .select(sessionColumns)
        .eq('status', 'scheduled').gte('starts_at', now)
        .order('starts_at').order('id').limit(1).abortSignal(signal).maybeSingle()
      if (error) throw error
      return data
    },
    async savePatient(id, input) {
      const table = client.from('patients')
      const change = id ? table.update(input).eq('id', id) : table.insert(input)
      const { error } = await change.select('id').single()
      if (error) throw error
    },
    async saveAppointment(id, input) {
      const table = client.from('sessions')
      const change = id ? table.update(input).eq('id', id) : table.insert(input)
      const { data, error } = await change.select(sessionColumns).single()
      if (error) throw error
      return data
    },
  }
}

export const practiceData = backend ? createPracticeData(backend) : null

export async function readUserRole(userId: string, signal: AbortSignal): Promise<UserRole | null> {
  if (!backend) return null
  const { data, error } = await backend.from('user_roles')
    .select('role').eq('user_id', userId).abortSignal(signal).maybeSingle()
  if (error) throw error
  return data?.role ?? null
}
