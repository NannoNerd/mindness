export type SpeechPart = { speaker: 'Médica' | 'Paciente'; second: number; pcm: Int16Array }
export type SpeechProgress = { completed: number; total: number; loading: boolean }

// Keep a short lead-in and trailing pause. Split at pauses or before Whisper's 30 s limit.
export function speechBuffer(offset: number) {
  const segments: SpeechPart[] = []
  function channel(speaker: SpeechPart['speaker']) {
    let blocks: Int16Array[] = []
    let frames = 0
    let silence = 0
    let speech = 0

    function flush() {
      if (speech >= 2) {
        const pcm = new Int16Array(blocks.length * 1600)
        blocks.forEach((block, i) => pcm.set(block, i * 1600))
        segments.push({ speaker, second: offset + (frames - blocks.length) / 10, pcm })
      }
      clear()
    }

    function clear() {
      blocks.forEach(block => block.fill(0))
      blocks = []
      silence = 0
      speech = 0
    }

    function add(block: Int16Array) {
      let energy = 0
      for (let i = 0; i < block.length; i++) energy += block[i]! ** 2
      frames++
      blocks.push(block)
      if (energy / block.length > 75 ** 2) {
        speech++
        silence = 0
      } else if (speech > 0) {
        silence++
      } else if (blocks.length > 3) {
        blocks.shift()?.fill(0)
      }
      if (silence >= 13 || blocks.length >= 250) flush()
    }
    return { add, clear, flush }
  }
  const doctor = channel('Médica')
  const patient = channel('Paciente')
  return {
    add: ([a, b]: [Int16Array, Int16Array]) => { doctor.add(a); patient.add(b) },
    finish() {
      doctor.flush()
      patient.flush()
      return segments.splice(0).sort((a, b) => a.second - b.second)
    },
    discard() {
      doctor.clear()
      patient.clear()
      wipe(segments)
    },
  }
}

export function wipe(parts: SpeechPart[]) {
  parts.forEach(item => item.pcm.fill(0))
  parts.length = 0
}

export type VoiceInput = ReturnType<typeof prepareVoice>

// Unlock Web Audio on the doctor's button press. No microphone is attached until start().
export function prepareVoice() {
  if (!window.AudioContext || !window.AudioWorkletNode || !window.Worker || !window.WebAssembly) throw Error('unsupported')
  const context = new AudioContext({ sampleRate: 16000 })
  const ready = Promise.all([context.resume(), context.audioWorklet.addModule('/visit-voice.js')])
  const sources: MediaStreamAudioSourceNode[] = []
  let buffer: ReturnType<typeof speechBuffer> | undefined
  let node: AudioWorkletNode | undefined
  let closed = false

  function dispose() {
    if (closed) return
    closed = true
    sources.forEach(source => source.disconnect())
    if (node) {
      node.port.onmessage = null
      node.port.close()
      node.disconnect()
    }
    buffer?.discard()
    void context.close().catch(() => {})
  }

  return {
    ready,
    dispose,
    start(local: MediaStream, remote: MediaStream, offset: number, failure: () => void) {
      if (closed || node || context.state !== 'running' || context.sampleRate !== 16000) throw Error('input')
      buffer = speechBuffer(offset)
      node = new AudioWorkletNode(context, 'visit-voice', {
        numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], channelCountMode: 'explicit', channelCount: 1,
      })
      node.onprocessorerror = failure
      node.port.onmessage = event => { if (!closed && event.data) buffer!.add(event.data) }
      for (const stream of [local, remote]) {
        const track = stream.getAudioTracks().find(t => t.readyState === 'live')
        if (!track) throw Error('no audio')
        const source = context.createMediaStreamSource(new MediaStream([track]))
        source.connect(node, 0, sources.length)
        sources.push(source)
      }
      node.connect(context.destination)
    },
    finish() {
      return new Promise<SpeechPart[]>(resolve => {
        if (!node || closed || !buffer) { dispose(); resolve([]); return }
        let done = false
        function complete() {
          if (done) return
          done = true
          window.clearTimeout(timer)
          const parts = buffer!.finish()
          dispose()
          resolve(parts)
        }
        const timer = window.setTimeout(complete, 750)
        node.port.onmessage = event => { if (event.data) buffer!.add(event.data); else complete() }
        node.port.postMessage('finish')
      })
    },
  }
}

export function transcribe(parts: SpeechPart[], signal: AbortSignal, progress: (state: SpeechProgress) => void) {
  return new Promise<string[]>((resolve, reject) => {
    const worker = new Worker('/whisper-pt.js', { type: 'module' })
    const lines: string[] = []
    let timeout: number
    let waiting = true
    function cleanup() {
      signal.removeEventListener('abort', fail)
      window.clearTimeout(timeout)
      worker.terminate()
    }
    function fail() { cleanup(); reject(Error('Transcription unavailable')) }
    function next() {
      const part = parts[lines.length]
      if (!part) { cleanup(); resolve(lines); return }
      window.clearTimeout(timeout)
      timeout = window.setTimeout(fail, 300000)
      progress({ completed: lines.length, total: parts.length, loading: waiting })
      if (waiting) worker.postMessage({ type: 'load' })
      else {
        // Send one phrase at a time. Keep the original only to allow a local retry.
        const pcm = part.pcm.slice()
        worker.postMessage({ type: 'speech', pcm }, [pcm.buffer])
      }
    }
    signal.addEventListener('abort', fail, { once: true })
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready' && waiting) waiting = false
      else if (data.type === 'text' && !waiting && typeof data.text === 'string') lines.push(data.text)
      else { fail(); return }
      next()
    }
    if (signal.aborted) fail()
    else next()
  })
}
