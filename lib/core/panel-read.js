/**
 * Panel reads on the in-plugin store.
 *
 * The shapes are the ones the panel already renders (`readMemories` /
 * `readMemoryProvenance` / `countRetyped`), and the SQL differs only where the
 * schema does: the memory text column is `text`, and history keeps
 * `old_text`/`new_text`/`at`. The row shaping lives here now: the old reader
 * module went away with the Python store, so this file owns both the SQL and the
 * display contract.
 */
import { DatabaseSync } from 'node:sqlite'

/** Sort orders, mapped to a column so the value is never interpolated. */
export const MEMORY_ORDERS = { created: 'created_at', updated: 'updated_at' }

/** Browse page size: the default, and the hard cap a request cannot exceed. */
export const DEFAULT_LIMIT = 20
export const MAX_LIMIT = 200

/** Longest memory text shipped to the browser; the true length travels as `chars`. */
export const MEMORY_TEXT_CLAMP = 4000

/** Longest metadata blob shipped; metadata is free-form and can be large. */
export const METADATA_CLAMP = 1000

/** Most ids one `?ids=` filter may carry. */
export const MAX_IDS = 200

/** Most history entries and relations shipped for one memory. */
export const MAX_HISTORY = 50
export const MAX_RELATIONS = 50

/** Longest old/new text shipped per history entry. */
export const HISTORY_TEXT_CLAMP = 1000

/** Text clamp for a related memory shown inside another memory's card. */
export const PRODUCED_VIEW_CLAMP = 400

/** Column list with the one alias the shaping helper expects. */
const CORE_COLUMNS = 'id, user_id, agent_id, run_id, text AS memory, memory_type, metadata, created_at, updated_at'

const clampText = (value, max) => {
  if (typeof value !== 'string') return null
  return value.length > max ? `${value.slice(0, max)}…` : value
}

const parseMetadata = (raw) => {
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object') return null
    const text = JSON.stringify(parsed)
    return text.length > METADATA_CLAMP ? { truncated: text.slice(0, METADATA_CLAMP) } : parsed
  } catch {
    return null
  }
}

/** Shape one row for the panel: display fields only, long values clamped. */
export function shapeMemoryRow(row) {
  const text = typeof row.memory === 'string' ? row.memory : ''
  return {
    id: row.id,
    memory: text.length > MEMORY_TEXT_CLAMP ? `${text.slice(0, MEMORY_TEXT_CLAMP)}…` : text,
    chars: text.length,
    type: row.memory_type ?? null,
    user: row.user_id ?? null,
    agent: row.agent_id ?? null,
    run: row.run_id ?? null,
    metadata: parseMetadata(row.metadata),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  }
}

/** Same filters as the old builder, over the core schema. */
export function buildCoreMemoryQuery(query = {}) {
  const where = []
  const args = []

  const text = typeof query.q === 'string' ? query.q.trim() : ''
  if (text !== '') {
    const escaped = text.replace(/[\\%_]/g, (char) => `\\${char}`)
    where.push("text LIKE ? ESCAPE '\\'")
    args.push(`%${escaped}%`)
  }

  const type = typeof query.type === 'string' ? query.type.trim() : ''
  if (type !== '') {
    where.push('memory_type = ?')
    args.push(type)
  }

  for (const key of ['user', 'agent', 'run']) {
    const value = typeof query[key] === 'string' ? query[key].trim() : ''
    if (value === '') continue
    where.push(`${key}_id = ?`)
    args.push(value)
  }

  const ids = typeof query.ids === 'string'
    ? query.ids.split(',').map((id) => id.trim()).filter((id) => id !== '').slice(0, MAX_IDS)
    : []
  if (ids.length > 0) {
    where.push(`id IN (${ids.map(() => '?').join(', ')})`)
    args.push(...ids)
  }

  const retyped = query.retyped === '1' || query.retyped === 'true' || query.retyped === true
  if (retyped) where.push(`metadata LIKE '%"retyped_from"%'`)

  const rawLimit = Number(query.limit)
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(MAX_LIMIT, Math.floor(rawLimit))
    : DEFAULT_LIMIT
  const rawOffset = Number(query.offset)
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0
  const order = Object.hasOwn(MEMORY_ORDERS, query.order) ? query.order : 'created'
  const clause = where.length > 0 ? ` WHERE ${where.join(' AND ')}` : ''

  return {
    sql: `SELECT ${CORE_COLUMNS} FROM memories${clause} ORDER BY ${MEMORY_ORDERS[order]} DESC, id DESC LIMIT ? OFFSET ?`,
    countSql: `SELECT COUNT(*) AS n FROM memories${clause}`,
    args: [...args, limit, offset],
    countArgs: args,
    limit,
    offset,
    order,
    applied: {
      q: text,
      type: type === '' ? null : type,
      user: typeof query.user === 'string' && query.user.trim() !== '' ? query.user.trim() : null,
      agent: typeof query.agent === 'string' && query.agent.trim() !== '' ? query.agent.trim() : null,
      run: typeof query.run === 'string' && query.run.trim() !== '' ? query.run.trim() : null,
      ids,
      retyped,
    },
  }
}

