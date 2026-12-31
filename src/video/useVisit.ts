import { useEffect, useRef, useState } from 'react'
import { backend } from '../data'
import { connectPeer } from './peer'
import { type VisitTarget, type Room, type RoomAction } from './protocol'
import { useTranscript } from './useTranscript'

export function useVisit(target: VisitTarget) {
  const { host, invitation } = target
  const test = target.kind === 'test'
  const profile = target.kind === 'profile' ? target.appointment : null
  const isHost = Boolean(host) || (test && invitation === undefined)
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
  const peer = useRef<ReturnType<typeof connectPeer> | null>(null)
  const media = useRef<MediaStream | null>(null)
  const other = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const stopped = useRef(false)
  const mounted = useRef(true)
  const lastContact = useRef(0)
  const start = useRef(0)
  const administrator = test || (host?.administrator ?? room?.administrator ?? false)
  const transcript = useTranscript(isHost, test, administrator, {
    send: command => peer.current?.send(command) ?? false,
    streams: () => ({
      local: media.current, remote: other.current,
      offset: start.current ? (Date.now() - start.current) / 1000 : 0,
    }),
  })
  const token = room?.channel
  const session = host?.session
  const roomKey = session?.id ?? profile?.id ?? invitation

  async function rpc(action: RoomAction, request: string | null = null) {
    if (!backend || (!test && !roomKey)) throw Error('unavailable')
    const shared = { p_action: action, p_peer: peerKey, p_request: request }
    const clinicalAction = !profile ? action : action === 'join' ? 'profile_join' : action === 'wait' ? 'profile_wait' : 'profile_leave'
    const query = test
      ? backend.rpc('video_test_room', { ...shared, p_invitation: invitation ?? null })
      : backend.rpc('video_room', { ...shared, p_action: clinicalAction, p_key: roomKey!, p_patient: session?.patient_id ?? null })
    const response = await query.abortSignal(AbortSignal.timeout(10000))
    if (response.error || !response.data) throw Error('unavailable')
    return response.data
  }

  function cleanup() {
    generation.current++
    other.current = null
    peer.current?.close()
    peer.current = null
    media.current?.getTracks().forEach(track => track.stop())
    media.current = null
  }

  function finish(message = '') {
    if (stopped.current) return
    stopped.current = true
    peer.current?.send('leave')
    const discarded = transcript.finish(Boolean(message))
    cleanup()
    setEnded(true)
    setError(discarded ? message + ' O áudio temporário foi descartado por segurança.' : message)
    setConnected(false)
    setRoom(null)
    setLocal(null)
    setRemote(null)
    setBusy(false)
    setOpening(false)
    if (start.current) setSeconds(Math.floor((Date.now() - start.current) / 1000))
    void rpc(isHost ? 'close' : 'leave').catch(() => {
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
      else if (response.state === 'busy') setError(test
        ? (isHost ? 'Já existe uma chamada de teste ativa em outra aba.' : 'A sala de teste já tem um convidado.')
        : isHost ? 'Esta chamada já está aberta em outro dispositivo.' : 'A sala já tem um participante. Confirme o convite com a equipe.')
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
    if (invitation && window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    if (test && isHost) void update('open')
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
    if (ended || busy || !room || !['empty', 'waiting', 'admitted', 'preparing'].includes(room.state)) return
    const timer = window.setTimeout(() => void update(isHost ? 'watch' : room.state === 'preparing' ? 'join' : 'wait'), token ? 9500 : 2600)
    return () => window.clearTimeout(timer)
  }, [room, token, ended, busy, isHost])

  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start.current) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [connected])

  useEffect(() => {
    if (!token || !local || !backend || stopped.current) return
    try {
      const connection = connectPeer(backend, token, isHost, local, {
        stream: stream => { other.current = stream; setRemote(stream) },
        command: command => {
          if (command === 'leave') finish()
          else if (command === 'muted' || command === 'audible') {
            setTheirMic(command === 'audible')
            transcript.muteRemote(command === 'muted')
          }
          else if (command === 'hidden' || command === 'visible') setTheirCamera(command === 'visible')
          else transcript.receive(command)
        },
        connected: () => {
          start.current = Date.now()
          setConnected(true)
        },
        disconnected: () => finish(isHost
          ? 'A chamada foi interrompida. Tente outra rede, reabra a sala e envie um novo convite.'
          : 'A chamada foi interrompida. Tente outra rede e solicite um novo convite.'),
      })
      peer.current = connection
      return () => { connection.close(); peer.current = null }
    } catch {
      finish('Não foi possível iniciar a chamada. Confira a rede e use um navegador atualizado.')
      return
    }
  }, [token, local, isHost])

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

  return {
    test, isHost, administrator, profile, room, busy, opening, error, local, remote, audible, visible, theirMic, theirCamera, connected, seconds,
    ended, transcript, update, devices, toggle, finish,
  }
}
