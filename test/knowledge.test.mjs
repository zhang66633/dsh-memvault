/**
 * P4 acceptance: the six-class knowledge channel, its statistics, and promotion.
 *
 * Three things are pinned, because each has a plausible way to be wrong:
 *
 * - Parsing is strict. A permissive parser that swallows a malformed answer looks
 *   exactly like "nothing to extract" in the diagnostics, which is how a silent
 *   channel stays broken for weeks.
 * - Knowledge rides on `memories` without inventing a second retrieval path, and a
 *   repeated insight becomes stronger evidence instead of a duplicate row.
 * - Promotion ends in a **proposal**, never a block write, and never repeats itself.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CoreStore } from '../lib/core/store.js'
import {
  KNOWLEDGE_KINDS, LLMKnowledgeExtractor, RuleKnowledgeExtractor, knowledgeDedupeKey, knowledgeEvents, knowledgeStats, shouldRunKnowledge,
  parseKnowledgeItems, rememberKnowledge,
} from '../lib/core/knowledge.js'
import { PROMOTION_LIMITS, findPromotionCandidates, promoteKnowledge } from '../lib/core/promotion.js'
import { buildMemoryTools } from '../lib/core/tools.js'

function openStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-knowledge-'))
  const store = new CoreStore(join(dir, 'memvault.db'))
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return store
}

const SCOPE = { userId: 'lenovo', agentId: 'project', runId: null }

const ITEM = (over = {}) => ({
  kind: 'contract',
  text: '提交信息必须用 conventional 前缀，一个逻辑改动一个提交。',
  scope: 'project',
  domain: '',
  confidence: 0.9,
  quote: '提交信息用 conventional 前缀（feat/fix/docs/test/chore）；body 写清为什么。',
  ...over,
})

test('the parser accepts a JSON array and rejects a non-array', () => {
  assert.deepEqual(parseKnowledgeItems([]), [])
  assert.equal(parseKnowledgeItems('[]').length, 0)
  const parsed = parseKnowledgeItems(JSON.stringify([ITEM()]))
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].kind, 'contract')
  assert.equal(parsed[0].scope, 'project')
  // Fenced output is common and must not be an error.
  assert.equal(parseKnowledgeItems('```json\n' + JSON.stringify([ITEM()]) + '\n```').length, 1)
  // A malformed answer is an error, not an empty result.
  assert.throws(() => parseKnowledgeItems('{"not":"an array"}'), /array/)
  assert.throws(() => parseKnowledgeItems('not json at all'), /JSON/)
})

test('the parser drops what cannot be stored instead of inventing it', () => {
  const parsed = parseKnowledgeItems(JSON.stringify([
    ITEM({ kind: 'nonsense' }),
    ITEM({ text: 'short' }),
    ITEM({ text: 'x'.repeat(700) }),
    ITEM({ kind: 'failure', scope: 'galaxy' }),
    ITEM({ kind: 'rationale', text: '因为旧的写入路径会静默覆盖用户的手改，所以只允许单一写者。', confidence: 3 }),
  ]))
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0].kind, 'failure')
  assert.equal(parsed[0].scope, 'project', 'an unknown scope falls back to project')
  assert.equal(parsed[1].confidence, 1, 'confidence is clamped')
})

test('the dedupe key ignores case and whitespace', () => {
  const a = knowledgeDedupeKey('contract', '  Must use  Conventional  prefixes ')
  const b = knowledgeDedupeKey('contract', 'must use conventional prefixes')
  assert.equal(a, b)
  assert.notEqual(a, knowledgeDedupeKey('solution', 'must use conventional prefixes'))
})

test('knowledge is stored once, with evidence, and repeats become evidence', (t) => {
  const store = openStore(t)
  const first = rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's1', seq: 1 })
  assert.deepEqual([first.added, first.duplicated, first.skipped], [1, 0, 0])
  const memoryId = first.ids[0]

  const row = store.db.prepare('SELECT * FROM knowledge WHERE memory_id = ?').get(memoryId)
  assert.equal(row.kind, 'contract')
  assert.equal(row.status, 'active')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge_evidence WHERE memory_id = ?').get(memoryId).n, 1)

  // The same insight from a second session: no new row, one more piece of evidence.
  const second = rememberKnowledge(store, { items: [ITEM({ confidence: 0.95 })], scope: SCOPE, sessionId: 's2', seq: 2 })
  assert.deepEqual([second.added, second.duplicated], [0, 1])
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge').get().n, 1)
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge_evidence WHERE memory_id = ?').get(memoryId).n, 2)
  assert.equal(store.db.prepare('SELECT confidence FROM knowledge WHERE memory_id = ?').get(memoryId).confidence, 0.95)
})

test('low-confidence knowledge is proposed rather than active', (t) => {
  const store = openStore(t)
  rememberKnowledge(store, { items: [ITEM({ confidence: 0.3 })], scope: SCOPE, sessionId: 's1' })
  const row = store.db.prepare('SELECT status FROM knowledge').get()
  assert.equal(row.status, 'proposed')
})

test('the rule extractor finds explicit markers and stays quiet otherwise', () => {
  const extractor = new RuleKnowledgeExtractor()
  const hit = extractor.extract([{ role: 'user', content: '踩坑：写入没有报错但也没生效，因为 WAL 锁没有被释放。' }])
  assert.ok(hit.length >= 1)
  assert.equal(hit[0].confidence < 0.6, true)
  assert.equal(extractor.extract([{ role: 'user', content: '今天天气不错，随便聊聊。' }]).length, 0)
})

test('statistics count kinds, evidence and retrieval outcomes', (t) => {
  const store = openStore(t)
  rememberKnowledge(store, {
    items: [ITEM(), ITEM({ kind: 'failure', text: '静默失败：没有报错，但块根本没有进注入文本。', confidence: 0.7 })],
    scope: SCOPE,
    sessionId: 's1',
  })
  store.recordRetrieval({ query: 'hit', hit: true, answerable: true, injected: true })
  store.recordRetrieval({ query: 'miss', hit: false, answerable: false })
  store.recordRetrieval({ query: 'unknown', hit: true, answerable: null })

  const stats = knowledgeStats(store)
  const contract = stats.kinds.find((row) => row.kind === 'contract')
  const failure = stats.kinds.find((row) => row.kind === 'failure')
  assert.equal(contract.total, 1)
  assert.equal(failure.active, 1, 'confidence 0.7 is active')
  assert.equal(stats.evidence, 2)
  assert.equal(stats.retrievals.total, 3)
  assert.equal(stats.retrievals.hits, 2)
  assert.equal(stats.retrievals.injected, 1)
  assert.equal(stats.retrievals.refused, 1)
  assert.equal(stats.retrievals.hitRate, Math.round((2 / 3) * 1000) / 1000)
})

test('a retrieval search bumps used_count on knowledge rows only', async (t) => {
  const store = openStore(t)
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's1' })
  const plain = store.addMemory({ userId: 'lenovo', agentId: 'project', text: '普通事实：项目用 Node 24。', type: 'user' })
  const tools = buildMemoryTools(store, { defaultScope: { userId: 'lenovo', agentId: 'project' } })
  const search = tools.find((tool) => tool.name === 'memory_search')

  const out = await search.execute({ query: 'conventional 前缀', limit: 5 })
  assert.ok(out.results.length >= 1)
  const used = store.db.prepare("SELECT used_count FROM knowledge WHERE kind = 'contract'").get().used_count
  assert.equal(used, out.results.length)
  // The plain fact is untouched because it has no knowledge row.
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge WHERE memory_id = ?').get(plain.id).n, 0)
})

test('promotion needs usage, evidence and confidence before it proposes anything', (t) => {
  const store = openStore(t)
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's1' })
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's2' })
  assert.equal(findPromotionCandidates(store).length, 0, 'unused knowledge is not a candidate')

  store.db.prepare("UPDATE knowledge SET used_count = ?").run(PROMOTION_LIMITS.minUsed)
  // Evidence exists from two sessions; the candidate now qualifies.
  const candidates = findPromotionCandidates(store)
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].kind, 'contract')
})

test('promotion creates a proposal, marks the row, and does not repeat itself', (t) => {
  const store = openStore(t)
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's1' })
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's2' })
  store.db.prepare('UPDATE knowledge SET used_count = ?').run(PROMOTION_LIMITS.minUsed)

  const first = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'lenovo' } })
  assert.equal(first.created.length, 1)
  assert.equal(first.created[0].label, 'learned-contract')
  assert.equal(first.created[0].kind, 'contract')

  const proposal = store.db.prepare('SELECT * FROM block_proposals ORDER BY id DESC LIMIT 1').get()
  assert.equal(proposal.change_kind, 'create')
  assert.equal(proposal.label, 'learned-contract')
  assert.equal(proposal.proposer, 'extract')
  assert.match(proposal.proposed_value, /conventional 前缀/)

  // The block was not written: promotion stops at the proposal.
  assert.equal(store.getBlock({ scopeType: 'user', scopeId: 'lenovo', label: 'learned-contract' }), undefined)

  const second = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'lenovo' } })
  assert.equal(second.created.length, 0, 'a promoted row is not proposed again')
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM block_proposals').get().n, 1)

  // But it still shows up in the health tile as promoted.
  assert.equal(knowledgeStats(store).promotions, 1)
})

test('promotion appends to an existing block instead of replacing it', (t) => {
  const store = openStore(t)
  store.setBlock({ scopeType: 'user', scopeId: 'lenovo', label: 'learned-contract', value: '- 既有约定：提交前先跑测试。' })
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's1' })
  rememberKnowledge(store, { items: [ITEM()], scope: SCOPE, sessionId: 's2' })
  store.db.prepare('UPDATE knowledge SET used_count = ?').run(PROMOTION_LIMITS.minUsed)

  const result = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'lenovo' } })
  assert.equal(result.created.length, 1)
  const proposal = store.db.prepare('SELECT * FROM block_proposals ORDER BY id DESC LIMIT 1').get()
  assert.equal(proposal.change_kind, 'rewrite')
  assert.match(proposal.proposed_value, /既有约定/)
  assert.match(proposal.proposed_value, /conventional 前缀/)
})

test('promotion refuses to run without a target scope', (t) => {
  const store = openStore(t)
  const out = promoteKnowledge(store, { target: {} })
  assert.equal(out.ok, false)
  assert.match(out.errors.join(' '), /scope/)
})

test('non-array events are answered with an empty list, not a throw', () => {
  // The channel used to receive a count here and throw inside flatMap; the error was
  // swallowed and the table stayed empty with no trace.
  assert.deepEqual(knowledgeEvents(undefined), [])
  assert.deepEqual(knowledgeEvents(3), [])
  assert.deepEqual(knowledgeEvents('user/message'), [])
  assert.deepEqual(knowledgeEvents([
    { type: 'user/message' },
    { type: 'turn/end' },
    { type: 'assistant/message' },
    { type: 'tool/call' },
    { type: 'tool/result' },
    { type: 'session' },
  ]).map((event) => event.type), ['user/message', 'assistant/message', 'tool/call', 'tool/result'])
})

test('the six classes are exactly the six in the design', () => {
  assert.deepEqual(KNOWLEDGE_KINDS, ['rationale', 'contract', 'failure', 'dependency', 'solution', 'persona'])
})

test('the knowledge channel judges its own window, not the fact window', () => {
  // Three days of real traffic looked like this: a 5-character user turn skips the
  // fact channel, while the same window holds thousands of characters of assistant
  // reasoning and tool output. The old gate returned before this channel ran at all.
  const longAssistant = 'x'.repeat(1200)
  assert.equal(shouldRunKnowledge({ knowledgeText: longAssistant }).run, true)
  assert.equal(shouldRunKnowledge({ knowledgeText: '继续' }).run, false)
  assert.match(shouldRunKnowledge({ knowledgeText: '继续' }).reason, /below 200/)

  // The floor is configurable, and disabled wins over everything.
  assert.equal(shouldRunKnowledge({ knowledgeText: 'x'.repeat(80), settings: { minChars: 50 } }).run, true)
  assert.deepEqual(shouldRunKnowledge({ knowledgeText: longAssistant, settings: { enabled: false } }),
    { run: false, reason: 'disabled' })
  assert.equal(shouldRunKnowledge({ knowledgeText: '' }).reason, 'no transcript')
})
test('a single confirmed retrieval nominates a rule', () => {
  // Pinned because the bottleneck was this number, not the knowledge itself: a model
  // that rarely searches never reached 3, so capture produced no proposals at all.
  assert.equal(PROMOTION_LIMITS.minUsed, 1)
  // The guards that actually protect the prompt are untouched.
  assert.equal(PROMOTION_LIMITS.minEvidence, 2)
  assert.equal(PROMOTION_LIMITS.minSessions, 2)
  assert.equal(PROMOTION_LIMITS.maxRefuted, 0)
})
test('a wrapped or narrated answer still yields items instead of losing the window', () => {
  // Production models wrap JSON in fences, prefix it with a sentence, or answer with
  // {items:[...]}. The strict parser threw on all three and the throw was swallowed,
  // so three days of windows looked like "nothing to extract".
  const item = { kind: 'contract', text: '交付必须带测试证据，不接受口头完成。', scope: 'project' }
  const fenced = '好的，结果如下：\n\\\json\n' + JSON.stringify([item]) + '\n\\\\n以上。'
  assert.equal(parseKnowledgeItems(fenced).length, 1)
  assert.equal(parseKnowledgeItems('说明文字 ' + JSON.stringify([item])).length, 1)
  assert.equal(parseKnowledgeItems(JSON.stringify({ items: [item] })).length, 1)
  // Garbage still fails loudly: silence is the failure mode being fixed.
  assert.throws(() => parseKnowledgeItems('完全没有 JSON'), /no JSON array/)
})
test('the extractor speaks the chat client contract', async () => {
  // This is the bug that kept the table at zero for five days: the extractor called
  // complete({ messages: [...] }) while ChatClient takes (messages, opts). The shape
  // was wrong on every call, the endpoint answered HTTP 400, and the catch swallowed
  // it. A fake client pins the calling convention better than any prompt test.
  const calls = []
  const client = {
    async complete(messages) { calls.push(messages); return '[]' },
  }
  const extractor = new LLMKnowledgeExtractor(client)
  await extractor.extract([{ role: 'user', content: '一些转写文本' }])
  assert.equal(calls.length, 1)
  assert.ok(Array.isArray(calls[0]), 'complete must receive the messages array itself')
  assert.equal(calls[0][0].role, 'system')
  assert.equal(calls[0][1].role, 'user')
})

test('a reasoning-only answer is repaired into items instead of failing', async () => {
  const draft = 'We need answer user request. The array is: ' +
    JSON.stringify([{ kind: 'contract', text: '交付必须带测试证据。', scope: 'project' }])
  const answers = ['We need answer user request. Reasoning first, JSON later.', draft]
  const client = {
    calls: 0,
    async complete(messages) {
      assert.ok(Array.isArray(messages))
      this.calls += 1
      return answers[this.calls - 1]
    },
  }
  const extractor = new LLMKnowledgeExtractor(client)
  const items = await extractor.extract([{ role: 'user', content: '一些转写文本' }])
  assert.equal(client.calls, 2, 'the repair call is the second one')
  assert.equal(items.length, 1)
})