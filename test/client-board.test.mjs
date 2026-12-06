/**
 * The client bundle, rendered without the GUI.
 *
 * A hand-written CommonJS factory cannot be imported, so this test does what the
 * loader does: provide `window.__ModuleLoader__`, a stub `require('react')`, and a
 * tiny recursive renderer that actually invokes the components. It exists because a
 * layout crash is invisible until someone restarts DSH and the tab is blank — this
 * caught exactly that (`MAP_COLUMNS[col]` treating a column name as an index).
 *
 * The assertions are about structure, not pixels: does the map have one node per
 * item, do the semantic edges appear, does the timeline render one row per event.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const BUNDLE = new URL('../lib/client.js', import.meta.url)

/** Load the built bundle and return its exports, with a renderer attached. */
function loadBundle(stateValues = []) {
  const code = readFileSync(BUNDLE, 'utf8')
  const states = [...stateValues]
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: Symbol.for('Fragment'),
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
    useState: (initial) => [states.length ? states.shift() : (typeof initial === 'function' ? initial() : initial), () => {}],
  }
  let captured = null
  globalThis.window = { __ModuleLoader__: { load(definition) { captured = definition } } }
  const moduleObj = { exports: {} }
  const requireFn = (id) => {
    if (id === 'react') return React
    throw new Error(`unexpected require ${id}`)
  }
  new Function('window', 'require', 'module', 'exports', code)(globalThis.window, requireFn, moduleObj, moduleObj.exports)
  if (!captured) throw new Error('the bundle never called window.__ModuleLoader__.load')
  const plugin = captured.factory(requireFn)

  const render = (node, depth = 0) => {
    if (depth > 80) return { text: '…' }
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return { text: String(node) }
    if (Array.isArray(node)) return node.map((child) => render(child, depth + 1))
    if (typeof node.type === 'function') {
      const props = { ...(node.props ?? {}) }
      props.children = node.children.length === 1 ? node.children[0] : node.children
      return render(node.type(props), depth + 1)
    }
    return {
      tag: node.type === React.Fragment ? 'Fragment' : String(node.type),
      props: node.props ?? {},
      children: (node.children ?? []).map((child) => render(child, depth + 1)),
    }
  }
  return { plugin, render }
}

const flatten = (node, out = []) => {
  if (!node) return out
  if (Array.isArray(node)) { for (const child of node) flatten(child, out); return out }
  out.push(node)
  for (const child of node.children ?? []) flatten(child, out)
  return out
}
const textsOf = (node) => flatten(node).filter((item) => item.text !== undefined).map((item) => item.text)
const tagsOf = (node) => flatten(node).map((item) => item.tag).filter(Boolean)

const SAMPLE = {
  blocks: [
    { scopeType: 'user', scopeId: 'lenovo', label: 'persona', value: '协作偏好：结论先行。' },
    { scopeType: 'user', scopeId: 'lenovo', label: 'rules', value: '提交一律用 -F。' },
  ],
  domains: [
    { domainId: 'game', status: 'active', indexText: '游戏机制前先查引擎文档。', gates: [{ id: 'engine-docs' }] },
    { domainId: 'study', status: 'draft', indexText: '笔记按周归档。', gates: [] },
  ],
  knowledge: {
    kinds: [
      { kind: 'contract', total: 3, active: 2, proposed: 1, used: 5, refuted: 0 },
      { kind: 'failure', total: 1, active: 1, proposed: 0, used: 0, refuted: 0 },
    ],
    evidence: 4,
    eligible: 1,
    promotions: 0,
    retrievals: { days: 7, total: 10, hits: 7, injected: 2, refused: 1, hitRate: 0.7 },
  },
  proposals: {
    items: [
      { id: 'p1', label: 'rules', change_kind: 'rewrite', proposer: 'extract', status: 'pending', proposed_value: '新的规则。' },
    ],
    summary: { pending: 1, stale: 0 },
  },
}

