/**
 * P3 acceptance: gates that refuse calls, not gates that ask politely.
 *
 * The property worth pinning is asymmetric: a false refusal breaks the workflow
 * (the model cannot even read to satisfy the gate), while a missed refusal merely
 * falls back to the old behaviour. So these tests check both directions — that the
 * action tool is refused, and that every read tool is not.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CoreStore } from '../lib/core/store.js'
import {
  DEFAULT_GATED_TOOLS, evaluateEvidence, gateGuard, gateKey, isActionTool,
  isCheckableUrl, openGates, renderGateNotice,
} from '../lib/gate.js'
import { buildDomainTools, computeDomainSegment, createDomainState } from '../lib/domain-host.js'

const URL_OK = 'https://docs.godotengine.org/en/stable/tutorials/physics/'
const QUOTE_OK = 'CharacterBody2D is the recommended node for moving characters that are controlled by the player.'

const DOMAIN = {
  domainId: 'game',
  name: 'Game',
  version: 3,
  status: 'active',
  indexText: '游戏机制前先查引擎文档。',
  detailText: '',
  gates: [{ id: 'engine-docs', text: '先查目标引擎当前版本的官方文档', blocks: ['write', 'edit', 'memory_add'] }],
  redlines: [],
  sources: [{ title: 'docs' }],
}

test('a URL counts as checkable only when a human could open it', () => {
  assert.equal(isCheckableUrl(URL_OK), true)
  assert.equal(isCheckableUrl('http://example.com/x'), true)
  assert.equal(isCheckableUrl('file:///etc/passwd'), false)
  assert.equal(isCheckableUrl('not a url'), false)
  assert.equal(isCheckableUrl(''), false)
})

test('evidence needs a checkable URL, a long quote, and a fresh timestamp', () => {
  const now = Date.parse('2026-11-29T00:00:00Z')
  assert.equal(evaluateEvidence({}, { url: URL_OK, quote: QUOTE_OK, verifiedAt: now }, { now }).ok, true)

  const noUrl = evaluateEvidence({}, { url: 'nope', quote: QUOTE_OK, verifiedAt: now }, { now })
  assert.equal(noUrl.ok, false)
  assert.match(noUrl.reason, /url/)

  const shortQuote = evaluateEvidence({}, { url: URL_OK, quote: 'too short', verifiedAt: now }, { now })
  assert.equal(shortQuote.ok, false)
  assert.match(shortQuote.reason, /characters/)

  const stale = evaluateEvidence({}, { url: URL_OK, quote: QUOTE_OK, verifiedAt: now - 48 * 3600_000 }, { now })
  assert.equal(stale.ok, false)
  assert.match(stale.reason, /older/)

  const future = evaluateEvidence({}, { url: URL_OK, quote: QUOTE_OK, verifiedAt: now + 2 * 3600_000 }, { now })
  assert.equal(future.ok, false)
  assert.match(future.reason, /future/)

  // A gate may tighten the quote length it accepts.
  const strict = evaluateEvidence({ evidence: { minQuote: 200 } }, { url: URL_OK, quote: QUOTE_OK, verifiedAt: now }, { now })
  assert.equal(strict.ok, false)
})

test('action tools are gated; read tools never are', () => {
  for (const tool of DEFAULT_GATED_TOOLS) assert.equal(isActionTool(tool, {}), true, tool)
  for (const tool of ['read', 'grep', 'glob', 'memory_search', 'web_search', 'domain_detail', 'task']) {
    assert.equal(isActionTool(tool, {}), false, tool)
  }
})

test('a guarded bash call is refused only when it writes', () => {
  const writes = [
    'echo x > out.txt',
    'echo x >> out.txt',
    'cat a | tee b',
    'rm -rf build',
    'git commit -m x',
    'npm install left-pad',
    'Set-Content -Path a -Value b',
  ]
  for (const command of writes) assert.equal(isActionTool('bash', { command }), true, command)

  const reads = ['ls -la', 'git status', 'rg TODO src', 'npm test', 'node --check lib/gate.js']
  for (const command of reads) assert.equal(isActionTool('bash', { command }), false, command)

  // Turning the shell heuristic off must leave bash alone entirely.
  assert.equal(isActionTool('bash', { command: 'rm -rf x' }, { blockBashWrites: false }), false)
  // And a custom tool list is honoured.
  assert.equal(isActionTool('write', {}, { tools: ['apply_patch'] }), false)
})

test('open gates come from approved packs and honour versioned passes', () => {
  const passed = new Set()
  assert.equal(openGates([DOMAIN], passed).length, 1)
  passed.add(gateKey('game', 'engine-docs', 3))
  assert.equal(openGates([DOMAIN], passed).length, 0)
  // A new pack version voids the old evidence: the rule changed.
  assert.equal(openGates([{ ...DOMAIN, version: 4 }], passed).length, 1)
  // Draft and stale packs cannot hold work hostage.
  assert.equal(openGates([{ ...DOMAIN, status: 'draft' }], new Set()).length, 0)
  assert.equal(openGates([{ ...DOMAIN, status: 'stale' }], new Set()).length, 0)
})

test('the guard refuses an action tool and says what to do next', () => {
  const state = {
    openGates: [{ domainId: 'game', gateId: 'engine-docs', text: '先查引擎文档', blocks: ['write', 'edit'] }],
  }
  const reason = gateGuard({ name: 'write', arguments: { path: 'a.ts' } }, { state })
  assert.equal(typeof reason, 'string')
  assert.match(reason, /domain gate not satisfied/)
  assert.match(reason, /domain_gate/)
  assert.match(reason, /url=/)
  assert.match(reason, /retry write/)

  // Everything else is allowed.
  assert.equal(gateGuard({ name: 'read', arguments: {} }, { state }), undefined)
  assert.equal(gateGuard({ name: 'web_search', arguments: {} }, { state }), undefined)
  // A gate whose `blocks` list does not name this tool does not apply.
  assert.equal(gateGuard({ name: 'memory_add', arguments: {} }, { state }), undefined)
  // Cold state allows: refusing work because a cache is empty is the worse failure.
  assert.equal(gateGuard({ name: 'write', arguments: {} }, { state: { openGates: [] } }), undefined)
  assert.equal(gateGuard({ name: 'write', arguments: {} }, {}), undefined)
})

test('the notice is one line and respects its budget', () => {
  const gates = [{ domainId: 'game', gateId: 'engine-docs', text: '先查引擎文档' }]
  const notice = renderGateNotice(gates)
  assert.match(notice, /GATE OPEN \[game\/engine-docs\]/)
  assert.equal(renderGateNotice([]), '')
  assert.ok(renderGateNotice(gates, { maxChars: 40 }).length <= 40)
})

test('an unsatisfied gate appears in the segment and refuses the write', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-gate-'))
  const store = new CoreStore(join(dir, 'memvault.db'))
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  store.db.prepare(`
    INSERT INTO domains (domain_id, name, version, status, index_text, detail_text, signals, gates,
                         redlines, sources, ttl_days, created_at, updated_at)
    VALUES ('game','Game',3,'active','游戏机制前先查引擎文档。','',  '{}', ?, '[]', '[{"title":"docs"}]', 90,
            '2026-11-29T00:00:00Z','2026-11-29T00:00:00Z')
  `).run(JSON.stringify(DOMAIN.gates))

  const state = createDomainState()
  const settings = { probeDir: '', refreshMs: 0, maxChars: 1000, indexChars: 480, gate: { enabled: true } }
  const probe = () => ({ dir: '', files: [], deps: '' })
  // No workspace evidence, so activation comes from stickiness — the same path an
  // explicit `domain_activate` takes.
  state.active.add('game')
  const out = computeDomainSegment({ store, state, settings, signals: { text: '', tools: '' }, probe })
  assert.match(out.text, /GATE OPEN \[game\/engine-docs\]/)
  assert.equal(state.openGates.length, 1)

  const refusal = gateGuard({ name: 'write', arguments: {} }, { state })
  assert.match(refusal, /domain_gate/)

  // Satisfying it through the tool clears both the state and the notice.
  const tools = buildDomainTools({ store, state, config: settings.gate })
  const gateTool = tools.find((tool) => tool.name === 'domain_gate')
  assert.ok(gateTool, 'domain_gate must be registered')
  const satisfied = await gateTool.execute({
    domain_id: 'game', gate_id: 'engine-docs', url: URL_OK, quote: QUOTE_OK,
  })
  assert.deepEqual(satisfied.remaining, [])
  assert.equal(state.openGates.length, 0)
  assert.equal(gateGuard({ name: 'write', arguments: {} }, { state }), undefined)

  const after = computeDomainSegment({ store, state, settings, signals: { text: '', tools: '' }, probe })
  assert.equal(after.text.includes('GATE OPEN'), false)

  // Bad evidence is refused with a reason the model can act on.
  state.passed.clear()
  await assert.rejects(
    () => gateTool.execute({ domain_id: 'game', gate_id: 'engine-docs', url: 'nope', quote: QUOTE_OK }),
    /url/,
  )
  // And an unknown gate is a distinct error, not a silent pass.
  await assert.rejects(
    () => gateTool.execute({ domain_id: 'game', gate_id: 'nope', url: URL_OK, quote: QUOTE_OK }),
    /no gate/,
  )
})
