import { useEffect, useState } from 'react'
import { backend } from '../data'
import { dayOf, timeOf } from '../dates'
import { Icon, Loading } from '../ui'
import { composeSummary, type Host } from './protocol'

export function SummaryPanel({ host, seconds, onDirty }: {
  host: Host; seconds: number; onDirty: (dirty: boolean) => void
}) {
  const { session } = host
  const [notes, setNotes] = useState('')
  const [next, setNext] = useState('')
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [revision, setRevision] = useState(0)
  const [review, setReview] = useState(false)
  const [status, setStatus] = useState<'loading' | 'failed' | 'saving' | 'saved' | 'ready'>('loading')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const dirty = text !== saved || Boolean(notes || next)
  const date = dayOf(session.starts_at).split('-').reverse().join('/') + ' às ' + timeOf(session.starts_at)
  const params = { p_session: session.id, p_patient: session.patient_id }

  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])
  useEffect(() => {
    let active = true
    setStatus('loading')
    async function load() {
      const result = await backend!.rpc('video_summary', { ...params, p_body: null, p_revision: null })
        .abortSignal(AbortSignal.timeout(12000))
      if (!active) return
      if (result.error || !result.data) { setStatus('failed'); return }
      const entry = result.data
      setText(entry.body)
      setSaved(entry.body)
      setRevision(entry.revision)
      setReview(Boolean(entry.body))
      setStatus('ready')
    }
    void load().catch(() => { if (active) setStatus('failed') })
    return () => { active = false }
  }, [session.id, session.patient_id, retry])

  function assemble() {
    const generated = composeSummary(date, seconds, notes, next)
    setText(value => (value ? value.trim() + '\n\n' + generated : generated).slice(0, 16000))
    setNotes('')
    setNext('')
    setError('')
    setReview(true)
    setStatus('ready')
  }

  async function save() {
    if (!backend || !text.trim() || status === 'saving') return
    setStatus('saving')
    setError('')
    try {
      const { data, error: failure } = await backend.rpc('video_summary', {
        ...params, p_body: text.trim(), p_revision: revision,
      }).abortSignal(AbortSignal.timeout(15000))
      if (failure || !data) throw Error('save')
      if (data.conflict) {
        setError('O resumo mudou em outra janela. Baixe seu texto e reabra a sessão para comparar as versões.')
        setStatus('ready')
        return
      }
      setSaved(data.body)
      setText(data.body)
      setRevision(data.revision)
      setStatus('saved')
    } catch {
      setStatus('ready')
      setError('Não foi possível salvar. Seu texto continua nesta tela. Tente novamente ou baixe uma cópia.')
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'resumo-' + dayOf(session.starts_at) + '.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  return (
    <section className="card visit-panel summary">
      <h2><Icon name="journal-text" /> Resumo da sessão</h2>
      <span className="privacy-line"><Icon name="lock" /> Somente a médica</span>
      {status === 'loading' ? <Loading label="Consultando resumo…" /> : status === 'failed' ? (
        <><p role="alert">Não foi possível abrir o resumo.</p><button className="text-button" onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></>
      ) : review ? (
        <>
          <label className="field">Revise antes de salvar
            <textarea value={text} rows={10} maxLength={16000} disabled={status === 'saving'} autoComplete="off" spellCheck={false}
              onChange={event => { setText(event.target.value); setStatus('ready'); setError('') }} />
          </label>
          <p>O texto revisado ficará salvo na Lovable Cloud.</p>
          <div className="visit-actions">
            <button className="button button-primary" disabled={!text.trim() || text === saved || status === 'saving'} onClick={save}>
              {status === 'saving' ? 'Salvando…' : 'Salvar resumo'}
            </button>
            <button className="button button-secondary" disabled={!text.trim()} onClick={download}><Icon name="download" /> TXT</button>
          </div>
          {status === 'saved' && <p role="status" className="notice">Resumo salvo.</p>}
          {error && <p role="alert" className="notice notice-error">{error}</p>}
          <button className="text-button" disabled={status === 'saving'} onClick={() => setReview(false)}>
            <Icon name="plus-lg" /> Acrescentar anotações
          </button>
        </>
      ) : (
        <>
          <label className="field">Pontos da sessão
            <textarea value={notes} rows={5} placeholder="Temas e observações…" maxLength={9000}
              onChange={e => setNotes(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <label className="field">Próximos passos
            <textarea value={next} rows={2} placeholder="Combinados para o retorno…" maxLength={4000}
              onChange={e => setNext(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <p>O resumo usa suas anotações e a duração da chamada. A transcrição autorizada está no editor de anotações da sessão.</p>
          {text.length + notes.length + next.length > 15800 && <p role="alert">Reduza o texto antes de acrescentar as anotações.</p>}
          <button className="button button-primary" disabled={!(notes.trim() || next.trim()) || text.length + notes.length + next.length > 15800} onClick={assemble}>
            <Icon name="file-text" /> Montar resumo
          </button>
          {text && <button className="text-button" onClick={() => {
            if ((notes || next) && !window.confirm('Descartar estas anotações adicionais e voltar ao resumo?')) return
            setNotes('')
            setNext('')
            setReview(true)
          }}>Voltar ao resumo</button>}
        </>
      )}
    </section>
  )
}
