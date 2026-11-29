/**
 * P1 acceptance: proposals, approval, rejection and rollback.
 *
 * The invariants that matter, in the order the plan states them:
 *
 * - Proposing changes nothing. Not the block, not the injection text.
 * - Approving is the only path that writes, and it writes through `commitBlock`
 *   so the before-image is always recorded.
 * - A block edited after the proposal was drafted makes the approval fail closed
 *   (409 + `stale`), never silently overwrite the newer value.
 * - There is no tool that approves. The absence is the security property.
 *
 * Every timestamp is driven by an injected clock: the drift check compares ISO
 * strings, and two writes inside the same millisecond would otherwise be
 * indistinguishable and the test would pass for the wrong reason.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CoreStore } from '../lib/core/store.js'
import { readCoreBlocks, formatCoreBlocks } from '../lib/blocks.js'
import { buildMemoryTools } from '../lib/core/tools.js'
import {
  PROPOSAL_LIMITS, decideProposal, listProposals, proposalSummary, propose,
} from '../lib/core/proposals.js'

function openClock(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-prop-'))
  const dbPath = join(dir, 'memvault.db')
  let clock = Date.parse('2026-11-29T00:00:00.000Z')
  const now = () => new Date(clock).toISOString()
  const advance = (minutes = 1) => { clock += minutes * 60_000; return new Date(clock) }
  const store = new CoreStore(dbPath, { now })
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { store, dbPath, now, advance, at: () => new Date(clock) }
}

const TARGET = { scopeType: 'user', scopeId: 'u1', label: 'persona' }
const SCOPE = { scope_type: 'user', scope_id: 'u1', label: 'persona' }

test('proposing changes neither the block nor the injection text', (t) => {
  const { store, dbPath, at } = openClock(t)
  store.setBlock({ ...TARGET, value: '喜欢先查证' })
  const before = formatCoreBlocks(readCoreBlocks({ dbPath, scopes: [{ type: 'user', id: 'u1' }] }))
  const historyBefore = store.db.prepare('SELECT COUNT(*) AS n FROM blocks_history').get().n

  const out = propose(store, { ...SCOPE, change_kind: 'rewrite', value: '喜欢先查证再动手', confidence: 0.9 }, { now: at() })
  assert.equal(out.ok, true)
  assert.equal(out.status, 'pending')

  assert.equal(store.getBlock(TARGET).value, '喜欢先查证')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM blocks_history').get().n, historyBefore)
  assert.equal(formatCoreBlocks(readCoreBlocks({ dbPath, scopes: [{ type: 'user', id: 'u1' }] })), before)
})

test('approving applies the value and records exactly one history row', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'old value' })
  const proposed = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'new value' }, { now: at() })
  advance()

  const decided = decideProposal(store, { id: proposed.id, action: 'approve' }, { now: at() })
  assert.equal(decided.ok, true)
  assert.equal(store.getBlock(TARGET).value, 'new value')

  const history = store.db.prepare("SELECT * FROM blocks_history WHERE action <> 'migrate' ORDER BY id").all()
  assert.equal(history.length, 1)
  assert.equal(history[0].action, 'update')
  assert.equal(history[0].actor, 'human:approve')
  assert.equal(history[0].proposal_id, proposed.id)
  assert.equal(JSON.parse(history[0].row_before).value, 'old value')
  assert.equal(JSON.parse(history[0].row_after).value, 'new value')
  assert.equal(decided.proposal.status, 'applied')
  assert.equal(decided.proposal.decidedBy, 'human:panel')
})

test('a block edited after drafting makes approval fail closed', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'drafted against this' })
  const proposed = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'the proposal' }, { now: at() })
  advance()
  // A human edits the block directly while the proposal is pending.
  store.setBlock({ ...TARGET, value: 'human edit wins' })
  advance()

  const decided = decideProposal(store, { id: proposed.id, action: 'approve' }, { now: at() })
  assert.equal(decided.ok, false)
  assert.equal(decided.status, 409)
  assert.equal(store.getBlock(TARGET).value, 'human edit wins', 'the newer value is never overwritten')
  assert.equal(listProposals(store, { status: 'stale' }).items[0]?.id, proposed.id)
})

test('rejection needs a reason and the block stays put', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'keep me' })
  const proposed = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'replace me' }, { now: at() })
  advance()

  const refused = decideProposal(store, { id: proposed.id, action: 'reject' }, { now: at() })
  assert.equal(refused.ok, false)
  assert.equal(refused.status, 400)

  const rejected = decideProposal(store, { id: proposed.id, action: 'reject', note: 'not a stable rule' }, { now: at() })
  assert.equal(rejected.ok, true)
  assert.equal(rejected.proposal.status, 'rejected')
  assert.equal(rejected.proposal.decisionNote, 'not a stable rule')
  assert.equal(store.getBlock(TARGET).value, 'keep me')
})

test('rollback restores the previous value, and only once', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'v1' })
  const proposed = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'v2' }, { now: at() })
  advance()
  decideProposal(store, { id: proposed.id, action: 'approve' }, { now: at() })
  advance()

  const back = decideProposal(store, { id: proposed.id, action: 'rollback' }, { now: at() })
  assert.equal(back.ok, true)
  assert.equal(store.getBlock(TARGET).value, 'v1')
  assert.equal(back.proposal.status, 'rolled_back')

  const actions = store.db.prepare("SELECT action FROM blocks_history WHERE action <> 'migrate' ORDER BY id").all().map((r) => r.action)
  assert.deepEqual(actions, ['update', 'rollback'])

  const again = decideProposal(store, { id: proposed.id, action: 'rollback' }, { now: at() })
  assert.equal(again.ok, false)
  assert.equal(again.status, 409)
})

test('a create proposal rolls back to absence', (t) => {
  const { store, at, advance } = openClock(t)
  const created = propose(store, { ...SCOPE, change_kind: 'create', value: 'brand new rule' }, { now: at() })
  assert.equal(created.ok, true)
  advance()
  decideProposal(store, { id: created.id, action: 'approve' }, { now: at() })
  assert.equal(store.getBlock(TARGET).value, 'brand new rule')
  advance()
  decideProposal(store, { id: created.id, action: 'rollback' }, { now: at() })
  assert.equal(store.getBlock(TARGET), undefined)
})

test('proposals are validated against the current block and against no-ops', (t) => {
  const { store, at } = openClock(t)
  store.setBlock({ ...TARGET, value: 'same text' })
  assert.equal(propose(store, { ...SCOPE, change_kind: 'create', value: 'x' }, { now: at() }).status, 409)
  assert.equal(propose(store, { ...SCOPE, label: 'missing', change_kind: 'rewrite', value: 'x' }, { now: at() }).status, 404)
  assert.equal(propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'same text' }, { now: at() }).status, 409, 'an identical value is a no-op')
  assert.equal(propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'y'.repeat(8001) }, { now: at() }).status, 400)
  assert.equal(propose(store, { scope_type: 'nobody', scope_id: 'u1', label: 'p', change_kind: 'rewrite', value: 'x' }, { now: at() }).status, 400)
})

test('the same proposal merges its evidence instead of queueing twice', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'base' })
  const first = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'proposed', evidence: [{ quote: 'one' }], confidence: 0.6 }, { now: at() })
  advance()
  const second = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'proposed', evidence: [{ quote: 'two' }], confidence: 0.9 }, { now: at() })
  assert.equal(second.merged, true)
  assert.equal(second.id, first.id)
  const row = store.db.prepare('SELECT * FROM block_proposals').all()
  assert.equal(row.length, 1)
  assert.deepEqual(JSON.parse(row[0].evidence).map((e) => e.quote), ['one', 'two'])
  assert.equal(row[0].confidence, 0.9)
})

test('the pending queue is bounded per block', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'base' })
  for (let i = 0; i < PROPOSAL_LIMITS.perBlockPending; i += 1) {
    advance()
    assert.equal(propose(store, { ...SCOPE, change_kind: 'rewrite', value: `variant ${i}` }, { now: at() }).ok, true)
  }
  advance()
  const overflow = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'one too many' }, { now: at() })
  assert.equal(overflow.ok, false)
  assert.equal(overflow.status, 429)
})

test('approving one proposal supersedes the competing one for the same block', (t) => {
  const { store, at, advance } = openClock(t)
  store.setBlock({ ...TARGET, value: 'base' })
  const a = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'option A' }, { now: at() })
  advance()
  const b = propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'option B' }, { now: at() })
  advance()
  const decided = decideProposal(store, { id: a.id, action: 'approve' }, { now: at() })
  assert.deepEqual(decided.superseded, [b.id])
  const loser = store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(b.id)
  assert.equal(loser.status, 'rejected')
  assert.equal(loser.decided_by, 'system:superseded')
})

test('the summary counts what is waiting', (t) => {
  const { store, at } = openClock(t)
  store.setBlock({ ...TARGET, value: 'base' })
  propose(store, { ...SCOPE, change_kind: 'rewrite', value: 'queued' }, { now: at() })
  const summary = proposalSummary(store, { now: at() })
  assert.equal(summary.pending, 1)
  assert.equal(summary.stale, 0)
  assert.equal(summary.oldestAgeMs, 0)
})

test('the model can propose and read, but no tool can approve', async (t) => {
  const { store, at } = openClock(t)
  store.setBlock({ ...TARGET, value: 'base' })
  const tools = buildMemoryTools(store)
  const names = tools.map((tool) => tool.name)
  assert.deepEqual(names, ['memory_search', 'memory_add', 'memory_propose', 'memory_pending'])
  assert.equal(names.some((name) => /approv|apply|commit|decide/i.test(name)), false,
    'an approval tool would make the human veto decorative')

  const proposeTool = tools.find((tool) => tool.name === 'memory_propose')
  const pendingTool = tools.find((tool) => tool.name === 'memory_pending')
  const out = await proposeTool.execute({ ...SCOPE, change_kind: 'rewrite', value: 'from the model' })
  assert.equal(out.status, 'pending')
  assert.match(out.note, /human approval/)
  assert.equal(store.getBlock(TARGET).value, 'base')

  const listed = await pendingTool.execute({})
  assert.equal(listed.total, 1)
  assert.equal(listed.pending[0].target, 'user/u1/persona')

  // Amalformed proposal surfaces as a tool error the model can correct, not as a
  // silent no-op.
  await assert.rejects(
    () => proposeTool.execute({ scope_type: 'user', scope_id: 'u1', label: 'persona', change_kind: 'rewrite', value: '' }),
    /memory_propose/,
  )
})
