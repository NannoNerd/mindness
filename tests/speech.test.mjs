import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { speechBuffer, transcribe, wipe, prepareVoice, unreliableText } from '../src/video/speech.ts'

const block = (n = 0) => new Int16Array(1600).fill(n)
const feed = (buffer, n, a, b) => {
  for (let i = 0; i < n; i++) buffer.add([block(a), block(b)])
}

test('suprime silêncio e ruídos breves, separa vozes e mantém o tempo relativo da consulta', () => {
  const buffer = speechBuffer(15)
  feed(buffer, 10)
  feed(buffer, 1, 0, 220)
  feed(buffer, 20)
  feed(buffer, 5, 0, 1100)
  feed(buffer, 2, -400, 1100)
  feed(buffer, 25, -400)
  const parts = buffer.finish()
  assert.deepEqual(parts.map(({ speaker, second }) => [speaker, second]), [['Paciente', 17.8], ['Médica', 18.3]])
  assert.equal(parts[0].pcm[4800], 1100)
  assert.equal(parts[1].pcm[4800], -400)
  const samples = parts.map(part => part.pcm)
  wipe(parts)
  assert.equal(parts.length, 0)
  assert.ok(samples.every(sample => sample.every(value => value === 0)))
})

test('limita cada trecho a 25 s, inclusive se as duas pessoas falarem ao mesmo tempo', () => {
  const buffer = speechBuffer(0)
  feed(buffer, 253, 800, 250)
  const parts = buffer.finish()
  assert.deepEqual(parts.map(part => part.second), [0, 0, 25, 25])
  assert.ok(parts.every(part => part.pcm.length <= 25 * 16000))
})

test('retirada da autorização elimina trechos anteriores e a fala em curso', () => {
  const buffer = speechBuffer(0)
  feed(buffer, 253, 240, -750)
  const last = block(1000)
  buffer.add([last, block()])
  buffer.discard()
  assert.ok(last.every(value => !value))
  assert.deepEqual(buffer.finish(), [])
})

test('preparar a solicitação não conecta nenhum microfone, encerrar desconecta os dois', async t => {
  let sources = 0
  let closed = 0
  let port
  class AudioContext {
    sampleRate = 16000
    state = 'running'
    audioWorklet = { addModule: async path => assert.equal(path, '/visit-voice.js') }
    async resume() {}
    async close() { closed++ }
    createMediaStreamSource() {
      return { connect() { sources++ }, disconnect() { sources-- } }
    }
  }
  class AudioWorkletNode {
    port = { close() {}, postMessage: () => this.port.onmessage({ data: null }) }
    constructor() { port = this.port }
    connect() {}
    disconnect() {}
  }
  class MediaStream {
    track = { readyState: 'live', enabled: true }
    getAudioTracks() { return [this.track] }
  }
  Object.assign(globalThis, { window: globalThis, MediaStream, AudioContext, AudioWorkletNode, Worker: class {} })
  t.after(() => {
    for (const key of ['MediaStream', 'AudioContext', 'AudioWorkletNode', 'Worker', 'window']) delete globalThis[key]
  })
  const voice = prepareVoice()
  await voice.ready
  assert.equal(sources, 0)
  const local = new MediaStream()
  voice.muteRemote(true)
  voice.start(local, new MediaStream(), 0, assert.fail)
  assert.equal(sources, 2)
  local.track.enabled = false
  for (let i = 0; i < 12; i++) port.onmessage({data:[block(200),block(500)]})
  assert.deepEqual(await voice.finish(), [])
  assert.equal(sources, 0)
  assert.equal(closed, 1)
})

test('processa um trecho por vez no worker local, permite nova tentativa e cancela sem enviar mais trechos', async t => {
  const buffer = speechBuffer(0)
  feed(buffer, 4, 105, 200)
  const parts = buffer.finish()
  let terminated = 0
  let mode = 'error'
  class Worker {
    constructor(path) { assert.equal(path, '/whisper-pt.js?v=2') }
    postMessage(message) {
      if (mode === 'stall') return
      if (mode === 'error') return queueMicrotask(() => this.onmessage({data:{ type: 'error' }}))
      if (message.type === 'load') return queueMicrotask(() => this.onmessage({data:{ type: 'ready' }}))
      assert.equal(message.type, 'speech')
      const text = String(message.pcm[0])
      message.pcm.fill(0)
      queueMicrotask(() => this.onmessage({data:{ type: 'text', text }}))
    }
    terminate() { terminated++ }
  }
  Object.assign(globalThis, { window: globalThis, Worker })
  t.after(() => { delete globalThis.window; delete globalThis.Worker })
  const controller = new AbortController()
  const start = () => transcribe(parts, controller.signal, () => {})
  await assert.rejects(start())
  mode = 'ok'
  assert.deepEqual(await start(), ['105', '200'])
  assert.equal(parts[0].pcm[0], 105)
  mode = 'stall'
  const pending = start()
  controller.abort()
  await assert.rejects(pending)
  assert.equal(terminated, 3)
})

// Independently modulated tones stand in for microphones in the delay tests.
// None of these fixtures contains audio or text from a consultation.
const modulated = seed => {
  const audio = new Int16Array(48000)
  let level = 0
  for (let i = 0; i < audio.length; i++) {
    if (!(i % 800)) {
      seed = (seed * 16807) % 2147483647
      level = 300 + (seed % 5000)
    }
    audio[i] = level * Math.sin(i * .078)
  }
  return audio
}
function capture(a, b) {
  const input = speechBuffer(22)
  for (let i = 0; i < Math.max(a.length,b.length); i += 1600) {
    const frame = track => {
      const out = block()
      out.set(track.subarray(i, i + 1600))
      return out
    }
    input.add([frame(a), frame(b)])
  }
  return input.finish()
}

