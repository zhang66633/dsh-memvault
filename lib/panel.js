/**
 * dsh-memvault — the panel's data API (host side).
 *
 * The panel is a browser half, and a browser cannot read a SQLite file or the
 * extraction state file. So the host half exposes exactly two **exact** routes
 * and the browser half renders what they answer:
 *
 *   GET  /memvault/api/status    → what is injected right now + how extraction is doing
 *   POST /memvault/api/refresh   → drop the render cache and answer with the fresh status
 *
 * Route choice: `exact` beats the SPA fallback in `dsh-host-webserver`'s match
 * order (exact over the whole table, then longest prefix, then fallback), so
 * these land before the shell's index/`/api` handlers and need no cooperation
 * from them.
 *
 * Trust: unlike the `/api` bridge, a route registered here is **not** admitted
 * by `dsh-client-connection` — that gate only guards its own `/api` route and
 * the index exchange. This content is the user's own memory, so the handlers
 * apply the same request-trust rule the bridge documents (`api-request-trust`):
 * a loopback `Host`, an `Origin` that equals it when present, and no
 * `Sec-Fetch-Site: cross-site`. That defends DNS rebinding and a cross-site
 * browser fetch; it is not identity, and the server still binds loopback only.
 */

import { isIP } from 'node:net'

/** Exact route the panel reads. */
export const STATUS_PATH = '/memvault/api/status'

/** Exact route that forces a re-read (bypasses the render TTL). */
export const REFRESH_PATH = '/memvault/api/refresh'

/** Exact route the panel writes core blocks through. */
export const BLOCKS_PATH = '/memvault/api/blocks'

/** Exact route that extracts the pending windows now (the 立即抽取 button). */
export const REINDEX_PATH = '/memvault/api/reindex'
export const FLUSH_PATH = '/memvault/api/flush'

/** Exact route the panel browses stored memories through (read-only). */
export const MEMORIES_PATH = '/memvault/api/memories'

/** Exact route for one memory's provenance (row + history + relations). */
export const MEMORY_PATH = '/memvault/api/memory'

/** Exact route for the structure view (scope dimensions, blocks, relation graph). */
export const STRUCTURE_PATH = '/memvault/api/structure'

/** Exact route for the panel's review flags (plugin state, never the store). */
export const FLAG_PATH = '/memvault/api/flag'

/** Exact route for the review queue (flagged memories + provenance + window). */
export const REVIEW_PATH = '/memvault/api/review'

/** Exact route that replays a retained extraction input (writes the store). */
export const REPLAY_PATH = '/memvault/api/replay'

/**
 * Exact route for the core-block proposal queue.
 *
 * GET lists (read-only), POST decides. Same path on purpose: an approval is a
 * statement about one proposal, and splitting the decision across two URLs would
 * only make "what did I just approve" harder to follow in a log.
 */
export const PROPOSALS_PATH = '/memvault/api/proposals'

/**
 * Exact route for domain packs.
 *
 * GET lists packs plus which ones are currently injected; POST creates/updates a
 * pack or moves its status. Authoring and approval share the route because both are
 * "a human deciding what background the model gets".
 */
export const DOMAIN_PATH = '/memvault/api/domain'

/**
 * Read-only plane for the six tacit-knowledge classes.
 *
 * A route rather than part of `status` because the panel polls status often and
 * these aggregates need two grouped queries; keeping them off the hot path is what
 * lets status stay cheap.
 */
export const KNOWLEDGE_PATH = '/memvault/api/knowledge'

/** The knowledge flow, merged from tables that already carry timestamps. */
export const TIMELINE_PATH = '/memvault/api/timeline'

/** Largest accepted JSON body; a core block is at most a few KiB. */
export const MAX_BODY_BYTES = 64 * 1024

/**
 * Longest block value shipped to the browser. A block can hold more (MemVault's
 * per-block `value_limit` is advisory), so this only clamps what the panel
 * renders and the true length travels beside it as `chars`.
 *
 * Not to be confused with `core/block-write.js`'s `BLOCK_VALUE_MAX`, which is the cap
 * on what a write may send.
 */
