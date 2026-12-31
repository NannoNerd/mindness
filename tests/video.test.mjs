import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { guestTarget, guestLink, canOpen, consentAfter, composeSummary, stopwatch } from '../src/video/protocol.ts'

test('o convite é um segredo opaco no fragmento, sem dados clínicos ou parâmetros de consulta', () => {
  const key = randomUUID()
  const url = new URL(guestLink(key))
  assert.equal(url.protocol, 'https:')
  assert.equal(url.search, '')
  assert.equal(url.pathname, '/')
  assert.deepEqual(guestTarget(url.hash), { kind: 'clinical', invitation: key })
  for (const wrong of ['', '#consulta=', '#consulta=1', '#consulta=' + key + '&outro=x', '#access_token=' + key]) {
    assert.equal(guestTarget(wrong), null)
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

test('microfones para transcrição só após pedido da médica e aceite pelo paciente', () => {
  assert.equal(consentAfter('idle', 'tx-start', true), 'idle')
  assert.equal(consentAfter('idle', 'tx-accept', false), 'idle')
  assert.equal(consentAfter('idle', 'tx-request', false), 'idle')
  const pending = consentAfter('idle', 'tx-request', true)
  assert.equal(pending, 'requested')
  assert.equal(consentAfter(pending, 'tx-accept', true), pending)
  assert.equal(consentAfter(pending, 'tx-start', true), pending)
  const allowed = consentAfter(pending, 'tx-accept', false)
  assert.equal(allowed, 'accepted')
  assert.equal(consentAfter(allowed, 'tx-start', false), allowed)
  const active = consentAfter(allowed, 'tx-start', true)
  assert.equal(active, 'active')
  assert.equal(consentAfter(active, 'tx-revoke', false), 'revoked')
  assert.equal(consentAfter(allowed, 'tx-revoke', false), 'revoked')
  assert.equal(consentAfter(pending, 'tx-decline', false), 'declined')
  for (const stage of [pending, allowed, active]) {
    assert.equal(consentAfter(stage, 'tx-stop', true), 'canceled')
  }
})

test('recusa, cancelamento ou revogação bloqueiam autorização tardia e novos pedidos na mesma chamada', () => {
  for (const stage of ['declined', 'canceled', 'revoked']) {
    for (const doctor of [true, false]) {
      for (const event of ['tx-request', 'tx-accept', 'tx-start']) {
        assert.equal(consentAfter(stage, event, doctor), stage)
      }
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

test('convites de teste abrem somente o fluxo administrativo e não trazem dados de consulta', () => {
  const key = randomUUID()
  const url = new URL(guestLink(key, true))
  assert.equal(url.search, '')
  assert.equal(url.hash, '#teste=' + key)
  assert.deepEqual(guestTarget(url.hash), { kind: 'test', invitation: key })
  assert.notEqual(url.href, guestLink(key))
  for (const hash of ['#teste=', '#teste=admin', url.hash + '&consulta=' + key, url.hash + '#teste=' + key]) {
    assert.equal(guestTarget(hash), null)
  }
})
