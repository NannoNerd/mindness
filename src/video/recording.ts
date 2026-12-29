// Capture just the two media streams. Keep chunks in the current tab only.
// The only output is a temporary blob URL offered after MediaRecorder stops.
export type RecordingFile = { url: string; filename: string; size: number }
const chunkLimit = 400 * 1024 * 1024

export function recordingFormat() {
  if (typeof MediaRecorder === 'undefined' || !window.AudioContext || !HTMLCanvasElement.prototype.captureStream) return null
  return ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type)) ?? null
}

export async function recordCall(local: MediaStream, remote: MediaStream, allowed: () => boolean,
  done: (file: RecordingFile | null, notice: string, error: boolean) => void) {
  const mimeType = recordingFormat()
  if (!mimeType || !allowed()) throw Error('unavailable')
  const fileName = 'mindness-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') +
    (mimeType.includes('mp4') ? '.mp4' : '.webm')
  const audio = new AudioContext()
  const videos: HTMLVideoElement[] = []
  let capture: MediaStream | undefined
  let timer: number | undefined
  let stopping = false

  function release() {
    window.clearInterval(timer)
    capture?.getTracks().forEach(track => track.stop())
    videos.forEach(video => { video.pause(); video.srcObject = null })
    void audio.close()
  }

  try {
    await audio.resume()
    const mixed = audio.createMediaStreamDestination()
    for (const stream of [remote, local]) {
      if (stream.getAudioTracks().length) audio.createMediaStreamSource(stream).connect(mixed)
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      videos.push(video)
      void video.play().catch(() => {})
    }
    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 540
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('canvas')
    function draw() {
      if (!ctx || !allowed()) return
      ctx.fillStyle = '#172d26'
      ctx.fillRect(0, 0, 960, 540)
      videos.forEach((video, index) => {
        const [width, height, x, y] = index ? [228, 144, 714, 378] as const : [960, 540, 0, 0] as const
        ctx.fillStyle = '#263f35'
        ctx.fillRect(x, y, width, height)
        if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight)
        const w = video.videoWidth * scale
        const h = video.videoHeight * scale
        ctx.drawImage(video, x + (width - w) / 2, y + (height - h) / 2, w, h)
      })
    }
    draw()
    timer = window.setInterval(draw, 1000 / 20)
    capture = canvas.captureStream(20)
    mixed.stream.getAudioTracks().forEach(track => capture!.addTrack(track))
    const recorder = new MediaRecorder(capture, { mimeType, videoBitsPerSecond: 640000, audioBitsPerSecond: 96000 })
    if (!allowed()) throw Error('withdrawn')
    const parts: Blob[] = []
    let total = 0
    let failed = false
    let limit = false
    function stop() {
      if (stopping) return
      stopping = true
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    }
    recorder.ondataavailable = ({ data }) => {
      if (!data.size) return
      total += data.size
      parts.push(data)
      if (total > chunkLimit) { limit = true; stop() }
    }
    recorder.onerror = () => { failed = true; stop() }
    recorder.onstop = () => {
      stop()
      if (failed || !total) return done(null, 'Houve uma falha ao gravar. Confira o espaço disponível no dispositivo.', true)
      const url = URL.createObjectURL(new Blob(parts, { type: mimeType.split(';')[0] ?? mimeType }))
      done({ url, filename: fileName, size: total }, limit ? 'Limite local atingido. Baixe este trecho antes de continuar.' : 'Gravação pronta. Baixe o arquivo neste dispositivo antes de sair ou descarte-o. Nenhuma cópia é enviada à nuvem.', false)
    }
    recorder.start(3000)
    return stop
  } catch (cause) {
    release()
    throw cause
  }
}
