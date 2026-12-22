import type { backend } from './data'

type TableName = 'patients' | 'sessions'
type Backend = NonNullable<typeof backend>

// Treat notifications only as invalidations. The queries behind each view still
// run with the professional's session and the database's row-level policies.
export function watchPractice(
  client: Backend,
  ownerId: string,
  refresh: (scope: TableName | 'all') => void,
  setConnected: (connected: boolean) => void,
) {
  let active = true
  let connected = false
  let timer: number | undefined
  const pending = new Set<TableName>()

  function enqueue(table?: TableName) {
    if (!active || document.hidden || !navigator.onLine) return
    if (table) pending.add(table)
    else {
      pending.add('patients')
      pending.add('sessions')
    }
    if (timer !== undefined) return
    timer = window.setTimeout(() => {
      timer = undefined
      refresh(pending.size === 2 ? 'all' : pending.has('patients') ? 'patients' : 'sessions')
      pending.clear()
    }, 120)
  }

  function sync() { enqueue() }
  function connection(ready: boolean) {
    if (!active) return
    connected = ready
    setConnected(ready)
    // Also catch up after the initial query or a dropped WebSocket.
    if (ready) sync()
  }
  function offline() { connection(false) }

  const filter = 'owner_id=eq.' + ownerId
  const channel = client.channel('practice-' + crypto.randomUUID())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'patients', filter },
      () => enqueue('patients'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions', filter },
      () => enqueue('sessions'))
    .subscribe((status) => connection(status === 'SUBSCRIBED'))

  const fallback = window.setInterval(() => {
    if (!connected) sync()
  }, 15_000)
  window.addEventListener('online', sync)
  window.addEventListener('offline', offline)
  window.addEventListener('focus', sync)
  document.addEventListener('visibilitychange', sync)
  return () => {
    active = false
    window.clearInterval(fallback)
    window.clearTimeout(timer)
    window.removeEventListener('online', sync)
    window.removeEventListener('offline', offline)
    window.removeEventListener('focus', sync)
    document.removeEventListener('visibilitychange', sync)
    void client.removeChannel(channel)
  }
}
