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
import { PROMOTION_LIMITS, findPromotionCandidates } from './knowledge.js'
import { propose } from './proposals.js'

export { PROMOTABLE_KINDS, PROMOTION_LIMITS, findPromotionCandidates } from './knowledge.js'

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

  const candidates = findPromotionCandidates(store, { ...config, now })
  out.candidates = candidates.length

  for (const candidate of candidates) {
    // A pending proposal can be past expires_at before any panel read sweeps it.
    // Retire it here so the active-dedupe unique index does not merge the fresh
    // nomination back into an expired row.
    if (candidate.proposal_id) {
      store.db.prepare(`
        UPDATE block_proposals
           SET status = 'expired', updated_at = ?
         WHERE id = ? AND status = 'pending' AND expires_at <= ?
      `).run(at, candidate.proposal_id, at)
    }
    const label = `${config.labelPrefix}${candidate.kind}`
    const existing = store.getBlock({ scopeType, scopeId, label }) ?? null
    const existingText = existing?.value ?? ''
    const bullet = `- ${candidate.text}`
    if (existingText.includes(candidate.text)) {
      // Already in the prompt: record that this one is done rather than proposing it
      // again on every run.
      store.db.prepare('UPDATE knowledge SET promoted_at = ?, proposal_id = NULL WHERE memory_id = ?').run(at, candidate.memory_id)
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
