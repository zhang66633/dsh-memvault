/**
 * dsh-memvault — MemVault ⇄ DeepSeek Harness bridge.
 *
 * Three halves:
 *
 * 1. **Inject** (read): core memory blocks go into the system prompt as a dynamic
 *    runtime context contribution, so every step sees them without the model
 *    having to call a tool. MCP cannot do this — it is a pull protocol and the
 *    server has no channel into the context.
 *
 * 2. **Extract** (write): finished turns accumulate into a window which is handed
 *    to MemVault as one conversation, which runs its own extraction/embedding
 *    pipeline. This is the half dsh-memory used to own; without it the store only
 *    grows when the model happens to call `memory_add`.
 *
 * 3. **Panel** (browser): the injected blocks, the extraction outcomes, and
 *    editing the blocks, served by exact host routes.
 *
 * Configuration is described once in `config.js`; `schema.js` turns that same
 * description into the Config schema DSH validates and the Plugins page renders.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { formatCoreBlocksDetailed, readCoreBlocks } from './blocks.js'
import {
  createEventBuffer,
  loadState,
  renderTranscript,
  saveState,
  saveWatermarks,
  turnSpanByBoundary,
  userTextBlocks,
} from './extract.js'
import {
  BLOCKS_PATH,
  DOMAIN_PATH,
  KNOWLEDGE_PATH,
  TIMELINE_PATH,
  FLAG_PATH,
  REINDEX_PATH,
  FLUSH_PATH,
  MEMORIES_PATH,
  MEMORY_PATH,
  PROPOSALS_PATH,
  REFRESH_PATH,
  REPLAY_PATH,
  REVIEW_PATH,
  STATUS_PATH,
  STRUCTURE_PATH,
  buildStatus,
  createPanelApi,
  isTrustedRequest,
} from './panel.js'
import { countRetyped, readMemories, readMemoryProvenance } from './core/panel-read.js'
import { buildStructure } from './structure.js'
import { CoreStore } from './core/store.js'
import { DEFAULT_CORE_DB } from './core/host.js'
import { buildPipeline, resolvePipeline, runCoreExtraction } from './core/pipeline.js'
import { runBlockActionCore } from './core/block-write.js'
import { knowledgeEvents, knowledgeStats, rememberKnowledge, shouldRunKnowledge } from './core/knowledge.js'
import { decideProposal as decideProposalCore, listProposals, proposalSummary } from './core/proposals.js'
import { promoteKnowledge } from './core/promotion.js'
import {
  computeDomainSegment, createDomainState, createSignalRing, registerDomainTools,
} from './domain-host.js'
import { listDomains, setDomainStatus, upsertDomain } from './domain.js'
import { gateGuard } from './gate.js'
import { backfillEmbeddings } from './core/backfill.js'
import { flaggedIds, normalizeFlags, setFlag } from './flags.js'
import {
  MAX_REVIEW_ITEMS,
  buildReviewRequest,
  pruneInputs,
  pruneProduced,
  recordProduced,
  shapeReviewItem,
  storeInput,
  validateReplay,
} from './review.js'
import { createTurnWindow } from './window.js'
import { attachMemoryTools } from './core/host.js'
import { MEMVAULT_DIR, configDefaults, discoverySnapshot, resolveConfig } from './config.js'

/** Plugin row id (must match the name in cordis.patch.yml). */
export const name = 'dsh-memvault'

/** The prompt registry is the only service this needs. */
export const inject = ['systemPrompt']

/**
 * The Config schema, when a Schemastery implementation is reachable (in DSH it
 * always is). `undefined` means "no schema declared": the entry still loads, it
 * just gets no config validation and no generated settings page.
 */
export { Config, schemaAvailable } from './schema.js'

/**
 * Is the store file there, and how big?
 *
 * Setup-time information: "the path is wrong" and "the path is right but nothing
 * has been written yet" both show zero memories, and only the file itself tells
 * them apart. Never throws — a stat failure is reported as `exists: false`.
 */
export function dbFileInfo(dbPath) {
  try {
    const stats = statSync(dbPath)
    return { exists: true, bytes: stats.size, modifiedAt: stats.mtime.toISOString() }
  } catch {
    return { exists: false, bytes: 0, modifiedAt: null }
  }
}

/**
 * Best-effort text of one session event, for the domain signal ring.
 *
 * Domain scoring only needs "what has been said or touched lately", so this is
 * deliberately forgiving: an event shape we do not recognise contributes an empty
 * string instead of throwing inside the session observer.
 */
export function eventText(event) {
  const data = event?.data ?? {}
  const content = data.content ?? data.message?.content ?? data.arguments ?? data.args ?? data.query ?? ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : (part?.text ?? part?.content ?? '')))
      .filter((part) => typeof part === 'string')
      .join(' ')
  }
  try {
    return JSON.stringify(content ?? '')
  } catch {
    return ''
  }
}

/**
 * Do the configured paths actually resolve?
 *
 * Setup-time validation. Without it a wrong `projectDir` shows up only as
 * "extraction quietly stopped" and a wrong store path as "my memories are gone" —
 * both much later, and both easy to misread as a bug in the memory itself.
 * Each entry is `{ key, label, target, ok, detail }`; nothing here throws.
 */