test('filtra o retorno atrasado nos dois sentidos, inclusive em volume semelhante', () => {
  const voice = modulated(127)
  for (const [delay, gain] of [[0,.3],[1920,.2],[3170,.95],[6700,.42]]) {
    const echo = new Int16Array(voice.length + delay)
    echo.set(voice.map(n => Math.round(n * gain)), delay)
    for (const reverse of [true, false]) {
      const result = reverse ? capture(echo, voice) : capture(voice, echo)
      assert.deepEqual(result.map(r => r.speaker), [reverse ? 'Paciente' : 'Médica'])
      assert.equal(result[0].second, 22)
      assert.deepEqual(result[0].pcm.subarray(0, voice.length), voice)
    }
  }
})

test('não silencia outra voz simultânea por ser mais baixa nem uma resposta após o eco', () => {
  const a = modulated(20)
  const b = modulated(95).map(n => n / 5)
  const both = capture(a, b)
  assert.deepEqual(both.map(p => p.speaker), ['Médica','Paciente'])
  assert.deepEqual(both[1].pcm, b)
  const reply = new Int16Array(a.length + 3200 + b.length)
  reply.set(a.map(n => n / 4), 2400)
  reply.set(b, a.length + 3200)
  const guest = capture(a, reply).filter(p => p.speaker === 'Paciente')
  assert.equal(guest.length, 1)
  assert.deepEqual(guest[0].pcm.slice(-b.length), b)
})

test('descarta por inteiro repetições da IA, legendas e textos incompatíveis com a duração', () => {
  assert.equal(unreliableText('Um início inventado ' + 'o que é '.repeat(145), 25), true)
  assert.equal(unreliableText('Já falamos. ' + 'Agora, está tudo bem! '.repeat(5), 12), true)
  assert.equal(unreliableText('Muito '.repeat(11), 10), true)
  assert.equal(unreliableText('uma quantidade enorme de palavras sem qualquer tempo hábil para dizê-las', .4), true)
  for (const text of ['[Música]','♪','(ruído)']) assert.equal(unreliableText(text, 6), true)
  for (const text of ['Não.', 'Sim.', 'Não, não, não!', 'Eu pensei que, que seria outro dia.']) {
    assert.equal(unreliableText(text, 2), false)
  }
})

test('um trecho descartado não desloca as falas seguintes para o participante errado', async t => {
  const parts = ['Médica', 'Paciente', 'Paciente', 'Médica', 'Paciente'].map((speaker,i) =>
    ({ speaker, second: i * 4, pcm: new Int16Array(64000) }))
  let omitted = 0
  const results = [
    {text:'Olá.'}, {text:'Texto sem voz.', uncertain:true}, {text:''},
    {text:'nós vamos '.repeat(8)}, {text:'Bom dia.'},
  ]
  class Worker {
    postMessage({type}) {
      queueMicrotask(() => this.onmessage({data:type === 'load' ? {type:'ready'} : {type:'text', ...results.shift()}}))
    }
    terminate() {}
  }
  Object.assign(globalThis, { window: globalThis, Worker })
  t.after(() => { delete globalThis.window; delete globalThis.Worker })
  const lines = await transcribe(parts, new AbortController().signal, () => {}, () => { omitted++ })
  assert.deepEqual(lines, ['Olá.', '', '', '', 'Bom dia.'])
  assert.equal(omitted, 2)
})

test('o worker exige voz sustentada, limita a geração e apaga amostras mesmo em erro', async () => {
  const source = readFileSync(new URL('../public/whisper-pt.js', import.meta.url), 'utf8')
  let score = .1, calls = 0, audio, mode = 'ok', result
  class MockTensor { constructor(_type, data) { this.data = data } }
  const self = {
    fetch: assert.fail, postMessage(msg) { result = msg },
    Tensor: MockTensor,
    async detect({state}) { return {output: {data:[score]}, stateN:state} },
    async decode(samples, {logits_processor, max_new_tokens}) {
      calls++
      audio = samples
      if (mode === 'fail') throw Error('test')
      assert.ok(max_new_tokens < 40)
      const data = mode === 'uncertain' ? [0,0,0,0,0] : [0,9]
      const steps = mode === 'loop' ? max_new_tokens : 2
      for (let i = 0; i < steps; i++) logits_processor[0]([], {data})
      return {text:'Bom dia.'}
    },
  }
  runInNewContext(source + '\nvad=self.detect; recognize=self.decode; Tensor=self.Tensor', {self})
  async function send(n) {
    const pcm = new Int16Array(n).fill(860)
    await self.onmessage({data:{type:'speech',pcm}})
    assert.ok(pcm.every(x=>!x))
    assert.ok(!audio || audio.every(x=>!x))
    return result
  }
  assert.equal((await send(16000)).text, '')
  score = .96
  assert.equal((await send(1024)).text, '')
  assert.equal(calls, 0)
  assert.equal((await send(16000)).text, 'Bom dia.')
  for (mode of ['uncertain','loop']) {
    assert.equal((await send(16000)).text, '')
    assert.equal(result.uncertain, true)
  }
  mode = 'fail'
  assert.equal((await send(16000)).type,'error')
})
