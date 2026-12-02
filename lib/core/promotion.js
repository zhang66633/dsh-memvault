/**
 * Promotion: from a retrieved piece of knowledge to a proposal for the core block.
 *
 * This is the last link of the flywheel, and the only one that ends at the human:
 * meeting every threshold here produces a **proposal**, never a block write. The
 * distinction is the whole design — an automatic promotion would let the extractor
 * rewrite the always-injected text without anyone reading it.
 *
 * Only two classes can ever be promoted. Rationale, failure, solution and
 * dependency entries are long, situational, and useful exactly when retrieved;
 * putting them in every prompt would spend the budget on rules that rarely apply.
 */
import { PROMOTABLE_KINDS } from './knowledge.js'
import { propose } from './proposals.js'

/**
 * Thresholds.
 *
 * Each answers a concrete question, and each is deliberately hard to satisfy on a
 * fresh install: a new store needs weeks before its first promotion, which is the
 * correct behaviour for "stable rule" — the cost of a wrong one is permanent.
 */
export const PROMOTION_LIMITS = {
  /** Statistically extracted knowledge below this is a guess. */
  minConfidence: 0.8,
  /** Two independent signals, not two quotes from the same sentence. */
  minEvidence: 2,
  minSessions: 2,
  /**
   * One confirmed retrieval is enough to nominate a rule.
   *
   * Raised from 3 because the counter it gated turned out to be the bottleneck: a
   * model that rarely calls memory_search never reached the threshold, so a channel
   * that was capturing knowledge still produced no proposals. The remaining guards
   * (confidence, two evidence rows, two sessions, zero refutations, human approval)
   * are the ones that actually protect the prompt; usage was only ever a hint that
   * the row is worth reading.
   */
  minUsed: 1,
  /** Any refutation sends it back to the retrieval layer. */
  maxRefuted: 0,
  /** At most this many proposals per extraction run, so a backlog cannot flood the queue. */
  perRun: 3,
  /** One block per class keeps the core list readable. */
  labelPrefix: 'learned-',
  /** Cap on the accumulated block; the writer's own limit is 8000, this leaves headroom. */
  maxBlockChars: 6000,
}

/**
 * Candidates that satisfy every threshold.
 *
 * Grouped through evidence so "two signals" means two evidence rows, and counted
 * over distinct sessions so the same conversation cannot vote twice.
 */
export function findPromotionCandidates(store, limits = {}) {
  const config = { ...PROMOTION_LIMITS, ...limits }
  const kinds = (config.kinds ?? PROMOTABLE_KINDS).filter((kind) => PROMOTABLE_KINDS.includes(kind))
  if (kinds.length === 0) return []
  return store.db.prepare(`
    SELECT k.memory_id, k.kind, k.confidence, k.used_count, k.refuted_count,
           m.text AS text,
           COUNT(e.id) AS evidence_count,
           COUNT(DISTINCT NULLIF(e.session_id, '')) AS session_count
      FROM knowledge k
      JOIN memories m ON m.id = k.memory_id
      LEFT JOIN knowledge_evidence e ON e.memory_id = k.memory_id
     WHERE k.status = 'active'
       AND k.promoted_at IS NULL
       AND k.refuted_count <= ?
       AND k.confidence >= ?
       AND k.used_count >= ?
       AND k.kind IN (${kinds.map(() => '?').join(',')})
     GROUP BY k.memory_id
    HAVING evidence_count >= ? AND session_count >= ?
     ORDER BY k.confidence DESC, k.used_count DESC
     LIMIT ?
  `).all(
    config.maxRefuted, config.minConfidence, config.minUsed, ...kinds,
    config.minEvidence, config.minSessions, config.perRun,
  )
}

/**
 * Turn candidates into proposals.
 *
 * The block text accumulates one bullet per promotion, so approving twice does not
 * produce two competing blocks. If the current block already contains the sentence,
 * the candidate is marked promoted without a proposal — the idea is already in the
 * prompt, and re-proposing it is noise.
 *
 * @returns `{ ok, created, skipped, candidates, errors }`.
 */
export function promoteKnowledge(store, {
  target = {},
  limits = {},
  now = new Date(),
  proposeImpl = propose,
} = {}) {
  const config = { ...PROMOTION_LIMITS, ...limits }
  const at = (now instanceof Date ? now : new Date(now)).toISOString()
  const scopeType = String(target.scopeType ?? 'user')
  const scopeId = String(target.scopeId ?? '').trim()
  const out = { ok: true, created: [], skipped: [], candidates: 0, errors: [] }
  if (!scopeId) {
    out.ok = false
    out.errors.push('promotion needs a target scope id (the user/agent the block belongs to)')
    return out
  }

  const candidates = findPromotionCandidates(store, config)
  out.candidates = candidates.length

  for (const candidate of candidates) {
    const label = `${config.labelPrefix}${candidate.kind}`
    const existing = store.getBlock({ scopeType, scopeId, label }) ?? null
    const existingText = existing?.value ?? ''
    const bullet = `- ${candidate.text}`
    if (existingText.includes(candidate.text)) {
      // Already in the prompt: record that this one is done rather than proposing it
      // again on every run.
      store.db.prepare('UPDATE knowledge SET promoted_at = ? WHERE memory_id = ?').run(at, candidate.memory_id)
      out.skipped.push({ memoryId: candidate.memory_id, reason: 'already in the block' })
      continue
    }
    const nextValue = existingText ? `${existingText}\n${bullet}` : bullet
    if (nextValue.length > config.maxBlockChars) {
      out.skipped.push({ memoryId: candidate.memory_id, reason: `the block would exceed ${config.maxBlockChars} characters` })
      continue
    }

    let result
    try {
      result = proposeImpl(store, {
        scope_type: scopeType,
        scope_id: scopeId,
        label,
        change_kind: existing ? 'rewrite' : 'create',
        value: nextValue,
        confidence: candidate.confidence,
        proposer: 'extract',
        evidence: [{
          sessionId: String(candidate.session_id ?? ''),
          quote: String(candidate.text ?? '').slice(0, 280),
        }],
      }, { now: now instanceof Date ? now : new Date(now) })
    } catch (error) {
      out.errors.push(`${candidate.memory_id}: ${error?.message ?? String(error)}`)
      continue
    }

    if (!result?.ok) {
      // A rate limit or a duplicate is not an error: the queue is full, or this was
      // already proposed. Recording the reason keeps the panel honest.
      out.skipped.push({ memoryId: candidate.memory_id, reason: result?.error ?? 'proposal rejected' })
      continue
    }

    store.db.prepare('UPDATE knowledge SET promoted_at = ?, proposal_id = ? WHERE memory_id = ?')
      .run(at, result.id, candidate.memory_id)
    out.created.push({ memoryId: candidate.memory_id, proposalId: result.id, label, kind: candidate.kind })
  }
  return out
}
