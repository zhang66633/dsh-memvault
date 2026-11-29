/**
 * Core-block proposals: the only path by which a block may change without a
 * human typing it.
 *
 * The rule this module exists to enforce is narrow and absolute: **the model can
 * propose, only a human can approve.** There is deliberately no `approve`
 * function reachable from a tool, and `decided_by` only ever holds a `human:` or
 * `system:` prefix — a reviewer reading the table can tell them apart at a glance.
 *
 * Why not reuse `memories`: a proposal is a *patch*, not a fact. Its text must not
 * enter the FTS index (a pending guess would come back from `memory_search` as
 * established truth), and `supersede` semantics describe a fact changing over
 * time, not a candidate waiting for a decision.
 */
import { createHash } from 'node:crypto'

import { BLOCK_LABEL_MAX, BLOCK_VALUE_MAX, commitBlock, validateBlockAction } from './block-write.js'

/** Change kinds a proposal may carry. `merge` waits for a later phase. */
export const PROPOSAL_KINDS = ['create', 'rewrite', 'delete']

/** Every status the table accepts. */
export const PROPOSAL_STATUSES = [
  'pending', 'stale', 'approved', 'applied', 'rolled_back', 'rejected', 'expired',
]

/** Decisions a human may take through the panel. */
export const PROPOSAL_ACTIONS = ['approve', 'reject', 'rollback']

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Anti-spam defaults.
 *
 * The numbers are not guesses about taste — each one answers "what does the panel
 * look like when it goes wrong". Two pending proposals for one block is the most
 * a person will actually compare before clicking whichever is first; four a day
 * matches the extraction cadence (every third turn) so one busy conversation
 * cannot exhaust it; twelve a day keeps a freshly enabled extractor from turning
 * the queue into a wall.
 */
export const PROPOSAL_LIMITS = {
  perBlockPending: 2,
  perBlockPerDay: 4,
  globalPerDay: 12,
  /** Rejections of the same target inside this window arm the cooldown… */
  rejectWindowDays: 14,
  /** …for this long. "Said no twice" means the signal itself is wrong. */
  rejectCooldownDays: 7,
  rejectionsToCool: 2,
  pendingTtlDays: 14,
  /** A pending proposal whose value is this close to the current one is a no-op. */
  noOpSimilarity: 0.95,
}

/** Normalize text for dedupe: whitespace collapsed, case folded, trimmed. */
function normalize(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Bigram Jaccard similarity, copied in behaviour from `decide.js` so the two
 * "is this the same statement" judgements in the plugin agree.
 */
export function similarity(a, b) {
  const left = normalize(a)
  const right = normalize(b)
  if (!left || !right) return 0
  if (left === right) return 1
  const grams = (text) => {
    const set = new Set()
    const chars = [...text]
    for (let i = 0; i < chars.length - 1; i += 1) set.add(chars[i] + chars[i + 1])
    return set
  }
  const leftGrams = grams(left)
  const rightGrams = grams(right)
  if (leftGrams.size === 0 || rightGrams.size === 0) return 0
  let shared = 0
  for (const gram of leftGrams) if (rightGrams.has(gram)) shared += 1
  return shared / (leftGrams.size + rightGrams.size - shared)
}

/** Stable identity of a proposal, so the same patch cannot be queued twice. */
export function proposalDedupeKey({ scopeType, scopeId, label, changeKind, value }) {
  return createHash('sha1')
    .update([scopeType, scopeId, label, changeKind, normalize(value)].join('\u0000'))
    .digest('hex')
}

/** Validate a proposal request; mirrors the block writer's limits on purpose. */
export function validateProposal(input = {}) {
  const scopeType = String(input?.scope_type ?? input?.scopeType ?? '').trim()
  if (scopeType !== 'user' && scopeType !== 'agent') return { ok: false, error: 'scope_type must be user or agent' }
  const scopeId = String(input?.scope_id ?? input?.scopeId ?? '').trim()
  if (!scopeId) return { ok: false, error: 'scope_id is required' }
  if (scopeId.length > 200) return { ok: false, error: 'scope_id is longer than 200 characters' }

  const label = String(input?.label ?? '').trim()
  if (!label) return { ok: false, error: 'label is required' }
  if (label.length > BLOCK_LABEL_MAX) return { ok: false, error: `label is longer than ${BLOCK_LABEL_MAX} characters` }
  if (/[\r\n]/.test(label)) return { ok: false, error: 'label must be a single line' }

  const changeKind = String(input?.change_kind ?? input?.changeKind ?? 'rewrite').trim()
  if (!PROPOSAL_KINDS.includes(changeKind)) return { ok: false, error: `change_kind must be one of ${PROPOSAL_KINDS.join(' | ')}` }

  const value = input?.value === undefined || input?.value === null ? '' : String(input.value)
  if (changeKind === 'delete') {
    if (value !== '') return { ok: false, error: 'delete proposals take no value' }
  } else {
    // Reuse the block writer's own rules so a proposal that would be rejected at
    // approval time is rejected at proposal time instead — the human should never
    // approve something the writer will refuse.
    const asWrite = validateBlockAction({ action: 'set', type: scopeType, id: scopeId, label, value })
    if (!asWrite.ok) return { ok: false, error: asWrite.error }
  }
  if (value.length > BLOCK_VALUE_MAX) return { ok: false, error: `value is longer than ${BLOCK_VALUE_MAX} characters` }

  let confidence = input?.confidence === undefined || input?.confidence === null ? null : Number(input.confidence)
  if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
    return { ok: false, error: 'confidence must be between 0 and 1' }
  }

  const proposer = String(input?.proposer ?? 'extract').trim()
  if (!['extract', 'manual', 'panel'].includes(proposer)) return { ok: false, error: 'proposer must be extract, manual or panel' }

  return {
    ok: true,
    scopeType,
    scopeId,
    label,
    changeKind,
    value,
    confidence: confidence ?? (proposer === 'extract' ? 0.6 : 1),
    proposer,
    evidence: Array.isArray(input?.evidence) ? input.evidence.slice(0, 5) : [],
  }
}

