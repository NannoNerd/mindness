import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AuthScreen } from './AuthScreen'
import { backend, practiceData } from './data'
import type { PracticeData } from './model'
import { Workspace } from './Workspace'

const demoEnabled = import.meta.env.DEV && import.meta.env.MODE === 'demo'

export function App() {
  const [{ loading, session, recovering }, setAuth] = useState({
    loading: Boolean(backend),
    session: null as Session | null,
    recovering: false,
  })
  const [demo, setDemo] = useState<PracticeData | null>(null)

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
    return <Workspace data={demo} name="Marina Duarte" demo signOut={async () => setDemo(null)} />
  }

  const resetLink = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('recuperar')
  const showRecovery = Boolean(session && (recovering || resetLink))
  if (!session || showRecovery || !practiceData) {
    return (
      <AuthScreen
        key={loading ? 'auth-loading' : 'auth-ready'}
        loading={loading}
        recovering={showRecovery}
        badRecoveryLink={!loading && resetLink && !showRecovery}
        startDemo={demoEnabled ? startDemo : undefined}
        finishRecovery={finishRecovery}
      />
    )
  }

  const metadata = session.user.user_metadata
  const name = typeof metadata['full_name'] === 'string' ? metadata['full_name'].trim() : ''
  return <Workspace key={session.user.id} ownerId={session.user.id} data={practiceData} name={name} {...(session.user.email ? { email: session.user.email } : {})} signOut={signOut} />
}
