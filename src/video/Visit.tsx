import { useEffect, useRef, useState } from 'react'
import { capitalized, dayOf, describeShortDay, describeTimeRange } from '../dates'
import { Brand, Icon } from '../ui'
import { canOpen, guestLink, stopwatch, type Host } from './protocol'
import { TranscriptPanel } from './TranscriptPanel'
import { SummaryPanel } from './SummaryPanel'
import { useVisit } from './useVisit'
import './visit.css'

type Call = ReturnType<typeof useVisit>

function Feed({ stream, own, hidden }: { stream: MediaStream; own: boolean; hidden: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [blocked, setBlocked] = useState(false)
  function play() {
    const video = ref.current
    if (video) void video.play().then(() => setBlocked(false), () => setBlocked(true))
  }
  useEffect(() => {
    const video = ref.current!
    video.srcObject = stream
    play()
    return () => { video.srcObject = null }
  }, [stream])
  return (
    <div className={own ? 'visit-own' : 'visit-remote'}>
      <video playsInline autoPlay muted={own} ref={ref} aria-label={own ? 'Sua câmera' : 'Vídeo do participante'} />
      {hidden && <span className="feed-off"><Icon name="camera-video-off" /> Câmera desligada</span>}
      {blocked && <button className="button button-secondary play-feed" onClick={play}>Ativar áudio e vídeo</button>}
    </div>
  )
}

function InvitePanel({ call }: { call: Call }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const key = call.room?.invitation
  useEffect(() => { setCopied(false); setManual(false) }, [key])
  if (!key) return <button className="button button-secondary" disabled={call.busy} onClick={() => call.update('open')}>{call.busy ? 'Abrindo sala…' : 'Abrir sala'}</button>
  const link = guestLink(key)
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 3500) }
    catch { setManual(true) }
  }
  return (
    <section className="card visit-panel">
      <h2><Icon name="link-45deg" /> Convite privado</h2>
      <p>Envie o link só ao paciente. A entrada abre 30 minutos antes da sessão e requer sua autorização.</p>
      <button className="button button-secondary" onClick={copy}><Icon name={copied ? 'check-lg' : 'copy'} /> {copied ? 'Link copiado' : 'Copiar link do paciente'}</button>
      {manual && <label className="field">Copie o endereço abaixo<input readOnly value={link} onFocus={e => e.target.select()} /></label>}
      <button className="text-button" disabled={call.busy} onClick={() => {
        if (window.confirm('O convite anterior perderá a validade e quem estiver aguardando sairá da sala. Gerar outro link?')) void call.update('rotate')
      }}><Icon name="arrow-clockwise" /> Invalidar e gerar outro link</button>
    </section>
  )
}

