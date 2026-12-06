/**
 * The in-plugin memory store (M0 of the JS core).
 *
 * Owns one SQLite file via `node:sqlite`; no Python, no service. The API is the
 * small surface the importers need now and the extraction/retrieval path will
 * use later: memories (with supersede), blocks, relations, history, flags.
 *
 * Two decisions carried over from the design doc:
 *
 * - **Writes never update a memory's text in place.** `supersede()` inserts the
 *   new version and points the old row at it, so "what did we believe in
 *   March?" stays answerable and the audit trail is not a reconstruction.
 * - **Scopes are enforced by the store**, not by callers: a row with no
 *   user/agent/run is rejected by the schema's CHECK as well as here, because a
 *   memory that belongs to nothing is unfindable later.
 */
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'

import { DDL, SCHEMA_VERSION } from './schema.js'

export { SCHEMA_VERSION } from './schema.js'

export const MEMORY_TYPES = ['user', 'agent', 'procedural']

/** Stable, collision-safe fingerprint for the three orthogonal scope axes. */
export function memoryScopeFingerprint(scope = {}) {
  return JSON.stringify([scope.userId ?? null, scope.agentId ?? null, scope.runId ?? null])
}

/**
 * Stable identity of one piece of knowledge.
 *
 * The scope fingerprint is part of the key: the same sentence extracted for two
 * users must not collapse into one `knowledge` row. Kept here so the v4 migration
 * and the live writer use exactly the same algorithm.
 */
export function knowledgeDedupeKey(kind, text, scope = {}) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  return createHash('sha1')
    .update(`${String(kind ?? '').trim().toLowerCase()}\u0000${normalized}\u0000${memoryScopeFingerprint(scope)}`)
    .digest('hex')
}

function hasNonEmptyMetadata(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0
}

/** The store's clock, injectable so tests are deterministic. */
export function nowIso() {
  return new Date().toISOString()
}

/** `mem_` + 12 hex characters, the same shape the Python engine used. */
export function newMemoryId() {
  return `mem_${randomBytes(6).toString('hex')}`
}

