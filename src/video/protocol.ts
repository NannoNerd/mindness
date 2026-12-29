import type { Appointment } from '../model'

export type RoomAction = 'open' | 'watch' | 'admit' | 'rotate' | 'close' | 'join' | 'wait' | 'leave'
export type Room = {
  state: 'empty' | 'waiting' | 'admitted' | 'closed' | 'busy' | 'early'
  request?: string | null
  channel?: string | null
  invitation?: string
}
export type Summary = { body: string; revision: number; updated_at: string | null; conflict?: boolean }
export type VideoFunctions = {
  video_room: {
    Args: { p_action: RoomAction; p_key: string; p_peer: string; p_patient: string | null; p_request: string | null }
    Returns: Room
  }
  video_summary: {
    Args: { p_session: string; p_patient: string; p_body: string | null; p_revision: number | null }
    Returns: Summary
  }
}

export type Host = { session: Appointment; patient: string }
export const guestOrigin = 'https://mindness.lovable.app'
export const guestLink = (key: string) => guestOrigin + '/#consulta=' + key
export const inviteFromHash = (hash: string) =>
  /^#consulta=([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.exec(hash)?.[1] ?? null
export const canOpen = (row: Appointment, now: number) =>
  row.format === 'online' && row.status === 'scheduled' && now < Date.parse(row.ends_at) + 3600000

export function stopwatch(seconds: number) {
  const s = Math.floor(Math.max(0, seconds))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map(unit => String(unit).padStart(2, '0')).join(':')
}

export function composeSummary(date: string, seconds: number, notes: string, next: string) {
  return [
    'Teleconsulta · ' + date,
    seconds > 0 && 'Tempo em chamada · ' + stopwatch(seconds),
    notes.trim() && 'Pontos da sessão\n' + notes.trim(),
    next.trim() && 'Próximos passos\n' + next.trim(),
  ].filter(Boolean).join('\n\n')
}

export type Consent = 'idle' | 'requested' | 'allowed' | 'recording' | 'declined'
export type Command = 'request' | 'accept' | 'decline' | 'record' | 'stop' | 'leave' | 'muted' | 'audible' | 'hidden' | 'visible'
export function consentAfter(state: Consent, command: Command, senderIsDoctor: boolean): Consent {
  if (command === 'stop' || command === 'leave') return 'idle'
  if (senderIsDoctor) {
    if (command === 'request' && (state === 'idle' || state === 'declined')) return 'requested'
    if (command === 'record' && state === 'allowed') return 'recording'
  } else {
    if (command === 'accept' && state === 'requested') return 'allowed'
    if (command === 'decline' && state === 'requested') return 'declined'
  }
  return state
}
