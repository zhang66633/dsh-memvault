/**
 * The tacit-knowledge channel: six classes, its own prompt, its own budget.
 *
 * Why a second pipeline instead of widening the fact extractor: that prompt asks
 * for "long-term facts about the user", and pointing it at assistant prose and tool
 * traffic produced rows like 「智能体运行在 DSH 上」 — a real regression recorded in
 * DEVLOG §46. The classes this file collects are different in kind: reasons,
 * contracts, failure modes, couplings, fix paths, habits. They need their own
 * instructions, their own character budget, and their own table.
 *
 * Storage rides on `memories` (so FTS, vectors, RRF and supersede are reused) with a
 * 1:1 side row in `knowledge` that carries the class, the scope level and the
 * counters the flywheel needs.
 */
import { knowledgeDedupeKey } from './store.js'

export { knowledgeDedupeKey } from './store.js'

/** The six classes, spelled exactly as the taxonomy in the design doc. */
export const KNOWLEDGE_KINDS = ['rationale', 'contract', 'failure', 'dependency', 'solution', 'persona']

/** Scope levels a piece of knowledge can claim. */
export const KNOWLEDGE_LEVELS = ['global', 'domain', 'project']

/** Which classes may ever be promoted into the always-injected block. */
export const PROMOTABLE_KINDS = ['contract', 'persona']

/**
 * The prompt.
 *
 * Written as an instruction about **evidence**, not about summarising: the failure
 * mode of every extraction prompt is a fluent paraphrase that reads like knowledge
 * and carries none. Hence the explicit "quote the sentence you relied on" and the
 * ban on general programming truths (`K_world`), which the model already has and
 * which would flood the store.
 */
export const DEFAULT_KNOWLEDGE_PROMPT = [
  'You extract TACIT ENGINEERING KNOWLEDGE from one development transcript.',
  'Output format is strict: your ENTIRE answer is one JSON array that starts with [ and ends with ].',
  'Do not write reasoning, analysis, headings, markdown fences, or any text before or after the array.',
  'Each item:',
  '{"kind":"rationale|contract|failure|dependency|solution|persona",',
  ' "text":"one sentence, self-contained, in the language of the transcript",',
  ' "scope":"global|domain|project", "domain":"short tag or empty",',
  ' "confidence":0.0-1.0, "quote":"the transcript sentence you relied on"}',
  '',
  'Rules:',
  '- rationale: WHY something is done this way (motive, trade-off, historical constraint).',
  '- contract: an implicit contract or default behaviour invisible in the code.',
  '- failure: a failure mode and its root cause, including silent failures ("looks fine but does nothing").',
  '- dependency: a coupling across files/layers/toolchains that is not written down.',
  '- solution: how a problem was located, verified or fixed, in a way a later reader can repeat.',
  '- persona: a stable working habit or preference of THIS developer.',
  '- Skip anything true of programming in general (K_world): no framework tutorials, no language basics.',
  '- Skip speculation. If the transcript does not state why, do not invent a why.',
  '- "quote" must be copied verbatim from the transcript and at least 20 characters.',
  '- Prefer 0 items over a weak item.',
  'Return [] when the transcript contains no such knowledge.',
].join('\n')

/**
 * Promotion thresholds shared by candidate selection and panel statistics so
 * "eligible" can never drift from what promotion will actually nominate.
 */
export const PROMOTION_LIMITS = {
  minConfidence: 0.8,
  minEvidence: 2,
  minSessions: 2,
  minUsed: 1,
  maxRefuted: 0,
  perRun: 3,
  labelPrefix: 'learned-',
  maxBlockChars: 6000,
}

/**
 * Find knowledge that satisfies every promotion threshold.
 *
 * A rejected, expired or rolled-back proposal no longer consumes the row's one
 * promotion slot: the next pass may nominate a fresh proposal. Pending/stale/
 * approved/applied proposals still block automatic re-nomination.
 */
