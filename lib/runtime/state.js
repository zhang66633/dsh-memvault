/** Durable plugin-state helpers. The state JSON remains the recovery source of truth. */
import { saveState } from '../extract.js'

export const windowId = (sessionId, seq) => `${String(sessionId)}@${seq ?? 'x'}`

/** Normalize legacy session-keyed pending entries to stable window ids. */
export function normalizePending(pending = {}) {
  const next = {}
  for (const [id, entry] of Object.entries(pending ?? {})) {
    if (id.includes('@')) {
      next[id] = { ...entry, sessionId: entry?.sessionId ?? id.split('@')[0], state: entry?.state ?? 'queued' }
      continue
    }
    const seq = entry?.seq ?? null
    next[windowId(id, seq)] = { ...entry, sessionId: entry?.sessionId ?? id, state: entry?.state ?? 'queued' }
  }
  return next
}

export function persistStateDocument(statePath, { watermarks, diagnostics, pending, flags, inputs, produced }) {
  return saveState(statePath, { watermarks, diagnostics, pending, flags, inputs, produced })
}
