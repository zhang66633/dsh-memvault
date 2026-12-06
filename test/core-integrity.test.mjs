import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { CoreStore, SCHEMA_VERSION, knowledgeDedupeKey } from '../lib/core/store.js'
import { remember } from '../lib/core/write.js'
import { RuleExtractor } from '../lib/core/extract.js'
import {
  findPromotionCandidates,
  knowledgeStats,
  rememberKnowledge,
} from '../lib/core/knowledge.js'
import { promoteKnowledge } from '../lib/core/promotion.js'
import { decideProposal } from '../lib/core/proposals.js'
import { runCoreExtraction } from '../lib/core/pipeline.js'
import { ChatClient } from '../lib/core/llm.js'
import { LocalEmbedder, OpenAIEmbedder } from '../lib/core/embed.js'
import { backfillEmbeddings } from '../lib/core/backfill.js'

function openStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-integrity-'))
  const store = new CoreStore(join(dir, 'memvault.db'))
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return store
}

const ITEM = (over = {}) => ({
  kind: 'contract',
  text: '提交前必须先运行全部测试。',
  scope: 'project',
  domain: '',
  confidence: 0.9,
  quote: '提交前必须先运行全部测试。',
  ...over,
})

function nominate(store, { now = new Date('2026-12-01T00:00:00.000Z') } = {}) {
  rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's1' })
  rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's2' })
  store.db.prepare('UPDATE knowledge SET used_count = 1').run()
  return promoteKnowledge(store, {
    target: { scopeType: 'user', scopeId: 'u1' },
    now,
  })
}

test('addMemory rolls back the memory when history insertion fails', (t) => {
  const store = openStore(t)
  store.db.exec(`
    CREATE TRIGGER fail_history BEFORE INSERT ON history BEGIN
      SELECT RAISE(ABORT, 'history failed');
    END;
  `)
  assert.throws(() => store.addMemory({ userId: 'u1', text: '不应留下孤儿记忆' }), /history failed/)
  assert.equal(store.stats().memories, 0)
  assert.equal(store.stats().history, 0)
})

test('supersede rejects an already superseded row and preserves metadata on empty override', (t) => {
  const store = openStore(t)
  const old = store.addMemory({
    userId: 'u1',
    text: '用户的名字是张三。',
    metadata: { source: 'keep-me' },
    sourceRef: 'src-1',
    confidence: 0.7,
  })
  const current = store.supersede(old.id, { text: '用户的名字是李四。', metadata: {} })
  assert.deepEqual(current.metadata, { source: 'keep-me' })
  assert.equal(current.sourceRef, 'src-1')
  assert.equal(current.confidence, 0.7)
  assert.throws(() => store.supersede(old.id, { text: '用户的名字是王五。' }), /already superseded/)
  assert.deepEqual(store.currentMemories({ userId: 'u1' }).map((row) => row.text), ['用户的名字是李四。'])
})

test('remember chains same-target decisions into one current version', async (t) => {
  const store = openStore(t)
  const old = store.addMemory({
    userId: 'u1',
    text: '用户的名字是张三。',
    metadata: { source: 'keep-me' },
    sourceRef: 'src-1',
    confidence: 0.7,
  })
  const summary = await remember({
    store,
    scope: { userId: 'u1' },
    extractor: { extract: async () => ['用户的名字是李四。', '用户的名字是王五。'] },
  })
  assert.equal(summary.superseded, 2)
  const current = store.currentMemories({ userId: 'u1' })
  assert.equal(current.length, 1)
  assert.equal(current[0].text, '用户的名字是王五。')
  assert.deepEqual(current[0].metadata, { source: 'keep-me' })
  assert.equal(current[0].sourceRef, 'src-1')
  assert.equal(current[0].confidence, 0.7)
  const middle = store.getMemory(store.getMemory(old.id).supersededBy)
  assert.equal(middle.text, '用户的名字是李四。')
  assert.equal(middle.supersededBy, current[0].id)
})

