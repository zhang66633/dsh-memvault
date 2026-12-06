import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/index.js'
import { loadState } from '../lib/extract.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(check, timeout = 1000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (check()) return true
    await sleep(5)
  }
  return false
}

function mount(t, { fetchImpl, maxAttempts = 2, retryBaseMs = 10, idleMs = 5 }) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-outbox-'))
  const dbPath = join(dir, 'core.db')
  const statePath = join(dir, 'state.json')
  process.env.DSH_MEMVAULT_CORE_DB = dbPath
  const handlers = new Map()
  const disposers = []
  const ctx = {
    logger: { warn() {}, info() {} },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    on(name, handler) {
      const list = handlers.get(name) ?? []
      list.push(handler)
      handlers.set(name, list)
      return () => {}
    },
    systemPrompt: { context() { return () => {} } },
    inject() { return () => {} },
  }
  const previousFetch = globalThis.fetch
  globalThis.fetch = fetchImpl
  apply(ctx, {
    scopes: [{ type: 'user', id: 'u1' }],
    extract: {
      enabled: true,
      everyNTurns: 1,
      windowTurns: 8,
      idleMs,
      minTranscriptChars: 1,
      statePath,
      projectDir: '',
      maxAttempts,
      retryBaseMs,
      env: {
        OPENAI_API_KEY: 'sk-test',
        OPENAI_BASE_URL: 'https://example.invalid/v1',
        MEMVAULT_EXTRACTOR: 'llm',
        MEMVAULT_EMBEDDER: 'local',
        MEMVAULT_EXTRACT_TIMEOUT_MS: '1000',
      },
      knowledge: { enabled: false },
    },
  })
  t.after(async () => {
    for (const dispose of disposers.reverse()) await dispose?.()
    globalThis.fetch = previousFetch
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    statePath,
    event(sessionId, seq, type, data, header = {}) {
      for (const handler of handlers.get('session/event') ?? []) handler({ id: sessionId, header }, { seq, type, data })
    },
    user(sessionId, seq, text) {
      this.event(sessionId, seq, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text }] })
    },
    end(sessionId, seq) {
      this.event(sessionId, seq, 'turn/end', { reason: { kind: 'completed' } })
    },
  }
}

function chatResponse(text) {
  return { ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) }
}

test('transient extraction failures retry and then clear the outbox window', async (t) => {
  let calls = 0
  const host = mount(t, {
    fetchImpl: async () => {
      calls += 1
      if (calls === 1) return { ok: false, status: 500, json: async () => ({}) }
      return chatResponse('["用户喜欢自动化测试。"]')
    },
  })
  host.user('s1', 0, '我喜欢自动化测试。')
  host.end('s1', 1)
  assert.equal(await waitFor(() => loadState(host.statePath).watermarks.get('s1') === 1), true)
  assert.equal(await waitFor(() => Object.keys(loadState(host.statePath).pending).length === 0), true)
  assert.ok(calls >= 2)
})

test('permanent extraction failures remain visible as failed outbox windows', async (t) => {
  const host = mount(t, {
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
  })
  host.user('s1', 0, '我喜欢自动化测试。')
  host.end('s1', 1)
  assert.equal(await waitFor(() => {
    const pending = loadState(host.statePath).pending
    return pending['s1@1']?.state === 'failed'
  }), true)
  const entry = loadState(host.statePath).pending['s1@1']
  assert.equal(entry.attempts, 1)
  assert.match(entry.error, /401/)
})

test('an older window completing does not delete a newer window for the same session', async (t) => {
  let calls = 0
  const host = mount(t, {
    fetchImpl: async () => {
      calls += 1
      if (calls === 1) await sleep(30)
      if (calls === 2) await sleep(100)
      return chatResponse(calls === 1 ? '["用户喜欢第一个窗口。"]' : '["用户喜欢第二个窗口。"]')
    },
  })
  host.user('s1', 0, '我喜欢第一个窗口。')
  host.end('s1', 1)
  await sleep(10)
  host.user('s1', 2, '我喜欢第二个窗口。')
  host.end('s1', 3)
  assert.equal(await waitFor(() => Boolean(loadState(host.statePath).pending['s1@3'])), true)
  assert.equal(await waitFor(() => loadState(host.statePath).pending['s1@1'] === undefined), true)
  const pending = loadState(host.statePath).pending
  assert.equal(pending['s1@1'], undefined)
  assert.ok(pending['s1@3'], 'the newer window must survive the older completion')
  assert.equal(await waitFor(() => Object.keys(loadState(host.statePath).pending).length === 0), true)
})

test('subagent sessions never enter the extraction outbox', async (t) => {
  let calls = 0
  const host = mount(t, { fetchImpl: async () => { calls += 1; return chatResponse('[]') } })
  host.event('child', 0, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: 'my name is Alice' }] }, { origin: 'subagent' })
  host.event('child', 1, 'turn/end', { reason: { kind: 'completed' } }, { origin: 'subagent' })
  await sleep(30)
  assert.equal(calls, 0)
  assert.deepEqual(loadState(host.statePath).pending, {})
})
