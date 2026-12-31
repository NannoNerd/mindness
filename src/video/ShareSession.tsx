import { useState } from 'react'
import { backend } from '../data'
import { Icon } from '../ui'
import { guestLink, type Host } from './protocol'

export function ShareSession({ host, disabled }: { host: Host; disabled: boolean }) {
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState('')
  const [notice, setNotice] = useState('')

  async function share() {
    if (busy || !backend) return
    setBusy(true)
    setManual('')
    setNotice('')
    try {
      const result = await backend.rpc('video_room', {
        p_action: 'share', p_key: host.session.id, p_patient: host.session.patient_id,
        p_peer: crypto.randomUUID(), p_request: null,
      }).abortSignal(AbortSignal.timeout(12000))
      if (result.error || !result.data?.invitation) throw Error('unavailable')
      const url = guestLink(result.data.invitation)
      if (navigator.share) {
        try { await navigator.share({ title: 'Mindness · Convite privado', url }); return }
        catch (error) { if (error instanceof Error && error.name === 'AbortError') return }
      }
      try {
        await navigator.clipboard.writeText(url)
        setNotice('Link copiado. Envie apenas ao paciente.')
      } catch { setManual(url) }
    } catch { setNotice('Não foi possível obter o link. Confira o horário e a conexão.') }
    finally { setBusy(false) }
  }
  return <>
    <button className="button button-secondary" onClick={share} disabled={disabled || busy}>
      <Icon name="share" /> {busy ? 'Preparando link…' : 'Compartilhar link'}
    </button>
    {manual && <label className="field manual-link">Copie o link privado
      <input readOnly value={manual} onFocus={event => event.target.select()} /></label>}
    {notice && <p role="status">{notice}</p>}
  </>
}