export function findPromotionCandidates(store, limits = {}) {
  const config = { ...PROMOTION_LIMITS, ...limits }
  const kinds = (config.kinds ?? PROMOTABLE_KINDS).filter((kind) => PROMOTABLE_KINDS.includes(kind))
  if (kinds.length === 0) return []
  const at = config.now instanceof Date ? config.now : new Date(config.now ?? Date.now())
  const iso = at.toISOString()
  const sql = `
    SELECT k.memory_id, k.kind, k.confidence, k.used_count, k.refuted_count,
           k.proposal_id,
           m.text AS text,
           MIN(NULLIF(e.session_id, '')) AS session_id,
           COUNT(e.id) AS evidence_count,
           COUNT(DISTINCT NULLIF(e.session_id, '')) AS session_count
      FROM knowledge k
      JOIN memories m ON m.id = k.memory_id
      LEFT JOIN knowledge_evidence e ON e.memory_id = k.memory_id
     WHERE k.status = 'active'
       AND k.refuted_count <= ?
       AND k.confidence >= ?
       AND k.used_count >= ?
       AND k.kind IN (${kinds.map(() => '?').join(',')})
       AND (
         k.promoted_at IS NULL
         OR EXISTS (
           SELECT 1 FROM block_proposals p
            WHERE p.id = k.proposal_id
              AND (
                p.status IN ('rejected', 'expired', 'rolled_back')
                OR (p.status = 'pending' AND p.expires_at <= ?)
              )
         )
       )
     GROUP BY k.memory_id
    HAVING evidence_count >= ? AND session_count >= ?
     ORDER BY k.confidence DESC, k.used_count DESC
  `
  const params = [
    config.maxRefuted,
    config.minConfidence,
    config.minUsed,
    ...kinds,
    iso,
    config.minEvidence,
    config.minSessions,
  ]
  if (config.countAll !== true) params.push(config.perRun)
  return store.db.prepare(`${sql}${config.countAll === true ? '' : ' LIMIT ?'}`).all(...params)
}

/**
 * Keep only the event kinds the knowledge channel reads.
 *
 * A guard rather than a filter of convenience: the first caller passed a count where
 * an array was expected, and the resulting throw was swallowed, so the channel looked
 * like "nothing to extract" for hours. Non-arrays are answered with an empty list and
 * the caller reports a skip.
 */
export function knowledgeEvents(events) {
  if (!Array.isArray(events)) return []
  const wanted = new Set(['user/message', 'assistant/message', 'tool/call', 'tool/result'])
  return events.filter((event) => wanted.has(event?.type))
}

/**
 * Default floor for the knowledge transcript.
 *
 * Higher than the fact channel's 40 characters because this channel reads assistant
 * prose and tool traffic: a window with 40 characters of user text ("继续") can hold
 * thousands of characters of reasoning, and those are the only place reasons, dead
 * ends and failure modes are written down.
 */
export const KNOWLEDGE_MIN_CHARS = 200

/**
 * Should the knowledge channel run for this window?
 *
 * Split out as a pure decision because the first version was gated by the FACT
 * channel's early return: a short user message skipped the whole window, so the
 * channel saw three days of traffic and captured nothing.
 *
 * @returns { run, reason }.
 */
export function shouldRunKnowledge({ knowledgeText = '', settings = {} } = {}) {
  if (settings.enabled === false) return { run: false, reason: 'disabled' }
  const floor = Number.isFinite(settings.minChars) ? settings.minChars : KNOWLEDGE_MIN_CHARS
  const size = String(knowledgeText ?? '').replace(/\s/g, '').length
  if (size === 0) return { run: false, reason: 'no transcript' }
  if (size < floor) return { run: false, reason: `transcript below ${floor} characters` }
  return { run: true, reason: null }
}

const normalizeKind = (value) => {
  const kind = String(value ?? '').trim().toLowerCase()
  return KNOWLEDGE_KINDS.includes(kind) ? kind : null
}

