import { useEffect, useRef, useState } from 'react'
import { capitalized, dayOf, describeShortDay, describeTimeRange } from '../dates'
import { Brand, Icon } from '../ui'
import { canOpen, guestLink, stopwatch, type Host } from './protocol'
import { recordingFormat } from './recording'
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

function RecordingControls({ call, doctor }: { call: Call; doctor: boolean }) {
  const prompt = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!doctor && call.consent === 'requested') prompt.current?.scrollIntoView({ block: 'nearest' })
  }, [doctor, call.consent])
  const { consent, changeConsent, writing, connected, file, downloaded } = call
  const requesting = consent === 'requested'
  if (!doctor && !['requested','allowed','recording'].includes(consent)) return null
  if (!connected && !writing && !file && !call.recordNotice) return null
  return (
    <section ref={prompt} className="card visit-panel consent-panel" aria-label="Gravação local" aria-live="polite">
      <h2><Icon name="record-circle" /> {consent === 'recording' ? 'Gravação em andamento' : 'Gravação local'}</h2>
      {connected && (doctor ? (
        <>
          {!recordingFormat() ? <p>Este navegador não permite gravar. Use Chrome ou Edge no computador.</p> : (
            <>
              {(consent === 'idle' || consent === 'declined') && !writing && (
                <>
                  <p>{consent === 'declined' ? 'A pessoa preferiu continuar sem gravar.' :
                    'Áudio e vídeo dos dois participantes. Guarde o arquivo em um dispositivo protegido.'}</p>
                  {(!file || downloaded) && consent !== 'declined' &&
                    <button className="button button-secondary" onClick={() => changeConsent('request')}>Pedir autorização para gravar</button>}
                </>
              )}
              {requesting && <p>Aguardando autorização do paciente…</p>}
              {consent === 'allowed' && !writing && <>
                <p>Autorização recebida. Ao parar, você poderá baixar o arquivo no dispositivo ou descartá-lo. Limite de 400 MB por trecho.</p>
                <button className="button record-start" onClick={call.record}><Icon name="record-fill" /> Iniciar gravação</button>
              </>}
              {consent !== 'declined' && consent !== 'idle' &&
                <button className="button button-secondary" onClick={() => changeConsent('stop')}>
                  {consent === 'recording' ? 'Parar gravação' : 'Cancelar pedido'}
                </button>}
            </>
          )}
        </>
      ) : requesting ? (
        <>
          <p>A médica pede autorização para gravar o áudio e vídeo de vocês. Somente ela poderá baixar o arquivo no próprio dispositivo. O vídeo não é enviado à nuvem. Você pode recusar e seguir na consulta ou retirar sua autorização a qualquer momento.</p>
          <div className="visit-actions">
            <button className="button button-secondary" onClick={() => changeConsent('decline')}>Continuar sem gravar</button>
            <button className="button button-primary" onClick={() => changeConsent('accept')}>Autorizar gravação</button>
          </div>
        </>
      ) : (
        <>
          {consent === 'allowed' && <p>Você autorizou. A gravação ainda não começou.</p>}
          <button className="button button-secondary" onClick={() => changeConsent('stop')}>Retirar autorização</button>
        </>
      ))}
      {writing && consent !== 'recording' && <p>{consent === 'allowed' ? 'Preparando o arquivo…' : 'Finalizando o arquivo…'}</p>}
      {call.recordNotice && <p>{call.recordNotice}</p>}
      {file && <div className="visit-actions">
        <a className="button button-primary" href={file.url} download={file.filename} onClick={() => call.setDownloaded(true)}>
          <Icon name="download" /> Baixar gravação · {(file.size / 1048576).toFixed(1)} MB
        </a>
        <button className="button button-secondary" onClick={() => {
          if (window.confirm('Descartar a gravação temporária desta aba? Não será possível recuperá-la pelo Mindness.')) call.discard()
        }}>Descartar</button>
      </div>}
      {file && downloaded && <p>Confira o arquivo nos downloads antes de sair. Se precisar, baixe novamente.</p>}
    </section>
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
  const protect = dirty || call.writing || Boolean(call.file && !call.downloaded)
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
    if (call.writing) return
    if (protect && !window.confirm('Há anotações não salvas ou uma gravação pendente de download. Sair e descartar?')) return
    if (!doctor && !ended) call.finish()
    onBack()
  }

  return (
    <div className="visit">
      <header className="topbar">
        <Brand />
        <span className="visit-type"><Icon name="camera-video" /> Telemedicina</span>
        {!room?.channel && <button className="button button-secondary button-small" onClick={exit} disabled={call.writing}>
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
                  doctor ? 'Revise e salve o resumo antes de voltar à agenda.' : 'Sua câmera e seu microfone foram desligados.'}</p>
                {active && <div className="visit-actions">
                  <button className="button" disabled={call.opening} onClick={() => call.devices(true)}>
                    <Icon name="camera-video" /> {call.opening ? 'Aguardando permissão…' : 'Ativar câmera e microfone'}
                  </button>
                  <button className="text-button" disabled={call.opening} onClick={() => call.devices(false)}>Usar só áudio</button>
                </div>}
              </div>
            )}
            {(connected || call.seconds > 0) && <div className="stage-time">
              {call.consent === 'recording' && <strong><Icon name="record-fill" /> Gravando</strong>}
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
            <div className="visit-actions">
              <button className="button button-secondary" onClick={() => setClosing(false)}>Continuar</button>
              <button className="button record-start" onClick={() => { setClosing(false); call.finish() }}>Confirmar e sair</button>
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
          <RecordingControls doctor={doctor} call={call} />
          {active && <p className="visit-foot"><Icon name="shield-lock" /> A mídia é criptografada na chamada. A gravação é opcional e requer autorização.</p>}
        </div>
        {host && <aside className="visit-aside" aria-label="Área privada da médica">
          {active && !room?.channel && <InvitePanel call={call} />}
          <SummaryPanel host={host} seconds={call.seconds} onDirty={setDirty} />
        </aside>}
      </main>
    </div>
  )
}
