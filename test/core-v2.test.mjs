/**
 * P0 acceptance: schema v2, the v1→v2 migration, and the retrieval log.
 *
 * The contract this file pins down:
 *
 * - Opening an older database gains the six new tables and a before-image for
 *   every block that already exists, and opening it twice does not duplicate
 *   those rows.
 * - `recordRetrieval` keeps the three-valued answerability (`null` ≠ `false`),
 *   because "the guard has no opinion" and "the guard said no" are different
 *   facts and the flywheel will need to tell them apart.
 * - `memory_search` writes exactly one row per call and records whether the
 *   memory it returned was already in the injected text.
 * - `formatCoreBlocks` still returns the same string it always did; the detailed
 *   form only adds what was dropped.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { CoreStore } from '../lib/core/store.js'
import { SCHEMA_VERSION } from '../lib/core/schema.js'
import { buildMemoryTools } from '../lib/core/tools.js'
import { formatCoreBlocks, formatCoreBlocksDetailed } from '../lib/blocks.js'

function openStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-v2-'))
  const store = new CoreStore(join(dir, 'memvault.db'))
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { store, dir }
}

const V2_TABLES = [
  'block_proposals',
  'blocks_history',
  'knowledge',
  'knowledge_evidence',
  'retrievals',
  'domains',
  'domain_events',
]

test('a fresh store is at the current schema version and has every v2 table', (t) => {
  const { store } = openStore(t)
  const version = store.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value
  assert.equal(version, String(SCHEMA_VERSION))
  assert.equal(SCHEMA_VERSION, 3)
  const names = new Set(store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name))
  for (const table of V2_TABLES) assert.ok(names.has(table), `missing table ${table}`)
  assert.deepEqual(store.migration.steps, [])
})

test('a v1 database gains block before-images and the version bump on first open', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-v1-'))
  const dbPath = join(dir, 'memvault.db')
  const now = new Date().toISOString()

  // A v1 database in the only shape that matters for the migration: the version
  // row and some blocks. Everything else is created by the v2 DDL on open.
  const old = new DatabaseSync(dbPath)
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE blocks (
      scope_type TEXT NOT NULL, scope_id TEXT NOT NULL, label TEXT NOT NULL,
      value TEXT NOT NULL, value_limit INTEGER NOT NULL DEFAULT 2000,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_type, scope_id, label)
    ) WITHOUT ROWID;
    INSERT INTO meta (key, value) VALUES ('schema_version', '1');
  `)
  old.prepare('INSERT INTO blocks VALUES (?,?,?,?,?,?,?,?)')
    .run('user', 'lenovo', 'persona', '喜欢先查证', 2000, 0, now, now)
  old.close()

  // Windows keeps a handle on the WAL until the last connection closes, so one
  // hook has to close every store and only then remove the directory. `after`
  // hooks run in registration order, which is why this is a single hook rather
  // than "remove" plus "close".
  const opened = []
  t.after(() => {
    for (const store of opened.reverse()) store.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const first = new CoreStore(dbPath)
  opened.push(first)

  assert.equal(first.migration.from, 1)
  assert.equal(first.migration.to, 3)
  assert.deepEqual(first.migration.steps, ['blocks_history:+1', 'schema_version:1->3'])

  const history = first.db.prepare('SELECT * FROM blocks_history ORDER BY id').all()
  assert.equal(history.length, 1)
  assert.equal(history[0].action, 'migrate')
  assert.equal(history[0].actor, 'migrate')
  assert.equal(history[0].row_before, null)
  const snapshot = JSON.parse(history[0].row_after)
  assert.equal(snapshot.label, 'persona')
  assert.equal(snapshot.value, '喜欢先查证')
  assert.equal(snapshot.scopeType, 'user')

  // The block itself is untouched, and it is still the only block.
  const blocks = first.db.prepare('SELECT label, value FROM blocks').all()
  assert.deepEqual(blocks.map((b) => b.label), ['persona'])

  // Re-opening must not append a second set of migrate rows.
  first.close()
  const second = new CoreStore(dbPath)
  opened.push(second)
  assert.equal(second.db.prepare('SELECT COUNT(*) AS n FROM blocks_history').get().n, 1)
  assert.deepEqual(second.migration.steps, [])
})

test('appendBlockHistory stores a readable before and after image', (t) => {
  const { store } = openStore(t)
  const before = {
    scope_type: 'user', scope_id: 'u1', label: 'rules', value: 'old',
    value_limit: 2000, position: 0, created_at: 'a', updated_at: 'b',
  }
  const after = { ...before, value: 'new', updated_at: 'c' }
  store.appendBlockHistory({ before, after, action: 'update', actor: 'human:approve', proposalId: 'prop_1' })
  const row = store.db.prepare('SELECT * FROM blocks_history').get()
  assert.equal(row.proposal_id, 'prop_1')
  assert.equal(JSON.parse(row.row_before).value, 'old')
  assert.equal(JSON.parse(row.row_after).value, 'new')
  assert.equal(JSON.parse(row.row_after).valueLimit, 2000)
})

test('recordRetrieval keeps null answerability distinct from false', (t) => {
  const { store } = openStore(t)
  store.recordRetrieval({ query: 'a'.repeat(400), hit: true, answerable: null, keyword: 3, vector: 0 })
  store.recordRetrieval({ query: 'ports', hit: false, answerable: false, injected: true })
  const rows = store.db.prepare('SELECT * FROM retrievals ORDER BY id').all()
  assert.equal(rows.length, 2)
  assert.equal(rows[0].query.length, 200, 'query is truncated for storage')
  assert.equal(rows[0].answerable, null)
  assert.equal(rows[0].channel_kw, 3)
  assert.equal(rows[1].answerable, 0)
  assert.equal(rows[1].hit, 0)
  assert.equal(rows[1].injected, 1)
})

test('memory_search records one retrieval per call, with injected detection', async (t) => {
  const { store } = openStore(t)
  const text = '用户偏好是先查证源码再动手实现'
  store.addMemory({ userId: 'u1', text, type: 'user' })
  const injected = `${'MemVault core memory (persistent facts):'}\n- [user/u1/persona] ${text}`
  const [search] = buildMemoryTools(store, { injectedText: () => injected })

  await search.execute({ query: '查证源码', user_id: 'u1' })
  const first = store.db.prepare('SELECT * FROM retrievals').all()
  assert.equal(first.length, 1)
  assert.equal(first[0].hit, 1)
  assert.equal(first[0].injected, 1, 'the returned text was already inside the injected snapshot')
  assert.ok(first[0].channel_kw > 0, 'the keyword channel saw at least one candidate')

  // A miss is recorded too: without it, "the store had nothing" and "the model
  // never asked" stay indistinguishable.
  const [missSearch] = buildMemoryTools(store, { injectedText: () => 'unrelated snapshot' })
  await missSearch.execute({ query: 'zzz-no-such-token', user_id: 'u1' })
  const rows = store.db.prepare('SELECT * FROM retrievals ORDER BY id').all()
  assert.equal(rows.length, 2)
  assert.equal(rows[1].hit, 0)
  assert.equal(rows[1].top_id, null)
})

test('the detailed formatter reports dropped blocks without changing the text', () => {
  const blocks = [
    { scopeType: 'user', scopeId: 'u1', label: 'a', value: 'x'.repeat(200) },
    { scopeType: 'user', scopeId: 'u1', label: 'b', value: 'y'.repeat(200) },
  ]
  const full = formatCoreBlocksDetailed(blocks, { maxChars: 4000 })
  assert.equal(full.dropped, 0)
  assert.equal(full.included.length, 2)
  assert.equal(full.chars, full.text.length)
  assert.equal(formatCoreBlocks(blocks, { maxChars: 4000 }), full.text, 'the plain formatter is unchanged')

  const tight = formatCoreBlocksDetailed(blocks, { maxChars: 320 })
  assert.ok(tight.dropped >= 1, 'the budget squeezed at least one block out')
  assert.equal(tight.included.length, 2 - tight.dropped)
  assert.ok(tight.text.length <= 320)
  assert.equal(formatCoreBlocks(blocks, { maxChars: 320 }), tight.text)
})
