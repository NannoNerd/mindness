import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordCall } from '../src/video/recording.ts'

test('o gravador só oferece um arquivo temporário, após autorização e encerramento, sem upload ou download automático', async t => {
  let creating = 0
  let finished = 0
  let selected
  const tracks = [{ stop() {} }]
  const mixed = { stream: { getAudioTracks: () => tracks } }
  class Audio {
    async resume() {}
    async close() {}
    createMediaStreamDestination() { return mixed }
    createMediaStreamSource() { return { connect() {} } }
  }
  class Canvas {
    getContext() { return { fillRect() {} } }
    captureStream() { return { getTracks: () => tracks, addTrack() {} } }
  }
  class Recorder {
    static isTypeSupported() { return true }
    constructor() { creating++ }
    start() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      this.ondataavailable({ data: new Blob(['test']) })
      this.onstop()
    }
  }
  const blocked = t.mock.fn(() => { throw Error('Gravações devem permanecer na aba até a escolha explícita da médica') })
  const browser = {
    window: { AudioContext: Audio, setInterval, clearInterval, showSaveFilePicker: blocked },
    AudioContext: Audio, HTMLCanvasElement: Canvas, MediaRecorder: Recorder,
    document: { createElement(tag) {
      if (tag === 'canvas') return new Canvas()
      if (tag === 'video') return { play: async () => {}, pause() {} }
      return blocked()
    } },
    fetch: blocked, indexedDB: { open: blocked }, localStorage: { setItem: blocked },
  }
  for (const [name, value] of Object.entries(browser)) {
    const initial = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => initial ? Object.defineProperty(globalThis, name, initial) : delete globalThis[name])
  }
  const stream = { getAudioTracks: () => tracks }
  function done(file) { finished++; selected = file }
  await assert.rejects(recordCall(stream, stream, () => false, done))
  assert.equal(creating, 0)
  const stop = await recordCall(stream, stream, () => true, done)
  assert.equal(creating, 1)
  assert.equal(finished, 0)
  stop()
  stop()
  assert.equal(finished, 1)
  assert.match(selected.url, /^blob:/)
  assert.equal(selected.size, 4)
  assert.match(selected.filename, /^mindness-[0-9-]+\.webm$/)
  assert.equal(blocked.mock.callCount(), 0)
  URL.revokeObjectURL(selected.url)
})
