/**
 * The domain half of the plugin: activation state, the second context segment,
 * and the three tools the model uses to ask about a pack.
 *
 * Kept out of `index.js` on purpose. `index.js` is already the wiring for four
 * other halves; a domain plane that decides what to inject every ten seconds
 * deserves its own file with its own tests, and `domain.js` stays pure.
 */
import { createHash } from 'node:crypto'
import { draftDomain, DRAFT_LIMITS } from './domain.js'
import {
  DOMAIN_THRESHOLD,
  getDomain,
  listDomains,
  logDomainEvent,
  probeWorkspace,
  rankDomains,
  renderDomainIndex,
  renderShadow,
  selectDomains,
  touchDomain,
} from './domain.js'
import {
  DEFAULT_GATED_TOOLS,
  evaluateEvidence,
  gateKey,
  openGates,
  renderGateNotice,
} from './gate.js'

/**
 * Process-local activation state.
 *
 * `active` is sticky for the lifetime of the host, not per session: the injected
 * segment is a KV-cache prefix, and a pack appearing and disappearing mid-task is
 * worse than a pack that lingers. Deactivating is explicit (`domain_deactivate`).
 */
export function createDomainState() {
  return {
    active: new Set(),
    suppressed: new Set(),
    shadow: [],
    reasons: new Map(),
    lastProbeAt: 0,
    probe: { dir: '', files: [], deps: '' },
    lastText: '',
    lastScoreAt: 0,
    // Gates the guard must refuse on, refreshed with the segment. `passed` is
    // keyed by pack version, so editing a pack voids the evidence gathered for the
    // old version — the rule changed, so the research has to be redone.
    openGates: [],
    passed: new Set(),
    passedAt: new Map(),
  }
}

/**
 * Recent signals, kept as a tiny ring because scoring only needs the tail.
 *
 * The alternative — rescanning the event buffer — costs more as a session grows,
 * and the useful evidence is always "what has been said or touched lately".
 */
export function createSignalRing({ maxChars = 2000 } = {}) {
  let text = ''
  let tools = ''
  return {
    pushUser(value) {
      text = `${text}\n${String(value ?? '')}`.slice(-maxChars)
    },
    pushTool(value) {
      tools = `${tools}\n${String(value ?? '')}`.slice(-maxChars)
    },
    snapshot() {
      return { text, tools }
    },
  }
}

/**
 * Decide the segment text for this step.
 *
 * Order: probe (cached), rank the human-approved packs, keep the sticky ones,
 * render. A pack that is not `active` is never injected: automatic generation may
 * only create a `draft`, because an unapproved pack is a guess wearing the clothes
 * of a rule.
 *
 * @returns `{ text, active, shadow, reasons, probe, ranked }`.
 */
