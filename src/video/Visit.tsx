import { useEffect, useRef, useState } from 'react'
import { capitalized, dayOf, describeShortDay, describeTimeRange } from '../dates'
import { Brand, Icon } from '../ui'
import { canOpen, guestLink, stopwatch, type VisitTarget } from './protocol'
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
  const link = guestLink(key, call.test)
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 3500) }
    catch { setManual(true) }
  }
  return (
    <section className="card visit-panel">
      <h2><Icon name="link-45deg" /> Convite privado</h2>
      <p>{call.test ? 'Abra o link em outro dispositivo ou envie a alguém de confiança. Mantenha esta aba aberta e admita o convidado quando ele chegar.' :
        'Envie o link só ao paciente. A entrada abre 30 minutos antes da sessão e requer sua autorização.'}</p>
      <button className="button button-secondary" onClick={copy}><Icon name={copied ? 'check-lg' : 'copy'} /> {copied ? 'Link copiado' : call.test ? 'Copiar link de teste' : 'Copiar link do paciente'}</button>
      {manual && <label className="field">Copie o endereço abaixo<input readOnly value={link} onFocus={e => e.target.select()} /></label>}
      <button className="text-button" disabled={call.busy} onClick={() => {
        if (window.confirm('O convite anterior perderá a validade e quem estiver aguardando sairá da sala. Gerar outro link?')) void call.update('rotate')
      }}><Icon name="arrow-clockwise" /> Invalidar e gerar outro link</button>
    </section>
  )
}

export function Visit({ target, onBack }: { target: VisitTarget; onBack: () => void }) {
  const { host } = target
  const call = useVisit(target)
  const { test, isHost, room, connected, local, remote, visible, audible, ended, busy } = call
  const guest = test ? 'Convidado' : 'Paciente'
  const organizer = test ? 'Administração' : 'Médica'
  const [dirty, setDirty] = useState(false)
  const [closing, setClosing] = useState(false)
  const active = !ended && (!host || canOpen(host.session, Date.now()) || Boolean(room?.channel))
  const waiting = room?.state === 'waiting'
  const code = room?.request?.slice(0, 6).toUpperCase()
  const protect = dirty || call.transcript.protected
  const status = !active ? 'Sessão encerrada' : connected ? 'Em chamada' : room?.channel ? 'Conectando…'
    : waiting ? (isHost ? guest + ' aguardando' : 'Sala de espera') : 'Preparação'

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
    if ((!isHost || test) && !ended) call.finish()
    onBack()
  }

  return (
    <div className="visit">
      <header className="topbar">
        <Brand />
        <span className="visit-type"><Icon name="camera-video" /> Telemedicina</span>
        {!room?.channel && <button className="button button-secondary button-small" onClick={exit}>
          <Icon name="arrow-left" /> {isHost ? 'Voltar' : 'Sair'}
        </button>}
      </header>
      <main className={isHost && !(test && ended) ? 'visit-layout' : 'visit-layout patient-visit'}>
        <div className="visit-main">
          <div className="visit-heading">
            <div>
              {host && <p>{capitalized(describeShortDay(dayOf(host.session.starts_at)))} · {describeTimeRange(host.session.starts_at, host.session.ends_at)}</p>}
              <h1>{test ? 'Videochamada de teste' : host ? host.patient : 'Atendimento por vídeo'}</h1>
            </div>
            <span className={connected ? 'visit-state online' : 'visit-state'} role="status">{status}</span>
          </div>
          {test && active && <p className="test-notice"><Icon name="camera-video" /> Sala de teste da administração. Use apenas informações fictícias.</p>}
          <section className="video-stage" aria-label="Sala de vídeo">
            {active && local ? (
              <div className={remote ? 'streams paired' : 'streams'}>
                {remote && <Feed stream={remote} own={false} hidden={!call.theirCamera} />}
                <Feed stream={local} own hidden={!visible} />
                <span className="feed-caption">{remote ? (isHost ? guest : organizer) : 'Você'}
                  {remote && !call.theirMic && <Icon name="mic-mute-fill" />}</span>
              </div>
            ) : (
              <div className="video-welcome">
                <span className="stage-icon"><Icon name={active ? 'camera-video' : 'check2'} /></span>
                <h2>{active ? 'Antes de entrar' : test ? 'Teste encerrado' : 'Atendimento encerrado'}</h2>
                <p>{active ? 'Teste seus dispositivos em um lugar reservado. Só você vê a prévia antes da admissão.' :
                  host ? 'Confira os textos da sessão antes de voltar à agenda.' : 'Sua câmera e seu microfone foram desligados.'}</p>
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
                <button className="end-call" onClick={() => setClosing(true)}><Icon name="telephone-x-fill" /> {isHost ? 'Encerrar' : 'Sair'}</button>
              </div>
            )}
          </section>
          {closing && active && <div className="card visit-panel" role="alert">
            <strong>{isHost ? 'Encerrar a chamada e invalidar o convite?' : test ? 'Sair do teste?' : 'Sair da consulta?'}</strong>
            {call.transcript.consent === 'active' && <p>Ao encerrar, a transcrição começará automaticamente no dispositivo da {organizer.toLowerCase()}.</p>}
            <div className="visit-actions">
              <button className="button button-secondary" onClick={() => setClosing(false)}>Continuar</button>
              <button className="button confirm-end" onClick={() => { setClosing(false); call.finish() }}>Confirmar e sair</button>
            </div>
          </div>}
          {call.error && <p className="notice notice-error" role="alert">{call.error}</p>}
          {active && waiting && <div className="card visit-panel waiting" role="status">
            <h2><Icon name="person-video" /> {isHost ? 'Pedido de entrada' : test ? 'Aguardando a administração' : 'Aguardando a médica'} <b>{code}</b></h2>
            <p>{test ? 'Confira se os dois dispositivos mostram o mesmo código antes de iniciar.' :
              isHost ? 'Confirme a identidade e o código com o paciente pelo canal habitual antes de admitir.' : 'Informe este código à médica se ela solicitar. Sua câmera ainda não está sendo transmitida.'}</p>
            {isHost && <div className="visit-actions">
              <button className="button button-primary" disabled={!local || busy} onClick={() => call.update('admit')}>{test ? 'Admitir convidado' : 'Admitir paciente'}</button>
              <button className="button button-secondary" disabled={busy} onClick={() => call.update('rotate')}>Recusar e trocar link</button>
            </div>}
          </div>}
          {active && isHost && local && room?.state === 'empty' && <p className="notice"><Icon name="hourglass-split" /> Aguardando o {guest.toLowerCase()} abrir o convite e pedir para entrar.</p>}
          {active && !isHost && local && !waiting && !room?.channel &&
            <button className="button button-primary" onClick={() => call.update('join')} disabled={busy}>{busy ? 'Solicitando…' : 'Pedir para entrar'}</button>}
          {(!isHost || !connected) && <TranscriptPanel connected={connected} tx={call.transcript} />}
          {active && <p className="visit-foot"><Icon name="shield-lock" /> Mídia criptografada. O vídeo não é salvo. A transcrição depende da autorização do {guest.toLowerCase()}.</p>}
        </div>
        {isHost && <aside className="visit-aside" aria-label={test ? 'Controles do teste' : 'Área privada da médica'}>
          {active && !room?.channel && <InvitePanel call={call} />}
          {connected && <TranscriptPanel connected tx={call.transcript} />}
          {host && <SummaryPanel host={host} seconds={call.seconds} onDirty={setDirty} />}
        </aside>}
      </main>
    </div>
  )
}