test('embedding failure reports persisted=true and embedded=false without failing extraction', async (t) => {
  const store = openStore(t)
  const result = await runCoreExtraction({
    store,
    scope: { userId: 'u1' },
    messages: [{ role: 'user', content: '我叫张三。' }],
    extractor: new RuleExtractor(),
    embedder: {
      model: 'broken',
      embed: async () => { throw new Error('endpoint down') },
    },
  })
  assert.equal(result.ok, true)
  assert.equal(result.persisted, true)
  assert.equal(result.embedded, false)
  assert.equal(result.embeddingRequested, true)
  assert.match(result.embeddingError, /endpoint down/)
  assert.equal(result.produced.length, 1)
  assert.equal(store.stats().memories, 1)
  assert.equal(store.stats().embeddings, 0)
})

test('invalid knowledge kind or scope leaves zero orphan memories', (t) => {
  const store = openStore(t)
  const out = rememberKnowledge(store, {
    items: [ITEM({ kind: 'not-a-kind' }), ITEM({ scope: 'galaxy' })],
    scope: { userId: 'u1' },
  })
  assert.equal(out.skipped, 2)
  assert.equal(out.added, 0)
  assert.equal(store.stats().memories, 0)
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge').get().n, 0)
})

test('a knowledge side-row or evidence failure rolls back the whole item', (t) => {
  const store = openStore(t)
  store.db.exec(`
    CREATE TRIGGER fail_evidence BEFORE INSERT ON knowledge_evidence BEGIN
      SELECT RAISE(ABORT, 'evidence failed');
    END;
  `)
  const out = rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's1' })
  assert.equal(out.skipped, 1)
  assert.equal(out.added, 0)
  assert.equal(store.stats().memories, 0)
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM knowledge').get().n, 0)
})

test('knowledge dedupe keys include user/agent/run scope', (t) => {
  const store = openStore(t)
  const first = rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's1' })
  const second = rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u2' }, sessionId: 's2' })
  assert.equal(first.added, 1)
  assert.equal(second.added, 1)
  assert.notEqual(first.ids[0], second.ids[0])
  assert.equal(store.currentMemories({ userId: 'u1' }).length, 1)
  assert.equal(store.currentMemories({ userId: 'u2' }).length, 1)
  const rows = store.db.prepare('SELECT memory_id, dedupe_key FROM knowledge ORDER BY memory_id').all()
  assert.notEqual(rows[0].dedupe_key, rows[1].dedupe_key)
  assert.notEqual(
    knowledgeDedupeKey(ITEM().kind, ITEM().text, { userId: 'u1' }),
    knowledgeDedupeKey(ITEM().kind, ITEM().text, { userId: 'u2' }),
  )
})

test('v3 knowledge rows migrate to scope-aware v4 dedupe keys without rebuilding the table', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-v4-migrate-'))
  const dbPath = join(dir, 'memvault.db')
  const opened = []
  t.after(() => {
    for (const store of opened.reverse()) store.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const first = new CoreStore(dbPath)
  opened.push(first)
  rememberKnowledge(first, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's1' })
  rememberKnowledge(first, {
    items: [ITEM({ text: '另一个独立约定：失败必须留下诊断。' })],
    scope: { userId: 'u2' },
    sessionId: 's2',
  })
  first.close()

  const raw = new DatabaseSync(dbPath)
  raw.prepare("UPDATE meta SET value = '3' WHERE key = 'schema_version'").run()
  const rows = raw.prepare(`
    SELECT k.memory_id, k.kind, m.text, m.user_id
      FROM knowledge k JOIN memories m ON m.id = k.memory_id
  `).all()
  for (const row of rows) {
    const normalized = row.text.replace(/\s+/g, ' ').trim().toLowerCase()
    const legacy = createHash('sha1').update(`${row.kind}\u0000${normalized}`).digest('hex')
    raw.prepare('UPDATE knowledge SET dedupe_key = ? WHERE memory_id = ?').run(legacy, row.memory_id)
  }
  raw.close()

  const migrated = new CoreStore(dbPath)
  opened.push(migrated)
  assert.equal(migrated.migration.from, 3)
  assert.equal(migrated.migration.to, 4)
  assert.ok(migrated.migration.steps.includes('knowledge:scope-dedupe:+2'))
  assert.equal(migrated.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '4')
  for (const row of migrated.db.prepare(`
    SELECT k.memory_id, k.kind, m.text, m.user_id, k.dedupe_key
      FROM knowledge k JOIN memories m ON m.id = k.memory_id
  `).all()) {
    assert.equal(row.dedupe_key, knowledgeDedupeKey(row.kind, row.text, { userId: row.user_id }))
  }
  assert.equal(rememberKnowledge(migrated, {
    items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's3',
  }).duplicated, 1)
})

