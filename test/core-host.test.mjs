/**
 * Host wiring: the store opens only with the tools service and closes on unload.
 *
 * The fake ctx executes effects the way Cordis does — immediately, keeping the
 * returned disposer — because a fake that only stored the function would hide
 * the one bug this file exists to catch (tools never registered).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { attachMemoryTools } from '../lib/core/host.js'

/** Every tool the host half registers, in registration order. */
const TOOL_NAMES = ['memory_search', 'memory_add', 'memory_propose', 'memory_pending']

function fakeContext() {
  const state = { injected: [], cleanup: null, disposers: [], registered: [] }
  const ctx = {
    inject(services, callback) {
      state.injected.push(services)
      callback({
        tools: {
          register(tool) {
            state.registered.push(tool.name)
            return () => state.disposers.push(tool.name)
          },
        },
        effect(fn) {
          state.cleanup = fn()
        },
      })
      return () => {}
    },
  }
  return { ctx, state }
}

/** Dispose the store before removing the directory: Windows locks the file. */
function tempDir(t, state) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-host-'))
  t.after(() => {
    try {
      state?.cleanup?.()
    } catch {
      // The store may already be closed by the test itself.
    }
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}

test('registers memory_search and memory_add when the tool service exists', (t) => {
  const { ctx, state } = fakeContext()
  const dir = tempDir(t, state)
  const warnings = []
  attachMemoryTools(ctx, {
    storePath: join(dir, 'core.db'),
    logger: { warn: (...args) => warnings.push(args), info: () => {} },
  })
  assert.deepEqual(state.injected, [['tools']])
  assert.deepEqual(state.registered, TOOL_NAMES)
  assert.equal(typeof state.cleanup, 'function')
  assert.deepEqual(warnings, [])
})

test('registers through a context that exposes the service directly', (t) => {
  const state = { cleanup: null, registered: [], disposers: [] }
  const tools = {
    register(tool) {
      state.registered.push(tool.name)
      return () => state.disposers.push(tool.name)
    },
  }
  const ctx = {
    get(name) {
      return name === 'tools' ? tools : undefined
    },
    effect(fn) {
      state.cleanup = fn()
    },
  }
  const dir = tempDir(t, state)
  attachMemoryTools(ctx, { storePath: join(dir, 'core.db') })
  assert.deepEqual(state.registered, TOOL_NAMES)
  state.cleanup()
  assert.deepEqual(state.disposers, TOOL_NAMES)
})

test('the effect disposer unregisters the tools', (t) => {
  const { ctx, state } = fakeContext()
  const dir = tempDir(t, state)
  attachMemoryTools(ctx, { storePath: join(dir, 'core.db') })
  state.cleanup()
  assert.deepEqual(state.disposers, TOOL_NAMES)
})

test('a store that cannot be opened logs instead of throwing', (t) => {
  const { ctx, state } = fakeContext()
  const dir = tempDir(t, state)
  // A file where a directory would have to be: mkdir fails inside the store.
  const blocker = join(dir, 'blocker')
  writeFileSync(blocker, '')
  const warnings = []
  attachMemoryTools(ctx, {
    storePath: join(blocker, 'nested', 'core.db'),
    logger: { warn: (...args) => warnings.push(args), info: () => {} },
  })
  assert.equal(state.registered.length, 0)
  assert.equal(warnings.length, 1)
})

/** A context that keeps the tool definitions, so a test can call `execute`. */
function collectingContext() {
  const state = { cleanup: null, tools: new Map() }
  const ctx = {
    inject(_services, callback) {
      callback({
        tools: {
          register(tool) {
            state.tools.set(tool.name, tool)
            return () => {}
          },
        },
        effect(fn) {
          state.cleanup = fn()
        },
      })
      return () => {}
    },
  }
  return { ctx, state }
}

test('memory_add embeds with the embedder the pipeline resolved', async (t) => {
  // Before 0.11 the host resolved its own embedder from process env and `.env`
  // only, while extraction used the merged config environment. The same text
  // could therefore be written under two `model` keys, and a reindex would
  // consider one of them permanently missing.
  const { ctx, state } = collectingContext()
  const dbPath = join(mkdtempSync(join(tmpdir(), 'memvault-host-embed-')), 'core.db')
  const embedder = { model: 'unit-embedder', async embedOne() { return [0.25, 0.75] } }
  t.after(() => {
    state.cleanup?.()
    rmSync(join(dbPath, '..'), { recursive: true, force: true })
  })

  attachMemoryTools(ctx, { storePath: dbPath, embedder })
  await state.tools.get('memory_add').execute({ text: 'a fact worth keeping', user_id: 'u1' })

  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    assert.deepEqual(
      db.prepare('SELECT model FROM memory_embeddings').all().map((row) => row.model),
      ['unit-embedder'],
    )
  } finally {
    db.close()
  }
})

test('memory_search records whether the hit was already injected', async (t) => {
  const { ctx, state } = collectingContext()
  const dir = mkdtempSync(join(tmpdir(), 'memvault-host-injected-'))
  const dbPath = join(dir, 'core.db')
  const text = '用户偏好是先查证源码再动手实现'
  t.after(() => {
    state.cleanup?.()
    rmSync(dir, { recursive: true, force: true })
  })

  attachMemoryTools(ctx, { storePath: dbPath, injectedText: () => `- [user/u1/persona] ${text}` })
  await state.tools.get('memory_add').execute({ text, user_id: 'u1' })
  await state.tools.get('memory_search').execute({ query: '查证源码', user_id: 'u1' })

  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const rows = db.prepare('SELECT * FROM retrievals').all()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].hit, 1)
    assert.equal(rows[0].injected, 1)
  } finally {
    db.close()
  }
})
