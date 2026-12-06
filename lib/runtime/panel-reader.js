/** Read-only panel aggregates over the core store. */
export function readTimeline({ store, limit = 60, retrievalSample = 8 } = {}) {
  if (store === null || store === undefined) return { events: [], unavailable: true }
  const events = []
  const cap = Math.max(1, Math.min(200, Number(limit) || 60))
  const push = (at, kind, label, detail = '') => {
    if (!at) return
    events.push({ at: String(at), kind, label: String(label ?? ''), detail: String(detail ?? '') })
  }
  try {
    for (const row of store.db.prepare(
      'SELECT label, change_kind, proposer, status, created_at, decided_at, decided_by FROM block_proposals ORDER BY updated_at DESC LIMIT ?',
    ).all(cap)) {
      push(row.created_at, 'proposal', row.label, `${row.change_kind} · ${row.proposer}`)
      if (row.decided_at) push(row.decided_at, 'decision', row.label, `${row.status}${row.decided_by ? ` · ${row.decided_by}` : ''}`)
    }
    for (const row of store.db.prepare('SELECT domain_id, kind, at, detail FROM domain_events ORDER BY at DESC LIMIT ?').all(cap)) {
      let detail = ''
      try {
        const parsed = JSON.parse(String(row.detail ?? '{}'))
        if (parsed.reasons?.length) detail = parsed.reasons.join(',')
        else if (parsed.note) detail = String(parsed.note).slice(0, 60)
      } catch { /* malformed detail is not worth failing the timeline */ }
      push(row.at, `domain:${row.kind}`, row.domain_id, detail)
    }
    for (const row of store.db.prepare(
      'SELECT k.kind, m.text, k.created_at FROM knowledge k JOIN memories m ON m.id = k.memory_id ORDER BY k.created_at DESC LIMIT ?',
    ).all(cap)) {
      push(row.created_at, 'knowledge', row.kind, String(row.text ?? '').slice(0, 80))
    }
    for (const row of store.db.prepare(
      'SELECT query, hit, at FROM retrievals ORDER BY at DESC LIMIT ?',
    ).all(retrievalSample)) {
      push(row.at, 'retrieval', String(row.query ?? '').slice(0, 40), row.hit ? 'hit' : 'miss')
    }
  } catch (error) {
    return { events: [], error: String(error?.message ?? error) }
  }
  events.sort((a, b) => String(b.at).localeCompare(String(a.at)))
  return { events: events.slice(0, cap) }
}
