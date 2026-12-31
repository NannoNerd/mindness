import { useEffect, useRef, useState } from 'react'
import { consentWire, consentAfter, stopwatch, type Command, type Consent } from './protocol'
import { prepareVoice, transcribe, wipe, type SpeechPart, type SpeechProgress, type VoiceInput } from './speech'

type Phase = 'idle' | 'preparing' | 'processing' | 'failed' | 'empty' | 'ready'
type Connection = {
  send: (command: Command) => boolean
  streams: () => { local: MediaStream | null; remote: MediaStream | null; offset: number }
}

export function useTranscript(isHost: boolean, test: boolean, administrator: boolean, connection: Connection) {
  const [consent, setConsent] = useState<Consent>('idle')
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<SpeechProgress | null>(null)
  const [text, setText] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const state = useRef<Consent>('idle')
  const input = useRef<VoiceInput | null>(null)
  const remoteMuted = useRef(false)
  const chunks = useRef<SpeechPart[]>([])
  const job = useRef<AbortController | null>(null)
  const closed = useRef(false)

  function move(next: Consent) {
    state.current = next
    setConsent(next)
  }

  function discardInput() {
    input.current?.dispose()
    input.current = null
  }

  function release() {
    discardInput()
    job.current?.abort()
    job.current = null
    wipe(chunks.current)
  }

  useEffect(() => {
    const hide = () => { closed.current = true; release() }
    closed.current = false
    window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('pagehide', hide); hide() }
  }, [])

  function cancel(reason: string) {
    connection.send('tx-stop')
    move('canceled')
    release()
    setPhase('idle')
    setError(reason)
  }

  function change(command: Command, outgoing: boolean) {
    if (closed.current) return
    const next = consentAfter(state.current, command, outgoing ? isHost : !isHost)
    if (next === state.current) return
    if (outgoing && !connection.send(consentWire(command, test, true)!)) {
      release()
      move('canceled')
      setError('A conexão foi interrompida.')
      return
    }
    move(next)
    if (next === 'declined' || next === 'revoked' || next === 'canceled') release()
    if (isHost && !outgoing && next === 'accepted') {
      const { local, remote, offset } = connection.streams()
      if (!input.current || !local || !remote) {
        cancel('Não foi possível acessar os dois microfones.')
        return
      }
      try {
        input.current.start(local, remote, offset, () => {
          if (!closed.current) cancel('A captura de voz foi interrompida. O áudio foi descartado.')
        })
        change('tx-start', true)
      } catch {
        cancel('Não foi possível iniciar a transcrição. A chamada pode continuar normalmente.')
      }
    }
  }

  async function request() {
    if (!isHost || closed.current || state.current !== 'idle' || input.current) return
    setError('')
    setPhase('preparing')
    try {
      const voice = prepareVoice()
      voice.muteRemote(remoteMuted.current)
      input.current = voice
      await voice.ready
      if (closed.current || input.current !== voice) return
      setPhase('idle')
      change('tx-request', true)
    } catch {
      discardInput()
      if (closed.current) return
      setError('Este navegador não conseguiu preparar o áudio. Use Chrome ou Edge atualizado em uma aba HTTPS.')
      setPhase('idle')
    }
  }

  async function run(parts: SpeechPart[], controller: AbortController) {
    if (controller.signal.aborted) { wipe(parts); return }
    if (!parts.length) { setPhase('empty'); return }
    chunks.current = parts
    setProgress(null)
    setPhase('processing')
    try {
      let omitted = false
      const lines = await transcribe(parts, controller.signal, setProgress, () => { omitted = true })
      if (controller.signal.aborted) return
      setUncertain(omitted)
      const speaker = (part: SpeechPart) => part.speaker === 'Médica'
        ? (administrator ? 'Administração' : 'Médica') : test ? 'Convidado' : 'Paciente'
      const result = parts.map((part, i) => lines[i]
        ? `[${stopwatch(part.second)}] ${speaker(part)} · ${lines[i]}` : '').filter(Boolean).join('\n\n')
      wipe(parts)
      setText(result)
      setPhase(result ? 'ready' : 'empty')
    } catch {
      if (!controller.signal.aborted) setPhase('failed')
    }
  }

  function finish(interrupted: boolean) {
    if (closed.current) return
    closed.current = true
    const voice = input.current
    input.current = null
    const authorized = isHost && voice && state.current === 'active'
    if (authorized && !interrupted) {
      const controller = new AbortController()
      job.current = controller
      setPhase('processing')
      void voice.finish().then(parts => run(parts, controller)).catch(() => {
        voice.dispose()
        if (!controller.signal.aborted) setPhase('empty')
      })
    } else {
      voice?.dispose()
      setPhase('idle')
    }
    move('idle')
    return Boolean(authorized && interrupted)
  }

  function retry() {
    if (phase !== 'failed' || !isHost) return
    const controller = new AbortController()
    job.current = controller
    void run(chunks.current, controller)
  }

  function discard() {
    release()
    setText('')
    setPhase('idle')
    setDownloaded(false)
  }

  function download() {
    if (!isHost || phase !== 'ready' || !text.trim()) return
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = (test ? 'transcricao-teste-' : 'transcricao-') + new Date().toISOString().slice(0, 10) + '.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    setDownloaded(true)
  }

  return {
    isHost, test, administrator, phase, progress, consent, error, text, uncertain, downloaded, retry, discard, request, finish, download,
    edit: (value: string) => { setText(value); setDownloaded(false) },
    protected: phase === 'processing' || phase === 'failed' || (phase === 'ready' && !downloaded),
    muteRemote(value: boolean) {
      remoteMuted.current = value
      input.current?.muteRemote(value)
    },
    receive: (command: Command) => {
      const decoded = consentWire(command, test, false)
      if (decoded) change(decoded, false)
    },
    send: (command: Command) => change(command, true),
  }
}