/**
 * Parse a model answer into knowledge items.
 *
 * Strict on purpose: `parseFactsStrict` in `extract.js` already learned that a
 * permissive parser turns a malformed answer into zero items silently, which reads
 * exactly like "nothing to extract" in the diagnostics.
 *
 * @returns `Array<{kind, text, scope, domain, confidence, quote}>`; empty array is
 *   a valid answer, a non-array is an error.
 */
export function parseKnowledgeItems(value) {
  let parsed = value
  if (typeof value === 'string') {
    const text = value.trim()
    if (text === '') return []
    const tryParse = (candidate) => {
      try { return JSON.parse(candidate) } catch { return undefined }
    }
    const unwrap = (candidate) => {
      if (Array.isArray(candidate)) return candidate
      if (candidate && typeof candidate === 'object' && Array.isArray(candidate.items)) return candidate.items
      return null
    }
    // Models wrap JSON in a fenced block, prefix it with a sentence, or answer with
    // `{"items": [...]}`. None of those is a reason to lose the whole window: try the
    // fenced body, then the first bracketed array, then fail loudly. The comment above
    // warns against a permissive parser; this is tolerant about *wrapping*, and still
    // strict about the shape of each item.
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const body = fenced ? fenced[1].trim() : text
    let candidate = unwrap(tryParse(body))
    if (!candidate) {
      const start = body.indexOf('[')
      const end = body.lastIndexOf(']')
      if (start >= 0 && end > start) candidate = unwrap(tryParse(body.slice(start, end + 1)))
    }
    if (!candidate) {
      throw new Error(`knowledge extraction returned no JSON array (answer starts: ${body.slice(0, 60).replace(/\s+/g, ' ')})`)
    }
    parsed = candidate
  }
  if (parsed === null || parsed === undefined) return []
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray(parsed.items) ? parsed.items : null)
  if (!list) throw new Error('knowledge extraction must return a JSON array')
  const items = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const kind = normalizeKind(raw.kind)
    const text = String(raw.text ?? '').trim()
    if (!kind || text.length < 8 || text.length > 600) continue
    const scope = KNOWLEDGE_LEVELS.includes(String(raw.scope ?? '').toLowerCase())
      ? String(raw.scope).toLowerCase()
      : 'project'
    const confidence = Number.isFinite(Number(raw.confidence))
      ? Math.max(0, Math.min(1, Number(raw.confidence)))
      : 0.5
    items.push({
      kind,
      text,
      scope,
      domain: String(raw.domain ?? '').trim().slice(0, 40).toLowerCase(),
      confidence,
      quote: String(raw.quote ?? '').trim().slice(0, 280),
    })
  }
  return items.slice(0, 20)
}

/** Chat-completions extractor with the knowledge prompt. */
export class LLMKnowledgeExtractor {
  constructor(client, { prompt = DEFAULT_KNOWLEDGE_PROMPT } = {}) {
    this.client = client
    this.prompt = prompt
  }

  async extract(messages) {
    const transcript = messages.map((message) => String(message?.content ?? '')).join('\n\n').trim()
    if (!transcript) return []
    const answer = await this.client.complete([
      { role: 'system', content: this.prompt },
      { role: 'user', content: transcript },
    ])
    try {
      return parseKnowledgeItems(answer)
    } catch (first) {
      // Reasoning models answer this prompt by thinking out loud and putting the
      // array, if any, somewhere in the middle. One repair call is cheaper than
      // losing the window — and cheaper than a human wondering why nothing happens.
      const repaired = await this.client.complete([
        {
          role: 'system',
          content: 'Convert the draft below into a single JSON array of knowledge items. '
            + 'Output only the array: it must start with [ and end with ]. No prose.',
        },
        { role: 'user', content: String(answer).slice(0, 6000) },
      ])
      return parseKnowledgeItems(repaired)
    }
  }
}

/**
 * Deterministic fallback.
 *
 * Cannot classify well and does not pretend to: it only fires on explicit markers
 * and returns nothing otherwise. Its job is to keep the channel exercisable without
 * a key (and in tests), not to be a substitute for the model.
 */
export class RuleKnowledgeExtractor {
  constructor({ maxItems = 5 } = {}) {
    this.maxItems = maxItems
  }