test('the bundle loads, registers its views and exposes the board for rendering', () => {
  const { plugin } = loadBundle()
  assert.equal(plugin.name, 'dsh-memvault')
  assert.deepEqual(plugin.inject, ['slots'])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(typeof plugin.__internal.BoardView, 'function')

  const injected = []
  const registered = []
  plugin.apply({
    slots: {
      inject: (name, callback) => { injected.push(name); callback() },
      register: (registration, component) => {
        registered.push(`${registration.name}:${registration.id ?? registration.key}:${typeof component}`)
        return () => {}
      },
    },
  })
  assert.deepEqual(injected, ['conversation.view', 'settings.plugins.tab', 'tool.call.toolview', 'tool.call.toolview'])
  assert.ok(registered.every((entry) => entry.endsWith(':function')))
})

test('the client registers bilingual copy and follows the active locale', () => {
  const { plugin } = loadBundle()
  let dictionaries = null
  const labels = []
  const locale = {
    register(_namespace, dicts) { dictionaries = dicts; return () => {} },
    bind() { return (key) => dictionaries?.en?.[key] ?? key },
    subscribe() { return () => {} },
  }
  const base = {
    get(name) { if (name === 'locale') return locale; return undefined },
    effect(fn) { return fn() },
    slots: {
      inject: (_name, callback) => callback(),
      register: (registration) => { if (typeof registration.label === 'function') labels.push(registration.label()); return () => {} },
    },
  }
  const ctx = new Proxy(base, {
    get(target, property, receiver) {
      if (property === 'locale') throw new Error('cannot get property "locale" without inject')
      return Reflect.get(target, property, receiver)
    },
  })
  plugin.apply(ctx)
  assert.equal(dictionaries.zh.tabMemory, '记忆')
  assert.equal(dictionaries.en.tabMemory, 'Memory')
  assert.deepEqual(labels, ['Memory', 'MemVault memory bridge'])
})

test('ReviewCard renders replay state without undefined variables and respects read-only mode', () => {
  const reviewData = {
    items: [{ id: 'mem_123456789abc', memory: '用户偏好中文回答。', replayable: true, window: { seq: 4, at: '2026-12-06T00:00:00.000Z', inputKey: 's@4' }, history: [] }],
    total: 1,
    truncated: false,
    request: '',
    replayEnabled: true,
  }
  const states = () => [reviewData, null, false, null, '', 'inherit', null, false]
  const readOnly = loadBundle(states())
  const readOnlyTree = readOnly.render(readOnly.plugin.__internal.ReviewCard({ writable: false }))
  const readOnlyText = textsOf(readOnlyTree).join(' ')
  assert.match(readOnlyText, /面板只读/)
  assert.doesNotMatch(readOnlyText, /重抽这个窗口/)

  const writable = loadBundle(states())
  const writableTree = writable.render(writable.plugin.__internal.ReviewCard({ writable: true }))
  assert.match(textsOf(writableTree).join(' '), /重抽这个窗口/)
})

test('VectorCard disables write actions in read-only mode', () => {
  const { plugin, render } = loadBundle([null, false, ''])
  const tree = render(plugin.__internal.VectorCard({ url: '/memvault/api/reindex', writable: false }))
  const buttons = flatten(tree).filter((node) => node.tag === 'button')
  assert.ok(buttons.length >= 2)
  assert.ok(buttons.every((button) => button.props.disabled === true))
})

test('the map model puts one node per item in the right column', () => {
  const { plugin } = loadBundle()
  const { model } = (() => {
    const built = plugin.__internal.buildMapModel(SAMPLE)
    return { model: built }
  })()
  const byCol = (key) => model.nodes.filter((node) => node.col === key)
  assert.equal(byCol('blocks').length, 2)
  // Only approved packs are drawn when any are approved; the draft is not injected.
  assert.deepEqual(byCol('domains').map((node) => node.label), ['game'])
  assert.deepEqual(byCol('knowledge').map((node) => node.label), ['contract', 'failure'])
  assert.ok(model.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y)))
})

