import test from 'node:test'
import assert from 'node:assert/strict'

import { clearPendingWindow, mergePendingWindows, summarizePendingStats, summarizePendingWindows } from '../lib/runtime/window-outbox.js'

const liveWindow = (sessionId, seq, at = '2026-01-01') => ({ sessionId, seq, at, turns: 3 })
const fakeTurnWindow = (windows = []) => ({
  pendingWindows: () => windows,
  turns: () => [{}, {}, {}],
  stats: () => ({ overCap: 1, expired: 2, maxPendingSessions: 40, maxPendingAgeMs: 1000 }),
})

test('outbox merge preserves in-flight entries and caps persisted live windows', () => {
  const pending = {
    'old@1': { state: 'running', text: 'running' },
    'retry@2': { state: 'retry', text: 'retry' },
    'failed@3': { state: 'failed', text: 'failed' },
    'queued@4': { state: 'queued', text: 'stale' },
  }
  const merged = mergePendingWindows({
    pending,
    turnWindow: fakeTurnWindow([liveWindow('a', 5), liveWindow('b', 6)]),
    windowPayload: (sessionId, turns) => ({ sessionId, seq: sessionId === 'a' ? 5 : 6, turns: turns.length, text: 'live', state: 'queued' }),
    maxPendingSessions: 1,
  })
  assert.deepEqual(Object.keys(merged).sort(), ['a@5', 'failed@3', 'old@1', 'retry@2'])
})

test('outbox clears only the exact window and summarizes retries without duplicates', () => {
  const pending = {
    's@4': { sessionId: 's', seq: 4, turns: 3, at: '2026-01-01', state: 'running' },
    's@5': { sessionId: 's', seq: 5, turns: 1, at: '2026-01-02', state: 'retry' },
  }
  const cleared = clearPendingWindow(pending, 's', 4)
  assert.equal(cleared['s@4'], undefined)
  assert.equal(cleared['s@5'], pending['s@5'])
  assert.equal(pending['s@4'].state, 'running')
  const summary = summarizePendingWindows({ pending, live: [liveWindow('s', 5, '2026-01-02')] })
  assert.equal(summary.length, 2)
  assert.deepEqual(summary.map((entry) => entry.state).sort(), ['running', undefined])
  const stats = summarizePendingStats({ pending, turnWindow: fakeTurnWindow() })
  assert.equal(stats.retrying, 1)
  assert.equal(stats.failed, 0)
})