export function computeDomainSegment({
  store,
  state,
  settings,
  signals,
  now = Date.now(),
  probe = probeWorkspace,
} = {}) {
  const config = settings ?? {}
  const empty = { text: '', active: [], shadow: [], reasons: [], probe: state?.probe ?? { dir: '', files: [], deps: '' }, ranked: [] }
  if (!store) return empty

  const listed = listDomains(store, { status: 'active' })
  const packs = listed.filter((pack) => {
    const checkedAt = Date.parse(pack.checkedAt ?? '')
    if (!Number.isFinite(checkedAt) || !(pack.ttlDays > 0) || now - checkedAt <= pack.ttlDays * 24 * 3600_000) return true
    store.db.prepare("UPDATE domains SET status = 'stale', updated_at = ? WHERE domain_id = ? AND status = 'active'")
      .run(new Date(now).toISOString(), pack.domainId)
    logDomainEvent(store, pack.domainId, 'stale', { reason: 'ttl', ttlDays: pack.ttlDays }, { now: new Date(now) })
    return false
  })
  if (packs.length === 0) {
    state.active.clear()
    state.shadow = []
    state.reasons.clear()
    state.passed.clear()
    state.passedAt.clear()
    state.openGates = []
    return empty
  }

  if (now - (state.lastProbeAt ?? 0) >= (config.refreshMs ?? 10_000) || state.probe.dir !== (config.probeDir ?? '')) {
    state.probe = probe({ dir: config.probeDir ?? '', domains: packs })
    state.lastProbeAt = now
  }

  const ranked = rankDomains(packs, {
    dir: state.probe.dir,
    files: state.probe.files,
    deps: state.probe.deps,
    text: signals?.text ?? '',
    tools: signals?.tools ?? '',
    seen: false,
  }).filter((entry) => !state.suppressed.has(entry.domainId))
  const picked = selectDomains({
    ranked,
    sticky: state.active,
    maxDomains: config.maxDomains ?? 2,
    threshold: config.threshold ?? DOMAIN_THRESHOLD,
  })

  // Sticky entries stay even when the probe no longer matches; freshly scored ones
  // are recorded so the panel can say why this pack is in the prompt.
  const activeIds = new Set(picked.active.map((entry) => entry.domainId))
  for (const id of [...state.active]) if (!activeIds.has(id)) state.active.delete(id)
  for (const entry of picked.active) {
    if (!state.active.has(entry.domainId)) {
      state.active.add(entry.domainId)
      state.reasons.set(entry.domainId, entry.reasons)
      logDomainEvent(store, entry.domainId, 'activate', { reasons: entry.reasons, score: entry.score })

      try { touchDomain(store, entry.domainId) } catch { /* usage counting is advisory */ }
    } else if (!state.reasons.has(entry.domainId)) {
      state.reasons.set(entry.domainId, entry.reasons)
    }
  }
  state.shadow = picked.shadow

  const active = picked.active
    .map((entry) => getDomain(store, entry.domainId))
    .filter(Boolean)

  // Gates are computed here, with the same active set, so the guard and the
  // injected notice can never disagree about what is open.
  const gateConfig = config.gate ?? {}
  const maxAgeHours = Number.isFinite(Number(gateConfig.maxAgeHours)) ? Number(gateConfig.maxAgeHours) : 24
  for (const [key, verifiedAt] of state.passedAt) {
    if (now - verifiedAt > maxAgeHours * 3600_000) {
      state.passed.delete(key)
      state.passedAt.delete(key)
    }
  }
  const gates = gateConfig.enabled === false
    ? []
    : openGates(active, state.passed)
  state.openGates = gates

  const parts = [
    renderDomainIndex(active, {
      maxChars: config.maxChars ?? 1000,
      indexChars: config.indexChars ?? 480,
    }),
    renderShadow(picked.shadow),
    renderGateNotice(gates, { maxChars: gateConfig.noticeChars ?? 240 }),
  ].filter(Boolean)

  // The drafting hint deliberately rides the domain segment rather than the core
  // block: it is about a capability of this plane, it must disappear when the plane
  // is empty (an install with no packs keeps a byte-identical injection), and it
  // would be a lie once the shelf is full.
  if (parts.length > 0 && config.draftHint !== false) {
    const totalPacks = store.db.prepare('SELECT COUNT(*) AS n FROM domains').get()?.n ?? 0
    if (totalPacks < (config.maxPacks ?? 20)) {
      parts.push('若发现可复用的新领域，可用 domain_draft 起草（草稿不会注入，需人工批准）。')
    }
  }

  const text = parts.join('\n')

  return {
    text,
    active: picked.active,
    shadow: picked.shadow,
    reasons: picked.active.map((entry) => ({ domainId: entry.domainId, score: entry.score, reasons: entry.reasons })),
    probe: state.probe,
    ranked,
  }
}

/** Model-facing JSON: one text block carrying the result object. */
const jsonOutput = (schema) => ({
  schema,
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
})

function domainIdArg(args) {
  const value = args?.domain_id
  if (typeof value !== 'string' || value.trim() === '') throw new Error('domain_id is required')
  if (value.length > 32) throw new Error('domain_id is longer than 32 characters')
  return value
}

