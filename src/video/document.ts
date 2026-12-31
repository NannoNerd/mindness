import { Schema, Fragment, type Node, type NodeSpec } from 'prosemirror-model'
import { bulletList, orderedList, listItem } from 'prosemirror-schema-list'
import { EditorState, type Command, type Transaction } from 'prosemirror-state'
import { baseKeymap, setBlockType, toggleMark } from 'prosemirror-commands'
import { liftListItem, splitListItem, wrapInList, sinkListItem } from 'prosemirror-schema-list'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'

// The persisted format is structured text. No raw HTML, images, links or embeds.
function block(tag: string): NodeSpec {
  return { content: 'inline*', group: 'block', parseDOM: [{ tag }], toDOM: () => [tag, 0] }
}
export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: block('p'), heading: block('h3'),
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
    bullet_list: { ...bulletList, content: 'list_item+', group: 'block' },
    ordered_list: { ...orderedList, content: 'list_item+', group: 'block' },
    list_item: { ...listItem, content: 'paragraph block*' },
  },
  marks: {
    strong: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }], toDOM: () => ['strong', 0] },
    em: { parseDOM: [{ tag: 'em' }, { tag: 'i' }], toDOM: () => ['em', 0] },
    underline: { parseDOM: [{ tag: 'u' }], toDOM: () => ['u', 0] },
  },
})

function list(type: 'bullet_list' | 'ordered_list'): Command {
  return (state, dispatch) => {
    const { $from } = state.selection
    for (let i = $from.depth; i > 0; i--) {
      const node = $from.node(i)
      if (node.type === schema.nodes.bullet_list || node.type === schema.nodes.ordered_list) {
        if (node.type === schema.nodes[type]) return liftListItem(schema.nodes.list_item)(state, dispatch)
        dispatch?.(state.tr.setNodeMarkup($from.before(i), schema.nodes[type]))
        return true
      }
    }
    return wrapInList(schema.nodes[type])(state, dispatch)
  }
}
const heading: Command = (state, dispatch) => setBlockType(
  state.selection.$from.parent.type === schema.nodes.heading ? schema.nodes.paragraph : schema.nodes.heading,
)(state, dispatch)

export const actions = [
  { title: 'Negrito', icon: 'type-bold', run: toggleMark(schema.marks.strong), mark: 'strong' },
  { title: 'Itálico', icon: 'type-italic', run: toggleMark(schema.marks.em), mark: 'em' },
  { title: 'Sublinhado', icon: 'type-underline', run: toggleMark(schema.marks.underline), mark: 'underline' },
  { title: 'Título', icon: 'type-h3', run: heading, node: 'heading' },
  { title: 'Lista com marcadores', icon: 'list-ul', run: list('bullet_list'), node: 'bullet_list' },
  { title: 'Lista numerada', icon: 'list-ol', run: list('ordered_list'), node: 'ordered_list' },
  { title: 'Desfazer', icon: 'arrow-counterclockwise', run: undo },
  { title: 'Refazer', icon: 'arrow-clockwise', run: redo },
] as const

export function selected(state: EditorState, action: typeof actions[number]) {
  if ('mark' in action) {
    const { from, to, empty, $from } = state.selection
    const mark = schema.marks[action.mark]
    return empty ? !!mark.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, mark)
  }
  if ('node' in action) {
    const { $from } = state.selection
    for (let i = $from.depth; i > 0; i--) if ($from.node(i).type.name === action.node) return true
    return false
  }
  return undefined
}

export function editorState(data: object | null) {
  const doc = data ? schema.nodeFromJSON(data) : schema.topNodeType.createAndFill()!
  if (doc.type !== schema.topNodeType) throw Error('invalid document')
  doc.check()
  return EditorState.create({ doc, schema, plugins: [
    history(),
    keymap({
      'Mod-z': undo, 'Mod-y': redo, 'Mod-Shift-z': redo,
      'Mod-b': toggleMark(schema.marks.strong), 'Mod-i': toggleMark(schema.marks.em),
      'Mod-u': toggleMark(schema.marks.underline), Enter: splitListItem(schema.nodes.list_item),
      Tab: sinkListItem(schema.nodes.list_item), 'Shift-Tab': liftListItem(schema.nodes.list_item),
    }), keymap(baseKeymap),
  ] })
}

export function appendTranscript(state: EditorState, text: string): Transaction {
  const paragraphs = text.trim().split(/\n+/).filter(line => line.trim()).map(line =>
    schema.nodes.paragraph.create(null, schema.text(line)))
  const title = schema.nodes.heading.create(null, schema.text('Transcrição da sessão'))
  const end = state.doc.content.size
  const empty = state.doc.childCount === 1 && state.doc.firstChild?.type === schema.nodes.paragraph && !state.doc.textContent
  return state.tr.replaceWith(empty ? 0 : end, end, Fragment.fromArray([title, ...paragraphs]))
}

export function plainText(doc: Node) {
  return doc.textBetween(0, doc.content.size, '\n', '\n')
}
