import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actions, appendTranscript, editorState, plainText, schema, selected } from '../src/video/document.ts'
import { canJoin, consentWire } from '../src/video/protocol.ts'

test('o documento mantém a formatação das notas e recebe as falas no fim', () => {
  let state = editorState(null)
  state = state.apply(state.tr.insertText('Observação da sessão'))
  state = state.apply(state.tr.addMark(1, 11, schema.marks.strong.create()))
  const previous = state.doc.firstChild
  const text = '[00:00:12] Médica · Bom dia!\n\n[00:00:16] Paciente · Olá!'
  state = state.apply(appendTranscript(state, text))
  const reopened = editorState(JSON.parse(JSON.stringify(state.doc)))
  assert.ok(reopened.doc.firstChild.eq(previous))
  assert.equal(reopened.doc.firstChild.firstChild.marks[0].type.name, 'strong')
  assert.equal(reopened.doc.child(1).type.name, 'heading')
  assert.equal(plainText(reopened.doc), 'Observação da sessão\nTranscrição da sessão\n' + text.replace('\n\n', '\n'))
})

test('a primeira fala ocupa um documento vazio e pode ser desfeita', () => {
  let state = editorState(null)
  state = state.apply(appendTranscript(state, 'Texto <em>literal</em>'))
  assert.equal(plainText(state.doc), 'Transcrição da sessão\nTexto <em>literal</em>')
  const undo = actions.find(action => action.title === 'Desfazer')
  assert.ok(undo.run(state, tr => { state = state.apply(tr) }))
  assert.equal(plainText(state.doc), '')
})

test('as listas, títulos e destaques podem ser alternados pelo editor', () => {
  for (const action of actions.filter(item => item.mark || item.node)) {
    let state = editorState(null)
    const dispatch = tr => { state = state.apply(tr) }
    assert.equal(selected(state, action), false)
    assert.ok(action.run(state, dispatch))
    assert.equal(selected(state, action), true)
    assert.ok(action.run(state, dispatch))
    assert.equal(selected(state, action), false)
  }
})

test('o formato não permite HTML bruto, mídia ou elementos fora do esquema', () => {
  for (const type of ['script', 'video', 'iframe', 'html', 'image']) {
    assert.throws(() => editorState({ type: 'doc', content: [{ type }] }))
  }
  assert.throws(() => editorState({ type: 'paragraph' }))
  assert.throws(() => editorState({ type: 'doc', content: [{ type: 'text', text: 'a' }] }))
})

test('o consentimento antigo e o de teste não autorizam persistir texto clínico', () => {
  for (const [local, clinical] of [['tx-request', 'notes-request'], ['tx-accept', 'notes-accept']]) {
    assert.equal(consentWire(local, false, true), clinical)
    assert.equal(consentWire(clinical, false, false), local)
    assert.equal(consentWire(local, false, false), null)
    assert.equal(consentWire(clinical, true, false), null)
    assert.equal(consentWire(local, true, true), local)
  }
  for (const command of ['tx-decline', 'tx-stop', 'tx-revoke']) {
    assert.equal(consentWire(command, false, false), command)
  }
})

test('o perfil libera a entrada apenas na janela da sessão online agendada', () => {
  const row = { starts_at: '2027-05-06T11:00:00Z', ends_at: '2027-05-06T11:50:00Z', status: 'scheduled', format: 'online' }
  const open = Date.parse(row.starts_at) - 30 * 60000
  const end = Date.parse(row.ends_at) + 60 * 60000
  assert.equal(canJoin(row, open - 1), false)
  assert.equal(canJoin(row, open), true)
  assert.equal(canJoin(row, end - 1), true)
  assert.equal(canJoin(row, end), false)
  assert.equal(canJoin({ ...row, format: 'in_person' }, open), false)
  assert.equal(canJoin({ ...row, status: 'canceled' }, open), false)
  assert.equal(canJoin({ ...row, status: 'completed' }, open), false)
})
