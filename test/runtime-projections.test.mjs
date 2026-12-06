import test from 'node:test'
import assert from 'node:assert/strict'

import { foldSignalState, foldWindowState } from '../lib/runtime/events.js'
import { createProjectionDefinitions } from '../lib/runtime/projections.js'

test('signal projection folds only root-session user and tool events and stays bounded', () => {
  const initial = { text: '', tools: '', subagent: false }
  const ignored = foldSignalState(initial, { type: 'turn/end' })
  assert.equal(ignored, initial)
  const user = foldSignalState(initial, {
    type: 'user/message',
    data: { content: [{ type: 'text', text: '用户消息' }] },
  })
  assert.equal(user.text, '\n用户消息')
  const tool = foldSignalState(user, { type: 'tool/call', data: { arguments: '{"path":"x"}' } })
  assert.equal(tool.tools, '\n{"path":"x"}')
  const subagent = foldSignalState({ ...initial, subagent: true }, { type: 'user/message', data: { content: 'ignored' } })
  assert.equal(subagent.text, '')
  const bounded = foldSignalState(initial, { type: 'user/message', data: { content: 'x'.repeat(3000) } })
  assert.equal(bounded.text.length, 2000)
})

test('window projection counts only eligible root-session turn/end events', () => {
  const initial = { completedTurns: 0, lastSeq: null, lastAt: null, lastReason: null, subagent: false }
  const reasons = new Set(['completed', 'max-tokens'])
  assert.equal(foldWindowState(initial, { type: 'turn/end', seq: 1, data: { reason: { kind: 'aborted' } } }, reasons), initial)
  const next = foldWindowState(initial, { type: 'turn/end', seq: 2, at: '2026-12-06T00:00:00.000Z', data: { reason: { kind: 'completed' } } }, reasons)
  assert.equal(next.completedTurns, 1)
  assert.equal(next.lastSeq, 2)
  assert.equal(next.lastAt, '2026-12-06T00:00:00.000Z')
  assert.equal(next.lastReason, 'completed')
  assert.equal(foldWindowState({ ...initial, subagent: true }, { type: 'turn/end', seq: 3, data: { reason: { kind: 'completed' } } }, reasons).completedTurns, 0)
})

test('projection definitions are host-only, versioned and initialize subagents correctly', () => {
  const Schema = {
    object: (fields) => fields,
    string: () => ({}),
    number: () => ({}),
    boolean: () => ({}),
    any: () => ({}),
  }
  const definitions = createProjectionDefinitions(Schema, { endReasons: new Set(['completed']) })
  assert.deepEqual(Object.keys(definitions), ['memvault.signals', 'memvault.window'])
  for (const definition of Object.values(definitions)) {
    assert.equal(definition.stateVersion, 1)
    assert.equal(definition.wire, undefined)
  }
  assert.equal(definitions['memvault.signals'].init({ origin: 'subagent' }).subagent, true)
  assert.equal(definitions['memvault.window'].init({ origin: 'user' }).subagent, false)
})
