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
const fetchAsset = self.fetch.bind(self)
const prefix = 'https://huggingface.co/' + model + '/resolve/' + revision + '/'
const files = ['tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json', 'config.json',
  'generation_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
let wasmURL
self.fetch = async resource => {
  const path = new URL(resource.url || resource).href
  if (path === wasmURL) return fetchAsset(path)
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

let recognize
async function load() {
  const [lib, mjs, wasm] = await Promise.all(Object.keys(integrity).map(runtime))
  try {
    const { pipeline, env } = await import(lib)
    env.allowLocalModels = false
    env.backends.onnx.wasm.numThreads = 1
    wasmURL = wasm
    env.backends.onnx.wasm.wasmPaths = { mjs, wasm }
    recognize = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', revision })
  } finally {
    URL.revokeObjectURL(lib)
    URL.revokeObjectURL(mjs)
    URL.revokeObjectURL(wasm)
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      await load()
      self.postMessage({ type: 'ready' })
    } else if (data.type === 'speech' && recognize) {
      const samples = Float32Array.from(data.pcm, n => n / 32768)
      data.pcm.fill(0)
      const result = await recognize(samples, { language: 'portuguese', task: 'transcribe', return_timestamps: false })
      samples.fill(0)
      self.postMessage({ type: 'text', text: result.text.trim() })
    }
  } catch {
    self.postMessage({ type: 'error' })
  }
}
