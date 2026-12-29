import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { inviteFromHash, guestLink, canOpen, consentAfter, composeSummary, stopwatch } from '../src/video/protocol.ts'

test('o convite é um segredo opaco no fragmento, sem dados clínicos ou parâmetros de consulta', () => {
  const key = randomUUID()
  const url = new URL(guestLink(key))
  assert.equal(url.protocol, 'https:')
  assert.equal(url.search, '')
  assert.equal(url.pathname, '/')
  assert.equal(inviteFromHash(url.hash), key)
  for (const wrong of ['', '#consulta=', '#consulta=1', '#consulta=' + key + '&outro=x', '#access_token=' + key]) {
    assert.equal(inviteFromHash(wrong), null)
  }
})

test('a sala só abre para sessões online agendadas até uma hora depois do fim', () => {
  const end = Date.now()
  const session = { format: 'online', status: 'scheduled', ends_at: new Date(end).toISOString() }
  assert.equal(canOpen(session, end), true)
  assert.equal(canOpen(session, end + 3600000), false)
  assert.equal(canOpen({ ...session, status: 'canceled' }, end), false)
  assert.equal(canOpen({ ...session, status: 'completed' }, end), false)
  assert.equal(canOpen({ ...session, format: 'in_person' }, end), false)
})

test('gravação exige solicitação da médica e consentimento independente do paciente', () => {
  assert.equal(consentAfter('idle', 'record', true), 'idle')
  assert.equal(consentAfter('idle', 'accept', false), 'idle')
  assert.equal(consentAfter('idle', 'request', false), 'idle')
  const awaiting = consentAfter('idle', 'request', true)
  assert.equal(awaiting, 'requested')
  assert.equal(consentAfter(awaiting, 'accept', true), 'requested')
  assert.equal(consentAfter(awaiting, 'record', true), 'requested')
  const refused = consentAfter(awaiting, 'decline', false)
  assert.equal(refused, 'declined')
  assert.equal(consentAfter(refused, 'record', true), 'declined')
  const allowed = consentAfter(awaiting, 'accept', false)
  assert.equal(allowed, 'allowed')
  assert.equal(consentAfter(allowed, 'record', false), 'allowed')
  const recording = consentAfter(allowed, 'record', true)
  assert.equal(recording, 'recording')
  for (const doctor of [true, false]) {
    for (const event of ['stop', 'leave']) {
      assert.equal(consentAfter(recording, event, doctor), 'idle')
      assert.equal(consentAfter(allowed, event, doctor), 'idle')
    }
  }
})

test('resumo local inclui somente os campos preenchidos e o tempo real', () => {
  assert.equal(stopwatch(3670), '01:01:10')
  const partial = composeSummary('01/01', 0, '  Anotação  ', '')
  assert.equal(partial, 'Teleconsulta · 01/01\n\nPontos da sessão\nAnotação')
  const complete = composeSummary('02/01', 3012, 'Texto', 'Retorno')
  assert.ok(complete.includes('00:50:12'))
  assert.ok(complete.endsWith('Próximos passos\nRetorno'))
})
