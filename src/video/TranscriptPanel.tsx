import { useEffect, useRef } from 'react'
import { Icon } from '../ui'
import type { useTranscript } from './useTranscript'

type Transcript = ReturnType<typeof useTranscript>

function Permission({ tx }: { tx: Transcript }) {
  const host = tx.test ? 'administração' : 'médica'
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="editor consent-dialog" aria-labelledby="consent-title"
      aria-describedby="consent-info" onCancel={event => { event.preventDefault(); tx.send('tx-decline') }}>
      <div className="editor-header"><h2 id="consent-title">Autorizar transcrição?</h2></div>
      <div className="editor-form" id="consent-info">
        <p>A {host} solicita sua autorização para transcrever esta conversa com inteligência artificial.</p>
        <p>Se você aceitar, o áudio das duas pessoas será mantido temporariamente no dispositivo da {host} a partir de agora. Ao final, a IA gera um texto que só ela poderá revisar e baixar. O aplicativo não salva o vídeo nem envia o áudio para um serviço de IA.</p>
        <p>Você pode recusar e continuar a chamada. Se retirar a autorização durante a chamada, o áudio temporário será descartado.</p>
        <button className="button button-secondary" onClick={() => tx.send('tx-decline')}>Não autorizar</button>
        <button className="button button-primary" onClick={() => tx.send('tx-accept')}>Autorizar transcrição</button>
      </div>
    </dialog>
  )
}

export function TranscriptPanel({ tx, connected }: { tx: Transcript; connected: boolean }) {
  const { consent, phase, progress, isHost, test } = tx
  const guest = test ? 'convidado' : 'paciente'
  const result = useRef<HTMLElement>(null)
  useEffect(() => {
    if (phase === 'processing' || phase === 'ready') result.current?.scrollIntoView({ block: 'nearest' })
  }, [phase])
  const running = consent === 'active' || consent === 'accepted'
  if (!isHost && consent === 'requested') return <Permission tx={tx} />
  if (!isHost && (!connected || consent === 'idle')) return null
  if (!connected && !['processing', 'failed', 'empty', 'ready'].includes(phase)) return null
  return (
    <section className="card visit-panel transcript-panel" aria-label="Transcrição da sessão" ref={result}>
      <h2><Icon name="chat-square-text" /> {phase === 'ready' ? 'Transcrição da sessão' : 'Transcrição com IA'}</h2>
      {connected && <>
        {isHost && consent === 'idle' && <>
          <p>Explique ao {guest} como o texto será usado. Após a autorização, o áudio fica temporariamente nesta aba. Ao encerrar, o Whisper gera a transcrição em português neste dispositivo.</p>
          <p>O primeiro uso baixa cerca de 100 MB do modelo e dos componentes. Mantenha a aba aberta até concluir.</p>
          <button className="button button-primary" disabled={phase === 'preparing'} onClick={tx.request}>
            <Icon name="send" /> {phase === 'preparing' ? 'Preparando…' : 'Solicitar transcrição'}
          </button>
        </>}
        {consent === 'requested' && <>
          <p role="status">Pedido enviado. Aguardando autorização do {guest}. A captura de áudio para transcrição ainda não começou.</p>
          <button className="button button-secondary" onClick={() => tx.send('tx-stop')}>Cancelar solicitação</button>
        </>}
        {running && <>
          <p role="status">{consent === 'accepted' ? 'Autorização enviada. Aguardando confirmação.' :
            `Transcrição autorizada. O texto será gerado no dispositivo da ${test ? 'administração' : 'médica'} ao encerrar a chamada.`}</p>
          <button className="button button-secondary" onClick={() => tx.send(isHost ? 'tx-stop' : 'tx-revoke')}>
            {isHost ? 'Cancelar transcrição e descartar áudio' : 'Retirar autorização'}
          </button>
        </>}
        {consent === 'declined' && <p role="status">Transcrição recusada. A chamada continua sem transcrição.</p>}
        {consent === 'revoked' && <p role="status">Autorização retirada. O áudio temporário foi descartado.</p>}
        {consent === 'canceled' && <p role="status">Transcrição cancelada. Nenhum áudio foi mantido.</p>}
        {tx.error && <p role="alert" className="notice notice-error">{tx.error}</p>}
      </>}
      {!connected && isHost && <>
        {phase === 'processing' && <>
          <p role="status">{!progress || progress.loading ? 'Carregando o Whisper neste dispositivo…' :
            `Transcrevendo trecho ${progress.completed + 1} de ${progress.total}…`}</p>
          <progress aria-label="Progresso da transcrição" max={progress?.total || 1} value={progress && !progress.loading ? progress.completed : undefined} />
          <p>A chamada terminou. Mantenha a aba aberta. O tempo depende da duração da sessão e do dispositivo.</p>
        </>}
        {phase === 'empty' && <p role="status">Não foi possível identificar fala no período autorizado.</p>}
        {phase === 'failed' && <>
          <p role="alert" className="notice notice-error">A transcrição não terminou. Confira a conexão para baixar o modelo e tente novamente. O áudio temporário permanece nesta aba para a nova tentativa.</p>
          <button className="button button-primary" onClick={tx.retry}>Tentar novamente</button>
        </>}
        {phase === 'ready' && <>
          <p role="status">A IA pode trocar palavras ou omitir falas. Revise o texto e a identificação dos participantes antes de usar.</p>
          <label className="field">Texto da transcrição
            <textarea autoComplete="off" spellCheck={false} rows={12} value={tx.text} onChange={event => tx.edit(event.target.value)} />
          </label>
          <p>O áudio temporário foi descartado. O texto fica nesta aba{test ? '.' : ' e não é incluído automaticamente no resumo.'}</p>
          <button className="button button-primary" onClick={tx.download} disabled={!tx.text.trim()}>
            <Icon name="download" /> Baixar transcrição em TXT
          </button>
          {tx.downloaded && <p>Confira o arquivo nos downloads antes de sair.</p>}
        </>}
        {phase !== 'empty' && <button className="text-button" onClick={() => {
          if (window.confirm('Descartar os dados temporários da transcrição? Esta ação não pode ser desfeita.')) tx.discard()
        }}>{phase === 'ready' ? 'Descartar texto' : 'Cancelar e descartar áudio'}</button>}
      </>}
    </section>
  )
}
