import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountError, changePassword, saveDisplayName } from '../src/account.ts'
import { canManagePractice } from '../src/model.ts'

const user = { id: 'self', email: 'conta@example.test' }
const session = { user }
const previous = 'senha-antiga-de-teste'
const next = 'nova-senha-de-teste'

function client(t) {
  return {
    getSession: t.mock.fn(async () => ({ data: { session } })),
    signInWithPassword: t.mock.fn(async () => ({ data: { user, session } })),
    updateUser: t.mock.fn(async () => ({ data: { user } })),
  }
}

test('o nome de exibição é salvo sem alterar e-mail, senha ou função de acesso', async t => {
  const auth = client(t)
  assert.equal(await saveDisplayName(auth, user.id, '  André Silva  '), null)
  assert.deepEqual(auth.updateUser.mock.calls[0].arguments, [{ data: { full_name: 'André Silva' } }])
  assert.equal(auth.signInWithPassword.mock.callCount(), 0)
  assert.ok(await saveDisplayName(auth, user.id, '    '))
  assert.ok(await saveDisplayName(auth, user.id, 'x'.repeat(101)))
  assert.equal(auth.updateUser.mock.callCount(), 1)
})

test('senhas ausentes, curtas, iguais ou divergentes são recusadas antes do envio', async t => {
  const auth = client(t)
  for (const values of [['', next, next], [previous, 'curta', 'curta'], [previous, previous, previous], [previous, next, previous]]) {
    assert.ok(await changePassword(auth, user.id, ...values))
  }
  assert.equal(auth.signInWithPassword.mock.callCount(), 0)
  assert.equal(auth.updateUser.mock.callCount(), 0)
})

test('confirma a senha atual com o e-mail da sessão antes de salvar a nova', async t => {
  const auth = client(t)
  assert.equal(await changePassword(auth, user.id, previous, next, next), null)
  assert.deepEqual(auth.signInWithPassword.mock.calls[0].arguments, [{ email: user.email, password: previous }])
  assert.deepEqual(auth.updateUser.mock.calls[0].arguments, [{ password: next, current_password: previous }])
})

test('senha incorreta e sessão trocada impedem a gravação', async t => {
  const auth = client(t)
  assert.ok(await changePassword(auth, 'other', previous, next, next))
  assert.ok(await saveDisplayName(auth, 'other', 'Maria'))
  assert.equal(auth.signInWithPassword.mock.callCount(), 0)
  auth.signInWithPassword.mock.mockImplementation(async () => ({ error: { code: 'invalid_credentials' } }))
  await assert.rejects(changePassword(auth, user.id, previous, next, next), error => /atual está incorreta/.test(accountError(error)))
  auth.signInWithPassword.mock.mockImplementation(async () => ({ data: { user: { id: 'other' }, session } }))
  assert.ok(await changePassword(auth, user.id, previous, next, next))
  assert.equal(auth.updateUser.mock.callCount(), 0)
})

test('perfil de paciente e contas sem função confirmada não têm acesso à agenda', () => {
  for (const value of ['patient', null, undefined]) assert.equal(canManagePractice(value), false)
  for (const value of ['doctor', 'admin']) assert.equal(canManagePractice(value), true)
})
