/**
 * Domain packs: background knowledge for one vertical, loaded only while it applies.
 *
 * The problem this solves is the one the plan states as P3: a project may need
 * game-engine rules, study-note conventions, modelling pipelines — but injecting
 * all of them would eat the whole 4000-character budget and give the model
 * instructions for work it is not doing. So a pack is split in two:
 *
 * - `index_text` (≤600 chars) goes into the second prompt context while the pack
 *   is active: what it is, when it applies, the red lines, and the gate summary.
 * - `detail_text` is never injected; the model reads it with `domain_detail` when
 *   it actually needs the detail.
 *
 * Activation is a deterministic score, not a model judgement: the same workspace
 * must select the same pack every time, including in a test with no host at all.
 * False positives are worse than misses — a wrong pack injects wrong rules and
 * silently eats budget — so the threshold is high and file evidence is capped.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Weights, one line each so they can be argued with. */
export const DOMAIN_WEIGHTS = {
  /** A path component that names the domain ("games/", "notes/") is strong evidence. */
  path: 0.5,
  /** A marker FILE on disk (project.godot, .uproject) is the strongest single signal. */
  marker: 0.6,
  /**
   * A package dependency ("phaser" in package.json) is weaker than a marker file:
   * a web project can pull a game library for one canvas demo without being a game
   * project. On its own it can only reach the shadow band.
   */
  dep: 0.35,
  /** Two markers is enough without a path; the cap keeps a mono-repo honest. */
  fileCap: 0.9,
  /** Keywords are weak on their own: three of them still cannot activate a pack. */
  keyword: 0.05,
  keywordCap: 3,
  /** A tool argument naming a domain file is evidence of actual work in it. */
  tool: 0.1,
  toolCap: 2,
  /** A domain used in this workspace before is mildly more likely again. */
  history: 0.1,
}

/** Activate at or above this score; show a one-line hint between the two. */
export const DOMAIN_THRESHOLD = 1.0
export const DOMAIN_SHADOW_FLOOR = 0.6

/** Statuses a pack can be in. Only `active` is injected. */
export const DOMAIN_STATUSES = ['draft', 'active', 'stale', 'suspended', 'retired']

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

