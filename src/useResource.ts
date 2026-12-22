import { useEffect, useState } from 'react'

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>, revision: number, enabled = true) {
  const [result, setResult] = useState<{
    load: typeof load
    revision: number
    data?: T
    error: boolean
  }>()

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, revision, data, error: false })
      },
      () => {
        if (!controller.signal.aborted) setResult({ load, revision, error: true })
      },
    )
    return () => controller.abort()
  }, [load, revision, enabled])

  const matching = result?.load === load ? result : undefined
  const current = matching?.revision === revision ? matching : undefined
  return {
    data: matching?.data,
    error: current?.error ?? false,
    pending: enabled && !current && matching?.data === undefined,
  }
}