export function Visit({ host, invitation, onBack }: { host?: Host; invitation?: string; onBack: () => void }) {
  const call = useVisit(host, invitation)
  const { room, connected, local, remote, visible, audible, ended, busy } = call
  const doctor = Boolean(host)
  const [dirty, setDirty] = useState(false)
  const [closing, setClosing] = useState(false)
  const active = !ended && (!host || canOpen(host.session, Date.now()) || Boolean(room?.channel))
  const waiting = room?.state === 'waiting'
  const code = room?.request?.slice(0, 6).toUpperCase()
  const protect = dirty || call.transcript.protected
  const status = !active ? 'Sessão encerrada' : connected ? 'Em chamada' : room?.channel ? 'Conectando…'
    : waiting ? (doctor ? 'Paciente aguardando' : 'Sala de espera') : 'Preparação'

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    if (!(protect || room?.channel || local)) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [protect, room?.channel, local])

  function exit() {
    if (protect && !window.confirm('Há anotações ou uma transcrição nesta aba. Se sair, os dados temporários serão descartados. Deseja sair?')) return
    if (!doctor && !ended) call.finish()
    onBack()
  }

  return (
    <div className="visit">
      <header className="topbar">
        <Brand />
        <span className="visit-type"><Icon name="camera-video" /> Telemedicina</span>
        {!room?.channel && <button className="button button-secondary button-small" onClick={exit}>
          <Icon name="arrow-left" /> {doctor ? 'Voltar' : 'Sair'}
        </button>}
      </header>
      <main className={doctor ? 'visit-layout' : 'visit-layout patient-visit'}>
        <div className="visit-main">
          <div className="visit-heading">
            <div>
              {host && <p>{capitalized(describeShortDay(dayOf(host.session.starts_at)))} · {describeTimeRange(host.session.starts_at, host.session.ends_at)}</p>}
              <h1>{host ? host.patient : 'Atendimento por vídeo'}</h1>
            </div>
            <span className={connected ? 'visit-state online' : 'visit-state'} role="status">{status}</span>
          </div>
          <section className="video-stage" aria-label="Sala de vídeo">
            {active && local ? (
              <div className={remote ? 'streams paired' : 'streams'}>
                {remote && <Feed stream={remote} own={false} hidden={!call.theirCamera} />}
                <Feed stream={local} own hidden={!visible} />
                <span className="feed-caption">{remote ? (doctor ? 'Paciente' : 'Médica') : 'Você'}
                  {remote && !call.theirMic && <Icon name="mic-mute-fill" />}</span>
              </div>
            ) : (
              <div className="video-welcome">
                <span className="stage-icon"><Icon name={active ? 'camera-video' : 'check2'} /></span>
                <h2>{active ? 'Antes de entrar' : 'Atendimento encerrado'}</h2>
                <p>{active ? 'Teste seus dispositivos em um lugar reservado. Só você vê a prévia antes da admissão.' :
                  doctor ? 'Confira os textos da sessão antes de voltar à agenda.' : 'Sua câmera e seu microfone foram desligados.'}</p>
                {active && <div className="visit-actions">
                  <button className="button" disabled={call.opening} onClick={() => call.devices(true)}>
                    <Icon name="camera-video" /> {call.opening ? 'Aguardando permissão…' : 'Ativar câmera e microfone'}
                  </button>
                  <button className="text-button" disabled={call.opening} onClick={() => call.devices(false)}>Usar só áudio</button>
                </div>}
              </div>
            )}
            {(connected || call.seconds > 0) && <div className="stage-time">
              {call.transcript.consent === 'active' && <strong><Icon name="chat-square-text" /> Transcrição ativa</strong>}
              {stopwatch(call.seconds)}
            </div>}
            {active && local && (
              <div className="video-dock">
                <button aria-pressed={!audible} aria-label={audible ? 'Silenciar microfone' : 'Ativar microfone'} onClick={() => call.toggle(false)}>
                  <Icon name={audible ? 'mic' : 'mic-mute-fill'} /></button>
                <button aria-pressed={!visible} disabled={!local.getVideoTracks().length} aria-label={visible ? 'Desligar câmera' : 'Ligar câmera'} onClick={() => call.toggle(true)}>
                  <Icon name={visible ? 'camera-video' : 'camera-video-off-fill'} /></button>
                <button className="end-call" onClick={() => setClosing(true)}><Icon name="telephone-x-fill" /> {doctor ? 'Encerrar' : 'Sair'}</button>
              </div>
            )}
          </section>
          {closing && active && <div className="card visit-panel" role="alert">
            <strong>{doctor ? 'Encerrar a chamada e invalidar o convite?' : 'Sair da consulta?'}</strong>
            {call.transcript.consent === 'active' && <p>Ao encerrar, a transcrição começará automaticamente no dispositivo da médica.</p>}
            <div className="visit-actions">
              <button className="button button-secondary" onClick={() => setClosing(false)}>Continuar</button>
              <button className="button confirm-end" onClick={() => { setClosing(false); call.finish() }}>Confirmar e sair</button>
            </div>
          </div>}
          {call.error && <p className="notice notice-error" role="alert">{call.error}</p>}
          {active && waiting && <div className="card visit-panel waiting" role="status">
            <h2><Icon name="person-video" /> {doctor ? 'Pedido de entrada' : 'Aguardando a médica'} <b>{code}</b></h2>
            <p>{doctor ? 'Confirme a identidade e o código com o paciente pelo canal habitual antes de admitir.' : 'Informe este código à médica se ela solicitar. Sua câmera ainda não está sendo transmitida.'}</p>
            {doctor && <div className="visit-actions">
              <button className="button button-primary" disabled={!local || busy} onClick={() => call.update('admit')}>Admitir paciente</button>
              <button className="button button-secondary" disabled={busy} onClick={() => call.update('rotate')}>Recusar e trocar link</button>
            </div>}
          </div>}
          {active && doctor && local && room?.state === 'empty' && <p className="notice"><Icon name="hourglass-split" /> Aguardando o paciente abrir o convite e pedir para entrar.</p>}
          {active && !doctor && local && !waiting && !room?.channel &&
            <button className="button button-primary" onClick={() => call.update('join')} disabled={busy}>{busy ? 'Solicitando…' : 'Pedir para entrar'}</button>}
          {(!doctor || !connected) && <TranscriptPanel doctor={doctor} connected={connected} tx={call.transcript} />}
          {active && <p className="visit-foot"><Icon name="shield-lock" /> Mídia criptografada. O vídeo não é salvo. A transcrição depende da autorização do paciente.</p>}
        </div>
        {host && <aside className="visit-aside" aria-label="Área privada da médica">
          {active && !room?.channel && <InvitePanel call={call} />}
          {connected && <TranscriptPanel doctor connected tx={call.transcript} />}
          <SummaryPanel host={host} seconds={call.seconds} onDirty={setDirty} />
        </aside>}
      </main>
    </div>
  )
}