function stringArg(args, name, { required = false, max = 1000 } = {}) {
  const value = args?.[name]
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name} is required`)
    return null
  }
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  if (required && value.trim() === '') throw new Error(`${name} is required`)
  if (value.length > max) throw new Error(`${name} is longer than ${max} characters`)
  return value
}

function stringArrayArg(args, name, { maxItems = 20, maxItemChars = 100 } = {}) {
  const value = args?.[name]
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > maxItems
    || value.some((item) => typeof item !== 'string' || item.length > maxItemChars)) {
    throw new Error(`${name} must be an array of at most ${maxItems} strings up to ${maxItemChars} characters`)
  }
  return value
}

const ACTIVATE_PARAMETERS = {
  type: 'object',
  properties: {
    domain_id: { type: 'string', description: 'Pack id, e.g. "game". Must already exist and be approved (status active).' },
    reason: { type: 'string', description: 'Why this pack applies to the current task.' },
  },
  required: ['domain_id'],
  additionalProperties: false,
}

const DEACTIVATE_PARAMETERS = {
  type: 'object',
  properties: {
    domain_id: { type: 'string', description: 'Pack id to stop injecting.' },
  },
  required: ['domain_id'],
  additionalProperties: false,
}

const DETAIL_PARAMETERS = {
  type: 'object',
  properties: {
    domain_id: { type: 'string', description: 'Pack id whose detail to read.' },
  },
  required: ['domain_id'],
  additionalProperties: false,
}

/**
 * Build the three domain tools.
 *
 * `domain_detail` is the only way detail reaches the model: injecting it would
 * make every active pack pay its full length on every step, and the point of the
 * split is that most steps do not need it.
 */
export function buildDomainTools({ store, state, detailChars = 2500, config = {}, invalidate = null } = {}) {
  if (!store) throw new Error('a store is required for the domain tools')
  const stateFor = (exec) => typeof state === 'function' ? state(exec) : state
  const changed = (exec) => invalidate?.(exec)

  const activate = {
    name: 'domain_activate',
    description: 'Load a vertical domain pack (background rules for a kind of work: games, study, modelling, …) '
      + 'into the current context. Use it when the user starts work in a domain that was hinted at but not loaded. '
      + 'Only approved packs can be activated.',
    parameters: ACTIVATE_PARAMETERS,
    output: jsonOutput({
      type: 'object',
      properties: {
        active: { type: 'array', items: { type: 'string' } },
        index: { type: 'string' },
      },
      additionalProperties: false,
    }),
    async execute(args, exec) {
      domainIdArg(args)
      const currentState = stateFor(exec)
      const domain = getDomain(store, args.domain_id)
      if (!domain) throw new Error(`domain_activate: no domain ${JSON.stringify(args.domain_id)}`)
      if (domain.status !== 'active') {
        throw new Error(`domain_activate: ${domain.domainId} is ${domain.status}; only an approved (active) pack can be injected`)
      }
      currentState.suppressed.delete(domain.domainId)
      if (!currentState.active.has(domain.domainId) && currentState.active.size >= (config.maxDomains ?? 2)) {
        throw new Error(`domain_activate: maxDomains=${config.maxDomains ?? 2} reached; deactivate a pack first`)
      }
      currentState.active.add(domain.domainId)
      currentState.reasons.set(domain.domainId, ['explicit'])
      logDomainEvent(store, domain.domainId, 'activate', { reasons: ['explicit'], note: String(args.reason ?? '') })
      try { touchDomain(store, domain.domainId) } catch { /* advisory */ }
      changed(exec)
      return {
        active: [...currentState.active],
        index: String(domain.indexText ?? '').slice(0, 600),
      }
    },
  }

  const deactivate = {
    name: 'domain_deactivate',
    description: 'Stop injecting a domain pack. Use it when the task has moved out of that domain.',
    parameters: DEACTIVATE_PARAMETERS,
    output: jsonOutput({
      type: 'object',
      properties: { active: { type: 'array', items: { type: 'string' } } },
      additionalProperties: false,
    }),
    async execute(args, exec) {
      domainIdArg(args)
      const currentState = stateFor(exec)
      const id = String(args.domain_id ?? '').trim()
      const existed = currentState.active.delete(id)
      currentState.suppressed.add(id)
      currentState.reasons.delete(id)
      logDomainEvent(store, id, 'deactivate', { existed })
      changed(exec)
      return { active: [...currentState.active] }
    },
  }

  const detail = {
    name: 'domain_detail',
    description: 'Read the detail of a domain pack: terminology, architecture notes, pitfalls and the full checklist. '
      + 'The detail is not injected, so call this when the index line says it applies and you need the specifics.',
    parameters: DETAIL_PARAMETERS,
    output: jsonOutput({
      type: 'object',
      properties: {
        domain_id: { type: 'string' },
        status: { type: 'string' },
        detail: { type: 'string' },
        gates: { type: 'array', items: { type: 'object', additionalProperties: true } },
        redlines: { type: 'array', items: { type: 'string' } },
        truncated: { type: 'boolean' },
      },
      additionalProperties: false,
    }),
    async execute(args) {
      domainIdArg(args)
      const domain = getDomain(store, args.domain_id)
      if (!domain) throw new Error(`domain_detail: no domain ${JSON.stringify(args.domain_id)}`)
      const full = String(domain.detailText ?? '')
      const detailText = full.slice(0, detailChars)
      return {
        domain_id: domain.domainId,
        status: domain.status,
        detail: detailText,
        gates: domain.gates.slice(0, 10),
        redlines: domain.redlines.slice(0, 20),
        truncated: full.length > detailText.length,
      }
    },
  }

  return [activate, deactivate, detail, buildGateTool({ store, state, config }), buildDomainDraftTool({ store, config })]
}

/**
 * `domain_draft`: the model may write a pack, but only as a draft.
 *
 * Exposed because the six-class channel can notice a vertical ("this workspace is a
 * 2D game engine project") that nobody has a pack for, and handing that observation
 * to a human as a reviewable draft is more useful than dropping it. The tool cannot
 * make anything injected: `draftDomain` forces `draft`, refuses to overwrite an
 * approved pack, and requires a source a person can check.
 */
export function buildDomainDraftTool({ store, config = {} } = {}) {
  return {
    name: 'domain_draft',
    description: 'Save a DRAFT for a vertical domain pack (background rules for a kind of work: games, study, '
      + 'modelling, …). Use it when you notice a repeatable domain whose knowledge nobody has written down. '
      + 'A draft is NEVER injected: a human must review and approve it. Every draft needs at least one source '
      + '(session id, url, or document title) so the claims can be checked.',
    parameters: {
      type: 'object',
      properties: {
        domain_id: { type: 'string', description: 'Short lowercase id, e.g. "godot-2d". 2-32 chars of [a-z0-9_-].' },
        name: { type: 'string', description: 'Human-readable name.' },
        index_text: { type: 'string', description: 'The ≤600-character index that would be injected once approved: what it is, when it applies, the red lines.' },
        detail_text: { type: 'string', description: 'Longer detail read on demand through domain_detail. Not injected.' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Words that suggest this domain.' },
        path_globs: { type: 'array', items: { type: 'string' }, description: 'Path fragments that suggest this domain (e.g. "godot", "games").' },
        file_markers: { type: 'array', items: { type: 'string' }, description: 'Literal relative marker files (e.g. "project.godot"). They are checked for existence, not globbed.' },
        redlines: { type: 'array', items: { type: 'string' }, description: 'What must not be done in this domain.' },
        sources: {
          type: 'array',
          description: 'At least one. The session id or document each rule came from.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              url: { type: 'string' },
              quote: { type: 'string', description: 'The sentence this rule came from, if you have it.' },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['domain_id', 'index_text', 'sources'],
      additionalProperties: false,
    },
    output: jsonOutput({
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        domain_id: { type: 'string' },
        status: { type: 'string' },
        version: { type: 'number' },
        note: { type: 'string' },
      },
      additionalProperties: false,
    }),
    async execute(args) {
      domainIdArg(args)
      stringArg(args, 'index_text', { required: true, max: 600 })
      stringArg(args, 'detail_text', { max: 20_000 })
      stringArrayArg(args, 'keywords')
      stringArrayArg(args, 'path_globs')
      stringArrayArg(args, 'file_markers')
      stringArrayArg(args, 'redlines')
      if (args.sources !== undefined && (!Array.isArray(args.sources) || args.sources.length > 20
        || args.sources.some((source) => source === null || typeof source !== 'object' || Array.isArray(source)))) {
        throw new Error('sources must be an array of at most 20 objects')
      }
      const result = draftDomain(store, {
        domain_id: args.domain_id,
        name: args.name,
        index_text: args.index_text,
        detail_text: args.detail_text,
        keywords: args.keywords,
        pathGlobs: args.path_globs,
        fileMarkers: args.file_markers,
        redlines: args.redlines,
        sources: args.sources,
      }, { maxPacks: config.maxPacks ?? DRAFT_LIMITS.maxPacks })
      if (!result.ok) {
        // A refusal is information, not a crash: 409 (already approved) and 429
        // (shelf full) both tell the model what a human has to do next.
        const error = new Error(`domain_draft: ${result.error}`)
        error.code = result.status
        throw error
      }
      return {
        ok: true,
        domain_id: result.domain.domainId,
        status: result.domain.status,
        version: result.domain.version,
        note: result.note,
      }
    },
  }
}

/**
 * `domain_gate`: the only way to satisfy a gate.
 *
 * Deliberately takes evidence rather than a boolean: `{ satisfied: true }` would be
 * a promise the model makes to itself, while a quote of 40+ characters from a page
 * is a claim a human can check in the panel later. No network request is made — the
 * plugin validates shape, and records what was claimed.
 */
export function buildGateTool({ store, state, config = {} } = {}) {
  const stateFor = (exec) => typeof state === 'function' ? state(exec) : state
  return {
    name: 'domain_gate',
    description: 'Satisfy a domain gate: record that you checked a source before doing the work. '
      + 'Pass the url you read and a verbatim quote (>=40 characters) from it. '
      + 'Action tools stay refused until this succeeds.',
    parameters: {
      type: 'object',
      properties: {
        domain_id: { type: 'string', description: 'Pack id, e.g. "game".' },
        gate_id: { type: 'string', description: 'Gate id from the pack, e.g. "engine-docs".' },
        url: { type: 'string', description: 'The document you read.' },
        quote: { type: 'string', description: 'At least 40 characters copied verbatim from that document.' },
        verified_at: { type: 'number', description: 'Epoch ms when you checked it; defaults to now.' },
      },
      required: ['domain_id', 'gate_id', 'url', 'quote'],
      additionalProperties: false,
    },
    output: jsonOutput({
      type: 'object',
      properties: {
        passed: { type: 'array', items: { type: 'string' } },
        remaining: { type: 'array', items: { type: 'string' } },
        note: { type: 'string' },
      },
      additionalProperties: false,
    }),
    async execute(args, exec) {
      domainIdArg(args)
      stringArg(args, 'gate_id', { required: true, max: 64 })
      stringArg(args, 'url', { required: true, max: 500 })
      stringArg(args, 'quote', { required: true, max: 4000 })
      if (args.verified_at !== undefined && (typeof args.verified_at !== 'number' || !Number.isFinite(args.verified_at))) {
        throw new Error('verified_at must be a finite epoch number')
      }
      const currentState = stateFor(exec)
      const domain = getDomain(store, args.domain_id)
      if (!domain) throw new Error(`domain_gate: no domain ${JSON.stringify(args.domain_id)}`)
      if (domain.status !== 'active') {
        throw new Error(`domain_gate: ${domain.domainId} is ${domain.status}; only an approved pack can have gates`)
      }
      const gateId = String(args.gate_id ?? '').trim()
      const gate = (domain.gates ?? []).find((entry) => String(entry?.id ?? '') === gateId)
      if (!gate) throw new Error(`domain_gate: ${domain.domainId} has no gate ${JSON.stringify(gateId)}`)

      const evidence = {
        url: String(args.url ?? ''),
        quote: String(args.quote ?? ''),
        verifiedAt: Number.isFinite(Number(args.verified_at)) ? Number(args.verified_at) : Date.now(),
      }
      const verdict = evaluateEvidence(gate, evidence, {
        now: Date.now(),
        maxAgeHours: config.maxAgeHours,
        minQuote: config.minQuote,
      })
      if (!verdict.ok) throw new Error(`domain_gate: ${verdict.reason}`)

      currentState.passed.add(gateKey(domain.domainId, gateId, domain.version))
      currentState.passedAt.set(gateKey(domain.domainId, gateId, domain.version), evidence.verifiedAt)
      // Recompute what is still open so the guard and the notice agree immediately.
      const stillOpen = (currentState.openGates ?? []).filter((entry) => !(entry.domainId === domain.domainId && entry.gateId === gateId))
      currentState.openGates = stillOpen
      logDomainEvent(store, domain.domainId, 'gate_pass', {
        gateId,
        quoteLength: evidence.quote.length,
        quoteSha256: createHash('sha256').update(evidence.quote).digest('hex'),
        quote: evidence.quote.slice(0, 500),
        url: evidence.url.slice(0, 200),
      })
      try { touchDomain(store, domain.domainId) } catch { /* advisory */ }

      return {
        passed: [`${domain.domainId}/${gateId}`],
        remaining: stillOpen.map((entry) => `${entry.domainId}/${entry.gateId}`),
        note: stillOpen.length === 0
          ? 'all gates satisfied; you can retry the action tool now'
          : 'more gates are still open; satisfy them before the action tool',
      }
    },
  }
}

/** Register on a tools service; returns one disposer for all four. */
export function registerDomainTools(tools, options) {
  if (!tools || typeof tools.register !== 'function') throw new Error('tools service is not available')
  const disposers = buildDomainTools(options).map((tool) => tools.register(tool))
  return () => {
    for (const dispose of disposers) {
      try { dispose() } catch { /* already gone */ }
    }
  }
}
