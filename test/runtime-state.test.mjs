import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadState } from '../lib/extract.js'
import { normalizePending, persistStateDocument, windowId } from '../lib/runtime/state.js'

test('legacy pending keys normalize to stable window ids without losing state', () => {
  const normalized = normalizePending({
    'session-a': { seq: 4, turns: 3, text: 'x', state: 'retry', attempts: 2 },
    'session-b@7': { sessionId: 'session-b', seq: 7, turns: 1, text: 'y' },
  })
  assert.deepEqual(Object.keys(normalized), ['session-a@4', 'session-b@7'])
  assert.equal(normalized['session-a@4'].state, 'retry')
  assert.equal(normalized['session-a@4'].attempts, 2)
  assert.equal(normalized['session-b@7'].state, 'queued')
  assert.equal(windowId('s', null), 's@x')
})

test('legacy state migration is idempotent and preserves review state', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-state-migrate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const statePath = join(dir, 'state.json')
  writeFileSync(statePath, JSON.stringify({
    watermarks: { s: 4 },
    pending: { s: { seq: 4, turns: 3, text: 'x', state: 'retry', attempts: 1 } },
    flags: { m1: { note: 'keep' } },
    inputs: { i1: { text: 'x' } },
    produced: { m1: { inputKey: 'i1' } },
  }))
  const first = loadState(statePath)
  persistStateDocument(statePath, {
    watermarks: first.watermarks,
    diagnostics: first.diagnostics,
    pending: normalizePending(first.pending),
    flags: first.flags,
    inputs: first.inputs,
    produced: first.produced,
  })
  const second = loadState(statePath)
  assert.deepEqual(Object.keys(second.pending), ['s@4'])
  assert.equal(second.pending['s@4'].state, 'retry')
  assert.equal(second.flags.m1.note, 'keep')
  assert.equal(second.inputs.i1.text, 'x')
  assert.equal(second.produced.m1.inputKey, 'i1')
  persistStateDocument(statePath, {
    watermarks: second.watermarks,
    diagnostics: second.diagnostics,
    pending: normalizePending(second.pending),
    flags: second.flags,
    inputs: second.inputs,
    produced: second.produced,
  })
  assert.deepEqual(loadState(statePath).pending, second.pending)
})

test('state persistence writes one complete merged document', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-runtime-state-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const statePath = join(dir, 'state.json')
  assert.equal(persistStateDocument(statePath, {
    watermarks: new Map([['s', 4]]), diagnostics: [], pending: { 's@4': { text: 'x' } },
    flags: { m1: { note: 'review' } }, inputs: { i1: { text: 'x' } }, produced: { m1: { inputKey: 'i1' } },
  }), true)
  const parsed = JSON.parse(readFileSync(statePath, 'utf8'))
  assert.deepEqual(parsed.watermarks, { s: 4 })
  assert.equal(parsed.flags.m1.note, 'review')
  assert.equal(parsed.inputs.i1.text, 'x')
  assert.equal(parsed.produced.m1.inputKey, 'i1')
})
