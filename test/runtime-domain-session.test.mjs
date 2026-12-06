import test from 'node:test'
import assert from 'node:assert/strict'

import { createDomainSessionRegistry, domainKey } from '../lib/runtime/domain-session.js'

const createState = () => ({ active: [], shadow: [], reasons: new Map() })

test('domain registry isolates Sessions and resolves agent wrappers to the same cell', () => {
  const registry = createDomainSessionRegistry({ createState, createSignalRing: () => ({}) })
  const first = { id: 's1' }
  const second = { id: 's2' }
  registry.contextFor(first).state.active.push('game')
  assert.deepEqual(registry.contextFor({ session: first }).state.active, ['game'])
  assert.deepEqual(registry.contextFor(second).state.active, [])
  assert.equal(domainKey({ session: first }), 'session:s1')
  registry.delete(first)
  assert.deepEqual(registry.contextFor(first).state.active, [])
})

test('domain registry invalidates caches and aggregates panel summary across Sessions', () => {
  const registry = createDomainSessionRegistry({ createState, createSignalRing: () => ({}) })
  const first = registry.contextFor({ id: 's1' })
  const second = registry.contextFor({ id: 's2' })
  first.cache.at = 10
  second.cache.at = 20
  first.state.active.push('game')
  second.state.active.push('study')
  second.state.shadow.push({ domainId: 'old' })
  second.state.reasons.set('study', ['path'])
  registry.invalidate()
  assert.equal(first.cache.at, 0)
  assert.equal(second.cache.at, 0)
  assert.deepEqual(registry.summary().active.sort(), ['game', 'study'])
  assert.deepEqual(registry.summary().shadow, ['old'])
  assert.deepEqual(registry.summary().reasons, [{ domainId: 'study', reasons: ['path'] }])
})
