import { useEffect, useRef, useState, type RefObject } from 'react'
import { EditorView } from 'prosemirror-view'
import type { EditorState } from 'prosemirror-state'
import 'prosemirror-view/style/prosemirror.css'
import { backend } from '../data'
import { Icon } from '../ui'
import { dayOf } from '../dates'
import type { Host, DocumentResult } from './protocol'
import { actions, appendTranscript, editorState, plainText, selected } from './document'

type SaveState = 'loading' | 'ready' | 'dirty' | 'saving' | 'offline' | 'conflict' | 'unavailable' | 'limit'
type Props = {
  host: Host
  persist: RefObject<(() => Promise<boolean>) | null>
  transcript: string
  onDirty: (value: boolean) => void
  onInsert: () => void
}

export function NotesEditor({ host, persist, transcript, onDirty, onInsert }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<EditorView | null>(null)
  const [current, setCurrent] = useState<EditorState | null>(null)
  const [status, setStatus] = useState<SaveState>('loading')
  const [stamp, setStamp] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const inserted = useRef(false)
  const transcriptSaved = useRef(false)
  const save = useRef<() => void>(() => {})
  const { id, patient_id: patient } = host.session

  useEffect(() => {
    const client = backend!
    const element = surface.current!
    const params = { p_session: id, p_patient: patient }
    let active = true
    let timer = 0
    let reading = false
    let saving = false
    let revision = 0
    let dirty = false
    let conflict = false
    let editor: EditorView | undefined

    function mark(value: boolean) {
      dirty = value
      onDirty(value)
    }
    function accept(data: DocumentResult) {
      revision = data.revision
      setStamp(data.updated_at)
      setStatus('ready')
      mark(false)
    }
    async function flush() {
      window.clearTimeout(timer)
      if (!active || !editor || !dirty || saving || conflict) return
      const snapshot = editor.state.doc
      const includesTranscript = inserted.current
      const document = snapshot.toJSON()
      if (new Blob([JSON.stringify(document)]).size > 1800000) { setStatus('limit'); return }
      saving = true
      setStatus('saving')
      try {
        const { data, error } = await client.rpc('session_document', {
          ...params, p_document: document, p_revision: revision,
        }).abortSignal(AbortSignal.timeout(20000))
        if (!active) return
        if (error || !data) throw Error('write')
        if (data.conflict) { conflict = true; setStatus('conflict'); return }
        if (includesTranscript) transcriptSaved.current = true
        if (snapshot.eq(editor.state.doc)) accept(data)
        else {
          revision = data.revision
          setStatus('dirty')
          timer = window.setTimeout(flush, 100)
        }
      } catch { if (active) setStatus('offline') }
      finally { saving = false }
    }
    save.current = () => void flush()
    async function read() {
      if (reading || saving || dirty || conflict || !active || (editor && document.hidden)) return
      const version = revision
      reading = true
      try {
        const { data, error } = await client.rpc('session_document', {
          ...params, p_document: null, p_revision: null,
        }).abortSignal(AbortSignal.timeout(12000))
        if (!active || dirty || saving || version !== revision) return
        if (error || !data) throw Error('read')
        if (editor && data.revision <= revision) return
        const state = editorState(data.document)
        if (editor) editor.updateState(state)
        else {
          editor = new EditorView(element, {
            state,
            attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Anotações da sessão',
              spellcheck: 'false', 'data-gramm': 'false', autocorrect: 'off', autocomplete: 'off' },
            dispatchTransaction(tr) {
              if (!active || !editor) return
              const next = editor.state.apply(tr)
              editor.updateState(next)
              setCurrent(next)
              if (!tr.docChanged) return
              mark(true)
              if (conflict) return
              if (!saving) setStatus('dirty')
              window.clearTimeout(timer)
              timer = window.setTimeout(flush, 850)
            },
          })
          setView(editor)
        }
        setCurrent(state)
        accept(data)
      } catch { if (active && !editor) setStatus('unavailable') }
      finally { reading = false }
    }
    persist.current = async () => {
      if (!dirty) return true
      while (active && saving) await new Promise(resolve => window.setTimeout(resolve, 60))
      if (active && dirty) await flush()
      return !dirty
    }
    function resume() { if (dirty) void flush(); else void read() }
    function visibility() { if (document.hidden) void flush(); else resume() }
    setStatus('loading')
    void read()
    const poll = window.setInterval(read, 12000)
    window.addEventListener('online', resume)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      persist.current = null
      window.clearTimeout(timer)
      window.clearInterval(poll)
      window.removeEventListener('online', resume)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', visibility)
      editor?.destroy()
    }
  }, [id, patient, reload, onDirty, persist])

  useEffect(() => {
    if (!transcript || !view || view.isDestroyed || inserted.current) return
    inserted.current = true
    view.dispatch(appendTranscript(view.state, transcript))
    onInsert()
    save.current()
  }, [transcript, view, onInsert])

  function download() {
    if (!current) return
    const url = URL.createObjectURL(new Blob([plainText(current.doc)], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'sessao-' + dayOf(host.session.starts_at) + '.txt'
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const notice = {
    loading: 'Carregando…', dirty: 'Alterações pendentes', saving: 'Salvando…', offline: 'Falha ao salvar. Tente novamente antes de sair.',
    conflict: 'Outra pessoa salvou alterações. Baixe seu texto antes de carregar a nova versão.',
    unavailable: 'Não foi possível abrir as anotações.', limit: 'Texto muito longo. Baixe uma cópia e reduza o conteúdo.',
    ready: stamp ? 'Salvo às ' + new Date(stamp).toLocaleTimeString('pt-BR') : 'Salvamento automático',
  }
  const error = ['offline', 'conflict', 'unavailable', 'limit'].includes(status)
  return (
    <section className={'card notes-card' + (expanded ? ' notes-expanded' : '')} aria-label="Documento privado">
      <header>
        <div>
          <h2>Anotações da sessão</h2>
          <span><Icon name="lock" /> Apenas médica e administração</span>
        </div>
        <button type="button" className="icon-button" title={expanded ? 'Reduzir editor' : 'Ampliar editor'}
          aria-label={expanded ? 'Reduzir editor' : 'Ampliar editor'} onClick={() => setExpanded(x => !x)}>
          <Icon name={expanded ? 'arrows-angle-contract' : 'arrows-angle-expand'} />
        </button>
      </header>
      <div role="toolbar" aria-label="Formatar anotações" className="note-tools">
        {actions.map(item => <button key={item.title} title={item.title} aria-label={item.title}
          aria-pressed={current ? selected(current, item) : undefined} type="button" disabled={!view}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            if (!view) return
            item.run(view.state, view.dispatch, view)
            view.focus()
          }}><Icon name={item.icon} /></button>)}
      </div>
      <div ref={surface} className="note-body" data-empty={current && !current.doc.textContent && current.doc.childCount === 1}
        onBlur={() => save.current()} />
      <footer>
        <span role={error ? 'alert' : 'status'} className={error ? 'save-error' : ''}>{notice[status]}</span>
        {status === 'unavailable' && <button className="text-button" onClick={() => setReload(n => n + 1)}>Tentar novamente</button>}
        {status === 'conflict' && <button className="text-button" onClick={() => {
          if (window.confirm('Substituir o texto local pela versão salva? Baixe antes suas alterações.')) {
            setView(null)
            setCurrent(null)
            setReload(n => n + 1)
            // Reapply only a transcript that has not been saved yet.
            inserted.current = transcriptSaved.current
          }
        }}>Carregar versão salva</button>}
        <div>
          <button className="icon-button" aria-label="Baixar anotações em TXT" title="Baixar anotações em TXT"
            disabled={!current?.doc.textContent} onClick={download}><Icon name="download" /></button>
          <button className="button button-secondary button-small" disabled={status !== 'dirty' && status !== 'offline'}
            onClick={() => save.current()}>Salvar</button>
        </div>
      </footer>
    </section>
  )
}