export const BLOCK_VALUE_CLAMP = 2000

/** Strip URL brackets from an IPv6 hostname. */
function urlHostname(url) {
  const hostname = url.hostname.toLowerCase()
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

/** Parse and validate a loopback Host authority without losing its explicit port. */
function parseLoopbackHost(value) {
  const text = String(value ?? '').trim()
  if (text === '' || /[\s/?#@\\]/.test(text)) return null
  let url
  try {
    url = new URL(`http://${text}`)
  } catch {
    return null
  }
  if (url.username !== '' || url.password !== '') return null
  const hostname = urlHostname(url)
  const family = isIP(hostname)
  const loopback = hostname === 'localhost'
    || (family === 4 && hostname.startsWith('127.'))
    || (family === 6 && hostname === '::1')
  if (!loopback) return null

  let port = null
  if (text.startsWith('[')) {
    const match = /^\[[^\]]+\](?::(\d+))?$/.exec(text)
    if (match === null) return null
    if (match[1] !== undefined) port = Number(match[1])
  } else {
    const colon = text.lastIndexOf(':')
    if (colon !== -1) {
      const rawPort = text.slice(colon + 1)
      if (!/^\d+$/.test(rawPort)) return null
      port = Number(rawPort)
    }
  }
  if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) return null
  return { hostname, port }
}

/** Parse an HTTP(S) Origin into normalized host and effective port. */
function parseHttpOrigin(value) {
  const text = String(value ?? '').trim()
  if (text === '') return null
  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username !== '' || url.password !== '') return null
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null
  const port = url.port === ''
    ? (url.protocol === 'http:' ? 80 : 443)
    : Number(url.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return { hostname: urlHostname(url), port, protocol: url.protocol }
}

/**
 * Whether a request may read the panel when no Host Connection rejection hook is
 * supplied. Accepts any 127/8 address, localhost, or [::1], normalizes Host and
 * Origin through URL parsing (including case and default ports), and refuses
 * cross-site requests. A missing Origin is allowed for non-browser callers.
 *
 * @param headers - node `IncomingHttpHeaders` (or a plain object in tests).
 */
export function isTrustedRequest(headers = {}) {
  if (String(headers['sec-fetch-site'] ?? '').trim().toLowerCase() === 'cross-site') return false
  const host = parseLoopbackHost(headers.host)
  if (host === null) return false
  const rawOrigin = headers.origin
  if (rawOrigin === undefined || rawOrigin === null || String(rawOrigin).trim() === '') return true
  const origin = parseHttpOrigin(rawOrigin)
  if (origin === null || origin.hostname !== host.hostname) return false
  const hostPort = host.port ?? (origin.protocol === 'http:' ? 80 : 443)
  return hostPort === origin.port
}

/** Write a JSON response. No-store: the panel always polls. */
export function sendJson(res, code, body) {
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

const clampValue = (value) => {
  const text = typeof value === 'string' ? value : String(value ?? '')
  return text.length > BLOCK_VALUE_CLAMP ? `${text.slice(0, BLOCK_VALUE_CLAMP)}…` : text
}

/**
 * Shape the panel's payload.
 *
 * @param options.read - read-half config plus the cache facts (`cacheAgeMs`,
 *   `renderedChars`, `droppedBlocks`, `error`, `enabled`).
 * @param options.blocks - the blocks the last read returned.
 * @param options.extract - write-half config plus `sessions` and `diagnostics`.
 * @param options.at - ISO timestamp of this snapshot.
 * @param options.writable - whether the blocks route accepts writes; the panel
 *   renders itself read-only when it is false, instead of offering buttons that
 *   would answer 403.
 * @param options.configIssues - `{ unknown, problems }` from the config resolver:
 *   keys the plugin ignored and values it could not use. Shown as a warning, so a
 *   typo in the patch is visible instead of only reaching the log.
 */
export function buildStatus({
  read = {}, blocks = [], extract = {}, at = new Date().toISOString(), writable = true, configIssues = {}, dbFile = {},
  paths = [], discovery = {}, writeScope = {}, proposals = null, domain = null,
} = {}) {
  return {
    at,
    writable: writable !== false,
    // Which domain packs are injected right now, and the one the scorer suspected.
    // `null` when the store is unavailable; `[]` means "looked, nothing active".
    domain: domain === null ? null : {
      packs: domain.packs ?? 0,
      approved: domain.approved ?? 0,
      active: Array.isArray(domain.active) ? domain.active : [],
      shadow: Array.isArray(domain.shadow) ? domain.shadow : [],
      probeDir: domain.probeDir ?? '',
      reasons: Array.isArray(domain.reasons) ? domain.reasons : [],
    },
    // Core-block proposals waiting for a human. `null` when the store is not
    // open (a read-only composition), which the panel renders as "unavailable"
    // rather than as an empty queue.
    proposals: proposals === null ? null : {
      pending: proposals.pending ?? 0,
      stale: proposals.stale ?? 0,
      applied: proposals.applied ?? 0,
      oldestAgeMs: proposals.oldestAgeMs ?? null,
    },
    configIssues: {
      unknown: configIssues.unknown ?? [],
      problems: configIssues.problems ?? [],
    },
    // Setup-time path validation, each entry `{ key, label, target, ok, detail }`.
    paths: Array.isArray(paths) ? paths : [],
    discovery: {
      source: discovery.source ?? 'none',
      found: discovery.found === true,
      projectDir: discovery.projectDir ?? '',
      candidates: Array.isArray(discovery.candidates) ? discovery.candidates : [],
    },
    // Which scope extraction writes under. Derived from `scopes` by the host half;
    // the panel used to display three config keys that no code path read.
    writeScope: {
      userId: writeScope.userId ?? null,
      agentId: writeScope.agentId ?? null,
      runId: writeScope.runId ?? null,
    },
    // Setup-time facts the panel shows next to the configured path: whether it
    // resolves to a real file. Zero rows plus a missing file is a wrong path;
    // zero rows plus a present file is a store that simply has nothing in it.
    db: {
      exists: dbFile.exists === true,
      bytes: Number.isFinite(dbFile.bytes) ? dbFile.bytes : 0,
      modifiedAt: dbFile.modifiedAt ?? null,
    },
    read: {
      enabled: read.enabled !== false,
      name: read.name ?? 'memvault:core',
      order: read.order ?? null,
      dbPath: read.dbPath ?? '',
      scopes: (read.scopes ?? []).map((s) => `${s.type}/${s.id}`),
      labels: read.labels ?? [],
      maxChars: read.maxChars ?? null,
      refreshMs: read.refreshMs ?? null,
      cacheAgeMs: read.cacheAgeMs ?? null,
      renderedChars: read.renderedChars ?? 0,
      blockCount: blocks.length,
      // Blocks that exist but did not fit the character budget. Reported so an
      // emptied injection is not mistaken for a missing configuration.
      droppedBlocks: read.droppedBlocks ?? 0,
      error: read.error ?? null,
    },
    blocks: blocks.map((b) => ({
      scope: `${b.scopeType}/${b.scopeId}`,
      scopeType: b.scopeType,
      scopeId: b.scopeId,
      label: b.label,
      limit: b.limit ?? null,
      chars: typeof b.value === 'string' ? b.value.length : 0,
      value: clampValue(b.value),
    })),
    extract: {
      enabled: extract.enabled !== false,
      everyNTurns: extract.everyNTurns ?? null,
      endReasons: extract.endReasons ?? [],
      includeAssistant: extract.includeAssistant === true,
      includeTools: extract.includeTools === true,
      maxInputChars: extract.maxInputChars ?? null,
      minTranscriptChars: extract.minTranscriptChars ?? null,
      timeoutMs: extract.timeoutMs ?? null,
      projectDir: extract.projectDir ?? '',
      statePath: extract.statePath ?? '',
      sessions: extract.sessions ?? 0,
      diagnostics: extract.diagnostics ?? [],
      // The window policy and what is currently waiting in it: without this the
      // panel would show knobs but not whether anything is actually queued.
      window: {
        everyNTurns: extract.everyNTurns ?? null,
        idleMs: extract.idleMs ?? null,
        windowTurns: extract.windowTurns ?? null,
        pending: extract.pendingWindows ?? [],
    pendingDropped: extract.pendingStats ?? null,
      },
    },
  }
}

/** Convert a stream chunk to bytes without counting UTF-16 code units. */
function bodyChunkBuffer(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk
  if (ArrayBuffer.isView(chunk)) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  if (chunk instanceof ArrayBuffer) return Buffer.from(chunk)
  return Buffer.from(typeof chunk === 'string' ? chunk : String(chunk ?? ''), 'utf8')
}

/**
 * Read and parse a JSON request body, bounded by bytes.
 *
 * Returns `{ body }`, `{ error }` or `{ tooLarge: true }`; never throws and never
 * destroys an oversized request. Once the limit is exceeded, accumulated chunks
 * are released, the request is resumed for draining, and the caller can still
 * send a 413 response.
 */
export function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve) => {
    if (typeof req?.on !== 'function') {
      resolve({ body: {} })
      return
    }
    let chunks = []
    let total = 0
    let accepting = true
    let done = false
    const settle = (value) => {
      if (done) return
      done = true
      resolve(value)
    }
    const stop = () => {
      accepting = false
      chunks = []
      total = 0
    }
    const drain = () => {
      try { req.resume?.() } catch { /* already gone */ }
    }
    req.on('data', (chunk) => {
      if (!accepting) return
      let bytes
      try {
        bytes = bodyChunkBuffer(chunk)
      } catch {
        stop()
        settle({ error: 'body read failed' })
        drain()
        return
      }
      if (total + bytes.length > maxBytes) {
        stop()
        settle({ tooLarge: true })
        drain()
        return
      }
      chunks.push(bytes)
      total += bytes.length
    })
    req.on('end', () => {
      if (!accepting) return
      accepting = false
      const raw = Buffer.concat(chunks, total).toString('utf8')
      chunks = []
      total = 0
      if (raw.trim() === '') {
        settle({ body: {} })
        return
      }
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) || parsed === null || typeof parsed !== 'object') {
          settle({ error: 'body must be a JSON object' })
          return
        }
        settle({ body: parsed })
      } catch {
        settle({ error: 'body is not valid JSON' })
      }
    })
    req.on('aborted', () => {
      if (!accepting) return
      stop()
      settle({ error: 'body read aborted' })
    })
    req.on('error', () => {
      if (!accepting) return
      stop()
      settle({ error: 'body read failed' })
    })
  })
}

