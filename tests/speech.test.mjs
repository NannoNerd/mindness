import { test } from 'node:test'
import assert from 'node:assert/strict'
import { speechBuffer, transcribe, wipe, prepareVoice } from '../src/video/speech.ts'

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
    connect() {}
    disconnect() {}
  }
  class MediaStream { getAudioTracks() { return [{ readyState: 'live' }] } }
  Object.assign(globalThis, { window: globalThis, MediaStream, AudioContext, AudioWorkletNode, Worker: class {} })
  t.after(() => {
    for (const key of ['MediaStream', 'AudioContext', 'AudioWorkletNode', 'Worker', 'window']) delete globalThis[key]
  })
  const voice = prepareVoice()
  await voice.ready
  assert.equal(sources, 0)
  voice.start(new MediaStream(), new MediaStream(), 0, assert.fail)
  assert.equal(sources, 2)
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
    constructor(path) { assert.equal(path, '/whisper-pt.js') }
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
