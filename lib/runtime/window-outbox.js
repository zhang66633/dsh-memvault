/** Pure outbox helpers; durable state stays in the plugin state JSON. */
import { windowId } from './state.js'

export function mergePendingWindows({ pending = {}, turnWindow, windowPayload, maxPendingSessions = 0 }) {
  const windows = turnWindow.pendingWindows()
  const next = {}
  for (const [id, entry] of Object.entries(pending)) {
    if (entry?.state === 'running' || entry?.state === 'retry' || entry?.state === 'failed' || entry?.state === undefined) next[id] = entry
  }
  const persistCap = maxPendingSessions > 0 ? maxPendingSessions : windows.length
  for (const entry of windows.slice(0, persistCap)) {
    const turns = turnWindow.turns(entry.sessionId)
    const payload = windowPayload(entry.sessionId, turns)
    if (payload.text === '' && !payload.knowledgeText) continue
    const id = windowId(entry.sessionId, payload.seq)
    if (next[id]) continue
    next[id] = payload
  }
  return next
}

export function clearPendingWindow(pending = {}, sessionId, seq = null) {
  const id = windowId(sessionId, seq)
  if (pending[id] === undefined) return pending
  const next = { ...pending }
  delete next[id]
  return next
}

export function summarizePendingWindows({ pending = {}, live = [] } = {}) {
  const liveIds = new Set(live.map((entry) => windowId(entry.sessionId, entry.seq)))
  const extras = Object.values(pending)
    .filter((entry) => entry?.state === 'running' || entry?.state === 'retry' || entry?.state === 'failed')
    .map((entry) => ({ sessionId: entry.sessionId, turns: entry.turns, at: entry.at, seq: entry.seq, state: entry.state }))
    .filter((entry) => !liveIds.has(windowId(entry.sessionId, entry.seq)))
  return [...live, ...extras].sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function summarizePendingStats({ turnWindow, pending = {} } = {}) {
  const entries = Object.values(pending)
  return {
    ...turnWindow.stats(),
    retrying: entries.filter((entry) => entry?.state === 'retry').length,
    failed: entries.filter((entry) => entry?.state === 'failed').length,
  }
}