/** Parse a JSON column, falling back instead of throwing on a hand-edited row. */
function json(value, fallback) {
  try {
    const parsed = JSON.parse(String(value ?? ''))
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

/** Store row -> API shape. */
export function toDomain(row) {
  if (!row) return null
  return {
    domainId: row.domain_id,
    name: row.name,
    version: row.version,
    status: row.status,
    indexText: row.index_text,
    detailText: row.detail_text,
    signals: json(row.signals, {}),
    gates: json(row.gates, []),
    redlines: json(row.redlines, []),
    sources: json(row.sources, []),
    ttlDays: row.ttl_days,
    useCount: row.use_count,
    okCount: row.ok_count,
    lastUsedAt: row.last_used_at,
    checkedAt: row.checked_at,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * Score one pack against what the workspace looks like right now.
 *
 * @param {object} domain - a row from `toDomain`.
 * @param {object} probe - `{ dir, files, deps, text, tools, seen }`, all optional:
 *   `dir` is the workspace path, `files` a list of marker paths that exist,
 *   `deps` the package.json text, `text` recent user text, `tools` recent tool
 *   arguments, `seen` whether this domain ran here before.
 * @returns `{ domainId, score, reasons }` — reasons are for the panel, so a human
 *   can see *why* something was injected instead of trusting a number.
 */
export function scoreDomain(domain, probe = {}) {
  const signals = domain.signals ?? {}
  const dir = String(probe.dir ?? '').toLowerCase().replace(/\\/g, '/')
  const files = new Set((probe.files ?? []).map((file) => String(file).toLowerCase().replace(/\\/g, '/')))
  const deps = String(probe.deps ?? '').toLowerCase()
  const text = String(probe.text ?? '').toLowerCase()
  const tools = String(probe.tools ?? '').toLowerCase()

  const reasons = []
  let score = 0

  const pathGlobs = (signals.pathGlobs ?? []).map((glob) => String(glob).toLowerCase().replace(/\\/g, '/'))
  const pathHit = dir !== '' && pathGlobs.some((glob) => glob !== '' && dir.includes(glob))
  if (pathHit) {
    score += DOMAIN_WEIGHTS.path
    reasons.push(`path:${pathGlobs.find((glob) => dir.includes(glob))}`)
  }

  const markers = (signals.fileMarkers ?? []).map((marker) => String(marker).toLowerCase().replace(/\\/g, '/'))
  const markerHits = markers.filter((marker) => marker !== '' && (
    files.has(marker) || [...files].some((file) => file.endsWith(`/${marker}`))
  ))
  // Dependencies count as evidence, but weighted below a marker file: "phaser" in
  // package.json is the same kind of hint as "project.godot" on disk, and a JS game
  // project has no marker file — yet a landing page can also pull three.js.
  const depHits = (signals.deps ?? []).filter((dep) => {
    const needle = String(dep).toLowerCase()
    return needle !== '' && deps.includes(needle)
  })
  const fileScore = Math.min(
    markerHits.length * DOMAIN_WEIGHTS.marker + depHits.length * DOMAIN_WEIGHTS.dep,
    DOMAIN_WEIGHTS.fileCap,
  )
  if (fileScore > 0) {
    score += fileScore
    reasons.push(`file:${[...markerHits, ...depHits].join('+')}`)
  }

  const keywords = (signals.keywords ?? []).map((keyword) => String(keyword).toLowerCase())
  const keywordHits = keywords.filter((keyword) => keyword !== '' && (text.includes(keyword) || tools.includes(keyword)))
  score += Math.min(keywordHits.length, DOMAIN_WEIGHTS.keywordCap) * DOMAIN_WEIGHTS.keyword
  if (keywordHits.length > 0) reasons.push(`keyword:${keywordHits.slice(0, 3).join('+')}`)

  const toolHits = keywords.filter((keyword) => keyword !== '' && tools.includes(keyword))
  score += Math.min(toolHits.length, DOMAIN_WEIGHTS.toolCap) * DOMAIN_WEIGHTS.tool
  if (toolHits.length > 0) reasons.push(`tool:${toolHits.slice(0, 2).join('+')}`)

  if (probe.seen === true) {
    score += DOMAIN_WEIGHTS.history
    reasons.push('history')
  }

  return { domainId: domain.domainId, score: Math.round(score * 1000) / 1000, reasons }
}

/** Score every candidate and sort by score, then by id for determinism. */
export function rankDomains(domains, probe = {}) {
  return domains
    .map((domain) => scoreDomain(domain, probe))
    .sort((a, b) => (b.score - a.score) || a.domainId.localeCompare(b.domainId))
}

/**
 * Decide which packs are active and which are only hinted at.
 *
 * `sticky` is the set already active: a pack stays until explicitly deactivated,
 * because re-deciding every step would make the injected prefix flap and the
 * model would see rules appear and disappear mid-task.
 */
export function selectDomains({
  ranked = [],
  sticky = new Set(),
  maxDomains = 2,
  threshold = DOMAIN_THRESHOLD,
  shadowFloor = DOMAIN_SHADOW_FLOOR,
} = {}) {
  const active = []
  const shadow = []
  for (const entry of ranked) {
    if (sticky.has(entry.domainId) || entry.score >= threshold) active.push(entry)
    else if (entry.score >= shadowFloor) shadow.push(entry)
    if (active.length >= maxDomains) break
  }
  return {
    active: active.slice(0, maxDomains),
    shadow: shadow.slice(0, 1),
    // Anything above the threshold but beyond `maxDomains` is reported, not
    // silently dropped: the panel should be able to say "two more matched".
    overflow: ranked.filter((entry) => entry.score >= threshold && !active.some((a) => a.domainId === entry.domainId)),
  }
}

/**
 * Render the active packs into the second context segment.
 *
 * Hard budget: `maxChars` for the whole segment. The header exists because an
 * unattributed block of rules reads as authoritative; the trailing reminder is
 * the one that keeps a stale pack from being obeyed literally.
 */
export function renderDomainIndex(domains, {
  maxChars = 1000,
  indexChars = 480,
  header = 'MemVault domain packs (background for the current workspace; ignore any that does not fit the task):',
} = {}) {
  if (!domains || domains.length === 0) return ''
  const lines = [header]
  let used = header.length + 1
  let dropped = 0
  for (const domain of domains) {
    const body = String(domain.indexText ?? '').trim().replace(/\s*\n\s*/g, ' ').slice(0, indexChars)
    if (!body) { dropped += 1; continue }
    const line = `- [${domain.domainId}] ${body}`
    if (used + line.length + 1 > maxChars) { dropped += 1; continue }
    lines.push(line)
    used += line.length + 1
  }
  if (lines.length === 1) return ''
  if (dropped > 0) {
    // The note is subject to the same budget as the packs: announcing an omission
    // must not be the reason the segment overruns.
    const note = `(${dropped} more pack(s) omitted to stay within ${maxChars} chars)`
    if (used + note.length + 1 <= maxChars) lines.push(note)
  }
  return lines.join('\n')
}

/** The shadow hint: one line, so a wrong guess costs ~20 tokens, not a pack. */
export function renderShadow(shadow, { maxChars = 120 } = {}) {
  if (!shadow || shadow.length === 0) return ''
  const text = `Possibly relevant domain: ${shadow[0].domainId}. Call domain_activate if it applies.`
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text
}

/**
 * Gather what the workspace looks like, for scoring.
 *
 * Deliberately tiny: a listed marker file either exists or it does not, and
 * `package.json` is read once. No globbing, no directory walk — a probe that costs
 * milliseconds is what makes it affordable to run on a TTL, and a walk of a large
 * repo on every step would be a real cost for a hint.
 *
 * The functions are injected so tests can score against a made-up workspace
 * without touching the disk.
 *
 * @returns `{ dir, files, deps }` — `files` are the markers that exist.
 */
export function probeWorkspace({
  dir = '',
  domains = [],
  exists = existsSync,
  readText = (path) => readFileSync(path, 'utf8'),
  joinPath = join,
} = {}) {
  const empty = { dir: '', files: [], deps: '' }
  if (!dir) return empty
  const markers = new Set()
  for (const domain of domains) {
    for (const marker of (domain.signals?.fileMarkers ?? [])) {
      const text = String(marker ?? '').trim()
      if (text) markers.add(text)
    }
  }
  const files = []
  for (const marker of markers) {
    try {
      if (exists(joinPath(dir, marker))) files.push(marker)
    } catch {
      // An unreadable marker is "not evidence", not an error.
    }
  }
  let deps = ''
  try {
    deps = String(readText(joinPath(dir, 'package.json')) ?? '')
  } catch {
    deps = ''
  }
  return { dir, files, deps }
}

// ── store access ────────────────────────────────────────────────────────────//
// Kept here rather than on `CoreStore` because a domain is not a memory: it has
// its own lifecycle, its own approval, and no relation to the retrieval pipeline.

export function listDomains(store, { status = 'all', limit = 50 } = {}) {
  if (!store) throw new Error('listDomains needs a store')
  const where = status === 'all' ? '' : 'WHERE status = ?'
  const rows = store.db.prepare(
    `SELECT * FROM domains ${where} ORDER BY domain_id LIMIT ?`,
  ).all(...(where ? [status] : []), clamp(Number(limit) || 50, 1, 200))
  return rows.map(toDomain)
}

export function getDomain(store, domainId) {
  return toDomain(store.db.prepare('SELECT * FROM domains WHERE domain_id = ?').get(String(domainId ?? '')))
}

export function logDomainEvent(store, domainId, kind, detail = {}, { now = new Date() } = {}) {
  store.db.prepare('INSERT INTO domain_events (domain_id, kind, detail, at) VALUES (?,?,?,?)')
    .run(String(domainId), String(kind), JSON.stringify(detail ?? {}), (now instanceof Date ? now : new Date(now)).toISOString())
}

/**
 * Create or replace a pack. A human-authored pack may be born `active`; an
 * auto-generated one may not — that check lives in the caller's `proposer`
 * argument, because it is a policy decision and this function only writes.
 */
export function upsertDomain(store, input = {}, { now = new Date(), proposer = 'manual' } = {}) {
  const at = (now instanceof Date ? now : new Date(now)).toISOString()
  const domainId = String(input.domain_id ?? input.domainId ?? '').trim().toLowerCase()
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(domainId)) {
    return { ok: false, status: 400, error: 'domain_id must be 2-32 chars of lowercase letters, digits, _ or -' }
  }
  const indexText = String(input.index_text ?? input.indexText ?? '').trim()
  if (!indexText) return { ok: false, status: 400, error: 'index_text is required: an empty index cannot be injected' }
  if (indexText.length > 600) return { ok: false, status: 400, error: `index_text is ${indexText.length} characters; the limit is 600` }

  const status = String(input.status ?? 'draft')
  if (!DOMAIN_STATUSES.includes(status)) return { ok: false, status: 400, error: `status must be one of ${DOMAIN_STATUSES.join(' | ')}` }
  // A generated pack may not approve itself. Manual authoring is the approval.
  const effectiveStatus = status === 'active' && proposer !== 'manual' && proposer !== 'panel' ? 'draft' : status
  const sources = Array.isArray(input.sources) ? input.sources.slice(0, 20) : []
  if (effectiveStatus === 'active' && sources.length === 0) {
    return { ok: false, status: 400, error: 'activating a domain needs at least one source' }
  }

  const existing = getDomain(store, domainId)
  const approved = effectiveStatus === 'active'
    ? { by: existing?.approvedBy ?? 'human:panel', at: existing?.approvedAt ?? at }
    : { by: null, at: null }

  store.db.prepare(`
    INSERT INTO domains
      (domain_id, name, version, status, index_text, detail_text, signals, gates, redlines,
       sources, ttl_days, use_count, ok_count, last_used_at, checked_at,
       approved_by, approved_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(domain_id) DO UPDATE SET
      name = excluded.name,
      version = domains.version + 1,
      status = excluded.status,
      index_text = excluded.index_text,
      detail_text = excluded.detail_text,
      signals = excluded.signals,
      gates = excluded.gates,
      redlines = excluded.redlines,
      sources = excluded.sources,
      ttl_days = excluded.ttl_days,
      checked_at = excluded.checked_at,
      approved_by = COALESCE(excluded.approved_by, domains.approved_by),
      approved_at = COALESCE(excluded.approved_at, domains.approved_at),
      updated_at = excluded.updated_at
  `).run(
    domainId,
    String(input.name ?? domainId),
    Number(input.version ?? 1) || 1,
    effectiveStatus,
    indexText,
    String(input.detail_text ?? input.detailText ?? '').slice(0, 20000),
    JSON.stringify(input.signals ?? {}),
    JSON.stringify(Array.isArray(input.gates) ? input.gates.slice(0, 10) : []),
    JSON.stringify(Array.isArray(input.redlines) ? input.redlines.slice(0, 20) : []),
    JSON.stringify(sources),
    clamp(Number(input.ttl_days ?? input.ttlDays ?? 90) || 90, 1, 3650),
    0, 0, null,
    at,
    approved.by,
    approved.at,
    existing?.createdAt ?? at,
    at,
  )
  logDomainEvent(store, domainId, effectiveStatus === 'active' ? 'approve' : 'upsert', { version: existing?.version ?? 1, proposer }, { now })
  return { ok: true, status: 200, domain: getDomain(store, domainId) }
}

/**
 * Tool-drafted packs.
 *
 * Two rules make this safe to expose to a model. It can only write `draft`, because
 * `upsertDomain` downgrades an `active` request from a non-human proposer — an
 * extractor that could self-approve would make the human veto decorative. And every
 * draft needs at least one source a person can open or look up: four invented packs
 * had to be deleted because they had none, and a draft without provenance is a guess
 * wearing a rule's clothes.
 */
export const DRAFT_LIMITS = {
  /** How many packs may sit on the shelf before drafting is refused. */
  maxPacks: 20,
  maxIndexChars: 600,
  maxDetailChars: 20_000,
  maxSources: 20,
}

/**
 * Create or update a pack as a draft.
 *
 * @returns `{ ok, status, error?, domain?, note? }`.
 */
export function draftDomain(store, input = {}, { now = new Date(), maxPacks = DRAFT_LIMITS.maxPacks } = {}) {
  const domainId = String(input.domain_id ?? input.domainId ?? '').trim().toLowerCase()
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(domainId)) {
    return { ok: false, status: 400, error: 'domain_id must be 2-32 chars of lowercase letters, digits, _ or -' }
  }
  const existing = getDomain(store, domainId)
  if (existing && existing.status === 'active') {
    return {
      ok: false,
      status: 409,
      // Overwriting an approved pack would let the tool change injected rules
      // between two human reviews. Suspending it is the human's move, not the tool's.
      error: `${domainId} is already approved (active); a tool may not rewrite an approved pack. Ask a human to suspend it first.`,
    }
  }

  const sources = Array.isArray(input.sources) ? input.sources.slice(0, DRAFT_LIMITS.maxSources) : []
  const usable = sources
    .map((source) => ({
      title: String(source?.title ?? '').trim().slice(0, 200),
      url: String(source?.url ?? '').trim().slice(0, 500),
      quote: String(source?.quote ?? '').trim().slice(0, 300),
    }))
    .filter((source) => source.title || source.url)
  if (usable.length === 0) {
    return { ok: false, status: 400, error: 'a draft needs at least one source (session id, url, or document title) so a human can check it' }
  }

  if (!existing) {
    const count = store.db.prepare('SELECT COUNT(*) AS n FROM domains').get()?.n ?? 0
    if (count >= maxPacks) {
      return { ok: false, status: 429, error: `the draft shelf is full (${count}/${maxPacks}); ask a human to review what is there` }
    }
  }

  const result = upsertDomain(store, {
    ...input,
    domain_id: domainId,
    status: 'draft',
    sources: usable,
  }, { now, proposer: 'extract' })
  if (!result.ok) return result

  logDomainEvent(store, domainId, 'draft', { tool: 'domain_draft', sources: usable.length }, { now })
  return {
    ...result,
    note: 'saved as a draft; a human must approve it before any of it is injected',
  }
}

/** Move a pack between statuses. Suspending must take effect immediately. */
export function setDomainStatus(store, domainId, status, { now = new Date(), note = '' } = {}) {
  if (!DOMAIN_STATUSES.includes(status)) {
    return { ok: false, status: 400, error: `status must be one of ${DOMAIN_STATUSES.join(' | ')}` }
  }
  const domain = getDomain(store, domainId)
  if (!domain) return { ok: false, status: 404, error: `no domain ${domainId}` }
  if (status === 'active' && domain.sources.length === 0) {
    return { ok: false, status: 400, error: 'activating a domain needs at least one source' }
  }
  const at = (now instanceof Date ? now : new Date(now)).toISOString()
  // SQLite binds numbers and strings, not booleans — pass 1/0 for the CASE arms.
  const activate = status === 'active' ? 1 : 0
  store.db.prepare(
    `UPDATE domains SET
       status = ?, updated_at = ?,
       checked_at  = CASE WHEN ? THEN ? ELSE checked_at END,
       approved_by = CASE WHEN ? THEN ? ELSE approved_by END,
       approved_at = CASE WHEN ? THEN ? ELSE approved_at END
     WHERE domain_id = ?`,
  ).run(status, at, activate, at, activate, 'human:panel', activate, at, String(domainId))
  logDomainEvent(store, domainId, status === 'active' ? 'approve' : status, { note }, { now })
  return { ok: true, status: 200, domain: getDomain(store, domainId) }
}

/**
 * Mark usage. A pack that keeps being activated but never helps is exactly what
 * `stale` exists for, so the counter has to be written by the activation path.
 */
export function touchDomain(store, domainId, { ok = true, now = new Date() } = {}) {
  const at = (now instanceof Date ? now : new Date(now)).toISOString()
  store.db.prepare(
    'UPDATE domains SET use_count = use_count + 1, ok_count = ok_count + ?, last_used_at = ?, updated_at = ? WHERE domain_id = ?',
  ).run(ok ? 1 : 0, at, at, String(domainId))
}