test('a pre-meta database still runs column and history migrations', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-premeta-'))
  const dbPath = join(dir, 'memvault.db')
  const opened = []
  t.after(() => {
    for (const store of opened.reverse()) store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const raw = new DatabaseSync(dbPath)
  raw.exec(`
    CREATE TABLE blocks (
      scope_type TEXT NOT NULL, scope_id TEXT NOT NULL, label TEXT NOT NULL,
      value TEXT NOT NULL, value_limit INTEGER NOT NULL DEFAULT 2000,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_type, scope_id, label)
    ) WITHOUT ROWID;
    CREATE TABLE knowledge (
      memory_id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      scope_level TEXT NOT NULL DEFAULT 'project',
      domain TEXT NOT NULL DEFAULT '',
      dedupe_key TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.5,
      status TEXT NOT NULL DEFAULT 'proposed',
      review_after TEXT, expires_at TEXT,
      used_count INTEGER NOT NULL DEFAULT 0,
      refuted_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE (scope_level, domain, dedupe_key)
    );
    INSERT INTO blocks VALUES ('user','u1','persona','旧规则',2000,0,'2026-01-01','2026-01-01');
  `)
  raw.close()

  const migrated = new CoreStore(dbPath)
  opened.push(migrated)
  assert.equal(migrated.migration.from, 0)
  assert.equal(migrated.migration.to, 4)
  const columns = new Set(migrated.db.prepare("PRAGMA table_info('knowledge')").all().map((row) => row.name))
  assert.ok(columns.has('promoted_at'))
  assert.ok(columns.has('proposal_id'))
  assert.equal(migrated.db.prepare('SELECT COUNT(*) AS n FROM blocks_history').get().n, 1)
})

test('promotion eligibility and candidate selection share limits and preserve a session id', (t) => {
  const store = openStore(t)
  rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's1' })
  rememberKnowledge(store, { items: [ITEM()], scope: { userId: 'u1' }, sessionId: 's2' })
  store.db.prepare('UPDATE knowledge SET used_count = 1').run()
  const candidates = findPromotionCandidates(store)
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].session_id, 's1')
  assert.equal(knowledgeStats(store).eligible, 1)
  const promoted = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'u1' } })
  assert.equal(promoted.created.length, 1)
  const proposal = store.db.prepare('SELECT evidence FROM block_proposals WHERE id = ?').get(promoted.created[0].proposalId)
  assert.equal(JSON.parse(proposal.evidence)[0].sessionId, 's1')
})

test('a rejected promotion can be nominated again', (t) => {
  const store = openStore(t)
  const first = nominate(store)
  assert.equal(first.created.length, 1)
  decideProposal(store, { id: first.created[0].proposalId, action: 'reject', note: '暂时不要' })
  assert.equal(findPromotionCandidates(store).length, 1)
  const second = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'u1' } })
  assert.equal(second.created.length, 1)
  assert.notEqual(second.created[0].proposalId, first.created[0].proposalId)
})