  extract(messages) {
    const text = messages.map((message) => String(message?.content ?? '')).join('\n')
    const rules = [
      { kind: 'rationale', re: /(因为|原因是|之所以|because)\s*([^。\n]{8,120})/i },
      { kind: 'failure', re: /(报错|失败|踩坑|不生效|静默失效|silently|silent failure)[：:\s]*([^。\n]{8,120})/i },
      { kind: 'contract', re: /(必须先|必须|禁止|不要用|不能)([^。\n]{6,120})/i },
      { kind: 'solution', re: /(解决办法|修复方式|改用|workaround|固定下来)[：:\s]*([^。\n]{6,120})/i },
      { kind: 'persona', re: /(我习惯|我的偏好|我通常|prefer to)([^。\n]{6,120})/i },
    ]
    const items = []
    for (const rule of rules) {
      const match = text.match(rule.re)
      if (!match) continue
      const sentence = String(match[0]).trim()
      items.push({
        kind: rule.kind,
        text: sentence.slice(0, 300),
        scope: 'project',
        domain: '',
        confidence: 0.45,
        quote: sentence.slice(0, 280),
      })
      if (items.length >= this.maxItems) break
    }
    return items
  }
}

/**
 * Write knowledge items: one memory row plus one side row plus its evidence.
 *
 * `memories` carries the text (so retrieval works unchanged); `knowledge` carries
 * the class and the counters; `knowledge_evidence` carries the sentence the model
 * relied on, so a later reviewer can judge the claim instead of trusting a score.
 *
 * Duplicate handling is by `dedupe_key` within `(scope_level, domain)`: the same
 * insight noticed again is not a second row, it is stronger evidence for the first.
 */
export function rememberKnowledge(store, {
  items = [],
  scope = {},
  sessionId = '',
  seq = null,
  origin = 'extract',
  actor = 'knowledge',
} = {}) {
  const summary = { added: 0, duplicated: 0, skipped: 0, ids: [], errors: [] }
  if (!store) throw new Error('rememberKnowledge needs a store')
  for (const raw of items) {
    try {
      const kind = String(raw?.kind ?? '').trim().toLowerCase()
      if (!KNOWLEDGE_KINDS.includes(kind)) throw new Error(`invalid knowledge kind: ${kind || '(empty)'}`)
      const level = String(raw?.scope ?? '').trim().toLowerCase()
      if (!KNOWLEDGE_LEVELS.includes(level)) throw new Error(`invalid knowledge scope: ${level || '(empty)'}`)
      const text = String(raw?.text ?? '').trim()
      if (!text) throw new Error('knowledge text is required')
      const confidence = Number.isFinite(Number(raw?.confidence))
        ? Math.max(0, Math.min(1, Number(raw.confidence)))
        : 0.5
      const item = {
        kind,
        scope: level,
        text,
        confidence,
        domain: level === 'domain' ? String(raw?.domain ?? '').trim().slice(0, 40).toLowerCase() : '',
        quote: String(raw?.quote ?? '').trim().slice(0, 280),
      }
      const dedupeKey = knowledgeDedupeKey(kind, text, scope)
      const domain = item.domain
      const at = new Date().toISOString()

      // One item is one transaction: a side-row/evidence failure must not leave a
      // searchable memory behind. Reentrant transactions join an outer caller.
      let outcome
      store.transaction(() => {
        const existing = store.db.prepare(
          'SELECT * FROM knowledge WHERE scope_level = ? AND domain = ? AND dedupe_key = ?',
        ).get(level, domain, dedupeKey)
        if (existing) {
          store.db.prepare(
            'UPDATE knowledge SET confidence = MAX(confidence, ?), updated_at = ? WHERE memory_id = ?',
          ).run(confidence, at, existing.memory_id)
          addEvidence(store, existing.memory_id, item, { sessionId, seq })
          outcome = { duplicated: true, id: existing.memory_id }
          return
        }
        const memory = store.addMemory({
          userId: scope.userId ?? null,
          agentId: scope.agentId ?? null,
          runId: scope.runId ?? null,
          text,
          // Coarse bucket on purpose: `memory_type` is a three-value CHECK from v1,
          // and `knowledge.kind` is the real axis.
          type: 'agent',
          metadata: { knowledge: kind, scopeLevel: level, domain },
          origin,
          confidence,
          actor,
        })
        store.db.prepare(`
          INSERT INTO knowledge (memory_id, kind, scope_level, domain, dedupe_key, confidence,
                                 status, created_at, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?)
        `).run(
          memory.id, kind, level, domain, dedupeKey, confidence,
          confidence >= 0.6 ? 'active' : 'proposed',
          at, at,
        )
        addEvidence(store, memory.id, item, { sessionId, seq })
        outcome = { duplicated: false, id: memory.id }
      })
      if (outcome.duplicated) summary.duplicated += 1
      else summary.added += 1
      summary.ids.push(outcome.id)
    } catch (error) {
      summary.errors.push(`${raw?.kind ?? 'unknown'}: ${error?.message ?? String(error)}`)
      summary.skipped += 1
    }
  }
  return summary
}

