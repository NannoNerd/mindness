import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AccessScreen } from './AccessScreen'
import { AuthScreen } from './AuthScreen'
import { backend, practiceData, readUserRole } from './data'
import { canManagePractice, type PracticeData } from './model'
import { useResource } from './useResource'
import { Visit } from './video/Visit'
import { guestTarget } from './video/protocol'
import { Workspace } from './Workspace'

const demoEnabled = import.meta.env.DEV && import.meta.env.MODE === 'demo'

export function App() {
  const [invite] = useState(() => typeof window === 'undefined' ? null : guestTarget(window.location.hash))
  if (invite) return <Visit target={invite} onBack={() => window.location.replace('/')} />
  return <PracticeApp />
}

function PracticeApp() {
  const [{ loading, session, recovering }, setAuth] = useState({
    loading: Boolean(backend),
    session: null as Session | null,
    recovering: false,
  })
  const [demo, setDemo] = useState<PracticeData | null>(null)
  const [roleRevision, setRoleRevision] = useState(0)

  useEffect(() => {
    if (!backend) return
    const { data } = backend.auth.onAuthStateChange((event, currentSession) => {
      setAuth((current) => ({
        loading: false,
        session: currentSession,
        recovering: Boolean(currentSession && (event === 'PASSWORD_RECOVERY' || current.recovering)),
      }))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const resetLink = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('recuperar')
  const showRecovery = Boolean(session && (recovering || resetLink))
  const userId = session?.user.id
  const loadRole = useCallback((signal: AbortSignal) => {
    if (!userId) return Promise.resolve(null)
    return readUserRole(userId, signal)
  }, [userId])
  const access = useResource(loadRole, roleRevision, Boolean(session && !showRecovery && practiceData))

  // Each origin keeps its own session. Refresh the profile when returning
  // from the other site, without overwriting a newer local auth event.
  useEffect(() => {
    if (!userId || !backend || showRecovery) return
    const { auth } = backend
    let active = true
    async function refreshProfile() {
      if (document.hidden || !navigator.onLine) return
      const user = await auth.getUser().then(({ data }) => data.user, () => null)
      if (!active || !user || user.id !== userId) return
      setAuth(current => {
        const previous = current.session?.user
        if (!current.session || !previous || previous.id !== user.id ||
          (previous.updated_at ?? '') > (user.updated_at ?? '')) return current
        return { ...current, session: { ...current.session, user } }
      })
    }
    void refreshProfile()
    window.addEventListener('focus', refreshProfile)
    return () => {
      active = false
      window.removeEventListener('focus', refreshProfile)
    }
  }, [userId, showRecovery])

  async function signOut() {
    const { error } = await backend!.auth.signOut({ scope: 'local' })
    if (error) throw error
  }

  async function finishRecovery(signedIn: boolean) {
    if (!signedIn && session) await signOut()
    window.history.replaceState(window.history.state, '', window.location.pathname)
    setAuth((current) => ({ ...current, recovering: false }))
  }

  async function startDemo() {
    if (import.meta.env.DEV && import.meta.env.MODE === 'demo') {
      const { createDemo } = await import('./demo')
      setDemo(createDemo())
    }
  }

  if (demoEnabled && demo) {
    return <Workspace data={demo} account={{ id: 'demo', name: 'Marina Duarte', email: '' }} demo signOut={async () => setDemo(null)} />
  }

  if (!session || showRecovery || !practiceData || access.pending) {
    return (
      <AuthScreen
        key={loading ? 'auth-loading' : 'auth-ready'}
        loading={loading || access.pending}
        recovering={showRecovery}
        badRecoveryLink={!loading && resetLink && !showRecovery}
        startDemo={demoEnabled ? startDemo : undefined}
        finishRecovery={finishRecovery}
      />
    )
  }

  if (access.error) {
    return <AccessScreen kind="unavailable" retry={() => setRoleRevision((revision) => revision + 1)} signOut={signOut} />
  }

  const role = access.data
  const metadata = session.user.user_metadata
  const fullName = metadata['full_name'] || metadata['display_name'] || metadata['name']
  const fallback = role === 'admin' ? 'Administração' : role === 'doctor' ? 'Profissional' : 'Paciente'
  const account = {
    id: session.user.id,
    email: session.user.email ?? '',
    name: (typeof fullName === 'string' && fullName.trim()) || fallback,
  }
  if (!canManagePractice(role)) {
    return role === 'patient'
      ? <AccessScreen key={account.id} kind="patient" account={account} signOut={signOut} />
      : <AccessScreen kind="unavailable" retry={() => setRoleRevision((revision) => revision + 1)} signOut={signOut} />
  }

  return <Workspace key={account.id} data={practiceData} doctor={role === 'doctor'} administrator={role === 'admin'} account={account} signOut={signOut} />
}
