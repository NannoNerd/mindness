export type SpeechPart = { speaker: 'Médica' | 'Paciente'; second: number; pcm: Int16Array }
export type SpeechProgress = { completed: number; total: number; loading: boolean }
type Pair = [Int16Array, Int16Array]

// Delay only the transcription copy (400 ms). Compare the shape of the sound
// on both microphones, allowing for network and speaker-to-mic latency. Loudness
// alone cannot distinguish a quiet participant from a returned copy of a voice.
function echoGate(emit: (pair: Pair) => void) {
  const queue: Pair[] = []
  const step = 80 // 5 ms at 16 kHz
  const perBlock = 1600 / step
  const lagLimit = 120 // search the preceding 600 ms
  const windowSize = 9 * perBlock
  const center = lagLimit + 4 * perBlock
  const local = new Float32Array(lagLimit + windowSize)
  const remote = new Float32Array(local.length)

  function push(levels: Float32Array, block: Int16Array) {
    levels.copyWithin(0, perBlock)
    for (let i = 0; i < perBlock; i++) {
      let sum = 0
      let squares = 0
      for (let j = 0; j < step; j++) {
        const value = block[i * step + j]!
        sum += value
        squares += value * value
      }
      // Remove DC offset and smooth the envelope across neighbouring bins.
      const index = levels.length - perBlock + i
      const rms = Math.sqrt(Math.max(0, squares / step - (sum / step) ** 2))
      levels[index] = rms * .29 + levels[index - 1]! * .71
    }
  }

  function match(target: Float32Array, source: Float32Array) {
    let x = 0, xx = 0, here = 0
    for (let i = lagLimit; i < target.length; i++) {
      const v = target[i]!
      x += v
      xx += v * v
      if (i >= center && i < center + perBlock) here += v * v
    }
    const variance = xx - x * x / windowSize
    if (here < perBlock * 60 ** 2 || variance < .05 * xx) return 0
    let best = 0
    for (let lag = 0; lag <= lagLimit; lag++) {
      let y = 0, yy = 0, xy = 0, reference = 0
      for (let i = lagLimit; i < target.length; i++) {
        const w = source[i - lag]!
        y += w
        yy += w * w
        xy += target[i]! * w
        if (i >= center && i < center + perBlock) reference += w * w
      }
      // With nearly simultaneous arrivals, require clear attenuation.
      // A new independent reply after an echo must have its own chance to pass.
      if (!yy || xx > yy * (lag < 4 ? .55 : 1.8) || here * yy > 3 * reference * xx) continue
      const other = yy - y * y / windowSize
      if (other <= .05 * yy) continue
      const correlation = (xy - x * y / windowSize) / Math.sqrt(variance * other)
      // Reverberation blurs an attenuated echo. Be stricter when both
      // microphones have similar power to avoid cutting off another voice.
      if (correlation > (xx < .24 * yy ? .81 : .92)) best = Math.max(best, correlation)
    }
    return best
  }

  function advance(pair: Pair) {
    push(local, pair[0])
    push(remote, pair[1])
    queue.push(pair)
    if (queue.length < 5) return
    const oldest = queue.shift()!
    const a = match(local, remote)
    const b = match(remote, local)
    if (a > b) oldest[0].fill(0)
    if (b > a) oldest[1].fill(0)
    emit(oldest)
  }
  function clear() {
    for (const [a, b] of queue) { a.fill(0); b.fill(0) }
    queue.length = 0
    local.fill(0)
    remote.fill(0)
  }
  return {
    add: advance,
    finish() {
      for (let i = 0; i < 4; i++) advance([new Int16Array(1600), new Int16Array(1600)])
      clear()
    },
    clear,
  }
}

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
  const gate = echoGate(([a, b]) => { doctor.add(a); patient.add(b) })
  return {
    add: gate.add,
    finish() {
      gate.finish()
      doctor.flush()
      patient.flush()
      return segments.splice(0).sort((a, b) => a.second - b.second)
    },
    discard() {
      gate.clear()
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
  let remoteMuted = false
  let localTrack: MediaStreamTrack | undefined

  function receive(pair: Pair) {
    // The room control signal also covers comfort noise on muted WebRTC tracks.
    if (remoteMuted) pair[1].fill(0)
    if (localTrack?.enabled === false) pair[0].fill(0)
    buffer!.add(pair)
  }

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
    muteRemote(value: boolean) { remoteMuted = value },
    start(local: MediaStream, remote: MediaStream, offset: number, failure: () => void) {
      if (closed || node || context.state !== 'running' || context.sampleRate !== 16000) throw Error('input')
      buffer = speechBuffer(offset)
      node = new AudioWorkletNode(context, 'visit-voice', {
        numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], channelCountMode: 'explicit', channelCount: 1,
      })
      node.onprocessorerror = failure
      node.port.onmessage = event => { if (!closed && event.data) receive(event.data) }
      for (const stream of [local, remote]) {
        const track = stream.getAudioTracks().find(t => t.readyState === 'live')
        if (!track) throw Error('no audio')
        if (stream === local) localTrack = track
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
        node.port.onmessage = event => { if (event.data) receive(event.data); else complete() }
        node.port.postMessage('finish')
      })
    },
  }
}

// Reject the entire dubious prediction, including any invented prefix. Never
// "repair" it by shortening the repetition into a plausible patient quote.
export function unreliableText(text: string, seconds: number) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  if (!words.length || /^\s*(?:\[.*\]|\(.*\))\s*$/u.test(text)) return true
  if (words.length > 7 * seconds + 4 || text.length > seconds * 32 + 32) return true
  // Permit normal hesitations and emphasis, including "não, não, não".
  for (let length = 1; length <= 18; length++) {
    const repeats = length === 1 ? 7 : length <= 3 ? 5 : 4
    let run = 0
    for (let i = length; i < words.length; i++) {
      run = words[i] === words[i - length] ? run + 1 : 0
      if (run >= (repeats - 1) * length) return true
    }
  }
  return false
}

export function transcribe(parts: SpeechPart[], signal: AbortSignal, progress: (state: SpeechProgress) => void,
  onUncertain?: () => void) {
  return new Promise<string[]>((resolve, reject) => {
    const worker = new Worker('/whisper-pt.js?v=2', { type: 'module' })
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
      else if (data.type === 'text' && !waiting && typeof data.text === 'string') {
        const part = parts[lines.length]!
        const text = data.text.trim()
        const skip = data.uncertain === true || (text.length > 0 && unreliableText(text, part.pcm.length / 16000))
        if (skip) onUncertain?.()
        // Keep the index even when a candidate was dismissed as noise.
        lines.push(skip ? '' : text)
      } else { fail(); return }
      next()
    }
    if (signal.aborted) fail()
    else next()
  })
}