function addEvidence(store, memoryId, item, { sessionId, seq }) {
  if (!item.quote) return
  store.db.prepare(`
    INSERT INTO knowledge_evidence (memory_id, source_kind, session_id, seq, tool_name, excerpt, weight, captured_at)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(memoryId, 'turn', String(sessionId ?? ''), seq ?? null, '', item.quote.slice(0, 280), 1, new Date().toISOString())
}

/**
 * Health of the knowledge plane, for the panel.
 *
 * Every number here is computed from rows that already exist: no new counters were
 * introduced for the panel, because a metric that needs its own bookkeeping drifts.
 */
export function knowledgeStats(store, { now = Date.now(), retrievalDays = 7 } = {}) {
  if (!store) throw new Error('knowledgeStats needs a store')
  const byKind = store.db.prepare(`
    SELECT kind,
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
           SUM(CASE WHEN status = 'proposed' THEN 1 ELSE 0 END) AS proposed,
           SUM(CASE WHEN status IN ('stale','retired') THEN 1 ELSE 0 END) AS retired,
           SUM(used_count) AS used,
           SUM(refuted_count) AS refuted
      FROM knowledge GROUP BY kind ORDER BY kind
  `).all()
  const evidence = store.db.prepare('SELECT COUNT(*) AS n FROM knowledge_evidence').get()?.n ?? 0
  const promotions = store.db.prepare(
    "SELECT COUNT(*) AS n FROM knowledge WHERE promoted_at IS NOT NULL",
  ).get()?.n ?? 0
  const eligible = findPromotionCandidates(store, { countAll: true, now: new Date(now) }).length

  const since = new Date(now - retrievalDays * 24 * 3600_000).toISOString()
  const retrieval = store.db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(hit) AS hits,
           SUM(injected) AS injected,
           SUM(CASE WHEN answerable = 1 THEN 1 ELSE 0 END) AS answerable,
           SUM(CASE WHEN answerable = 0 THEN 1 ELSE 0 END) AS refused
      FROM retrievals WHERE at >= ?
  `).get(since) ?? { total: 0, hits: 0, injected: 0, answerable: 0, refused: 0 }

  return {
    kinds: byKind.map((row) => ({
      kind: row.kind,
      total: row.total,
      active: row.active ?? 0,
      proposed: row.proposed ?? 0,
      retired: row.retired ?? 0,
      used: row.used ?? 0,
      refuted: row.refuted ?? 0,
    })),
    evidence,
    promotions,
    eligible,
    retrievals: {
      days: retrievalDays,
      total: retrieval.total ?? 0,
      hits: retrieval.hits ?? 0,
      injected: retrieval.injected ?? 0,
      answerable: retrieval.answerable ?? 0,
      refused: retrieval.refused ?? 0,
      hitRate: retrieval.total > 0 ? Math.round(((retrieval.hits ?? 0) / retrieval.total) * 1000) / 1000 : null,
    },
  }
}
