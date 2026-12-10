import type { ReactNode } from 'react'
import { initials, statusLabels, type SessionStatus } from './model'

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return <i className={`bi bi-${name} ${className}`} aria-hidden="true" />
}

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true"><span>m</span></span>
      <span className="brand-word">mindness<span>.</span></span>
    </div>
  )
}

export function Avatar({ name, seed = name }: { name: string; seed?: string }) {
  const tone = Array.from(seed).reduce((sum, character) => sum + character.charCodeAt(0), 0) % 4
  return <span className={`avatar avatar-${tone}`} aria-hidden="true">{initials(name)}</span>
}

export function Status({ state }: { state: SessionStatus }) {
  return <span className={`status status-${state}`}><span aria-hidden="true" />{statusLabels[state]}</span>
}

export function EmptyState({ icon, title, copy, action }: {
  icon: string
  title: string
  copy?: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} /></div>
      <strong>{title}</strong>
      {copy && <p>{copy}</p>}
      {action}
    </div>
  )
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return <div className="loading" role="status"><span aria-hidden="true" />{label}</div>
}
