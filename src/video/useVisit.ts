import { useEffect, useRef, useState } from 'react'
import { backend } from '../data'
import { connectPeer } from './peer'
import { canOpen, consentAfter, type Command, type Consent, type Host, type Room, type RoomAction } from './protocol'
import { recordCall, type RecordingFile } from './recording'

export function useVisit(host: Host | undefined, invitation: string | undefined) {
  const doctor = Boolean(host)
  const [peerKey] = useState(() => crypto.randomUUID())
  const [room, setRoom] = useState<Room | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [opening, setOpening] = useState(false)
  const [ended, setEnded] = useState(false)
  const [local, setLocal] = useState<MediaStream | null>(null)
  const [remote, setRemote] = useState<MediaStream | null>(null)
  const [audible, setAudible] = useState(true)
  const [visible, setVisible] = useState(true)
  const [theirMic, setTheirMic] = useState(true)
  const [theirCamera, setTheirCamera] = useState(true)
  const [connected, setConnected] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [consent, setConsent] = useState<Consent>('idle')
  const [writing, setWriting] = useState(false)
  const [file, setFile] = useState<RecordingFile | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [recordNotice, setRecordNotice] = useState('')
  const peer = useRef<ReturnType<typeof connectPeer> | null>(null)
  const media = useRef<MediaStream | null>(null)
  const stopRecording = useRef<(() => void) | null>(null)
  const permission = useRef<Consent>('idle')
  const generation = useRef(0)
  const stopped = useRef(false)
  const mounted = useRef(true)
  const lastContact = useRef(0)
  const start = useRef(0)
  const token = room?.channel
  const session = host?.session
  const roomKey = session?.id ?? invitation

  async function rpc(action: RoomAction, request: string | null = null) {
    if (!backend || !roomKey) throw Error('unavailable')
    const response = await backend.rpc('video_room', {
      p_key: roomKey, p_action: action, p_peer: peerKey,
      p_patient: session?.patient_id ?? null, p_request: request,
    }).abortSignal(AbortSignal.timeout(10000))
    if (response.error || !response.data) throw Error('unavailable')
    return response.data
  }

  function transition(command: Command, fromDoctor: boolean) {
    const next = consentAfter(permission.current, command, fromDoctor)
    permission.current = next
    setConsent(next)
    if (next === 'idle') {
      stopRecording.current?.()
      stopRecording.current = null
    }
  }

  function changeConsent(command: Command) {
    const sent = peer.current?.send(command)
    if (sent || command === 'stop') transition(command, doctor)
    if (command === 'request') setRecordNotice('')
    if (!sent && !stopped.current) finish('Conexão interrompida. A gravação foi desativada.')
  }

  function cleanup() {
    generation.current++
    permission.current = 'idle'
    stopRecording.current?.()
    stopRecording.current = null
    peer.current?.close()
    peer.current = null
    media.current?.getTracks().forEach(track => track.stop())
    media.current = null
  }

  function finish(message = '') {
    if (stopped.current) return
    stopped.current = true
    peer.current?.send('leave')
    cleanup()
    setEnded(true)
    setError(message)
    setConsent('idle')
    setConnected(false)
    setRoom(null)
    setLocal(null)
    setRemote(null)
    setBusy(false)
    setOpening(false)
    if (start.current) setSeconds(Math.floor((Date.now() - start.current) / 1000))
    void rpc(doctor ? 'close' : 'leave').catch(() => {
      if (mounted.current) setError('A mídia foi desligada. Não foi possível confirmar o encerramento da sala na nuvem.')
    })
  }

  async function update(action: RoomAction) {
    const run = ++generation.current
    const poll = action === 'watch' || action === 'wait'
    if (!poll) setBusy(true)
    try {
      const response = await rpc(action, room?.request ?? null)
      if (!mounted.current || run !== generation.current || stopped.current) return
      lastContact.current = Date.now()
      if (response.state === 'closed' || (token && response.channel !== token)) {
        finish('A sala foi encerrada ou o convite expirou.')
        return
      }
      setRoom(response)
      if (response.state === 'early') setError('A entrada abre 30 minutos antes do horário agendado.')
      else if (response.state === 'busy') setError('Outra pessoa já ocupa esta vaga. Verifique com a médica e tente novamente.')
      else setError('')
    } catch {
      if (!mounted.current || run !== generation.current) return
      if (poll && Date.now() - lastContact.current > 30000) finish('A conexão com a sala foi perdida.')
      else {
        if (poll) setRoom(current => current ? { ...current } : null)
        setError('Não foi possível acessar a sala. Confira sua conexão e tente novamente.')
      }
    } finally {
      if (run === generation.current && !poll) setBusy(false)
    }
  }

  useEffect(() => {
    mounted.current = true
    if (invitation && window.location.hash.startsWith('#consulta=')) {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    if (session && canOpen(session, Date.now())) void update('open')
    const unload = () => {
      if (peer.current) peer.current.send('leave')
      cleanup()
    }
    window.addEventListener('pagehide', unload)
    return () => {
      mounted.current = false
      window.removeEventListener('pagehide', unload)
      cleanup()
    }
  }, [])

  useEffect(() => {
    if (ended || busy || !room || !['empty', 'waiting', 'admitted'].includes(room.state)) return
    const timer = window.setTimeout(() => void update(doctor ? 'watch' : 'wait'), token ? 9500 : 2600)
    return () => window.clearTimeout(timer)
  }, [room, token, ended, busy, doctor])

  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start.current) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [connected])

  useEffect(() => {
    if (!token || !local || !backend || stopped.current) return
    try {
      const connection = connectPeer(backend, token, doctor, local, {
        stream: setRemote,
        command: command => {
          if (command === 'leave') finish()
          else if (command === 'muted' || command === 'audible') setTheirMic(command === 'audible')
          else if (command === 'hidden' || command === 'visible') setTheirCamera(command === 'visible')
          else transition(command, !doctor)
        },
        connected: () => {
          start.current = Date.now()
          setConnected(true)
        },
        disconnected: () => finish(doctor
          ? 'A chamada foi interrompida. Tente outra rede, reabra a sala e envie um novo convite.'
          : 'A chamada foi interrompida. Tente outra rede e solicite um novo convite à médica.'),
      })
      peer.current = connection
      return () => { connection.close(); peer.current = null }
    } catch {
      finish('Não foi possível iniciar a chamada. Confira a rede e use um navegador atualizado.')
      return
    }
  }, [token, local, doctor])

  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url) }, [file])

  async function devices(video: boolean) {
    if (opening || stopped.current) return
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setError('Abra o endereço HTTPS em uma nova aba do Chrome, Edge, Firefox ou Safari atualizado.')
      return
    }
    setOpening(true)
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: video ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (stopped.current || !mounted.current) { stream.getTracks().forEach(t => t.stop()); return }
      stream.getTracks().forEach(t => { t.onended = () => finish('Um dispositivo foi desconectado.') })
      media.current = stream
      setLocal(stream)
      setVisible(video)
      setAudible(true)
    } catch {
      setError(video ? 'Confira as permissões de câmera e microfone. Você também pode usar só o áudio.' :
        'Permita o acesso ao microfone nas configurações do navegador e tente novamente.')
    } finally { setOpening(false) }
  }

  function toggle(video: boolean) {
    if (!local) return
    const enabled = video ? !visible : !audible
    for (const track of video ? local.getVideoTracks() : local.getAudioTracks()) track.enabled = enabled
    if (video) setVisible(enabled)
    else setAudible(enabled)
    peer.current?.send(video ? (enabled ? 'visible' : 'hidden') : (enabled ? 'audible' : 'muted'))
  }

  function discard() {
    setFile(null)
    setDownloaded(false)
    setRecordNotice('')
  }

  async function record() {
    if (!doctor || !local || !remote || !connected || writing || permission.current !== 'allowed') return
    setWriting(true)
    setRecordNotice('')
    setFile(null)
    setDownloaded(false)
    try {
      const stop = await recordCall(local, remote,
        () => mounted.current && !stopped.current && ['allowed', 'recording'].includes(permission.current),
        (saved, notice, failed) => {
          if (!mounted.current) { if (saved) URL.revokeObjectURL(saved.url); return }
          if (permission.current === 'recording') changeConsent('stop')
          setWriting(false)
          setFile(saved)
          setRecordNotice(notice)
          if (failed) setError(notice)
        },
      )
      if (permission.current !== 'allowed' || stopped.current) { stop(); return }
      stopRecording.current = stop
      changeConsent('record')
    } catch (cause) {
      if (permission.current === 'allowed') changeConsent('stop')
      setWriting(false)
      setRecordNotice(cause instanceof DOMException && cause.name === 'AbortError'
        ? 'Gravação cancelada.' : 'Gravação não iniciada. Confira a autorização e o espaço no dispositivo.')
    }
  }

  return {
    room, busy, opening, error, local, remote, audible, visible, theirMic, theirCamera, connected, seconds,
    ended, consent, recordNotice, file, writing, downloaded, setDownloaded, update, devices, toggle, record,
    changeConsent, finish, discard,
  }
}
