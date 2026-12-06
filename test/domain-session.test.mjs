import test from 'node:test'
import assert from 'node:assert/strict'

import { CoreStore } from '../lib/core/store.js'
import { upsertDomain, setDomainStatus } from '../lib/domain.js'
import { buildDomainTools, computeDomainSegment, createDomainState } from '../lib/domain-host.js'
import { gateGuard, isActionTool } from '../lib/gate.js'

function makeStore(t) {
  const store = new CoreStore(':memory:')
  t.after(() => store.close())
  return store
}

function pack(store, id = 'game', overrides = {}) {
  return upsertDomain(store, {
    domain_id: id,
    name: id,
    status: 'active',
    index_text: `${id} rules`,
    sources: [{ title: 'fixture' }],
    signals: { keywords: [id, 'engine'], pathGlobs: [], fileMarkers: [], deps: [] },
    gates: [{ id: 'docs', text: 'Read docs', blocks: ['write'] }],
    ...overrides,
  }, { proposer: 'panel' })
}

test('domain tools resolve state per exec.agent session', async (t) => {
  const store = makeStore(t)
  pack(store)
  const a = createDomainState()
  const b = createDomainState()
  const tools = buildDomainTools({
    store,
    state: (exec) => exec?.agent?.session?.id === 'a' ? a : b,
    config: { maxDomains: 2 },
  })
  const activate = tools.find((tool) => tool.name === 'domain_activate')
  const deactivate = tools.find((tool) => tool.name === 'domain_deactivate')
  await activate.execute({ domain_id: 'game' }, { agent: { session: { id: 'a' } } })
  assert.deepEqual([...a.active], ['game'])
  assert.deepEqual([...b.active], [])
  await deactivate.execute({ domain_id: 'game' }, { agent: { session: { id: 'a' } } })
  assert.deepEqual([...a.active], [])
  assert.ok(a.suppressed.has('game'))
})

test('gate passes expire after maxAgeHours', (t) => {
  const store = makeStore(t)
  pack(store)
  const state = createDomainState()
  const settings = { threshold: 0.1, maxDomains: 2, probeDir: '', refreshMs: 10_000, gate: { enabled: true, maxAgeHours: 24 } }
  const signals = { text: 'game engine', tools: '' }
  const now = Date.now()
  computeDomainSegment({ store, state, settings, signals, now })
  assert.equal(state.openGates.length, 1)
  state.passed.add('game::docs::1')
  state.passedAt.set('game::docs::1', now)
  computeDomainSegment({ store, state, settings, signals, now: now + 1000 })
  assert.equal(state.openGates.length, 0)
  computeDomainSegment({ store, state, settings, signals, now: now + 25 * 3600_000 })
  assert.equal(state.openGates.length, 1)
})

test('suspending the last pack clears stale gates', (t) => {
  const store = makeStore(t)
  pack(store)
  const state = createDomainState()
  const settings = { threshold: 0.1, maxDomains: 2, probeDir: '', refreshMs: 10_000, gate: { enabled: true } }
  const signals = { text: 'game engine', tools: '' }
  computeDomainSegment({ store, state, settings, signals, now: Date.now() })
  assert.equal(state.openGates.length, 1)
  setDomainStatus(store, 'game', 'suspended')
  computeDomainSegment({ store, state, settings, signals, now: Date.now() + 20_000 })
  assert.equal(state.openGates.length, 0)
  assert.equal(gateGuard({ name: 'write', arguments: {} }, { state }), undefined)
})

test('domain ttl_days downgrades expired active packs', (t) => {
  const store = makeStore(t)
  pack(store, 'game', { ttl_days: 1 })
  const state = createDomainState()
  const settings = { threshold: 0.1, maxDomains: 2, probeDir: '', refreshMs: 10_000, gate: { enabled: true } }
  const signals = { text: 'game engine', tools: '' }
  const now = Date.now()
  computeDomainSegment({ store, state, settings, signals, now })
  assert.equal(state.active.size, 1)
  computeDomainSegment({ store, state, settings, signals, now: now + 2 * 24 * 3600_000 })
  assert.equal(state.active.size, 0)
  assert.equal(store.db.prepare("SELECT status FROM domains WHERE domain_id='game'").get().status, 'stale')
})

test('pwsh writes and PTC programs are recognized as gated actions', () => {
  assert.equal(isActionTool('pwsh', { command: 'Set-Content -Path a -Value b' }), true)
  assert.equal(isActionTool('pwsh', { command: 'Get-Content -Path a' }), false)
  assert.equal(isActionTool('run_code', { code: 'writeFileSync("a", "b")' }), true)
})