function parseMetadata(value) {
  if (typeof value !== 'string') return value ?? {}
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

/** Raw row -> the API shape (camelCase, metadata parsed). */
export function toMemory(row) {
  if (!row) return null
  return {
    id: row.id,
    userId: row.user_id,
    agentId: row.agent_id,
    runId: row.run_id,
    text: row.text,
    type: row.memory_type,
    metadata: parseMetadata(row.metadata),
    origin: row.origin,
    sourceRef: row.source_ref,
    confidence: row.confidence,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    validFrom: row.valid_from,
    supersededBy: row.superseded_by,
  }
}

/**
 * A block row in the shape `blocks_history` stores.
 *
 * Kept camelCase on purpose: the JSON in `row_before` / `row_after` is read back
 * by the panel and by rollback, both of which speak the API shape, not the SQL one.
 */
function toBlockRow(row) {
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

export class CoreStore {
  constructor(path = ':memory:', { now = nowIso } = {}) {
    this.path = path
    this.now = now
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.closed = false
    this.txDepth = 0

    // Remember whether this is a new file before CREATE IF NOT EXISTS masks that
    // fact. A fresh store should be stamped current without fake migration steps;
    // an older store must run every data migration before its version moves.
    const hadMeta = this.db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get()
    const hadTables = this.db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1").get()
    const priorVersion = hadMeta
      ? this.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get()?.value ?? null
      : null
    const parsedPrior = Number.parseInt(priorVersion ?? '', 10)
    if (Number.isFinite(parsedPrior) && parsedPrior > SCHEMA_VERSION) {
      this.db.close()
      throw new Error(`store schema v${parsedPrior} is newer than supported v${SCHEMA_VERSION}; upgrade the plugin or restore a compatible backup`)
    }
    try {
      this.db.exec(DDL)
      this.migration = this.migrate({ priorVersion, fresh: !hadMeta && !hadTables })
    } catch (error) {
      try { this.db.close() } catch { /* preserve the original failure */ }
      this.closed = true
      throw error
    }
  }

  close() {
    if (!this.closed) {
      this.db.close()
      this.closed = true
    }
  }

  /**
   * Bring an older database up to {@link SCHEMA_VERSION}.
   *
   * v2 adds six tables (`block_proposals`, `blocks_history`, `knowledge`,
   * `knowledge_evidence`, `retrievals`, `domains`, `domain_events`) and nothing
   * else: the DDL is all `CREATE ... IF NOT EXISTS`, so an old file gains the new
   * tables by simply opening it. The only *data* migration is the before-image
   * backfill for blocks that already exist — without it, the first approval after
   * the upgrade would be the first block event ever recorded, and "roll back to
   * what it was before 0.11" would be unanswerable.
   *
   * The backfill is guarded by "history empty and blocks non-empty" rather than by
   * the stored version: a database created before `meta` existed would otherwise
   * be stamped current and never get its snapshots.
   *
   * @returns `{ from, to, steps }` — recorded on the instance as `migration`.
   */
  migrate({ priorVersion, fresh = false } = {}) {
    if (fresh) {
      this.db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)")
        .run(String(SCHEMA_VERSION))
      return { from: 0, to: SCHEMA_VERSION, steps: [] }
    }

    const row = priorVersion !== undefined
      ? { value: priorVersion }
      : this.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get()
    const from = Number.parseInt(row?.value ?? '', 10) || 0
    if (from > SCHEMA_VERSION) {
      throw new Error(`store schema v${from} is newer than supported v${SCHEMA_VERSION}`)
    }
    const steps = []

    const blocks = this.db.prepare(
      'SELECT scope_type, scope_id, label, value, value_limit, position, created_at, updated_at FROM blocks',
    ).all()
    const historyCount = this.db.prepare('SELECT COUNT(*) AS n FROM blocks_history').get()?.n ?? 0
    if (blocks.length > 0 && historyCount === 0) {
      this.transaction(() => {
        for (const block of blocks) this.appendBlockHistory({ row: block, action: 'migrate', actor: 'migrate' })
      })
      steps.push(`blocks_history:+${blocks.length}`)
    }

    if (from < SCHEMA_VERSION) {
      // v3: two nullable columns on `knowledge`. ALTER TABLE ADD COLUMN is safe on a
      // live database (it does not rewrite rows), which is why this one is a real
      // migration step rather than a new table.
      const columns = new Set(this.db.prepare("PRAGMA table_info('knowledge')").all().map((row) => row.name))
      for (const column of ['promoted_at', 'proposal_id']) {
        if (!columns.has(column)) {
          this.db.exec(`ALTER TABLE knowledge ADD COLUMN ${column} TEXT`)
          steps.push(`knowledge:+${column}`)
        }
      }

      // v4: the old key was sha1(kind + text), so the UNIQUE(scope_level, domain,
      // dedupe_key) constraint accidentally deduped across users/agents/runs. Keep
      // the existing constraint (no table rebuild) but rewrite every key using the
      // owning memory's scope. The whole rewrite is one transaction.
      const legacy = this.db.prepare(`
        SELECT k.memory_id, k.kind, m.text, m.user_id, m.agent_id, m.run_id
          FROM knowledge k
          JOIN memories m ON m.id = k.memory_id
      `).all()
      if (legacy.length > 0) {
        this.transaction(() => {
          for (const item of legacy) {
            const key = knowledgeDedupeKey(item.kind, item.text, {
              userId: item.user_id,
              agentId: item.agent_id,
              runId: item.run_id,
            })
            this.db.prepare('UPDATE knowledge SET dedupe_key = ? WHERE memory_id = ?')
              .run(key, item.memory_id)
          }
        })
        steps.push(`knowledge:scope-dedupe:+${legacy.length}`)
      }

      this.db.prepare(`
        INSERT INTO meta (key, value) VALUES ('schema_version', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(String(SCHEMA_VERSION))
      steps.push(`schema_version:${from}->${SCHEMA_VERSION}`)
    }
    return { from, to: SCHEMA_VERSION, steps }
  }

  /**
   * One block event: the before-image is required for every action except
   * `create`, and the after-image for every action except `delete`.
   *
   * Blocks have no version column, so this table *is* the version history. It is
   * written only from here so a block change can never be recorded twice or with
   * a missing snapshot.
   */
  appendBlockHistory({
    row = null,
    before = null,
    after = null,
    action,
    actor = 'system',
    proposalId = null,
    at = null,
  } = {}) {
    const source = row ?? after ?? before
    if (!source) throw new Error('appendBlockHistory needs a block row')
    this.db.prepare(
      `INSERT INTO blocks_history
         (scope_type, scope_id, label, action, row_before, row_after, proposal_id, actor, at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(
      source.scope_type, source.scope_id, source.label, action,
      before ? JSON.stringify(toBlockRow(before)) : null,
      after ? JSON.stringify(toBlockRow(after)) : (row && action !== 'delete' ? JSON.stringify(toBlockRow(row)) : null),
      proposalId, actor, at ?? this.now(),
    )
  }

  /**
   * Record one retrieval. The flywheel's verification step has no other input:
   * "this knowledge was fetched and did not answer" is as informative as a hit,
   * and neither is recoverable from the memories table afterwards.
   */
  recordRetrieval({
    query,
    topId = null,
    hit = false,
    answerable = null,
    keyword = 0,
    vector = 0,
    injected = false,
    at = null,
  } = {}) {
    this.db.prepare(
      `INSERT INTO retrievals (at, query, top_id, hit, answerable, channel_kw, channel_vec, injected)
       VALUES (?,?,?,?,?,?,?,?)`,
    ).run(
      at ?? this.now(),
      String(query ?? '').trim().slice(0, 200),
      topId ?? null,
      hit ? 1 : 0,
      answerable === true ? 1 : answerable === false ? 0 : null,
      Number.isFinite(keyword) ? keyword : 0,
      Number.isFinite(vector) ? vector : 0,
      injected ? 1 : 0,
    )
  }

  /**
   * Run `fn` inside one write transaction.
   *
   * **Reentrant.** An approval wraps the block write and the proposal update in
   * one transaction, and the block write itself is also written to be safe on its
   * own — so `commitBlock` runs inside a transaction and calls back into one.
   * SQLite refuses `BEGIN` inside `BEGIN` ("cannot start a transaction within a
   * transaction"), so an inner call joins the outer transaction instead of
   * opening a second one: the outermost commit is the only one that matters.
   */
  transaction(fn) {
    if (this.txDepth > 0) return fn()
    this.db.exec('BEGIN IMMEDIATE')
    this.txDepth = 1
    try {
      const out = fn()
      this.db.exec('COMMIT')
      return out
    } catch (err) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        // A failed rollback must not hide the original error.
      }
      throw err
    } finally {
      this.txDepth = 0
    }
  }

  // ── memories ─────────────────────────────────────────────────────────────

  addMemory({
    id = null,
    userId = null,
    agentId = null,
    runId = null,
    text,
    type = 'user',
    metadata = {},
    origin = 'manual',
    sourceRef = null,
    confidence = 1.0,
    createdAt = null,
    actor = null,
  } = {}) {
    const body = String(text ?? '').trim()
    if (!body) throw new Error('memory text is required')
    if (!userId && !agentId && !runId) throw new Error('at least one scope id is required')
    if (!MEMORY_TYPES.includes(type)) throw new Error(`unknown memory type: ${type}`)
    const at = createdAt || this.now()
    const memoryId = id || newMemoryId()
    return this.transaction(() => {
      this.db.prepare(`
        INSERT INTO memories
          (id, user_id, agent_id, run_id, text, memory_type, metadata, origin,
           source_ref, confidence, created_at, updated_at, valid_from, superseded_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)
      `).run(
        memoryId, userId, agentId, runId, body, type,
        JSON.stringify(metadata ?? {}), origin, sourceRef, confidence,
        at, at, at,
      )
      this.db.prepare(`
        INSERT INTO history (memory_id, action, old_text, new_text, actor, at)
        VALUES (?, 'add', NULL, ?, ?, ?)
      `).run(memoryId, body, actor || origin, at)
      return this.getMemory(memoryId)
    })
  }

  getMemory(id) {
    const row = this.db.prepare('SELECT * FROM memories WHERE id = ?').get(id)
    return toMemory(row)
  }

  /** Current (not superseded) memories, optionally narrowed by scope. */
  currentMemories({ userId = null, agentId = null, runId = null, limit = 100 } = {}) {
    const where = ['superseded_by IS NULL']
    const params = []
    for (const [column, value] of [['user_id', userId], ['agent_id', agentId], ['run_id', runId]]) {
      if (value != null) {
        where.push(`${column} = ?`)
        params.push(value)
      }
    }
    const rows = this.db.prepare(`
      SELECT * FROM memories WHERE ${where.join(' AND ')}
      ORDER BY created_at DESC, rowid DESC LIMIT ?
    `).all(...params, limit)
    return rows.map(toMemory)
  }

  /**
   * Replace a memory with a new version.
   *
   * The old row is kept (and still reachable by id); only `superseded_by` links
   * it to the new one, so retrieval defaults to the current view without
   * destroying history.
   */
  supersede(oldId, input = {}) {
    return this.transaction(() => {
      const oldRow = this.db.prepare('SELECT * FROM memories WHERE id = ?').get(oldId)
      if (!oldRow) throw new Error(`no such memory: ${oldId}`)
      if (oldRow.superseded_by !== null) {
        throw new Error(`memory ${oldId} is already superseded by ${oldRow.superseded_by}`)
      }
      const old = toMemory(oldRow)
      const at = this.now()
      const created = this.addMemory({
        userId: input.userId ?? old.userId,
        agentId: input.agentId ?? old.agentId,
        runId: input.runId ?? old.runId,
        text: input.text,
        type: input.type ?? old.type,
        // An empty metadata object means "no new metadata", not "erase it".
        metadata: hasNonEmptyMetadata(input.metadata) ? input.metadata : old.metadata,
        origin: input.origin ?? old.origin,
        sourceRef: input.sourceRef ?? old.sourceRef,
        confidence: input.confidence ?? old.confidence,
        actor: input.actor ?? 'system',
      })
      const updated = this.db.prepare(
        'UPDATE memories SET superseded_by = ?, updated_at = ? WHERE id = ? AND superseded_by IS NULL',
      ).run(created.id, at, oldId)
      if (updated.changes !== 1) {
        throw new Error(`memory ${oldId} was superseded concurrently`)
      }
      this.db.prepare(`
        INSERT INTO history (memory_id, action, old_text, new_text, actor, at)
        VALUES (?, 'supersede', ?, ?, ?, ?)
      `).run(oldId, old.text, created.text, input.actor ?? 'system', at)
      return created
    })
  }

  deleteMemory(id) {
    this.db.prepare('DELETE FROM memories WHERE id = ?').run(id)
  }

  /**
   * Candidate memories for a fact, by keyword, current versions only.
   *
   * FTS5's trigram tokenizer only indexes substrings of three or more
   * characters, so a two-character query ("端口") yields nothing; those fall
   * back to a LIKE scan, which is fine at this store's size and honest about
   * being a scan. A malformed MATCH also falls back rather than throwing.
   */
  keywordCandidates(query, { userId = null, agentId = null, runId = null, limit = 3 } = {}) {
    const term = String(query ?? '').trim()
    if (!term) return []
    const scopeSql = []
    const params = []
    for (const [column, value] of [['m.user_id', userId], ['m.agent_id', agentId], ['m.run_id', runId]]) {
      if (value != null) {
        scopeSql.push(`${column} = ?`)
        params.push(value)
      }
    }
    const scopeWhere = scopeSql.length ? ` AND ${scopeSql.join(' AND ')}` : ''
    const chars = [...term].length
    let rows = []
    if (chars >= 3) {
      try {
        rows = this.db.prepare(`
          SELECT m.*, bm25(memories_fts) AS rank
          FROM memories_fts JOIN memories m ON m.rowid = memories_fts.rowid
          WHERE memories_fts MATCH ? AND m.superseded_by IS NULL${scopeWhere}
          ORDER BY rank LIMIT ?
        `).all(term, ...params, limit)
      } catch {
        rows = []
      }
    }
    if (!rows.length) {
      rows = this.db.prepare(`
        SELECT m.*, NULL AS rank FROM memories m
        WHERE m.superseded_by IS NULL AND m.text LIKE '%' || ? || '%'${scopeWhere}
        ORDER BY m.created_at DESC LIMIT ?
      `).all(term, ...params, limit)
    }
    return rows.map((row) => ({ ...toMemory(row), rank: row.rank ?? null }))
  }

  // ── embeddings ───────────────────────────────────────────────────────────

  /** Store one model's vector for a memory (a row per model, never in-row). */
  saveEmbedding(memoryId, model, vector) {
    const floats = vector instanceof Float32Array ? vector : new Float32Array(vector)
    const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength)
    this.db.prepare(`
      INSERT INTO memory_embeddings (memory_id, model, dim, vector, created_at)
      VALUES (?,?,?,?,?)
      ON CONFLICT(memory_id, model) DO UPDATE SET
        vector = excluded.vector, dim = excluded.dim, created_at = excluded.created_at
    `).run(memoryId, model, floats.length, bytes, this.now())
  }

  /** memory_id -> Float32Array for one model. */
  vectorMap(model) {
    const rows = this.db.prepare(
      'SELECT memory_id, vector, dim FROM memory_embeddings WHERE model = ?',
    ).all(model)
    const map = new Map()
    for (const row of rows) {
      const floats = new Float32Array(row.dim)
      new Uint8Array(floats.buffer).set(row.vector.subarray(0, row.dim * 4))
      map.set(row.memory_id, floats)
    }
    return map
  }

  // ── blocks ───────────────────────────────────────────────────────────────

  setBlock({ scopeType, scopeId, label, value, valueLimit = 2000, position = 0, createdAt = null } = {}) {
    if (!['user', 'agent'].includes(scopeType)) throw new Error(`unknown scope type: ${scopeType}`)
    const at = this.now()
    this.db.prepare(`
      INSERT INTO blocks (scope_type, scope_id, label, value, value_limit, position, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(scope_type, scope_id, label) DO UPDATE SET
        value = excluded.value,
        value_limit = excluded.value_limit,
        position = excluded.position,
        updated_at = excluded.updated_at
    `).run(scopeType, scopeId, label, String(value), valueLimit, position, createdAt || at, at)
    return this.db.prepare(
      'SELECT * FROM blocks WHERE scope_type = ? AND scope_id = ? AND label = ?',
    ).get(scopeType, scopeId, label)
  }

  /** One block row, or undefined. The read side of every commit and rollback. */
  getBlock({ scopeType, scopeId, label } = {}) {
    return this.db.prepare(
      'SELECT * FROM blocks WHERE scope_type = ? AND scope_id = ? AND label = ?',
    ).get(scopeType, scopeId, label)
  }

  getBlocks(scopeType, scopeId) {
    return this.db.prepare(`
      SELECT * FROM blocks WHERE scope_type = ? AND scope_id = ?
      ORDER BY position, label
    `).all(scopeType, scopeId)
  }

  // ── relations & history & flags ──────────────────────────────────────────

  addRelation(sourceId, targetId, kind = 'related', weight = 0) {
    this.db.prepare(`
      INSERT OR IGNORE INTO relations (source_id, target_id, kind, weight, created_at)
      VALUES (?,?,?,?,?)
    `).run(sourceId, targetId, kind, weight, this.now())
  }

  relationsOf(memoryId) {
    return this.db.prepare(`
      SELECT * FROM relations WHERE source_id = ? OR target_id = ? ORDER BY id
    `).all(memoryId, memoryId)
  }

  history(memoryId) {
    return this.db.prepare('SELECT * FROM history WHERE memory_id = ? ORDER BY id').all(memoryId)
  }

  /** Append an audit row; importers replay old history as `import` events. */
  recordHistory({ memoryId, action = 'import', oldText = null, newText = null, actor = 'system', at = null } = {}) {
    this.db.prepare(`
      INSERT INTO history (memory_id, action, old_text, new_text, actor, at)
      VALUES (?,?,?,?,?,?)
    `).run(memoryId, action, oldText, newText, actor, at || this.now())
  }

  setFlag(memoryId, reason, status = 'open') {
    this.db.prepare(`
      INSERT INTO flags (memory_id, reason, status, created_at) VALUES (?,?,?,?)
      ON CONFLICT(memory_id, reason) DO UPDATE SET status = excluded.status
    `).run(memoryId, reason, status, this.now())
  }

  flags() {
    return this.db.prepare('SELECT * FROM flags ORDER BY created_at DESC').all()
  }

  stats() {
    const count = (table) => this.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
    return {
      memories: count('memories'),
      current: this.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE superseded_by IS NULL').get().n,
      embeddings: count('memory_embeddings'),
      blocks: count('blocks'),
      relations: count('relations'),
      history: count('history'),
      flags: count('flags'),
    }
  }
}