export function checkPaths({ projectDir, dbPath, statePath } = {}) {
  const isDir = (path) => {
    try { return statSync(path).isDirectory() } catch { return false }
  }
  const isFile = (path) => {
    try { return statSync(path).isFile() } catch { return false }
  }
  const parentOf = (path) => {
    if (typeof path !== 'string' || path === '') return ''
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    return cut > 0 ? path.slice(0, cut) : path
  }
  const checks = []

  // `projectDir` no longer drives a child process: since the Python engine retired
  // it is only where the pipeline reads `.env`. A directory with no `.env` is
  // therefore a *reported* state, not a failure — offline embedding and the rule
  // extractor are a supported install.
  const hasEnv = projectDir !== undefined && projectDir !== '' && isFile(`${projectDir}/.env`)
  checks.push(projectDir ? {
      key: 'projectDir',
      label: '项目目录（.env 所在）',
      target: projectDir,
      ok: isDir(projectDir),
      detail: !isDir(projectDir)
        ? '目录不存在（读不到 .env，抽取与嵌入会退回离线规则）'
        : (hasEnv ? '.env 存在' : '目录存在但没有 .env（嵌入退回离线哈希，抽取退回规则）'),
    }
    : { key: 'projectDir', label: '项目目录（.env 所在）', target: '', ok: true, detail: '未配置：只用库旁与进程环境的 .env' })

  checks.push({
    key: 'db',
    label: '库文件',
    target: dbPath ?? '',
    // Missing file is fine as long as its folder exists: the store creates the file
    // on the first write. A missing *folder* is the case that silently fails.
    ok: isFile(dbPath) || isDir(parentOf(dbPath)),
    detail: isFile(dbPath)
      ? '文件存在'
      : (isDir(parentOf(dbPath)) ? '文件还不存在，父目录可写就会在首次写入时创建' : `父目录不存在：${parentOf(dbPath)}`),
  })

  checks.push({
    key: 'state',
    label: '插件状态文件',
    target: statePath ?? '',
    ok: statePath === undefined || statePath === '' || isFile(statePath) || isDir(parentOf(statePath)),
    detail: statePath ? (isFile(statePath) ? '文件存在' : `尚未创建（父目录${isDir(parentOf(statePath)) ? '存在' : '不存在'}）`) : '未配置 statePath（会用默认位置）',
  })

  // The plugin's own embedding choice, read from the same `.env` the pipeline
  // resolves at runtime: a key means the OpenAI-compatible endpoint, an explicit
  // MEMVAULT_EMBEDDER wins, and neither means the offline hashing embedder. The
  // store's vectors are keyed by model, so this is the row the panel must show.
  const envFile = `${projectDir ?? ''}/.env`
  const envText = (() => {
    for (const candidate of [envFile, `${parentOf(dbPath ?? '')}/.env`]) {
      if (candidate === '' || !isFile(candidate)) continue
      try { return { path: candidate, text: readFileSync(candidate, 'utf8') } } catch { /* unreadable: try the next */ }
    }
    return null
  })()
  const declaredVar = (name) => {
    if (envText === null) return null
    for (const line of envText.text.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed.startsWith(name)) continue
      const rest = trimmed.slice(name.length).trimStart()
      if (!rest.startsWith('=')) continue
      return rest.slice(1).trim().replace(/^["']|["']$/g, '')
    }
    return null
  }
  const serviceEmbedder = declaredVar('MEMVAULT_EMBEDDER')
  const serviceModel = declaredVar('OPENAI_EMBEDDING_MODEL')
  const serviceDim = declaredVar('MEMVAULT_EMBEDDING_DIM')
  const apiKey = declaredVar('OPENAI_API_KEY')
  const chosen = serviceEmbedder !== null
    ? [serviceEmbedder, serviceModel].filter(Boolean).join(' · ')
    : (apiKey ? ['openai', serviceModel].filter(Boolean).join(' · ') : 'local（特征哈希，只比字面）')
  checks.push({
    key: 'serviceEmbedder',
    label: '嵌入器（.env）',
    target: envText?.path ?? envFile,
    ok: true,
    detail: `${chosen} · ${serviceDim !== null ? `dim ${serviceDim}` : '维度由模型首次调用时确定'}`,
  })

  return checks
}

/** Directory whose `.env` the extractor/embedder resolve against (see `config.js`). */
export { MEMVAULT_DIR }

/**
 * Extraction defaults, derived from the config spec — one description of every
 * knob, so the code defaults, the schema defaults and the README cannot drift.
 */
export const DEFAULT_EXTRACT = configDefaults().extract

/**
 * Mount the plugin.
 * @param ctx - cordis context.
 * @param config - plugin config; see README for the fields.
 */
export function apply(ctx, config = {}) {
  const warnOnce = (() => {
    const warned = new Set()
    return (key, message, error) => {
      if (warned.has(key)) return
      warned.add(key)
      ctx.logger?.warn?.(`dsh-memvault: ${message}`, error ?? '')
    }
  })()

  // Everything below reads the resolved config: defaults come from the spec,
  // values written differently (a numeric string) are coerced, and anything
  // unrecognised or wrong is reported once instead of silently ignored.
  const resolved = resolveConfig(config)
  const settings = resolved.config
  if (resolved.unknown.length > 0) {
    warnOnce('config-unknown', `ignoring unknown config key(s): ${resolved.unknown.join(', ')}`)
  }
  if (resolved.problems.length > 0) {
    warnOnce('config-problems', `config: ${resolved.problems.join('; ')}`)
  }
  if (!settings.extract.enabled && config?.extract?.enabled === undefined) {
    // Not a problem, but a surprising default to inherit silently.
    ctx.logger?.info?.('dsh-memvault: extraction is disabled, running read-only')
  }

  // ── half 1: core blocks → system prompt ────────────────────────────────────
  const enabled = settings.enabled !== false
  // The in-plugin store is the single place this plugin writes and reads: prompt
  // blocks, extraction, block edits, the panel and the memory tools. The old
  // `dbPath` config key is kept for compatibility but no longer used anywhere.
  const coreDbPath = process.env.DSH_MEMVAULT_CORE_DB || DEFAULT_CORE_DB
  const scopes = settings.scopes
  const labels = settings.labels
  const maxChars = settings.maxChars
  const order = settings.order
  const contextName = settings.name
  const refreshMs = settings.refreshMs


  /**
   * Cached render + the exact blocks it was built from.
   *
   * Keeping `blocks` beside `text` costs nothing (the read produced them anyway)
   * and is what the panel renders: the browser cannot read the store itself.
   */
  let cache = { text: '', at: 0, blocks: [], dropped: 0, error: null }

  /** One read: blocks, then the rendered prompt text. Throws if the store is unreadable. */
  function readNow() {
    const blocks = readCoreBlocks({ dbPath: coreDbPath, scopes, labels })
    const rendered = formatCoreBlocksDetailed(blocks, { maxChars })
    // `dropped` travels with the text so the panel can say "the budget squeezed
    // N blocks out" instead of leaving the reader to notice the omission note.
    return { blocks, text: rendered.text, dropped: rendered.dropped }
  }

  /**
   * Current injection text, refreshed only when older than the TTL.
   *
   * `assemble()` runs every step and the system prompt is the KV-cache prefix, so
   * re-reading and re-rendering per step would be wasted work and any byte change
   * would invalidate cache reuse. Core blocks change on human timescales.
   *
   * Fail-soft: if the store is unreadable we keep serving the last good text and
   * warn once — a memory bridge must never be why a turn fails.
   */
  function current() {
    if (!enabled) return ''
    const now = Date.now()
    // A cached *empty* result counts too: an empty store must not be re-read on
    // every step either.
    if (cache.at !== 0 && now - cache.at < refreshMs) return cache.text
    try {
      cache = { ...readNow(), at: now, error: null }
    } catch (error) {
      cache = { ...cache, at: now, error: String(error.code ?? error.message) }
      warnOnce('read', `cannot read ${coreDbPath} (${error.code ?? error.message}); serving the last known blocks, if any.`, error)
    }
    return cache.text
  }

  /**
   * The injection itself.
   *
   * Two switches on the contribution are load-bearing, not decoration:
   *
   * - `interpolate: false` — the text is **memory content**, i.e. arbitrary user
   *   prose and code. With interpolation on, any `{{name}}` inside a stored memory
   *   is resolved as a prompt variable, and an unknown or malformed one *throws*
   *   during `assemble()` — which fails the model request, not just the injection.
   *   Memory must never be able to break a turn.
   * - `required: true` — a deployment that calls `suppressRuntimeContext()` (or sets
   *   `includeRuntimeContext: false`) drops optional context. Long-term memory is
   *   the reason this plugin exists, so it stays; turning injection off is this
   *   plugin's own `enabled` switch, which the panel reports.
   */
  ctx.effect(() => ctx.systemPrompt.context({
    name: contextName,
    order,
    text: () => current(),
    interpolate: false,
    required: true,
  }), 'dsh-memvault: core memory context')

  // ── half 2: turn/end → MemVault write pipeline ─────────────────────────────
  const extract = settings.extract
  // The knowledge channel has its own budget and switches; extract.enabled gates
  // both (no turn/end handler, no window), so an install with extraction off also
  // has no knowledge capture.
  const knowledgeSettings = extract.knowledge ?? {}
  let lastKnowledge = null

  // ── the in-plugin store (JS kernel) ──────────────────────────────────────
  // Opened lazily so a read-only composition never creates a database file.
  // Everything this plugin writes goes here; the extractor is chosen once from
  // the merged environment (LLM when a key exists, deterministic rules
  // otherwise, `MEMVAULT_EXTRACTOR` forcing a choice).
  let core = null
  const coreStore = () => {
    if (core === null) core = new CoreStore(coreDbPath)
    return core
  }
  ctx.effect(() => () => {
    disposed = true
    turnWindow?.dispose?.()
    for (const timer of retryTimers.values()) clearTimeout(timer)
    retryTimers.clear()
    return queue.then(() => {
      try {
        core?.close()
      } catch {
        // Already closed; nothing to do.
      }
      core = null
    })
  }, 'dsh-memvault: core store')
  // Extraction environment for this install: the process environment, then the
  // config's `env` map, then the config's `timeoutMs` as `MEMVAULT_EXTRACT_TIMEOUT_MS`
  // — unless either of the first two already named that variable explicitly.
  const extractionEnv = { ...process.env, ...(extract.env ?? {}) }
  if (extractionEnv.MEMVAULT_DECIDER === undefined) {
    extractionEnv.MEMVAULT_DECIDER = extract.decider?.enabled === true ? 'on' : 'off'
  }
  if (extractionEnv.MEMVAULT_EXTRACT_TIMEOUT_MS === undefined && Number.isFinite(extract.timeoutMs)) {
    extractionEnv.MEMVAULT_EXTRACT_TIMEOUT_MS = String(extract.timeoutMs)
  }
  const corePipeline = buildPipeline({
    projectDir: extract.projectDir ?? '',
    dbPath: coreDbPath,
    env: extractionEnv,
    knowledgeTimeoutMs: knowledgeSettings.timeoutMs ?? 180_000,
  })
  const writeScope = {
    userId: scopes.find((scope) => scope.type === 'user')?.id ?? null,
    agentId: scopes.find((scope) => scope.type === 'agent')?.id ?? null,
    runId: null,
  }

  // ── domain packs (0.11 P2): a second, optional context segment ─────────────
  //
  // Separate contribution rather than more text in the core one: the core is human
  // approved and small, the domain segment is workspace-dependent and may be empty.
  // Its own name also means `suppressRuntimeContext()` decisions stay legible —
  // though both are registered `required` because a gate that vanishes silently is
  // worse than no gate.
  const domainSettings = { ...(settings.domain ?? {}) }
  // The config surface keeps whole numbers (every numeric knob in this plugin is an
  // integer so the schema stays one shape); the scorer wants a 0–5 float.
  if (Number.isFinite(domainSettings.thresholdPct)) domainSettings.threshold = domainSettings.thresholdPct / 100
  const domainGateSettings = { ...(domainSettings.gate ?? {}) }
  const domainContexts = new Map()
  const domainKey = (agentOrSession) => {
    const session = agentOrSession?.session ?? agentOrSession
    return session?.id !== undefined && session?.id !== null ? `session:${String(session.id)}` : agentOrSession
  }
  const domainContextFor = (agentOrSession) => {
    const key = domainKey(agentOrSession)
    let context = domainContexts.get(key)
    if (context === undefined) {
      context = {
        state: createDomainState(),
        signals: createSignalRing(),
        cache: { text: '', at: 0, dir: '' },
      }
      domainContexts.set(key, context)
    }
    return context
  }
  const invalidateDomain = (agentOrSession = null) => {
    if (agentOrSession === null || agentOrSession === undefined) {
      for (const context of domainContexts.values()) context.cache.at = 0
      return
    }
    domainContextFor(agentOrSession).cache.at = 0
  }
  const domainStateFor = (exec) => domainContextFor(exec?.agent).state

  /**
   * The domain segment for this step, refreshed on its own per-session TTL.
   * AssembleContext.agent identifies the exact Session; no state is shared with
   * another conversation or subagent.
   */
  function domainSegment(agentOrSession) {
    const context = domainContextFor(agentOrSession)
    const { state, signals, cache } = context
    const now = Date.now()
    const session = agentOrSession?.session ?? agentOrSession
    const cwd = session?.header?.cwd ?? session?.cwd ?? ''
    const dir = domainSettings.probeDir || cwd || ''
    const ttl = domainSettings.refreshMs ?? 10_000
    if (cache.at !== 0 && now - cache.at < ttl && cache.dir === dir) return cache.text
    try {
      // Same promise as the panel: never create the file just to render, but read
      // an existing store even when nothing else has opened it yet.
      const store = core !== null || existsSync(coreDbPath) ? coreStore() : null
      if (store === null) {
        cache.text = ''
        cache.at = now
        cache.dir = dir
        return ''
      }
      const out = computeDomainSegment({
        store,
        state,
        settings: { ...domainSettings, probeDir: dir },
        signals: signals.snapshot(),
        now,
      })
      cache.text = out.text
      cache.at = now
      cache.dir = dir
      return out.text
    } catch (error) {
      // Back off on persistent probe/DB failures instead of retrying every step.
      cache.at = now
      warnOnce('domain', 'domain segment unavailable; serving the last known text', error)
      return cache.text
    }
  }

  if (domainSettings.enabled !== false) {
    ctx.effect(() => ctx.systemPrompt.context({
      name: domainSettings.name ?? 'memvault:domain',
      order: domainSettings.order ?? 215,
      text: (assembleContext) => domainSegment(assembleContext?.agent),
      // Same two reasons as the core segment: pack text is prose (interpolation
      // could throw during assemble) and an invisible gate is worse than none.
      interpolate: false,
      required: true,
    }), 'dsh-memvault: domain context')
  }
  ctx.on('agent/disposed', ({ agent }) => {
    domainContexts.delete(domainKey(agent))
  })

  /**
   * The knowledge flow, newest first: what was captured, proposed, decided,
   * activated and retrieved.
   *
   * Built by merging four tables that already record timestamps, rather than by
   * writing a fifth event log: a timeline that needs its own bookkeeping drifts from
   * the data it claims to describe. `retrievals` is sampled (last few) because a
   * busy search would otherwise drown every other event.
   */
  function readTimeline({ limit = 60, retrievalSample = 8 } = {}) {
    const store = core ?? (existsSync(coreDbPath) ? coreStore() : null)
    if (store === null) return { events: [], unavailable: true }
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
        } catch { /* a malformed detail is not worth failing the timeline */ }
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

  /** Aggregate active domain state for the panel without sharing it between Sessions. */
  function domainActiveSummary() {
    const active = new Set()
    const shadow = new Set()
    const reasons = new Map()
    for (const context of domainContexts.values()) {
      for (const id of context.state.active) active.add(id)
      for (const entry of context.state.shadow) shadow.add(entry.domainId)
      for (const [id, value] of context.state.reasons) reasons.set(id, value)
    }
    return {
      active: [...active],
      shadow: [...shadow],
      reasons: [...reasons.entries()].map(([domainId, value]) => ({ domainId, reasons: value })),
    }
  }

  /** Status view: which packs exist, which are approved, which are injected now. */
  function domainSnapshot() {
    try {
      const store = core ?? (existsSync(coreDbPath) ? coreStore() : null)
      if (store === null) return null
      const packs = listDomains(store, { status: 'all' })
      return {
        packs: packs.length,
        approved: packs.filter((pack) => pack.status === 'active').length,
        ...domainActiveSummary(),
        probeDir: domainSettings.probeDir ?? '',
      }
    } catch {
      return null
    }
  }

  // Loaded even when extraction is off: the panel reports the history, and
  // "extraction is off" is exactly the state a reader needs to be able to see.
  const state = loadState(extract.statePath)
  const watermarks = state.watermarks
  // Last few extraction attempts, written into the state file so the outcome is
  // observable from outside the host process (see saveWatermarks).
  const diagnostics = state.diagnostics
  // Not-yet-extracted windows, keyed by session; written back on every change so
  // a restart between turns loses nothing.
  let pending = state.pending ?? {}
  // The panel's review marks on stored memories. Plugin state, never store state.
  let flags = normalizeFlags(state.flags)
  // The review loop's own state: what each window sent, and which memory each
  // window produced (see review.js).
  let inputs = pruneInputs(state.inputs)
  let producedIndex = pruneProduced(state.produced)
  // Our own log of what the harness actually hands us: `session.events` is not an
  // array on this object (see createEventBuffer), so the turn slice comes from here.
  const eventLog = createEventBuffer()
  let queue = Promise.resolve()
  let disposed = false
  let turnWindow = null
  const retryTimers = new Map()
  const windowId = (sessionId, seq) => `${String(sessionId)}@${seq ?? 'x'}`
  for (const [id, entry] of Object.entries(pending)) {
    if (id.includes('@')) continue
    const seq = entry?.seq ?? null
    const normalized = windowId(id, seq)
    pending[normalized] = { ...entry, sessionId: entry?.sessionId ?? id, state: entry?.state ?? 'queued' }
    delete pending[id]
  }

  // ── half 3: the panel's data API (optional surface) ────────────────────────
  // `panel.writes: false` makes the panel read-only: the write route then answers
  // 403 instead of running MemVault's CLI.
  const panelWrites = settings.panel?.writes !== false
  // Replay writes through the extraction pipeline, so it needs both switches.
  const canReplay = panelWrites && extract.enabled
  // Bound the persisted windows: the panel and the recovery path are the only
  // readers, and an unbounded map in one small file is a slow leak.
  const MAX_RECOVERED_WINDOWS = 5

  /**
   * Reads the extraction window, which is created further down and only when
   * extraction is enabled — the panel registers earlier on purpose, because it
   * must keep working (read-only) with extraction switched off.
   */
  let pendingWindows = () => []
let pendingStats = () => null

  /**
   * The payload the browser half renders.
   *
   * Read fresh only when the TTL says so — the panel polls, and polling must not
   * turn into a per-second SQLite read. With the read half disabled the store is
   * still read *for the panel* (an explicit user action) but never cached into
   * the prompt path, so "what would be injected" stays answerable.
   */
  function snapshot() {
    if (enabled) current()
    else {
      try {
        cache = { ...cache, ...readNow() }
      } catch (error) {
        cache = { ...cache, error: String(error.code ?? error.message) }
      }
    }
    return buildStatus({
      read: {
        enabled,
        name: contextName,
        order,
        dbPath: coreDbPath,
        scopes,
        labels,
        maxChars,
        refreshMs,
        cacheAgeMs: cache.at === 0 ? null : Date.now() - cache.at,
        renderedChars: cache.text.length,
        // Blocks the character budget pushed out of this render. Zero is the
        // normal case; anything else means the configured blocks no longer fit.
        droppedBlocks: cache.dropped ?? 0,
        error: cache.error,
      },
      blocks: cache.blocks,
      // Waiting proposals. Counting does not create the file (that is the one
      // promise a read-only composition gets), but it does open an existing one:
      // after a restart the queue is real even though nothing has opened it yet.
      proposals: core === null && !existsSync(coreDbPath) ? null : proposalSummary(coreStore()),
      // Which domain packs are injected right now. Counted from the same lazy-read
      // rule: an existing store is read, a missing one is not created.
      domain: domainSnapshot(),
      // Whether the configured store file is actually there, and how big. The panel
      // shows this at setup time: "the path exists but nothing is in it" and "the
      // path is wrong" look identical in a row count alone.
      dbFile: dbFileInfo(coreDbPath),
      // Does the configuration actually resolve? Reported at setup time, because a
      // wrong path otherwise surfaces much later as "extraction stopped" or "my
      // memories are gone" — and both read as a bug in the memory, not the wiring.
      paths: checkPaths({
        projectDir: extract.projectDir,
        dbPath: coreDbPath,
        statePath: extract.statePath,
      }),
      // How those paths were decided — and, when nothing was found, what was looked
      // at. Without this the plugin can be talking to another vault with no sign of
      // it anywhere in the UI.
      discovery: discoverySnapshot(),
      // The scope extraction writes under. Derived from `scopes`, because that is
      // what the rest of the plugin (and the prompt) already uses; the panel used to
      // show three config keys that nothing read.
      writeScope,
      writable: panelWrites,
      configIssues: { unknown: resolved.unknown, problems: resolved.problems },
      extract: {
        ...extract,
        sessions: watermarks.size,
        diagnostics: diagnostics.slice(-5).reverse(),
        pendingWindows: pendingWindows(),
        // The window's drop counters. `pendingWindows` is passed as an already-called value,
        // so this is one too: the panel reads both directly, and calling a value would throw
        // instead of falling back to null - which is exactly what the first version did.
        pendingStats: pendingStats(),
      },
    })
  }

  // `webServer` is optional on purpose: a headless composition has no browser,
  // and an unavailable service must never keep the memory bridge from injecting.
  // `ctx.inject` starts a child fiber that waits for the service instead.
  /**
   * The one place plugin state is written.
   *
   * There were two `saveState` call sites with identical arguments, which is a trap for
   * anything added later: a key written by one would be erased by the other on its next
   * write. Every state write goes through here now, so a new key cannot be half-persisted.
   */
  const persistState = () => saveState(extract.statePath, {
    watermarks, diagnostics, pending, flags, inputs, produced: producedIndex,
  })

  ctx.inject(['webServer'], (panelCtx) => {
    const api = createPanelApi({
      // Custom exact routes sit outside the host's /api admission gate. Reuse the
      // Connection fence when it exists; older/headless compositions fall back to
      // the loopback trust rule below rather than leaving the panel unauthenticated.
      requestRejection: (req) => {
        const connection = typeof panelCtx.get === 'function' ? panelCtx.get('connection') : panelCtx.connection
        if (typeof connection?.requestRejection === 'function') return connection.requestRejection(req)
        return isTrustedRequest(req?.headers) ? undefined : 403
      },
      status: () => snapshot(),
      refresh: () => {
        // Force the next `current()` past the TTL: the point of the button is
        // "I just edited a core block, show me the new text now".
        cache = { ...cache, at: 0 }
        return snapshot()
      },
      writeBlock: panelWrites
        ? async (input) => {
          const out = await runBlockActionCore({ store: coreStore(), input })
          // A write changes the store, so the next assemble must not serve a
          // render that predates it.
          if (out.ok) cache = { ...cache, at: 0 }
          return out
        }
        : null,
      // Extraction disabled ⇒ no window exists, so there is nothing to flush and
      // the route says so instead of pretending it queued something.
      flush: panelWrites && extract.enabled ? () => ({ flushed: turnWindow.flushAll() }) : null,
      /**
       * The reindex entry. Re-embedding is a decision with a price, so the default (no body,
       * or apply: false) only reports, and writing requires apply: true.
       */
      reindex: panelWrites && extract.enabled
        ? async ({ apply = false } = {}) => {
          const store = coreStore()
          const embedder = corePipeline.embedder
          const missing = store.db.prepare(
            'SELECT COUNT(*) AS n FROM memories WHERE id NOT IN (SELECT memory_id FROM memory_embeddings WHERE model = ?)',
          ).get(embedder.model).n
          if (!apply) return { ok: true, report: { model: embedder.model, missing, applied: false } }
          const report = await backfillEmbeddings(store, embedder)
          return { ok: true, report: { ...report, applied: true } }
        }
        : null,
      /**
       * The core-block proposal queue.
       *
       * Reading is always available (it opens the store only if something already
       * did — a read-only composition must not create the file just to report an
       * empty queue). Deciding needs the write half, because approving writes a
       * block; the panel is told that through `writable`/403 rather than silently
       * accepting a decision it cannot apply.
       */
      readProposals: ({ status = 'pending', limit = 20 } = {}) => {
        // Read the queue whenever the store already exists on disk. Reporting
        // "unavailable" merely because nothing has opened it yet was wrong: after
        // a restart the panel showed an empty-grey tab while the proposals were
        // sitting right there. The promise being kept is narrower — a read-only
        // composition must not *create* the file.
        const store = core ?? (existsSync(coreDbPath) ? coreStore() : null)
        if (store === null) return { items: [], summary: { pending: 0, stale: 0, applied: 0, oldestAgeMs: null }, unavailable: true }
        return listProposals(store, { status, limit })
      },
      decideProposal: panelWrites
        ? async (input) => {
          const out = decideProposalCore(coreStore(), input)
          // An applied proposal changed a block, so the next assemble must not
          // serve a render that predates it (same rule as a panel block write).
          if (out.ok) cache = { ...cache, at: 0 }
          return out
        }
        : null,
      // Domain packs: the shelf, and the two writes a human can make (author a
      // pack, or change its status). Activation itself happens in the host half.
      // Knowledge health. Same lazy-read rule as the other read routes: an existing
      // store is read, a missing one is not created just to render a panel.
      readTimeline: (options) => readTimeline(options),
      readKnowledge: () => {
        const store = core ?? (existsSync(coreDbPath) ? coreStore() : null)
        if (store === null) {
          return { unavailable: true, kinds: [], evidence: 0, promotions: 0, eligible: 0, retrievals: null, last: null }
        }
        return { ...knowledgeStats(store), last: lastKnowledge }
      },
      readDomains: () => {
        const store = core ?? (existsSync(coreDbPath) ? coreStore() : null)
        if (store === null) return { domains: [], active: [], shadow: [], unavailable: true }
        return {
          domains: listDomains(store, { status: 'all' }),
          ...domainActiveSummary(),
        }
      },
      writeDomain: panelWrites
        ? (input) => {
          const store = coreStore()
          const action = String(input?.action ?? '').trim()
          const out = action === 'status'
            ? setDomainStatus(store, input.domain_id ?? input.domainId, input.status, { note: String(input.note ?? '') })
            : upsertDomain(store, input, { proposer: 'panel' })
          // The segment is cached; an authored pack must be visible on the next read.
          if (out.ok) invalidateDomain()
          return out
        }
        : null,
      // The structure view: which scope dimensions hold what, which blocks are
      // actually injected, and the relation graph as it stands. `scopes` comes from
      // this plugin's own config, which is the only place that knows what is
      // injected — the store cannot tell you that.
      readStructure: () => buildStructure({
        dbPath: coreDbPath,
        injectedScopes: (scopes ?? []).map((scope) => `${scope.type}/${scope.id}`),
        flags: normalizeFlags(flags),
        retypedCount: countRetyped({ dbPath: coreDbPath }),
      }),
      // The browse view reads the same store the prompt reads, read-only, and
      // carries the review flags — which live here, not in MemVault.
      readMemories: (query) => {
        const flagsNow = normalizeFlags(flags)
        const extra = {
          flags: flagsNow,
          flaggedCount: Object.keys(flagsNow).length,
          produced: producedIndex,
          // How many rows the store's type refinement moved out of `user`. The
          // panel shows the number and can filter by it (`?retyped=1`), because a
          // heuristic that acts silently is indistinguishable from one that erred.
          retypedCount: countRetyped({ dbPath: coreDbPath }),
        }
        // "Only flagged" is a filter over plugin state, so it is resolved here and
        // turned into an id list the store can answer.
        if (query?.flagged === '1' || query?.flagged === 'true') {
          const ids = flaggedIds(flagsNow)
          if (ids.length === 0) {
            return { rows: [], total: 0, limit: 0, offset: 0, order: 'created', applied: { ids: [] }, mode: 'substring', ...extra }
          }
          return { ...readMemories({ dbPath: coreDbPath, query: { ...query, ids: ids.join(',') } }), ...extra }
        }
        return { ...readMemories({ dbPath: coreDbPath, query }), ...extra }
      },
      readProvenance: (id) => readMemoryProvenance({ dbPath: coreDbPath, id }),
      // Flagging writes this plugin's own state file: the store is untouched, so
      // the panel keeps its "it never modifies your memories" promise.
      writeFlag: panelWrites
        ? ({ id, flagged, note }) => {
          flags = setFlag(flags, id, flagged, { note })
          const saved = persistState()
          return { ok: true, flags, flaggedCount: Object.keys(flags).length, persisted: saved }
        }
        : null,
      /**
       * The review queue: every flagged memory with its provenance, its window, and
       * whether that window can still be replayed.
       *
       * Bounded because each item costs a provenance read (three queries).
       */
      readReview: () => {
        const flagsNow = normalizeFlags(flags)
        const ids = flaggedIds(flagsNow).slice(0, MAX_REVIEW_ITEMS)
        if (ids.length === 0) return { items: [], total: 0, truncated: false, request: '', replayEnabled: canReplay }
        const rows = readMemories({ dbPath: coreDbPath, query: { ids: ids.join(','), limit: MAX_REVIEW_ITEMS } })
        const byId = new Map(rows.rows.map((row) => [row.id, row]))
        const items = ids
          .map((id) => {
            const row = byId.get(id)
            // A flag can outlive the memory it points at; drop those from the queue
            // (the flag map keeps them until cleared, which is not this route's job).
            if (row === undefined) return null
            const provenance = readMemoryProvenance({ dbPath: coreDbPath, id })
            const window = producedIndex[id] ?? null
            const replayable = window?.inputKey != null && Object.hasOwn(inputs, window.inputKey)
            return {
              ...shapeReviewItem({ row, flag: flagsNow[id], window, provenance, replayable }),
              // Only for replayable items, and only a handful exist (MAX_INPUTS), so
              // the editor can be prefilled without shipping the whole history.
              ...(replayable ? { inputText: inputs[window.inputKey].text } : {}),
            }
          })
          .filter(Boolean)
        return {
          items,
          total: items.length,
          truncated: flaggedIds(flagsNow).length > MAX_REVIEW_ITEMS,
          // Replay needs the extraction half; the panel hides the control rather than
          // offering a button whose route answers 403.
          replayEnabled: canReplay,
          // Ready to hand to a model: this is the plugin's half of "the model
          // proposes, the human approves".
          request: buildReviewRequest(items),
        }
      },
      /**
       * Replay a retained input — the panel's one action that writes the store, and
       * it does so through the same extraction pipeline the window uses.
       *
       * Gated on extraction as well as on `panel.writes`: the pipeline, the retained
       * inputs and the queue only exist in the extraction half, so offering replay
       * with extraction off would answer a reference error instead of a reason.
       */
      replay: canReplay
        ? ({ input }) => {
          const valid = validateReplay(input, { inputs, minTranscriptChars: extract.minTranscriptChars })
          if (!valid.ok) return { ok: false, status: valid.status, error: valid.error }
          const entry = valid.entry
          enqueue(() => extractTranscript(entry.sessionId ?? 'replay', {
            text: valid.text,
            turns: entry.turns ?? 0,
            seq: null,
            replayOf: valid.key,
            env: valid.env,
          }))
          return { ok: true, key: valid.key, queued: true, extractor: valid.extractor }
        }
        : null,
    })
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: STATUS_PATH,
      handler: api.status,
    }), 'dsh-memvault: panel status route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: REFRESH_PATH,
      handler: api.refresh,
    }), 'dsh-memvault: panel refresh route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: BLOCKS_PATH,
      handler: api.blocks,
    }), 'dsh-memvault: panel blocks route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: FLUSH_PATH,
      handler: api.flush,
    }), 'dsh-memvault: panel flush route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: REINDEX_PATH,
      handler: api.reindex,
    }), 'dsh-memvault: panel reindex route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: MEMORIES_PATH,
      handler: api.memories,
    }), 'dsh-memvault: panel memories route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: MEMORY_PATH,
      handler: api.memory,
    }), 'dsh-memvault: panel memory provenance route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: FLAG_PATH,
      handler: api.flag,
    }), 'dsh-memvault: panel review flag route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: REVIEW_PATH,
      handler: api.review,
    }), 'dsh-memvault: panel review queue route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: REPLAY_PATH,
      handler: api.replay,
    }), 'dsh-memvault: panel replay route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: STRUCTURE_PATH,
      handler: api.structure,
    }), 'dsh-memvault: panel structure route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: PROPOSALS_PATH,
      handler: api.proposals,
    }), 'dsh-memvault: panel proposal route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: DOMAIN_PATH,
      handler: api.domain,
    }), 'dsh-memvault: panel domain route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: KNOWLEDGE_PATH,
      handler: api.knowledge,
    }), 'dsh-memvault: panel knowledge route')
    panelCtx.effect(() => panelCtx.webServer.register({
      kind: 'exact',
      path: TIMELINE_PATH,
      handler: api.timeline,
    }), 'dsh-memvault: panel timeline route')
  })

  // ── half: memory tools on the in-plugin store (optional) ─────────────────
  // Registered **before** the extraction switch below on purpose: the tools read and
  // write the same store the prompt reads, and they have nothing to do with windowed
  // extraction. Gating them behind `extract.enabled` (as this used to) meant that
  // turning extraction off silently removed `memory_search`/`memory_add` as well —
  // a read-only install lost the only way the model could look memories up.
  //
  // No runtime package is imported: the definitions are plain objects, and the
  // store opens only when the host exposes the `tools` service (core/host.js).
  // A failure here leaves block injection and extraction exactly as they were.
  try {
    attachMemoryTools(ctx, {
      logger: ctx.logger,
      storePath: coreDbPath,
      projectDir: extract.projectDir,
      // The pipeline already resolved the embedder from the merged extraction
      // environment (process env + config `env` + `.env`). Passing it in keeps
      // `memory_add` writing the same `model` row extraction does; letting this
      // resolve its own made the same text land under two model keys.
      embedder: corePipeline.embedder,
      // What the model can currently see, so a search can record whether the
      // memory it returned was already in front of it (see `retrievals.injected`).
      injectedText: () => cache.text,
      defaultScope: writeScope,
      allowAllScopes: settings.search?.allowAllScopes === true,
      minVectorScore: (settings.search?.minVectorPct ?? 20) / 100,
    })
  } catch (error) {
    warnOnce('memory-tools', 'memory tools unavailable', error)
  }

  // Domain tools: same lazy-service treatment as the memory tools. They read packs
  // from the same store, so an install without extraction still gets them — packs
  // are authored and approved by a human, not derived from transcripts.
  if (domainSettings.enabled !== false) {
    try {
      ctx.inject(['tools'], (toolCtx) => {
        toolCtx.effect(() => {
          try {
            return registerDomainTools(toolCtx.tools, {
              store: coreStore(),
              state: (exec) => domainStateFor(exec),
              invalidate: (exec) => invalidateDomain(exec?.agent),
              config: { ...domainGateSettings, maxPacks: domainSettings.maxPacks ?? 20, maxDomains: domainSettings.maxDomains ?? 2 },
            })
          } catch (error) {
            warnOnce('domain-tools', 'domain tools could not be registered', error)
            return () => {}
          }
        })
        // The guard is what makes a gate real. `tools.guard()` is synchronous and
        // runs after policy and approval, before dispatch: its return value becomes
        // an error result, so the model cannot proceed by ignoring the injected
        // notice. Registered only when gates are enabled, because a deployment that
        // wants advisory-only packs should not be silently refused calls.
        if (domainGateSettings.enabled !== false) {
          // `ctx.tools.guard()` is a 0.2.2 API. On 0.2.1 the plugin still has to
          // start: gates then degrade to the injected notice, which is exactly the
          // pre-0.11 behaviour, and the absence is reported once instead of throwing
          // out of this effect.
          if (typeof toolCtx.tools?.guard !== 'function') {
            warnOnce('domain-gate', 'this DSH has no ctx.tools.guard(); gates are advisory only on this version')
          } else {
            toolCtx.effect(() => toolCtx.tools.guard((exec) => gateGuard(exec, {
              state: domainStateFor(exec),
              config: domainGateSettings,
            })))
          }
        }
      })
    } catch (error) {
      warnOnce('domain-tools', 'domain tool injection failed', error)
    }
  }

  // Domain signals are useful even when automatic extraction is off. Keep this
  // observer independent from the extraction window below, and never let a
  // subagent or harness-injected user message activate rules for the root session.
  if (domainSettings.enabled !== false && !extract.enabled) {
    ctx.on('session/event', (session, event) => {
      if (session?.header?.origin === 'subagent') return
      if (event?.type === 'user/message') {
        const text = userTextBlocks(event).join(' ')
        const signals = domainContextFor(session).signals
        if (text) signals.pushUser(text)
      } else if (event?.type === 'tool/call') {
        signals.pushTool(eventText(event))
      }
    })
  }

  if (!extract.enabled) return

  /**
   * Serialize extractions: one MemVault process at a time, and a failure in one
   * window must not poison the next.
   */
  const enqueue = (task) => {
    if (disposed) return
    queue = queue.then(task).catch((error) => {
      warnOnce('extract-crash', `extraction failed: ${error?.message ?? error}`, error)
    })
  }

  /** Render a window of turns into one bounded, user-only transcript. */
  function renderWindow(turns) {
    const events = turns.flatMap((turn) => turn.events ?? [])
    return renderTranscript(events, extract.maxInputChars, {
      includeAssistant: extract.includeAssistant === true,
      includeTools: extract.includeTools === true,
    })
  }

  /**
   * Persist what is still waiting.
   *
   * The window makes the "in flight" period much longer than it used to be (an
   * idle timer, up to `windowTurns` turns), so anything not written down is what a
   * restart between turns would silently lose. Only the rendered text is kept —
   * bounded by `maxInputChars` — and only for the newest few sessions.
   */
  function windowPayload(sessionId, turns, state = 'queued', extra = {}) {
    const text = renderWindow(turns)
    const knowledgeText = knowledgeSettings.enabled === false ? '' : renderTranscript(
      turns.flatMap((turn) => turn.events ?? []),
      knowledgeSettings.maxInputChars ?? 8000,
      {
        includeAssistant: knowledgeSettings.includeAssistant !== false,
        includeTools: knowledgeSettings.includeTools !== false,
      },
    )
    return {
      sessionId,
      at: turns.at(-1)?.at ?? new Date().toISOString(),
      turns: turns.length,
      seq: turns.at(-1)?.seq ?? null,
      chars: text.length,
      text,
      ...(knowledgeText ? { knowledgeText } : {}),
      state,
      ...extra,
    }
  }

  /** Persist live windows without dropping running/retry/failed outbox entries. */
  function persistPending() {
    const windows = turnWindow.pendingWindows()
    const next = {}
    for (const [id, entry] of Object.entries(pending)) {
      if (entry?.state === 'running' || entry?.state === 'retry' || entry?.state === 'failed' || entry?.state === undefined) next[id] = entry
    }
    const persistCap = extract.maxPendingSessions > 0 ? extract.maxPendingSessions : windows.length
    for (const entry of windows.slice(0, persistCap)) {
      const turns = turnWindow.turns(entry.sessionId)
      const payload = windowPayload(entry.sessionId, turns)
      if (payload.text === '' && !payload.knowledgeText) continue
      const id = windowId(entry.sessionId, payload.seq)
      if (next[id]) continue
      next[id] = payload
    }
    pending = next
    saveWatermarks(watermarks, extract.statePath, diagnostics, pending)
  }

  /** Drop only the exact persisted window that completed or was skipped. */
  function clearPending(sessionId, seq = null) {
    const id = windowId(sessionId, seq)
    if (pending[id] === undefined) return
    delete pending[id]
    saveWatermarks(watermarks, extract.statePath, diagnostics, pending)
  }

  /**
   * The one place that talks to MemVault for extraction — a window, a window
   * recovered from the state file after a restart, or a replay a human asked for.
   */
  /**
   * One knowledge-channel run: render its own transcript, extract, store, promote.
   *
   * Separated from `extractTranscript` so the fact path stays readable and so this
   * can be tested by calling it directly. Returns a summary that lands in the
   * diagnostics, because "the knowledge channel silently did nothing" is the state
   * a human most needs to be able to see.
   */
  /**
   * Record a knowledge-channel failure where a human can see it.
   *
   * The channel kept throwing and `warnOnce` kept eating it, so the panel showed
   * "0 entries" with no explanation — the same silent-failure shape as the two bugs
   * before it. A failure is now an outcome like any other.
   */
  function recordKnowledgeFailure({ sessionId, seq, turns, error }) {
    const reason = (error && (error.message || String(error))) || 'unknown error'
    lastKnowledge = { at: new Date().toISOString(), seq, sessionId, failed: reason }
    diagnostics.push({
      at: lastKnowledge.at,
      seq,
      turns,
      outcome: `knowledge failed: ${reason}`,
      knowledge: { failed: reason },
    })
    if (diagnostics.length > 5) diagnostics.shift()
  }

  async function runKnowledgeChannel({ sessionId, events, knowledgeText = null, turns, seq, plan }) {
    // A replayed or restart-recovered window carries only the fact transcript, not
    // the events; the knowledge channel is skipped there and says why. Silence is
    // what hid this bug: the first version threw on a non-array and `warnOnce` ate
    // it, so the table stayed empty with no trace in the panel.
    const skip = (reason) => {
      lastKnowledge = { at: new Date().toISOString(), seq, sessionId, skipped: reason }
      diagnostics.push({ at: lastKnowledge.at, seq, turns, outcome: `knowledge skipped: ${reason}`, knowledge: { skipped: reason } })
      if (diagnostics.length > 5) diagnostics.shift()
      return { skipped: reason }
    }
    const usable = knowledgeEvents(events)
    // Prefer the text rendered when the window was pushed: a restart-recovered
    // window has no events left, and dropping it meant every window that survived a
    // restart was silently un-mineable. Live windows render from events.
    const rendered = String(knowledgeText ?? '') || (usable.length > 0
      ? renderTranscript(usable, knowledgeSettings.maxInputChars ?? 8000, {
        includeAssistant: knowledgeSettings.includeAssistant !== false,
        includeTools: knowledgeSettings.includeTools !== false,
      })
      : '')
    const gate = shouldRunKnowledge({ knowledgeText: rendered, settings: knowledgeSettings })
    if (!gate.run) return skip(gate.reason)
    const extractor = plan?.knowledgeExtractor ?? corePipeline.knowledgeExtractor
    if (!extractor) return skip('no knowledge extractor')

    let items
    try {
      items = await extractor.extract([{ role: 'user', content: rendered }])
    } catch (error) {
      // The window still has value: the deterministic extractor can pull the
      // explicit contracts and failure markers without a model call. The failure is
      // still recorded, so a human sees that the LLM half is broken even when the
      // rule half wrote something.
      const rules = plan?.knowledgeRules ?? corePipeline.knowledgeRules
      const fallback = rules ? await rules.extract([{ role: 'user', content: rendered }]) : []
      recordKnowledgeFailure({ sessionId, seq, turns, error })
      lastKnowledge = { ...lastKnowledge, fallback: fallback.length }
      items = fallback
    }
    const written = rememberKnowledge(coreStore(), { items, scope: writeScope, sessionId, seq })

    let promotion = null
    const promotionSettings = knowledgeSettings.promotion ?? {}
    if (promotionSettings.enabled !== false && writeScope.userId) {
      const limits = {}
      if (Number.isFinite(promotionSettings.minUsed)) limits.minUsed = promotionSettings.minUsed
      if (Number.isFinite(promotionSettings.minEvidence)) limits.minEvidence = promotionSettings.minEvidence
      const result = promoteKnowledge(coreStore(), {
        target: { scopeType: 'user', scopeId: writeScope.userId },
        limits,
      })
      promotion = {
        candidates: result.candidates,
        created: result.created.length,
        skipped: result.skipped.length,
        errors: result.errors.length,
      }
    }

    const summary = {
      chars: rendered.length,
      items: items.length,
      added: written.added,
      duplicated: written.duplicated,
      skipped: written.skipped,
      promotion,
    }
    lastKnowledge = { at: new Date().toISOString(), seq, sessionId, ...summary }
    diagnostics.push({ at: new Date().toISOString(), seq, turns, outcome: `knowledge added=${written.added} dup=${written.duplicated}`, knowledge: summary })
    if (diagnostics.length > 5) diagnostics.shift()
    return summary
  }

  async function extractTranscript(sessionId, { text, turns, events = null, knowledgeText = null, seq, recovered = false, replayOf = null, env = {}, attempt = 0 }) {
    if (disposed) return
    if (seq !== null && seq !== undefined) watermarks.set(sessionId, seq)
    const id = windowId(sessionId, seq)
    if (pending[id]) pending[id].state = 'running'

    // Retain the input BEFORE sending it: a run that fails is exactly the one a
    // human may want to retry (or fix and retry).
    const inputKey = `${String(sessionId).slice(-8)}@${seq ?? 'x'}`
    if (replayOf === null && text.trim() !== '') {
      inputs = storeInput(inputs, inputKey, { text, seq, sessionId, turns })
    }

    if (text.replace(/\s/g, '').length < extract.minTranscriptChars) {
      // Too little to be worth one embedder/extractor round trip. The watermark
      // still advances so the same turns are never re-mined.
      diagnostics.push({
        at: new Date().toISOString(),
        seq,
        turns,
        transcriptChars: text.length,
        outcome: 'skipped: transcript below minTranscriptChars',
      })
      if (diagnostics.length > 5) diagnostics.shift()
      // …but the knowledge channel judges its own window. This returns early on a
      // short USER message, and the previous version let that gate kill the whole
      // window: three days of terse turns ("继续", "下一步") meant the six-class
      // channel never ran once, because the assistant prose and tool traffic that
      // actually carry the knowledge live in the same window.
      // Called unconditionally: when the channel is disabled it records that, so the
      // panel never again shows zeros without a reason.
      {
        try {
          await runKnowledgeChannel({ sessionId, events, knowledgeText, turns, seq, plan: null })
        } catch (error) {
          recordKnowledgeFailure({ sessionId, seq, turns, error })
          warnOnce('knowledge', 'knowledge extraction failed', error)
        }
      }
      clearPending(sessionId, seq)
      persistState()
      return
    }

    // A replay may ask for a specific extractor. Build a pipeline for that call
    // instead of silently using the one fixed at startup. The base environment is
    // the same resolved one the startup pipeline used, so a replay differs only by
    // what it explicitly overrides.
    const overrides = env && Object.keys(env).length > 0 ? env : null
    const plan = overrides
      ? resolvePipeline({
        projectDir: extract.projectDir ?? '',
        dbPath: coreDbPath,
        baseEnv: extractionEnv,
        overrides,
      })
      : corePipeline
    const result = await runCoreExtraction({
      store: coreStore(),
      extractor: plan.extractor,
      decider: plan.decider ?? null,
      embedder: plan.embedder,
      scope: writeScope,
      messages: [{ role: 'user', content: text }],
    })
    const at = new Date().toISOString()
    diagnostics.push({
      at,
      seq,
      turns,
      transcriptChars: text.length,
      // Which extractor actually ran: "the replay said rule but the LLM answered"
      // was invisible before, and that is exactly the kind of thing this table exists for.
      extractor: plan.usesModel ? 'llm' : 'rule',
      outcome: result.ok
        ? `ok added=${result.added ?? 0}${result.embedded === false ? ' embedded=false' : ''}`
        : `failed: ${result.error}`,
      persisted: result.persisted,
      embedded: result.embedded,
      embeddedCount: result.embeddedCount,
      embeddingRequested: result.embeddingRequested,
      embeddingError: result.embeddingError,
      // What this window actually produced, so "was this extraction any good?" has
      // a link back to the rows instead of only a count.
      ...(result.ok && result.produced?.length ? { produced: result.produced } : {}),
      ...(recovered ? { recovered: true } : {}),
      ...(replayOf === null ? { inputKey } : { replayOf }),
    })
    if (diagnostics.length > 5) diagnostics.shift()
    // The reverse index: a stored memory stays traceable to its window even after
    // this diagnostic rolls out of the last-five window.
    if (result.ok && result.produced?.length) {
      producedIndex = recordProduced(producedIndex, result.produced, {
        at, seq, sessionId, inputKey: replayOf ?? inputKey, ...(replayOf === null ? {} : { replayOf }),
      })
    }
    // The six tacit-knowledge classes ride the same window through a different
    // prompt and a different budget. This runs after the fact pipeline on purpose: a
    // knowledge failure must never eat a fact run's success, and the two share no
    // rows (facts go to `memories` alone; knowledge adds the side row).
    {
      try {
        await runKnowledgeChannel({ sessionId, events, knowledgeText, turns, seq, plan })
      } catch (error) {
        recordKnowledgeFailure({ sessionId, seq, turns, error })
        warnOnce('knowledge', 'knowledge extraction failed', error)
      }
    }
    if (!result.ok && replayOf === null) {
      const id = windowId(sessionId, seq)
      const previousAttempts = Number(pending[id]?.attempts ?? attempt) || 0
      const nextAttempt = previousAttempts + 1
      const permanent = /chat HTTP (?:400|401|403|404)|protocol error/i.test(String(result.error ?? ''))
      const retry = !permanent && nextAttempt <= (extract.maxAttempts ?? 3)
      const delay = (extract.retryBaseMs ?? 5000) * 2 ** (nextAttempt - 1)
      pending[id] = {
        sessionId,
        seq,
        turns,
        at,
        chars: text.length,
        text,
        ...(knowledgeText ? { knowledgeText } : {}),
        state: retry ? 'retry' : 'failed',
        attempts: nextAttempt,
        nextRetryAt: retry ? new Date(Date.now() + delay).toISOString() : null,
        error: result.error,
      }
      if (retry) {
        const timer = setTimeout(() => {
          retryTimers.delete(id)
          if (!disposed) enqueue(() => extractTranscript(sessionId, {
            text,
            turns,
            events,
            knowledgeText,
            seq,
            attempt: nextAttempt,
          }))
        }, delay)
        retryTimers.set(id, timer)
        timer.unref?.()
      }
      persistState()
      warnOnce('extract-fail', `extraction failed${retry ? `; retry ${nextAttempt}/${extract.maxAttempts ?? 3} in ${delay}ms` : '; window retained as failed'}: ${result.error}`, null)
      return
    }

    clearPending(sessionId, seq)
    persistState()

    if (result.ok) {
      if (result.embedded === false) {
        warnOnce('embed-degrade', `memories persisted but embedding failed: ${result.embeddingError ?? 'incomplete vectors'}`, null)
      }
      ctx.logger?.info?.(
        `dsh-memvault: extracted ${result.added ?? 0} memory item(s) from ${turns} turn(s)${recovered ? ' (recovered window)' : ''}${replayOf === null ? '' : ' (replay)'}`,
      )
    } else {
      warnOnce('extract-fail', `extraction failed: ${result.error}`, null)
    }
  }

  /** Hand one session's window to MemVault. */
  async function extractWindow(sessionId, turns) {
    await extractTranscript(sessionId, {
      text: renderWindow(turns),
      // The knowledge channel needs the raw events (assistant prose and tool traffic
      // are where reasons and failure modes live), and `turns` arrives here as an
      // array of turns — passing the count instead made it throw and skip silently.
      events: turns.flatMap((turn) => turn.events ?? []),
      turns: turns.length,
      seq: turns.at(-1)?.seq ?? null,
    })
  }

  turnWindow = createTurnWindow({
    everyNTurns: extract.everyNTurns,
    maxPendingSessions: extract.maxPendingSessions,
    maxPendingAgeMs: extract.maxPendingAgeMs,
    windowTurns: extract.windowTurns,
    idleMs: extract.idleMs,
    flush: (sessionId, turns) => {
      const seq = turns.at(-1)?.seq ?? null
      const id = windowId(sessionId, seq)
      pending[id] = windowPayload(sessionId, turns, 'running', { attempts: 0 })
      saveWatermarks(watermarks, extract.statePath, diagnostics, pending)
      enqueue(() => extractWindow(sessionId, turns))
    },
  })
  // Timers belong to the plugin: disposing it must not leave one behind.
  ctx.effect(() => () => turnWindow.dispose(), 'dsh-memvault: extraction window')
  // From here the panel can show live, running, retrying and failed windows.
  pendingWindows = () => {
    const live = turnWindow.pendingWindows()
    const liveIds = new Set(live.map((entry) => windowId(entry.sessionId, entry.seq)))
    const extras = Object.values(pending)
      .filter((entry) => entry?.state === 'running' || entry?.state === 'retry' || entry?.state === 'failed')
      .map((entry) => ({ sessionId: entry.sessionId, turns: entry.turns, at: entry.at, seq: entry.seq, state: entry.state }))
      .filter((entry) => !liveIds.has(windowId(entry.sessionId, entry.seq)))
    return [...live, ...extras].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  }
  pendingStats = () => {
    const entries = Object.values(pending)
    return {
      ...turnWindow.stats(),
      retrying: entries.filter((entry) => entry?.state === 'retry').length,
      failed: entries.filter((entry) => entry?.state === 'failed').length,
    }
  }

  /**
   * Restart recovery: windows that were waiting when the process stopped are
   * extracted on mount rather than forgotten. Newest first, because those are the
   * ones a user is most likely to still care about; anything beyond the cap is
   * reported as skipped instead of disappearing quietly.
   */
  const recovered = Object.entries(pending)
    .sort((a, b) => String(b[1]?.at ?? '').localeCompare(String(a[1]?.at ?? '')))
  for (const [id, entry] of recovered.slice(0, MAX_RECOVERED_WINDOWS)) {
    const sessionId = String(entry?.sessionId ?? id.split('@')[0])
    const seq = entry?.seq ?? null
    const text = String(entry?.text ?? '')
    const knowledgeText = entry?.knowledgeText ?? null
    const turns = Number(entry?.turns ?? 0)
    const attempt = Number(entry?.attempts ?? 0) || 0
    if (entry?.state === 'failed') {
      diagnostics.push({ at: new Date().toISOString(), seq, turns, outcome: `failed window retained: ${entry.error ?? 'unknown error'}` })
      if (diagnostics.length > 5) diagnostics.shift()
      continue
    }
    const retryAt = Date.parse(entry?.nextRetryAt ?? '')
    if (entry?.state === 'retry' && Number.isFinite(retryAt) && retryAt > Date.now()) {
      const timer = setTimeout(() => {
        retryTimers.delete(id)
        if (!disposed) enqueue(() => extractTranscript(sessionId, { text, turns, seq, knowledgeText, recovered: true, attempt }))
      }, retryAt - Date.now())
      retryTimers.set(id, timer)
      timer.unref?.()
      continue
    }
    enqueue(() => extractTranscript(sessionId, { text, turns, seq, knowledgeText, recovered: true, attempt }))
  }
  if (recovered.length > MAX_RECOVERED_WINDOWS) {
    const dropped = recovered.length - MAX_RECOVERED_WINDOWS
    diagnostics.push({
      at: new Date().toISOString(),
      seq: null,
      turns: 0,
      transcriptChars: 0,
      outcome: `skipped: ${dropped} recovered window(s) beyond the first ${MAX_RECOVERED_WINDOWS}`,
    })
    if (diagnostics.length > 5) diagnostics.shift()
    saveWatermarks(watermarks, extract.statePath, diagnostics, pending)
  }
  persistState()

  const endReasons = new Set(extract.endReasons ?? DEFAULT_EXTRACT.endReasons)

  ctx.on('session/event', (session, event) => {
    // Subagent prompts are delegated tasks, not the user's self-disclosure. They
    // also arrive one turn at a time and can otherwise evict root-session windows.
    if (session?.header?.origin === 'subagent') return
    // Buffer EVERY root-session event: this observer is called for each appended
    // event, and it is the only event source we can rely on.
    eventLog.push(String(session?.id), event)
    if (event?.type === 'user/message') {
      const text = userTextBlocks(event).join(' ')
      const signals = domainContextFor(session).signals
      if (text) signals.pushUser(text)
    } else if (event?.type === 'tool/call') {
      signals.pushTool(eventText(event))
    }
    if (event?.type !== 'turn/end') return
    // Only turns that finished on purpose. `aborted` / `error` / `interrupted` /
    // `blocked` are skipped by default; `max-tokens` is NOT, because a truncated
    // turn still contains the user's message.
    if (!endReasons.has(event.data?.reason?.kind)) return
    const sessionId = String(session.id)
    // Slice by turn boundary over OUR buffered events — `session.events` is not an
    // array here, which is what made every earlier strategy yield an empty window.
    const span = turnSpanByBoundary(eventLog.get(sessionId), event)
    if (span.length === 0) return
    turnWindow.push(sessionId, {
      events: span,
      seq: event.seq,
      at: new Date().toISOString(),
      reason: event.data?.reason?.kind ?? null,
    })
    persistPending()
  })

  /**
   * A closed session takes its window with it.
   *
   * The idle timer only fires while the process lives, and restart recovery only
   * covers what was persisted — so without this, a session archived right after its
   * third turn waits for attention it will never get. `session/disposed` is the exact
   * moment "this conversation is over" is known.
   *
   * Only windows that reached `everyNTurns` are handed over: a session closing with
   * one or two turns is precisely the low-signal window the idle rule declines to
   * extract, and a shutdown disposes every session at once.
   */
  ctx.on('session/disposed', (session) => {
    if (session?.header?.origin === 'subagent') {
      domainContexts.delete(domainKey(session))
      return
    }
    const sessionId = String(session?.id ?? '')
    if (sessionId === '') {
      domainContexts.delete(domainKey(session))
      return
    }
    if (turnWindow.pending(sessionId) < extract.everyNTurns) {
      domainContexts.delete(domainKey(session))
      return
    }
    if (turnWindow.flushNow(sessionId) > 0) {
      ctx.logger?.info?.(`dsh-memvault: flushed ${sessionId.slice(-8)} when its session closed`)
    }
    domainContexts.delete(domainKey(session))
  })
}
