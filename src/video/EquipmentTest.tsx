import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui'

export function EquipmentTest({ onClose, startTest }: { startTest: (() => void) | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const meter = useRef<HTMLMeterElement>(null)
  const [status, setStatus] = useState('Permita o acesso à câmera e ao microfone.')

  useEffect(() => {
    let active = true
    let frame = 0
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    const box = dialog.current!
    box.showModal()
    async function check() {
      try {
        const devices = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
        if (!active) { devices.getTracks().forEach(t => t.stop()); return }
        stream = devices
        video.current!.srcObject = stream
        context = new AudioContext()
        const analyser = context.createAnalyser()
        context.createMediaStreamSource(stream).connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        await context.resume()
        if (!active) return
        setStatus('Fale para conferir o microfone. A prévia é local e o som não sai pelos alto-falantes.')
        function measure() {
          if (!active) return
          analyser.getFloatTimeDomainData(samples)
          if (meter.current) meter.current.value = Math.min(1, Math.sqrt(samples.reduce((n, v) => n + v * v, 0) / samples.length) * 8)
          frame = requestAnimationFrame(measure)
        }
        measure()
      } catch {
        if (active) setStatus('Não foi possível testar os dispositivos. Confira as permissões do navegador.')
      }
    }
    void check()
    return () => {
      active = false
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach(t => t.stop())
      void context?.close()
      box.close()
    }
  }, [])

  return (
    <dialog ref={dialog} className="editor equipment" onCancel={onClose} aria-labelledby="test-devices">
      <div className="editor-header">
        <h2 id="test-devices">Teste de dispositivos</h2>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x-lg" /></button>
      </div>
      <div className="editor-form">
        <video autoPlay playsInline muted ref={video} />
        <label className="field">Microfone<meter min="0" max="1" ref={meter} /></label>
        <p role="status">{status}</p>
        {startTest && <button type="button" className="button button-secondary" onClick={() => { onClose(); startTest() }}>Iniciar videochamada de teste</button>}
        <button className="button button-primary" type="button" onClick={onClose}>Finalizar teste</button>
      </div>
    </dialog>
  )
}