test('the map keeps an overflow summary row when a column exceeds four items', () => {
  const { plugin } = loadBundle()
  const blocks = Array.from({ length: 5 }, (_, index) => ({ label: `b${index}`, value: 'x' }))
  const kinds = Array.from({ length: 5 }, (_, index) => ({ kind: `k${index}`, active: 1, total: 1, used: 0 }))
  const model = plugin.__internal.buildMapModel({ blocks, domains: [], knowledge: { kinds }, proposals: { items: [], summary: { pending: 0, stale: 0 } } })
  assert.ok(model.nodes.some((node) => node.id === 'blocks:more'))
  assert.ok(model.nodes.some((node) => node.id === 'knowledge:more'))
})

test('the map draws a "would rewrite" edge and a dashed promotion edge', () => {
  const { plugin } = loadBundle()
  const model = plugin.__internal.buildMapModel({
    ...SAMPLE,
    blocks: [...SAMPLE.blocks, { label: 'learned-contract', value: '- 一条已晋升的约定。' }],
  })
  assert.ok(model.edges.length >= 2, 'expected at least the proposal edge and the promotion edge')
  const proposalEdge = model.edges.find((edge) => edge.from.id === 'proposal:p1')
  assert.equal(proposalEdge?.to.id, 'block:rules')
  const promotionEdge = model.edges.find((edge) => edge.from.id === 'knowledge:contract')
  assert.equal(promotionEdge?.to.id, 'block:learned-contract')
  assert.equal(promotionEdge?.dashed, true)
})

test('the board renders its four numbers, map, flow and empty-flow message', () => {
  const { plugin, render } = loadBundle()
  const tree = render({
    type: plugin.__internal.BoardView,
    props: { data: { read: { renderedChars: 782, blockCount: 3, maxChars: 4000 }, blocks: SAMPLE.blocks }, writable: true, onError() {}, onOpen() {} },
    children: [],
  })
  const texts = textsOf(tree)
  for (const expected of ['注入', '待批提议', '开放闸门', '暗知识', '知识网络', '流转（最近 24 条）']) {
    assert.ok(texts.includes(expected), `missing ${expected}`)
  }
  // 782 is the injected-character count; the strip must show the real number.
  assert.ok(texts.includes('782'), 'the injection count is not rendered')
  const tags = tagsOf(tree)
  assert.ok(tags.includes('svg'), 'the map must render an svg')
  assert.equal(tags.filter((tag) => tag === 'rect').length >= 4, true)
  assert.match(texts.join(' '), /还没有流转记录/)
})

test('the timeline renders one row per event with a local time', () => {
  const { plugin, render } = loadBundle()
  const events = [
    { at: '2026-11-29T02:00:00.000Z', kind: 'proposal', label: 'rules', detail: 'rewrite · extract' },
    { at: '2026-11-29T01:00:00.000Z', kind: 'domain:approve', label: 'game', detail: '' },
    { at: '2026-11-29T00:30:00.000Z', kind: 'retrieval', label: 'conventional 前缀', detail: 'hit' },
  ]
  const tree = render({ type: plugin.__internal.FlowTimeline, props: { events, error: null }, children: [] })
  const texts = textsOf(tree)
  assert.ok(texts.includes('rules'))
  assert.ok(texts.includes('game'))
  assert.match(texts.join(' '), /rewrite · extract/)
  // Three events, three time cells: a busy search must not merge rows.
  const timeCells = texts.filter((text) => /^\d{2}:\d{2}$/.test(text))
  assert.equal(timeCells.length, 3)
})

test('an error on the flow is shown instead of an empty timeline', () => {
  const { plugin, render } = loadBundle()
  const tree = render({ type: plugin.__internal.FlowTimeline, props: { events: [], error: 'HTTP 503' }, children: [] })
  assert.match(textsOf(tree).join(' '), /HTTP 503/)
})
