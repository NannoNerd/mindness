import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watchPractice } from '../src/live.ts'

test('duas sessões recebem os eventos do mesmo profissional e se recuperam de perda de rede', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const page = Object.assign(new EventTarget(), { hidden: false })
  globalThis.document = page
  globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval })
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete navigator.onLine
  })
  const channels = new Map()
  const transport = {
    channel(topic) {
      const handlers = []
      const channel = {
        handlers,
        on(kind, options, callback) {
          assert.equal(kind, 'postgres_changes')
          assert.equal(options.schema, 'public')
          assert.equal(options.event, '*')
          handlers.push({ ...options, callback })
          return channel
        },
        subscribe(notify) {
          channel.notify = notify
          channels.set(topic, channel)
          notify('SUBSCRIBED')
          return channel
        },
        topic,
      }
      return channel
    },
    removeChannel(channel) { channels.delete(channel.topic) },
  }
  function simulate(owner, table) {
    for (const { handlers } of channels.values()) {
      for (const handler of handlers) {
        if (handler.filter === 'owner_id=eq.' + owner && handler.table === table) handler.callback()
      }
    }
  }
  const updates = [[], [], []]
  const states = [[], [], []]
  const close = ['owner1', 'owner1', 'owner2'].map((owner, index) =>
    watchPractice(transport, owner, scope => updates[index].push(scope), ready => states[index].push(ready)))
  const tick = (ms=125) => t.mock.timers.tick(ms)
  tick()
  assert.deepEqual(updates, [['all'], ['all'], ['all']])
  const clear = () => updates.forEach(list => { list.length = 0 })
  clear()
  simulate('owner1','patients')
  simulate('owner1','patients')
  tick()
  assert.deepEqual(updates, [['patients'], ['patients'], []])
  clear()
  simulate('owner1','sessions')
  tick()
  assert.deepEqual(updates, [['sessions'], ['sessions'], []])
  clear()
  simulate('owner1','patients')
  simulate('owner1','sessions')
  tick()
  assert.deepEqual(updates, [['all'], ['all'], []])
  clear()
  page.hidden = true
  simulate('owner1','patients')
  tick()
  assert.deepEqual(updates, [[], [], []])
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  tick()
  assert.deepEqual(updates, [['all'], ['all'], ['all']])
  clear()
  const [first] = channels.values()
  first.notify('CHANNEL_ERROR')
  tick(15000)
  tick()
  assert.deepEqual(updates, [['all'], [], []])
  first.notify('SUBSCRIBED')
  tick()
  assert.deepEqual(states[0],[true,false,true])
  assert.deepEqual(updates, [['all','all'], [], []])
  clear()
  simulate('owner1','sessions')
  close.forEach(stop => stop())
  first.notify('SUBSCRIBED')
  window.dispatchEvent(new Event('online'))
  tick(20000)
  assert.deepEqual(updates, [[], [], []])
  assert.equal(channels.size,0)
})
