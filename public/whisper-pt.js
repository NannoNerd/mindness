// Runs in a dedicated worker. The model is downloaded to the browser, never the other way round.
// Only versioned, public model assets are fetched. Audio and text stay in this tab.
const distribution = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/'
const model = 'Xenova/whisper-base'
const revision = '64da57285918e20ea79ea5c88eed7197933abaa8'
const integrity = {
  'transformers.min.js': 'sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT',
  'ort-wasm-simd-threaded.jsep.mjs': 'sha384-7GJqH5vc83Yt7VHwrMXTM8bNCrt/e/8eCtok8zlB2u5dwqmhzSakzCkQWrfYGRN4',
  'ort-wasm-simd-threaded.jsep.wasm': 'sha384-u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02',
}
// Silero VAD, MIT license, copyright (c) 2020-present Silero Team.
// https://huggingface.co/onnx-community/silero-vad/blob/e71cae966052b992a7eca6b17738916ce0eca4ec/LICENSE
const detector = 'onnx-community/silero-vad'
const detectorRevision = 'e71cae966052b992a7eca6b17738916ce0eca4ec'
const detectorURL = 'https://huggingface.co/' + detector + '/resolve/' + detectorRevision + '/onnx/model.onnx'
const fetchAsset = self.fetch.bind(self)
const prefix = 'https://huggingface.co/' + model + '/resolve/' + revision + '/'
const files = ['tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json', 'config.json',
  'generation_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
let wasmURL
self.fetch = async resource => {
  const path = new URL(resource.url || resource).href
  if (path === wasmURL) return fetchAsset(path)
  if (path === detectorURL) return fetchAsset(path, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
    integrity: 'sha384-QlD5i9FR95xnG7IreX4AI/u4KazUoFE/IN3//Te/rtZcu3zShgPmZ5K+FGWKTOzV',
    cache: 'force-cache', signal: AbortSignal.timeout(120000) })
  if (!files.some(file => path === prefix + file)) throw Error('Unexpected model file')
  return fetchAsset(path, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
    cache: 'force-cache', signal: AbortSignal.timeout(180000) })
}

async function runtime(name) {
  const res = await fetchAsset(distribution + name, {
    credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache',
    integrity: integrity[name], signal: AbortSignal.timeout(120000),
  })
  if (!res.ok) throw Error('Runtime unavailable')
  const data = await res.arrayBuffer()
  return URL.createObjectURL(new Blob([data], { type: name.endsWith('.wasm') ? 'application/wasm' : 'application/javascript' }))
}

let recognize, vad, Tensor
async function load() {
  const [lib, mjs, wasm] = await Promise.all(Object.keys(integrity).map(runtime))
  try {
    const libModule = await import(lib)
    const { pipeline, env, PreTrainedModel } = libModule
    Tensor = libModule.Tensor
    env.allowLocalModels = false
    env.backends.onnx.wasm.numThreads = 1
    wasmURL = wasm
    env.backends.onnx.wasm.wasmPaths = { mjs, wasm }
    vad = await PreTrainedModel.from_pretrained(detector, {
      device: 'wasm', dtype: 'fp32', revision: detectorRevision, config: { model_type: 'silero_vad' },
    })
    recognize = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', revision })
  } finally {
    URL.revokeObjectURL(lib)
    URL.revokeObjectURL(mjs)
    URL.revokeObjectURL(wasm)
  }
}

// Silero at 16 kHz consumes 512 fresh samples plus 64 samples of context.
// Recurrent state belongs to a single candidate, never to the other microphone.
async function voiceRange(samples) {
  const sr = new Tensor('int64', [16000n], [])
  let state = new Tensor('float32', new Float32Array(256), [2, 1, 128])
  const frame = new Float32Array(576)
  let first = -1, last = 0, run = 0, strong = 0
  try {
    for (let i = 0; i < samples.length; i += 512) {
      frame.fill(0)
      frame.set(samples.subarray(Math.max(0, i - 64), i + 512), i === 0 ? 64 : 0)
      const result = await vad({ input: new Tensor('float32', frame, [1, 576]), state, sr })
      state = result.stateN
      const score = result.output.data[0]
      if (score >= .55) {
        run++
        if (score >= .82) strong++
        if (run >= 5 && strong >= 3) {
          if (first < 0) first = i - (run - 1) * 512
          last = i + 512
        }
      } else {
        run = 0
        strong = 0
      }
    }
    if (first < 0) return null
    return [Math.max(0, first - 4800), Math.min(samples.length, last + 4800)]
  } finally {
    frame.fill(0)
    state.data.fill(0)
  }
}

async function decode(pcm) {
  const samples = Float32Array.from(pcm, n => n / 32768)
  pcm.fill(0)
  let audio
  try {
    const range = await voiceRange(samples)
    if (!range) return { text: '' }
    let [start, end] = range
    // Anchor the initial silence to the signal, not to whichever 100 ms
    // worklet block happened to contain its first sample.
    while (start < end && Math.abs(samples[start]) < .0003) start++
    if (start >= end) return { text: '' }
    const voice = samples.subarray(start, end)
    // Give short utterances a quiet boundary. Amplify only after voice detection.
    let peak = 0
    for (const value of voice) peak = Math.max(peak, Math.abs(value))
    const gain = peak < .15 ? Math.min(16, .65 / peak) : 1
    audio = new Float32Array(voice.length + 16000)
    for (let i = 0; i < voice.length; i++) audio[i + 1600] = voice[i] * gain

    // A loop can be very confident. Bound decoding by available speech as well
    // as checking average greedy-token log probability. Never emit a cut-off loop.
    const limit = Math.min(380, 16 + Math.ceil(12 * voice.length / 16000))
    let count = 0, logProbability = 0
    function measure(_ids, logits) {
      const data = logits.data
      let best = -Infinity, total = 0
      for (let i = 0; i < data.length; i++) if (data[i] > best) best = data[i]
      for (let i = 0; i < data.length; i++) total += Math.exp(data[i] - best)
      logProbability -= Math.log(total)
      count++
      return logits
    }
    const result = await recognize(audio, {
      language: 'portuguese', task: 'transcribe', return_timestamps: false, do_sample: false,
      max_new_tokens: limit, logits_processor: [measure],
    })
    const avg = logProbability / count
    if (!Number.isFinite(avg) || avg < -1.25 || count >= limit) return { text: '', uncertain: true }
    return { text: result.text.trim() }
  } finally {
    samples.fill(0)
    audio?.fill(0)
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      await load()
      self.postMessage({ type: 'ready' })
    } else if (data.type === 'speech' && recognize && vad) {
      self.postMessage({ type: 'text', ...await decode(data.pcm) })
    }
  } catch {
    self.postMessage({ type: 'error' })
  }
}