test('an expired pending promotion can be nominated again', (t) => {
  const store = openStore(t)
  const first = nominate(store)
  assert.equal(first.created.length, 1)
  store.db.prepare("UPDATE block_proposals SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?")
    .run(first.created[0].proposalId)
  assert.equal(findPromotionCandidates(store).length, 1)
  const second = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'u1' } })
  assert.equal(second.created.length, 1)
  assert.equal(store.db.prepare('SELECT status FROM block_proposals WHERE id = ?').get(first.created[0].proposalId).status, 'expired')
})

test('a rolled-back promotion can be nominated again', (t) => {
  const store = openStore(t)
  const first = nominate(store)
  assert.equal(first.created.length, 1)
  decideProposal(store, { id: first.created[0].proposalId, action: 'approve' })
  decideProposal(store, { id: first.created[0].proposalId, action: 'rollback' })
  assert.equal(findPromotionCandidates(store).length, 1)
  const second = promoteKnowledge(store, { target: { scopeType: 'user', scopeId: 'u1' } })
  assert.equal(second.created.length, 1)
})

test('ChatClient accepts explicit empty content but rejects malformed response shapes', async () => {
  const clientFor = (data) => new ChatClient({
    apiKey: 'test',
    fetchImpl: async () => ({ ok: true, json: async () => data }),
  })
  assert.equal(await clientFor({ choices: [{ message: { content: '' } }] }).complete([]), '')
  assert.equal(await clientFor({ choices: [{ message: { content: '[]' } }] }).complete([]), '[]')
  for (const data of [{}, { choices: [] }, { choices: [{ message: {} }] }, { choices: [{ message: { content: null } }] }]) {
    await assert.rejects(() => clientFor(data).complete([]), /protocol error/)
  }
})

test('OpenAIEmbedder validates response count, indices, values, and dimensions', async () => {
  const embedderFor = (data) => new OpenAIEmbedder({
    apiKey: 'test',
    fetchImpl: async () => ({ ok: true, json: async () => data }),
  })
  const valid = await embedderFor({ data: [
    { index: 1, embedding: [0, 5] },
    { index: 0, embedding: [3, 4] },
  ] }).embed(['a', 'b'])
  assert.ok(Math.abs(valid[0][0] - 0.6) < 1e-6 && Math.abs(valid[0][1] - 0.8) < 1e-6)
  assert.deepEqual([...valid[1]], [0, 1])

  await assert.rejects(() => embedderFor({ data: [{ index: 0, embedding: [1, 0] }] }).embed(['a', 'b']), /expected 2 item/)
  await assert.rejects(() => embedderFor({ data: [
    { index: 0, embedding: [1, 0] }, { index: 0, embedding: [0, 1] },
  ] }).embed(['a', 'b']), /duplicate index/)
  await assert.rejects(() => embedderFor({ data: [
    { index: 0, embedding: [1, 0] }, { index: 1, embedding: [0, 1, 0] },
  ] }).embed(['a', 'b']), /inconsistent dimensions/)
  await assert.rejects(() => embedderFor({ data: [{ index: 0, embedding: [1, 'x'] }] }).embed(['a']), /invalid vector/)

  let calls = 0
  const changing = new OpenAIEmbedder({
    apiKey: 'test',
    fetchImpl: async (_url, init) => {
      calls += 1
      const input = JSON.parse(init.body).input
      return { ok: true, json: async () => ({ data: input.map((_text, index) => ({ index, embedding: new Array(calls + 1).fill(1) })) }) }
    },
  })
  await changing.embed(['a'])
  await assert.rejects(() => changing.embed(['b']), /dimension changed/)
})

test('backfill embeds only current memories', async (t) => {
  const store = openStore(t)
  const old = store.addMemory({ userId: 'u1', text: '旧版本事实' })
  store.supersede(old.id, { text: '当前版本事实' })
  const report = await backfillEmbeddings(store, new LocalEmbedder(384))
  assert.equal(report.missing, 1)
  assert.equal(report.embedded, 1)
  assert.equal(store.stats().embeddings, 1)
  assert.equal(SCHEMA_VERSION, 4)
})
