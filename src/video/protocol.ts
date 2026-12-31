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
  video_test_room: {
    Args: { p_action: RoomAction; p_peer: string; p_invitation: string | null; p_request: string | null }
    Returns: Room
  }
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
export type VisitTarget =
  | { kind: 'clinical'; host: Host; invitation?: never }
  | { kind: 'clinical'; invitation: string; host?: never }
  | { kind: 'test'; invitation?: string; host?: never }
export const guestOrigin = 'https://mindness.lovable.app'
export const guestLink = (key: string, test = false) => guestOrigin + (test ? '/#teste=' : '/#consulta=') + key
export function guestTarget(hash: string): VisitTarget | null {
  const match = /^#(consulta|teste)=([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i.exec(hash)
  if (!match?.[2]) return null
  return { kind: match[1]?.toLowerCase() === 'teste' ? 'test' : 'clinical', invitation: match[2] }
}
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

export type Consent = 'idle' | 'requested' | 'accepted' | 'active' | 'declined' | 'revoked' | 'canceled'
export const commands = [
  'tx-request', 'tx-accept', 'tx-decline', 'tx-start', 'tx-stop', 'tx-revoke',
  'leave', 'muted', 'audible', 'hidden', 'visible',
] as const
export type Command = typeof commands[number]

export function consentAfter(state: Consent, command: Command, senderIsHost: boolean): Consent {
  if (senderIsHost) {
    if (command === 'tx-request' && state === 'idle') return 'requested'
    if (command === 'tx-start' && state === 'accepted') return 'active'
    if (command === 'tx-stop' && ['requested', 'accepted', 'active'].includes(state)) return 'canceled'
  } else {
    if (command === 'tx-accept' && state === 'requested') return 'accepted'
    if (command === 'tx-decline' && state === 'requested') return 'declined'
    if (command === 'tx-revoke' && (state === 'active' || state === 'accepted')) return 'revoked'
  }
  return state
}