/**
 * Wire the payload into node-http handlers.
 *
 * @param options.status - `() => payload`; must not throw.
 * @param options.refresh - `() => payload` after forcing a re-read.
 * @param options.writeBlock - `(input) => Promise<{ok, status, error?, action?, result?}>`;
 *   absent means the write route answers 405, so a composition can expose the
 *   panel read-only.
 * @param options.flush - `() => Promise<{flushed}> | {flushed}`; extracts every
 *   pending window now. Absent means the flush route answers 405.
 * @param options.readMemories - `(query) => { rows, total, … }` for the browse
 *   route; absent means that route answers 405.
 * @param options.readProvenance - `(id) => { memory, history, relations, missing }`.
 * @param options.writeFlag - `(input) => { ok, … }` for the review flags; absent
 *   (or a read-only panel) means that route answers 403.
 * @param options.readReview - `() => { items, total, truncated }` for the queue.
 * @param options.replay - `({ input }) => { ok, … }` for the replay route; absent
 *   (or a read-only panel) means that route answers 403, because a replay writes
 *   the store.
 * @param options.requestRejection - optional `(req) => 401 | 403 | undefined`.
 *   When supplied it replaces the fallback trust check; undefined admits the
 *   request, while 401/403 are returned as JSON without running the route.
 * @returns `{ status, refresh, blocks, flush, memories, memory, flag, review, replay }`.
 */
