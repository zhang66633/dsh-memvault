/**
 * The write pipeline in one call (M1): extract -> decide -> apply.
 *
 * Applying is where the new store differs from the Python engine: an update is
 * a `supersede` (new row, old row linked), never an in-place text change. Facts
 * from the same pass are related to each other by textual similarity so the
 * graph does not go flat, and every applied decision is reported back for the
 * panel and for tests.
 */
import { decideFacts, similarity } from './decide.js'

export async function remember({
  store,
  scope = {},
  messages,
  extractor,
  decider = null,
  metadata = {},
  origin = 'extract',
  embedder = null,
} = {}) {
  if (!store) throw new Error('store is required')
  if (!extractor) throw new Error('extractor is required')

  const facts = await extractor.extract(messages)
  // `applied` is part of the contract even when nothing was written: callers
  // (the extraction pipeline) map over it, and an undefined here used to turn
  // "the window produced no facts" into a TypeError.
  const summary = {
    facts,
    added: 0,
    superseded: 0,
    skipped: 0,
    relations: 0,
    decisions: [],
    applied: [],
    persisted: false,
    embedded: false,
    embeddedCount: 0,
    embeddingRequested: false,
    embeddingError: null,
  }
  if (!facts.length) {
    summary.persisted = true
    summary.embedded = true
    return summary
  }

  const decisions = await decideFacts(store, scope, facts, { decider })
  summary.decisions = decisions.map((decision) => ({
    fact: decision.fact,
    op: decision.op,
    targetId: decision.targetId ?? null,
    reason: decision.reason ?? null,
  }))

  const applied = []
  // Decisions are computed against one candidate snapshot. If two facts update
  // the same old row, the second must supersede the first one's new row rather
  // than repointing the old row and leaving two current versions behind.
  const latestTarget = new Map()
  store.transaction(() => {
    for (const decision of decisions) {
      if (decision.op === 'none') {
        summary.skipped += 1
        continue
      }
      if (decision.op === 'supersede' && decision.targetId) {
        const targetId = latestTarget.get(decision.targetId) ?? decision.targetId
        const created = store.supersede(targetId, {
          text: decision.fact,
          metadata,
          origin,
          actor: origin,
        })
        latestTarget.set(decision.targetId, created.id)
        applied.push(created)
        summary.superseded += 1
        continue
      }
      applied.push(store.addMemory({
        ...scope,
        text: decision.fact,
        metadata,
        origin,
        actor: origin,
      }))
      summary.added += 1
    }

    for (let i = 0; i < applied.length; i += 1) {
      for (let j = i + 1; j < applied.length; j += 1) {
        const weight = similarity(applied[i].text, applied[j].text)
        if (weight > 0) {
          store.addRelation(applied[i].id, applied[j].id, 'similar', Math.round(weight * 10_000) / 10_000)
          summary.relations += 1
        }
      }
    }
  })

  // The DB phase is committed and must stay successful even when the auxiliary
  // embedding phase fails. Callers can report persisted=true/embedded=false and
  // a later backfill can fill the missing vectors.
  summary.persisted = true
  summary.applied = applied.map((memory) => ({ id: memory.id, text: memory.text, type: memory.type }))
  summary.embedded = applied.length === 0
  if (embedder && applied.length) {
    summary.embeddingRequested = true
    try {
      const vectors = await embedder.embed(applied.map((memory) => memory.text))
      for (let index = 0; index < applied.length; index += 1) {
        const vector = vectors?.[index]
        if (!vector) continue
        store.saveEmbedding(applied[index].id, embedder.model, vector)
        summary.embeddedCount += 1
      }
      summary.embedded = summary.embeddedCount === applied.length
      if (!summary.embedded && !summary.embeddingError) {
        summary.embeddingError = `embedder returned ${summary.embeddedCount} vector(s) for ${applied.length} memory item(s)`
      }
    } catch (error) {
      summary.embedded = false
      summary.embeddingError = error?.message ?? String(error)
    }
  }
  return summary
}