function rowToProposal(row) {
  if (!row) return null
  return {
    id: row.id,
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    label: row.label,
    changeKind: row.change_kind,
    baseValue: row.base_value,
    baseUpdatedAt: row.base_updated_at,
    proposedValue: row.proposed_value,
    evidence: safeJson(row.evidence, []),
    confidence: row.confidence,
    proposer: row.proposer,
    status: row.status,
    dedupeKey: row.dedupe_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    appliedAt: row.applied_at,
    appliedValue: row.applied_value,
    rolledBackAt: row.rolled_back_at,
  }
}

function safeJson(text, fallback) {
  try {
    const parsed = JSON.parse(String(text ?? ''))
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function blockRowToSnapshot(row) {
  if (!row) return null
  return {
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    label: row.label,
    value: row.value,
    valueLimit: row.value_limit,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** How many proposals exist right now, and how old the oldest pending one is. */
export function proposalSummary(store, { now = new Date() } = {}) {
  const at = now instanceof Date ? now : new Date(now)
  sweepExpired(store, { now: at })
  const counts = store.db.prepare(
    "SELECT status, COUNT(*) AS n FROM block_proposals GROUP BY status",
  ).all()
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, row.n]))
  const oldest = store.db.prepare(
    "SELECT MIN(created_at) AS at FROM block_proposals WHERE status = 'pending'",
  ).get()?.at
  return {
    pending: byStatus.pending ?? 0,
    stale: byStatus.stale ?? 0,
    applied: byStatus.applied ?? 0,
    oldestAgeMs: oldest ? Math.max(0, at.getTime() - Date.parse(oldest)) : null,
  }
}

/** Expire pending proposals past their deadline. Cheap, idempotent, no timer. */
export function sweepExpired(store, { now = new Date() } = {}) {
  const at = now instanceof Date ? now : new Date(now)
  const out = store.db.prepare(
    "UPDATE block_proposals SET status = 'expired', updated_at = ? WHERE status = 'pending' AND expires_at <= ?",
  ).run(at.toISOString(), at.toISOString())
  return out.changes ?? 0
}

/**
 * Queue one proposal.
 *
 * Order matters: shape validation, then "does this make sense against the current
 * block", then dedupe, then limits. Validating first means the limit counters only
 * ever count requests that could have been accepted.
 */
export function propose(store, input, { now = new Date() } = {}) {
  if (!store) throw new Error('propose needs a store')
  const at = now instanceof Date ? now : new Date(now)
  const iso = at.toISOString()

  const valid = validateProposal(input)
  if (!valid.ok) return { ok: false, status: 400, error: valid.error }

  const current = store.getBlock({ scopeType: valid.scopeType, scopeId: valid.scopeId, label: valid.label }) ?? null
  if (valid.changeKind === 'create' && current) {
    return { ok: false, status: 409, error: `block ${valid.scopeType}/${valid.scopeId}/${valid.label} already exists; propose a rewrite instead` }
  }
  if (valid.changeKind !== 'create' && !current) {
    return { ok: false, status: 404, error: `block ${valid.scopeType}/${valid.scopeId}/${valid.label} does not exist; propose a create instead` }
  }

  // A proposal that would change nothing is noise. The threshold is the same
  // similarity used by the fact decider, so "same but reworded" is caught too.
  if (valid.changeKind === 'rewrite' && current && similarity(current.value, valid.value) >= PROPOSAL_LIMITS.noOpSimilarity) {
    return { ok: false, status: 409, error: 'the proposed value is effectively identical to the current one' }
  }

  const dedupeKey = proposalDedupeKey(valid)
  const existing = store.db.prepare(
    "SELECT * FROM block_proposals WHERE dedupe_key = ? AND status IN ('pending','stale','approved')",
  ).get(dedupeKey)
  if (existing) {
    // Merge instead of queueing a second copy: the evidence is what makes a
    // proposal convincing, so more of it is welcome, more rows are not.
    const evidence = safeJson(existing.evidence, [])
    const merged = [...evidence, ...valid.evidence].slice(0, 5)
    store.db.prepare(
      'UPDATE block_proposals SET evidence = ?, confidence = ?, updated_at = ? WHERE id = ?',
    ).run(JSON.stringify(merged), Math.max(existing.confidence, valid.confidence), iso, existing.id)
    return { ok: true, merged: true, id: existing.id, status: existing.status, proposal: rowToProposal(store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(existing.id)) }
  }

  const dayAgo = new Date(at.getTime() - DAY_MS).toISOString()
  const rejectSince = new Date(at.getTime() - PROPOSAL_LIMITS.rejectWindowDays * DAY_MS).toISOString()

  const rejected = store.db.prepare(
    "SELECT COUNT(*) AS n FROM block_proposals WHERE scope_type = ? AND scope_id = ? AND label = ? AND status = 'rejected' AND decided_by LIKE 'human:%' AND updated_at >= ?",
  ).get(valid.scopeType, valid.scopeId, valid.label, rejectSince)?.n ?? 0
  if (rejected >= PROPOSAL_LIMITS.rejectionsToCool) {
    const cooledUntil = new Date(at.getTime() + PROPOSAL_LIMITS.rejectCooldownDays * DAY_MS).toISOString()
    return {
      ok: false,
      status: 429,
      error: `this block was rejected ${rejected} times in the last ${PROPOSAL_LIMITS.rejectWindowDays} days; cooling down until ${cooledUntil}`,
      // Returned so a caller can decide rather than guess.
      cooledUntil,
    }
  }

  const pendingForBlock = store.db.prepare(
    "SELECT COUNT(*) AS n FROM block_proposals WHERE scope_type = ? AND scope_id = ? AND label = ? AND status IN ('pending','approved')",
  ).get(valid.scopeType, valid.scopeId, valid.label)?.n ?? 0
  if (pendingForBlock >= PROPOSAL_LIMITS.perBlockPending) {
    return { ok: false, status: 429, error: `this block already has ${pendingForBlock} pending proposals; decide those first` }
  }

  const perBlockDay = store.db.prepare(
    'SELECT COUNT(*) AS n FROM block_proposals WHERE scope_type = ? AND scope_id = ? AND label = ? AND created_at >= ?',
  ).get(valid.scopeType, valid.scopeId, valid.label, dayAgo)?.n ?? 0
  if (perBlockDay >= PROPOSAL_LIMITS.perBlockPerDay) {
    return { ok: false, status: 429, error: `this block has had ${perBlockDay} proposals in 24h; the daily limit is ${PROPOSAL_LIMITS.perBlockPerDay}` }
  }

  const globalDay = store.db.prepare(
    'SELECT COUNT(*) AS n FROM block_proposals WHERE created_at >= ?',
  ).get(dayAgo)?.n ?? 0
  if (globalDay >= PROPOSAL_LIMITS.globalPerDay) {
    return { ok: false, status: 429, error: `there have been ${globalDay} proposals in 24h; the limit is ${PROPOSAL_LIMITS.globalPerDay}` }
  }

  const id = `prop_${createHash('sha1').update(`${dedupeKey}${iso}`).digest('hex').slice(0, 12)}`
  const expiresAt = new Date(at.getTime() + PROPOSAL_LIMITS.pendingTtlDays * DAY_MS).toISOString()
  store.db.prepare(`
    INSERT INTO block_proposals
      (id, scope_type, scope_id, label, change_kind, base_value, base_updated_at, base_row,
       proposed_value, evidence, confidence, proposer, status, dedupe_key,
       created_at, updated_at, expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?)
  `).run(
    id, valid.scopeType, valid.scopeId, valid.label, valid.changeKind,
    current ? current.value : null,
    current ? current.updated_at : null,
    current ? JSON.stringify(blockRowToSnapshot(current)) : null,
    valid.value,
    JSON.stringify(valid.evidence),
    valid.confidence,
    valid.proposer,
    dedupeKey, iso, iso, expiresAt,
  )

  return {
    ok: true,
    merged: false,
    id,
    status: 'pending',
    proposal: rowToProposal(store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(id)),
  }
}

/**
 * List proposals, newest first, with the counts the panel needs beside them.
 *
 * `pending` is swept first so a caller never sees a queue that should have closed.
 */
export function listProposals(store, { status = 'pending', limit = 20, now = new Date() } = {}) {
  if (!store) throw new Error('listProposals needs a store')
  const at = now instanceof Date ? now : new Date(now)
  sweepExpired(store, { now: at })
  const where = status === 'all' || !status ? '' : 'WHERE status = ?'
  const params = where ? [status] : []
  const rows = store.db.prepare(
    `SELECT * FROM block_proposals ${where} ORDER BY created_at DESC LIMIT ?`,
  ).all(...params, Math.min(Math.max(Number(limit) || 20, 1), 100))
  return {
    items: rows.map(rowToProposal),
    summary: proposalSummary(store, { now: at }),
  }
}

/** All proposals aimed at one block, for the "is something else queued?" check. */
function competingForBlock(store, proposal) {
  return store.db.prepare(
    "SELECT * FROM block_proposals WHERE scope_type = ? AND scope_id = ? AND label = ? AND status IN ('pending','approved') AND id <> ?",
  ).all(proposal.scope_type, proposal.scope_id, proposal.label, proposal.id)
}

/**
 * Apply, refuse or undo one proposal.
 *
 * Approval re-reads the block inside the transaction: a proposal is diffed against
 * the value it was drafted from, and applying it over a human's newer edit would
 * silently undo that edit. Drift is a 409 and the proposal goes `stale`, never a
 * best-effort merge — this is the one race in the design that must fail closed.
 */
export function decideProposal(store, input = {}, { now = new Date(), commit = commitBlock } = {}) {
  if (!store) throw new Error('decideProposal needs a store')
  const at = now instanceof Date ? now : new Date(now)
  const iso = at.toISOString()

  const action = String(input?.action ?? '').trim()
  if (!PROPOSAL_ACTIONS.includes(action)) {
    return { ok: false, status: 400, error: `action must be one of ${PROPOSAL_ACTIONS.join(' | ')}` }
  }
  const id = String(input?.id ?? '').trim()
  if (!id) return { ok: false, status: 400, error: 'id is required' }
  const note = String(input?.note ?? '').trim()

  const row = store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(id)
  if (!row) return { ok: false, status: 404, error: `no proposal ${id}` }
  const proposal = rowToProposal(row)

  if (action === 'approve') {
    if (proposal.status === 'stale') {
      return { ok: false, status: 409, error: 'this proposal went stale: the block changed after it was drafted' }
    }
    if (proposal.status !== 'pending' && proposal.status !== 'approved') {
      return { ok: false, status: 409, error: `cannot approve a proposal in status ${proposal.status}` }
    }

    return store.transaction(() => {
      const current = store.getBlock({ scopeType: proposal.scopeType, scopeId: proposal.scopeId, label: proposal.label }) ?? null
      const drifted = proposal.changeKind === 'create'
        ? Boolean(current)
        : !current || current.updated_at !== proposal.baseUpdatedAt
      if (drifted) {
        store.db.prepare("UPDATE block_proposals SET status = 'stale', updated_at = ? WHERE id = ?").run(iso, id)
        return {
          ok: false,
          status: 409,
          error: 'the block changed after this proposal was drafted; ask for a fresh proposal or rebase',
          currentUpdatedAt: current?.updated_at ?? null,
        }
      }

      const committed = commit({
        store,
        scopeType: proposal.scopeType,
        scopeId: proposal.scopeId,
        label: proposal.label,
        action: proposal.changeKind === 'delete' ? 'delete' : 'set',
        value: proposal.proposedValue,
        valueLimit: current?.value_limit ?? 2000,
        position: current?.position ?? 0,
        actor: 'human:approve',
        proposalId: id,
        at: iso,
      })

      store.db.prepare(
        "UPDATE block_proposals SET status = 'applied', applied_at = ?, applied_value = ?, decided_by = 'human:panel', decided_at = ?, updated_at = ? WHERE id = ?",
      ).run(iso, proposal.changeKind === 'delete' ? '' : proposal.proposedValue, iso, iso, id)

      // Two proposals for the same block cannot both be true. The loser is marked
      // rejected-by-system rather than deleted: a person who saw both options
      // should still be able to see which one won and which one lost.
      const losers = competingForBlock(store, row)
      for (const loser of losers) {
        store.db.prepare(
          "UPDATE block_proposals SET status = 'rejected', decided_by = 'system:superseded', decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?",
        ).run(iso, `superseded by ${id}`, iso, loser.id)
      }

      return {
        ok: true,
        status: 200,
        proposal: rowToProposal(store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(id)),
        row: committed.row ?? null,
        superseded: losers.map((loser) => loser.id),
      }
    })
  }

  if (action === 'reject') {
    if (proposal.status !== 'pending' && proposal.status !== 'stale') {
      return { ok: false, status: 409, error: `cannot reject a proposal in status ${proposal.status}` }
    }
    // A rejection without a reason is unusable: it is the only input the cooldown
    // and the next reviewer have about why this idea was wrong.
    if (!note) return { ok: false, status: 400, error: 'a rejection needs a note saying why' }
    store.db.prepare(
      "UPDATE block_proposals SET status = 'rejected', decided_by = 'human:panel', decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?",
    ).run(iso, note, iso, id)
    return { ok: true, status: 200, proposal: rowToProposal(store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(id)) }
  }

  // rollback
  if (proposal.status !== 'applied') {
    return { ok: false, status: 409, error: `cannot roll back a proposal in status ${proposal.status}` }
  }
  const current = store.getBlock({ scopeType: proposal.scopeType, scopeId: proposal.scopeId, label: proposal.label }) ?? null
  const currentValue = current?.value ?? ''
  if (currentValue !== proposal.appliedValue) {
    if (input?.force !== true) {
      return { ok: false, status: 409, error: 'the block was edited after this proposal was applied; pass force with a note to restore the earlier value anyway' }
    }
    if (!note) return { ok: false, status: 400, error: 'a forced rollback needs a note' }
  }

  const base = safeJson(row.base_row, null)
  return store.transaction(() => {
    if (proposal.changeKind === 'create' || !base) {
      commit({
        store,
        scopeType: proposal.scopeType,
        scopeId: proposal.scopeId,
        label: proposal.label,
        action: 'delete',
        actor: 'human:rollback',
        historyAction: 'rollback',
        proposalId: id,
        at: iso,
      })
    } else {
      commit({
        store,
        scopeType: proposal.scopeType,
        scopeId: proposal.scopeId,
        label: proposal.label,
        action: 'set',
        value: base.value ?? '',
        valueLimit: base.valueLimit ?? 2000,
        position: base.position ?? 0,
        actor: 'human:rollback',
        historyAction: 'rollback',
        proposalId: id,
        at: iso,
      })
    }
    store.db.prepare(
      "UPDATE block_proposals SET status = 'rolled_back', rolled_back_at = ?, updated_at = ? WHERE id = ?",
    ).run(iso, iso, id)
    return {
      ok: true,
      status: 200,
      proposal: rowToProposal(store.db.prepare('SELECT * FROM block_proposals WHERE id = ?').get(id)),
    }
  })
}