/** One read-only connection per call, same as the old module. */
function open(dbPath) {
  return new DatabaseSync(dbPath, { readOnly: true, timeout: 2000 })
}

export function readMemories({ dbPath, query = {} } = {}) {
  const built = buildCoreMemoryQuery(query)
  const db = open(dbPath)
  try {
    const total = db.prepare(built.countSql).get(...built.countArgs)?.n ?? 0
    const rows = db.prepare(built.sql).all(...built.args)
    return {
      rows: rows.map(shapeMemoryRow),
      total,
      limit: built.limit,
      offset: built.offset,
      order: built.order,
      applied: built.applied,
      mode: 'substring',
    }
  } finally {
    db.close()
  }
}

/** Read many memories and their provenance through one connection. */
export function readMemoriesProvenanceBatch({ dbPath, ids = [] } = {}) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : [])
    .map((id) => typeof id === 'string' ? id.trim() : '')
    .filter((id) => id !== ''))].slice(0, MAX_IDS)
  const result = new Map()
  if (wanted.length === 0) return result

  const db = open(dbPath)
  try {
    const placeholders = wanted.map(() => '?').join(', ')
    const rows = db.prepare(`SELECT ${CORE_COLUMNS} FROM memories WHERE id IN (${placeholders})`).all(...wanted)
    const byId = new Map(rows.map((row) => [row.id, row]))
    for (const id of wanted) {
      const row = byId.get(id)
      result.set(id, row === undefined
        ? { memory: null, history: [], relations: [], missing: true }
        : { memory: shapeMemoryRow(row), history: [], relations: [], missing: false })
    }

    const historyRows = db.prepare(`
      SELECT memory_id, action, old_text, new_text, at FROM (
        SELECT memory_id, action, old_text, new_text, at, id,
          ROW_NUMBER() OVER (PARTITION BY memory_id ORDER BY id DESC) AS rn
          FROM history WHERE memory_id IN (${placeholders})
      ) WHERE rn <= ? ORDER BY memory_id, id
    `).all(...wanted, MAX_HISTORY)
    for (const entry of historyRows) {
      result.get(entry.memory_id)?.history.push({
        action: entry.action ?? null,
        old: clampText(entry.old_text, HISTORY_TEXT_CLAMP),
        new: clampText(entry.new_text, HISTORY_TEXT_CLAMP),
        at: entry.at ?? null,
      })
    }

    const links = db.prepare(`
      SELECT source_id, target_id, weight FROM relations
        WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})
        ORDER BY id DESC LIMIT ?
    `).all(...wanted, ...wanted, MAX_RELATIONS * wanted.length)
    const otherIds = [...new Set(links.flatMap((link) => [link.source_id, link.target_id]))]
    const others = otherIds.length === 0 ? [] : db.prepare(
      `SELECT ${CORE_COLUMNS} FROM memories WHERE id IN (${otherIds.map(() => '?').join(', ')})`,
    ).all(...otherIds)
    const othersById = new Map(others.map((other) => [other.id, other]))
    for (const id of wanted) {
      const target = result.get(id)
      for (const link of links) {
        if (link.source_id !== id && link.target_id !== id) continue
        if (target.relations.length >= MAX_RELATIONS) break
        const outgoing = link.source_id === id
        const otherId = outgoing ? link.target_id : link.source_id
        const other = othersById.get(otherId)
        target.relations.push({
          direction: outgoing ? 'out' : 'in',
          id: otherId,
          weight: typeof link.weight === 'number' ? link.weight : null,
          alive: other !== undefined,
          text: other ? clampText(other.memory, PRODUCED_VIEW_CLAMP) : null,
        })
      }
    }
    return result
  } finally {
    db.close()
  }
}

export function readMemoryProvenance({ dbPath, id } = {}) {
  const wanted = typeof id === 'string' ? id.trim() : ''
  if (wanted === '') return { memory: null, history: [], relations: [], missing: true }
  return readMemoriesProvenanceBatch({ dbPath, ids: [wanted] }).get(wanted)
    ?? { memory: null, history: [], relations: [], missing: true }
}

export function countRetyped({ dbPath } = {}) {
  try {
    const db = open(dbPath)
    try {
      return db.prepare(`SELECT COUNT(*) AS n FROM memories WHERE metadata LIKE '%"retyped_from"%'`).get()?.n ?? 0
    } finally {
      db.close()
    }
  } catch {
    return 0
  }
}
