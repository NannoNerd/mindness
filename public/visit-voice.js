// Two mono inputs, no audible output. Emit 100 ms PCM frames only while connected.
class VisitVoice extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffers = [new Int16Array(1600), new Int16Array(1600)]
    this.position = 0
    this.stopped = false
    this.port.onmessage = () => {
      this.stopped = true
      if (this.position) this.flush()
      this.port.postMessage(null)
    }
  }

  flush() {
    this.port.postMessage(this.buffers, this.buffers.map(buffer => buffer.buffer))
    this.buffers = [new Int16Array(1600), new Int16Array(1600)]
    this.position = 0
  }

  process(inputs, outputs) {
    if (this.stopped) return false
    const frames = outputs[0][0].length
    for (let i = 0; i < frames; i++) {
      for (let side = 0; side < 2; side++) {
        const sample = inputs[side]?.[0]?.[i] || 0
        this.buffers[side][this.position] = Math.round(Math.min(1, Math.max(-1, sample)) * 32767)
      }
      if (++this.position === this.buffers[0].length) this.flush()
    }
    return true
  }
}
registerProcessor('visit-voice', VisitVoice)
