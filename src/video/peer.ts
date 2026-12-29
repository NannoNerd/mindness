import type { backend } from '../data'
import type { Command } from './protocol'

type Packet = { host: boolean; ready?: boolean; description?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }

// Use a new, server-issued channel for each admitted pair. Only WebRTC negotiation
// passes through Realtime. Controls and media flow over the peer connection.
export function connectPeer(client: NonNullable<typeof backend>, token: string, host: boolean, local: MediaStream,
  events: {
    stream: (stream: MediaStream) => void
    command: (command: Command) => void
    connected: () => void
    disconnected: () => void
  },
) {
  const topic = client.channel('visit-' + token, { config: { broadcast: { self: false, ack: true } } })
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
  const remote = new MediaStream()
  let active = true
  let started = false
  let ready = false
  let subscribed = false
  let control: RTCDataChannel | undefined
  const queue: RTCIceCandidateInit[] = []
  for (const track of local.getTracks()) pc.addTrack(track, local)
  if (host && !local.getVideoTracks().length) pc.addTransceiver('video', { direction: 'recvonly' })

  function fail() {
    if (!active) return
    close()
    events.disconnected()
  }

  function send(command: Command) {
    if (!active || control?.readyState !== 'open') return false
    try { control.send(command); return true } catch { fail(); return false }
  }

  function attach(channel: RTCDataChannel) {
    control = channel
    channel.onopen = () => {
      if (!active) return
      ready = true
      window.clearInterval(retry)
      window.clearTimeout(timeout)
      events.connected()
      send(local.getAudioTracks().some(t => t.enabled) ? 'audible' : 'muted')
      send(local.getVideoTracks().some(t => t.enabled) ? 'visible' : 'hidden')
    }
    channel.onmessage = event => {
      if (active && ['request','accept','decline','record','stop','leave','muted','audible','hidden','visible'].includes(event.data)) events.command(event.data as Command)
    }
    channel.onclose = fail
    channel.onerror = fail
  }

  if (host) attach(pc.createDataChannel('controls'))
  else pc.ondatachannel = event => attach(event.channel)

  async function signal(packet: Omit<Packet, 'host'>) {
    if (!active || ready) return
    const status = await topic.send({ type: 'broadcast', event: 'rtc', payload: { host, ...packet } })
    if (status !== 'ok' && active && !ready && !packet.ready) fail()
  }

  pc.ontrack = ({ track }) => {
    if (!active) return
    remote.addTrack(track)
    events.stream(remote)
    track.onended = () => {
      remote.removeTrack(track)
      if (track.kind === 'audio') fail()
    }
  }
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) void signal({ ice: candidate.toJSON() }).catch(fail)
  }
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) fail()
  }
  pc.oniceconnectionstatechange = () => {
    if (['failed', 'disconnected'].includes(pc.iceConnectionState)) fail()
  }

  async function receive(packet: Packet) {
    if (!active || ready || packet?.host !== !host) return
    if (packet.ready && host && !started) {
      started = true
      await pc.setLocalDescription(await pc.createOffer())
      await signal({ description: pc.localDescription!.toJSON() })
    } else if (packet.ice) {
      if (pc.remoteDescription) await pc.addIceCandidate(packet.ice)
      else if (queue.length < 64) queue.push(packet.ice)
    } else if (packet.description?.type === (host ? 'answer' : 'offer') && !pc.remoteDescription) {
      started = true
      await pc.setRemoteDescription(packet.description)
      for (const candidate of queue.splice(0)) await pc.addIceCandidate(candidate)
      if (!host) {
        await pc.setLocalDescription(await pc.createAnswer())
        await signal({ description: pc.localDescription!.toJSON() })
      }
    }
  }

  let pending = Promise.resolve()
  function hello() {
    if (!host && subscribed && !started) void signal({ ready: true }).catch(fail)
  }
  const retry = window.setInterval(hello, 1200)
  const timeout = window.setTimeout(fail, 30000)
  topic.on('broadcast', { event: 'rtc' }, ({ payload }) => {
    pending = pending.then(() => receive(payload)).catch(fail)
  }).subscribe(status => {
    subscribed = status === 'SUBSCRIBED'
    if (subscribed) hello()
    else if (status === 'CHANNEL_ERROR' && !ready) fail()
  })

  function close() {
    if (!active) return
    active = false
    window.clearInterval(retry)
    window.clearTimeout(timeout)
    control?.close()
    pc.close()
    for (const track of remote.getTracks()) track.stop()
    void client.removeChannel(topic)
  }
  return { send, close }
}
