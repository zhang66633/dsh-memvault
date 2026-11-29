/**
 * The domain half of the plugin: activation state, the second context segment,
 * and the three tools the model uses to ask about a pack.
 *
 * Kept out of `index.js` on purpose. `index.js` is already the wiring for four
 * other halves; a domain plane that decides what to inject every ten seconds
 * deserves its own file with its own tests, and `domain.js` stays pure.
 */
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
    shadow: [],
    reasons: new Map(),
    lastProbeAt: 0,
    probe: { dir: '', files: [], deps: '' },
    lastText: '',
    lastScoreAt: 0,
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

  const packs = listDomains(store, { status: 'active' })
  if (packs.length === 0) {
    state.active.clear()
    state.shadow = []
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
  })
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
  const text = [renderDomainIndex(active, {
    maxChars: config.maxChars ?? 1000,
    indexChars: config.indexChars ?? 480,
  }), renderShadow(picked.shadow)].filter(Boolean).join('\n')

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
export function buildDomainTools({ store, state, detailChars = 2500 } = {}) {
  if (!store) throw new Error('a store is required for the domain tools')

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
    async execute(args) {
      const domain = getDomain(store, args.domain_id)
      if (!domain) throw new Error(`domain_activate: no domain ${JSON.stringify(args.domain_id)}`)
      if (domain.status !== 'active') {
        throw new Error(`domain_activate: ${domain.domainId} is ${domain.status}; only an approved (active) pack can be injected`)
      }
      state.active.add(domain.domainId)
      state.reasons.set(domain.domainId, ['explicit'])
      logDomainEvent(store, domain.domainId, 'activate', { reasons: ['explicit'], note: String(args.reason ?? '') })
      try { touchDomain(store, domain.domainId) } catch { /* advisory */ }
      return {
        active: [...state.active],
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
    async execute(args) {
      const id = String(args.domain_id ?? '').trim()
      const existed = state.active.delete(id)
      state.reasons.delete(id)
      logDomainEvent(store, id, 'deactivate', { existed })
      return { active: [...state.active] }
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

  return [activate, deactivate, detail]
}

/** Register on a tools service; returns one disposer for all three. */
export function registerDomainTools(tools, options) {
  if (!tools || typeof tools.register !== 'function') throw new Error('tools service is not available')
  const disposers = buildDomainTools(options).map((tool) => tools.register(tool))
  return () => {
    for (const dispose of disposers) {
      try { dispose() } catch { /* already gone */ }
    }
  }
}