export function createPanelApi({
  status, refresh, writeBlock = null, flush = null, readMemories = null,
  readProvenance = null, writeFlag = null, readReview = null, replay = null, readStructure = null,
  reindex = null, readProposals = null, decideProposal = null,
  readDomains = null, writeDomain = null, readKnowledge = null, readTimeline = null,
  requestRejection = null,
}) {
  const guard = (req, res) => {
    if (typeof requestRejection === 'function') {
      let rejection
      try {
        rejection = requestRejection(req)
      } catch {
        rejection = 403
      }
      if (rejection !== undefined) {
        const code = rejection === 401 ? 401 : 403
        sendJson(res, code, { ok: false, error: code === 401 ? 'unauthorized' : 'forbidden' })
        return false
      }
      return true
    }
    if (!isTrustedRequest(req?.headers)) {
      sendJson(res, 403, { ok: false, error: 'untrusted request: loopback host, matching origin, same-site only' })
      return false
    }
    return true
  }
  const wrap = (fn, method) => async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== method) {
      sendJson(res, 405, { ok: false, error: `${method} only` })
      return
    }
    try {
      sendJson(res, 200, { ok: true, ...(await fn(req)) })
    } catch (error) {
      // A panel must never look like a broken memory bridge: report, do not throw.
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * The one write route. POST-only, trust-guarded, and gone entirely when the
   * plugin has no writer (config `panel.writes: false`).
   */
  const blocks = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'POST only' })
      return
    }
    if (!writeBlock) {
      sendJson(res, 403, { ok: false, error: 'writing is disabled (config panel.writes: false)' })
      return
    }
    const read = await readJsonBody(req)
    if (read.tooLarge) {
      sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
      return
    }
    if (read.error) {
      sendJson(res, 400, { ok: false, error: read.error })
      return
    }
    try {
      const out = await writeBlock(read.body)
      if (!out?.ok) {
        sendJson(res, out?.status ?? 502, { ok: false, error: String(out?.error ?? 'write failed') })
        return
      }
      sendJson(res, 200, { ok: true, action: out.action, result: out.result ?? null })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Extract every pending window now.
   *
   * The work is queued, not awaited: a window can take a while (a Python process
   * plus an LLM call), and a panel does not need to hold the request open for it.
   * The answer says how many sessions were handed over; the panel refreshes to
   * show the outcomes as they land.
   */
  const flushNow = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'POST only' })
      return
    }
    if (!flush) {
      sendJson(res, 405, { ok: false, error: 'extraction is disabled (config extract.enabled: false)' })
      return
    }
    try {
      const out = await flush()
      sendJson(res, 200, { ok: true, flushed: out?.flushed ?? 0 })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Browse stored memories. Read-only, and deliberately a plain substring query:
   * semantic recall is the model's tool (`memory_search`), not a panel poll.
   *
   * The query string is the whole request, so a filter that was ignored is echoed
   * back in `applied` — a browse that silently drops a filter is worse than one
   * that reports what it did.
   */
  const memories = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readMemories) {
      sendJson(res, 405, { ok: false, error: 'memory browsing is unavailable in this composition' })
      return
    }
    try {
      const params = new URL(req.url ?? '/', 'http://localhost').searchParams
      const query = Object.fromEntries(params.entries())
      sendJson(res, 200, { ok: true, ...readMemories(query) })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /** One memory's provenance: the row, its audit trail, its contradictions. */
  const memory = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readProvenance) {
      sendJson(res, 405, { ok: false, error: 'provenance is unavailable in this composition' })
      return
    }
    try {
      const id = new URL(req.url ?? '/', 'http://localhost').searchParams.get('id') ?? ''
      const result = readProvenance(id)
      sendJson(res, result?.missing === true ? 404 : 200, { ok: result?.missing !== true, ...result })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Mark or unmark one memory for review.
   *
   * This is the panel's only judgement, and it writes **plugin state**: MemVault
   * is untouched, which is why the panel can offer it while still promising never
   * to modify the store. It answers with the whole (bounded) flag map so the
   * client needs no second round trip.
   */
  const flag = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'POST only' })
      return
    }
    if (!writeFlag) {
      sendJson(res, 403, { ok: false, error: 'flagging is disabled (config panel.writes: false)' })
      return
    }
    const read = await readJsonBody(req)
    if (read.tooLarge) {
      sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
      return
    }
    if (read.error) {
      sendJson(res, 400, { ok: false, error: read.error })
      return
    }
    const id = typeof read.body?.id === 'string' ? read.body.id.trim() : ''
    if (id === '') {
      sendJson(res, 400, { ok: false, error: 'id is required' })
      return
    }
    const flagged = read.body?.flagged
    if (flagged !== true && flagged !== false) {
      sendJson(res, 400, { ok: false, error: 'flagged must be true or false' })
      return
    }
    try {
      const out = await writeFlag({ id, flagged, note: read.body?.note })
      if (out?.ok !== true) {
        sendJson(res, out?.status ?? 400, { ok: false, error: String(out?.error ?? 'flag failed') })
        return
      }
      sendJson(res, 200, { ok: true, id, flagged, ...out })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /** The review queue: what is flagged, where it came from, what can be replayed. */
  const review = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readReview) {
      sendJson(res, 405, { ok: false, error: 'the review queue is unavailable in this composition' })
      return
    }
    try {
      sendJson(res, 200, { ok: true, ...readReview() })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Replay a retained input.
   *
   * The one panel action that writes the store — and it writes it through
   * the extractor's own `add()` (`core/write.js`), so ADD/UPDATE/supersede, the audit trail and
   * the relation bookkeeping all stay in one implementation. The caller supplies
   * an explicit `key`; nothing here picks a window on its own.
   */
  const replayNow = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'POST only' })
      return
    }
    if (!replay) {
      sendJson(res, 403, { ok: false, error: 'replay needs the write half (config panel.writes: true and extract.enabled: true)' })
      return
    }
    const read = await readJsonBody(req)
    if (read.tooLarge) {
      sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
      return
    }
    if (read.error) {
      sendJson(res, 400, { ok: false, error: read.error })
      return
    }
    try {
      const out = await replay({ input: read.body })
      if (!out?.ok) {
        sendJson(res, out?.status ?? 400, { ok: false, error: String(out?.error ?? 'replay failed') })
        return
      }
      // Queued, not awaited: an extraction is an embedding call plus a model request,
      // and the panel learns the outcome from the next status poll.
      sendJson(res, 202, { ok: true, key: out.key, extractor: out.extractor, queued: out.queued === true })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /** The store's shape: dimension counts, block occupancy, the relation graph. */
  const structure = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readStructure) {
      sendJson(res, 405, { ok: false, error: 'the structure view is unavailable in this composition' })
      return
    }
    try {
      sendJson(res, 200, { ok: true, ...readStructure() })
    } catch (error) {
      // Unlike the browse list, a structure view with no data is misleading: it
      // would draw an empty graph and read as "the store is empty".
      sendJson(res, 500, { ok: false, error: `cannot read the store: ${String(error?.message ?? error)}` })
    }
  }

  /**
   * Re-embedding, or the report of what it would cost.
   *
   * A full (req, res) handler like `blocks`, not a `wrap()` one: this route needs the parsed
   * body to know whether the caller asked for a dry run or for the write, and `wrap()` hands
   * the handler the request, not its body.
   */
  const reindexNow = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'POST only' })
      return
    }
    if (!reindex) {
      sendJson(res, 403, { ok: false, error: 'reindexing needs the write half (extract.enabled: true)' })
      return
    }
    const read = await readJsonBody(req)
    if (read.tooLarge) {
      sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
      return
    }
    if (read.error) {
      sendJson(res, 400, { ok: false, error: read.error })
      return
    }
    // The dry run is the default; only an explicit apply writes.
    const out = await reindex({ apply: read.body?.apply === true })
    if (out?.ok) sendJson(res, 200, { ok: true, report: out.report })
    else sendJson(res, 500, { ok: false, error: String(out?.error ?? 'reindex failed') })
  }

  /**
   * The proposal queue: read it with GET, decide one with POST.
   *
   * The decision is the only place in the plugin where a block changes without a
   * human typing its new value, so this handler does not accept a `value` field at
   * all: it can approve, refuse or undo what was already proposed, and nothing else.
   */
  const proposalsRoute = async (req, res) => {
    if (!guard(req, res)) return
    try {
      if (req.method === 'GET') {
        if (!readProposals) {
          sendJson(res, 405, { ok: false, error: 'the proposal queue is unavailable in this composition' })
          return
        }
        const url = new URL(String(req.url ?? '/'), 'http://127.0.0.1')
        const status = url.searchParams.get('status') ?? 'pending'
        const limit = Number(url.searchParams.get('limit') ?? 20)
        sendJson(res, 200, { ok: true, ...readProposals({ status, limit }) })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'GET or POST only' })
        return
      }
      if (!decideProposal) {
        sendJson(res, 403, { ok: false, error: 'approving needs the write half (config panel.writes: true)' })
        return
      }
      const read = await readJsonBody(req)
      if (read.tooLarge) {
        sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
        return
      }
      if (read.error) {
        sendJson(res, 400, { ok: false, error: read.error })
        return
      }
      const out = await decideProposal(read.body ?? {})
      if (!out?.ok) {
        sendJson(res, out?.status ?? 400, {
          ok: false,
          error: String(out?.error ?? 'the decision failed'),
          currentUpdatedAt: out?.currentUpdatedAt ?? null,
          cooledUntil: out?.cooledUntil ?? null,
        })
        return
      }
      sendJson(res, 200, {
        ok: true,
        proposal: out.proposal ?? null,
        row: out.row ?? null,
        superseded: out.superseded ?? [],
      })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Domain packs: read the shelf with GET, author or approve one with POST.
   *
   * The status change is separate from the upsert (`action: 'status'` vs
   * `action: 'upsert'`) because they have different authorities: a status change
   * needs a source, an upsert may be a draft.
   */
  const domainRoute = async (req, res) => {
    if (!guard(req, res)) return
    try {
      if (req.method === 'GET') {
        if (!readDomains) {
          sendJson(res, 405, { ok: false, error: 'domain packs are unavailable in this composition' })
          return
        }
        sendJson(res, 200, { ok: true, ...readDomains() })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'GET or POST only' })
        return
      }
      if (!writeDomain) {
        sendJson(res, 403, { ok: false, error: 'authoring domains needs the write half (config panel.writes: true)' })
        return
      }
      const read = await readJsonBody(req)
      if (read.tooLarge) {
        sendJson(res, 413, { ok: false, error: `body is larger than ${MAX_BODY_BYTES} bytes` })
        return
      }
      if (read.error) {
        sendJson(res, 400, { ok: false, error: read.error })
        return
      }
      const out = await writeDomain(read.body ?? {})
      if (!out?.ok) {
        sendJson(res, out?.status ?? 400, { ok: false, error: String(out?.error ?? 'the write failed') })
        return
      }
      sendJson(res, 200, { ok: true, domain: out.domain ?? null })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /** The flow view: GET only, same read-only rule as the health plane. */
  const timelineRoute = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readTimeline) {
      sendJson(res, 503, { ok: false, error: 'the timeline is unavailable in this composition' })
      return
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const limit = Number(url.searchParams.get('limit') ?? 60)
      sendJson(res, 200, { ok: true, ...readTimeline({ limit: Number.isFinite(limit) ? limit : 60 }) })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  /**
   * Knowledge health: read-only, GET only.
   *
   * No POST: a knowledge row is written by the capture channel, never typed by
   * hand, and its promotion path goes through the proposal queue like everything
   * else that can reach the prompt.
   */
  const knowledgeRoute = async (req, res) => {
    if (!guard(req, res)) return
    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, error: 'GET only' })
      return
    }
    if (!readKnowledge) {
      sendJson(res, 503, { ok: false, error: 'the knowledge plane is unavailable in this composition' })
      return
    }
    try {
      sendJson(res, 200, { ok: true, ...readKnowledge() })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
    }
  }

  return {
    status: wrap(() => status(), 'GET'),
    refresh: wrap(() => refresh(), 'POST'),
    blocks,
    flush: flushNow,
    memories,
    memory,
    flag,
    review,
    replay: replayNow,
    structure,
    reindex: reindexNow,
    proposals: proposalsRoute,
    domain: domainRoute,
    knowledge: knowledgeRoute,
    timeline: timelineRoute,
  }
}
