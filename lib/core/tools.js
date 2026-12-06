/**
 * `memory_search` / `memory_add` as Host tools.
 *
 * The definitions are built as plain objects instead of importing
 * `@deepseek-ai/dsh-tools`: the registry only requires
 * `output: { schema, render }` and JSON-Schema `parameters` (read from the
 * installed 0.2.1-rc.5 implementation), so building them here keeps the
 * plugin's "no runtime dependencies" promise — and keeps this module loadable
 * by the plain-Node smoke tests.
 *
 * Parameters are JSON Schema, not the authoring DSL: `required` is an array on
 * the object, every object declares `additionalProperties` explicitly, and only
 * the types the runtime accepts (object/array/string/number/integer/boolean) are
 * used. `enum` is expressed in the description and validated in `execute`
 * because the tool layer should not be the only thing saying "user" is a kind.
 *
 * Registration is `ctx.tools.register(tool)`; the returned disposer belongs to
 * the plugin's effect. The tool layer never decides scope silently — an
 * unscoped call is an error the model can correct, not a memory filed under an
 * implicit identity.
 */
import { searchMemories } from './search.js'
import { listProposals, propose } from './proposals.js'

export const MEMORY_TYPES = ['user', 'agent', 'procedural']

/** Model-facing JSON: one text block carrying the result object. */
export function jsonOutput(schema) {
  return {
    schema,
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
  }
}

const SEARCH_OUTPUT = {
  type: 'object',
  properties: {
    results: { type: 'array', items: { type: 'object', additionalProperties: true } },
    answerable: { type: 'boolean' },
    note: { type: 'string' },
  },
  additionalProperties: false,
}

const ADD_OUTPUT = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    text: { type: 'string' },
    type: { type: 'string' },
    persisted: { type: 'boolean' },
    embedded: { type: 'boolean' },
    embeddingRequested: { type: 'boolean' },
    embeddingError: { type: 'string' },
  },
  additionalProperties: false,
}

const PROPOSE_OUTPUT = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    status: { type: 'string' },
    merged: { type: 'boolean' },
    note: { type: 'string' },
  },
  additionalProperties: false,
}

const PENDING_OUTPUT = {
  type: 'object',
  properties: {
    total: { type: 'number' },
    stale: { type: 'number' },
    pending: { type: 'array', items: { type: 'object', additionalProperties: true } },
  },
  additionalProperties: false,
}

const PROPOSE_PARAMETERS = {
  type: 'object',
  properties: {
    scope_type: { type: 'string', description: 'Which block family: "user" or "agent".' },
    scope_id: { type: 'string', description: 'Which scope id, e.g. the user id or agent id.' },
    label: { type: 'string', description: 'Block label, e.g. "persona" or "rules".' },
    change_kind: {
      type: 'string',
      description: 'One of create | rewrite | delete. `create` requires the block to be absent, `rewrite`/`delete` require it to exist.',
    },
    value: { type: 'string', description: 'The proposed block text (omit for delete).' },
    confidence: { type: 'number', description: '0..1. How sure you are that this belongs in the always-injected block.' },
    evidence: {
      type: 'array',
      description: 'Short quotes that justify the change: [{ sessionId?, quote }].',
      items: { type: 'object', additionalProperties: true },
    },
  },
  required: ['scope_type', 'scope_id', 'label', 'change_kind'],
  additionalProperties: false,
}

const PENDING_PARAMETERS = {
  type: 'object',
  properties: {
    status: { type: 'string', description: '"pending" (default) or "all".' },
    limit: { type: 'number', description: 'How many to list (default 5, max 20).' },
  },
  additionalProperties: false,
}

const SCOPE_PROPERTIES = {
  user_id: { type: 'string', description: 'Scope: the human the memory belongs to.' },
  agent_id: { type: 'string', description: 'Scope: the project/agent the memory belongs to.' },
  run_id: { type: 'string', description: 'Scope: a single session, when the memory is run-specific.' },
}

const SEARCH_PARAMETERS = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'What to look for; concrete nouns work best.' },
    limit: { type: 'integer', description: 'How many memories to return (default 10).' },
    all_scopes: { type: 'boolean', description: 'Explicitly search every scope. Disabled by default; omit scope to use the plugin default scope.' },
    ...SCOPE_PROPERTIES,
  },
  required: ['query'],
  additionalProperties: false,
}

const ADD_PARAMETERS = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'One standalone statement, e.g. "用户偏好中文回答。".' },
    type: {
      type: 'string',
      description: 'Kind of memory: user | agent | procedural (default user).',
    },
    metadata: { type: 'object', additionalProperties: true, description: 'Free-form metadata object.' },
    ...SCOPE_PROPERTIES,
  },
  required: ['text'],
  additionalProperties: false,
}

function scopeOf(args) {
  return {
    userId: args.user_id ?? null,
    agentId: args.agent_id ?? null,
    runId: args.run_id ?? null,
  }
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function stringArg(args, name, { required = false, max = 1000 } = {}) {
  const value = args?.[name]
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name} is required`)
    return null
  }
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  const trimmed = value.trim()
  if (required && trimmed === '') throw new Error(`${name} is required`)
  if (value.length > max) throw new Error(`${name} is longer than ${max} characters`)
  return value
}

function scopeArgs(args, { required = false } = {}) {
  const scope = scopeOf(args)
  for (const [key, value] of Object.entries(scope)) {
    if (value !== null && (typeof value !== 'string' || value.length > 200 || value.trim() === '')) {
      throw new Error(`${key === 'userId' ? 'user_id' : key === 'agentId' ? 'agent_id' : 'run_id'} must be a non-empty string up to 200 characters`)
    }
  }
  if (required && !Object.values(scope).some(Boolean)) {
    throw new Error('memory scope requires at least one of user_id / agent_id / run_id')
  }
  return scope
}

function validateSearchArgs(args = {}) {
  stringArg(args, 'query', { required: true, max: 1000 })
  scopeArgs(args)
  if (args.limit !== undefined && args.limit !== null) {
    if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50) {
      throw new Error('limit must be an integer between 1 and 50')
    }
  }
}

function validateAddArgs(args = {}) {
  stringArg(args, 'text', { required: true, max: 8000 })
  scopeArgs(args, { required: true })
  if (args.type !== undefined && !MEMORY_TYPES.includes(args.type)) {
    throw new Error(`unknown memory type ${JSON.stringify(args.type)} (user|agent|procedural)`)
  }
  if (args.metadata !== undefined && !isRecord(args.metadata)) {
    throw new Error('metadata must be a JSON object')
  }
  if (args.metadata !== undefined && JSON.stringify(args.metadata).length > 16_384) {
    throw new Error('metadata is larger than 16384 characters')
  }
}

function validateProposeArgs(args = {}) {
  stringArg(args, 'scope_type', { required: true, max: 20 })
  stringArg(args, 'scope_id', { required: true, max: 200 })
  stringArg(args, 'label', { required: true, max: 120 })
  stringArg(args, 'change_kind', { required: true, max: 20 })
  stringArg(args, 'value', { max: 8000 })
  if (args.confidence !== undefined && args.confidence !== null
    && (typeof args.confidence !== 'number' || !Number.isFinite(args.confidence) || args.confidence < 0 || args.confidence > 1)) {
    throw new Error('confidence must be a number between 0 and 1')
  }
  if (args.evidence !== undefined && (!Array.isArray(args.evidence) || args.evidence.length > 5 || args.evidence.some((item) => !isRecord(item)))) {
    throw new Error('evidence must be an array of at most 5 objects')
  }
}

function validatePendingArgs(args = {}) {
  stringArg(args, 'status', { max: 20 })
  if (args.limit !== undefined && args.limit !== null
    && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 20)) {
    throw new Error('limit must be an integer between 1 and 20')
  }
}

/** Build the two tool definitions against one store. */
export function buildMemoryTools(store, { embedder = null, adjudicator = null, injectedText = null, defaultScope = null, allowAllScopes = false, minVectorScore = 0.2 } = {}) {
  if (!store) throw new Error('store is required')

  /**
   * Was this text already sitting in the injected context when the model asked?
   *
   * The comparison is a prefix match because blocks store the value verbatim
   * while renderers add their own prefixes, and because a 40-char window is
   * enough to tell "this exact paragraph" from "some paragraph". `null` means
   * the caller gave us nothing to compare against — recorded as 0 rather than
   * guessed, so the metric can be read honestly.
   */
  const wasInjected = (text) => {
    if (typeof injectedText !== 'function' || !text) return false
    const probe = String(text).trim().slice(0, 40)
    if (probe.length < 12) return false
    try {
      const snapshot = injectedText()
      return typeof snapshot === 'string' && snapshot.includes(probe)
    } catch {
      return false
    }
  }

  const search = {
    name: 'memory_search',
    description: 'Retrieve long-term memories by keyword + vector similarity. '
      + 'Returns the closest memories; when nothing truly answers the question, `answerable` is false and `results` is empty.',
    parameters: SEARCH_PARAMETERS,
    output: jsonOutput(SEARCH_OUTPUT),
    async execute(args) {
      validateSearchArgs(args)
      if (args.all_scopes !== undefined && typeof args.all_scopes !== 'boolean') {
        throw new Error('all_scopes must be a boolean')
      }
      const explicitScope = scopeOf(args)
      const hasExplicitScope = Object.values(explicitScope).some((value) => value !== null)
      const allScopes = args.all_scopes === true
      if (allScopes && !allowAllScopes) throw new Error('all_scopes is disabled for this memory tool')
      const scope = hasExplicitScope ? explicitScope : (allScopes ? {} : defaultScope)
      if (!allScopes && (!scope || !Object.values(scope).some((value) => value !== null && value !== undefined && value !== ''))) {
        throw new Error('memory_search requires a scope or a configured default scope')
      }
      const out = await searchMemories(store, args.query, {
        ...scope,
        limit: args.limit ?? 10,
        embedder,
        adjudicator,
        minVectorScore,
      })
      const results = out.answerable === false ? [] : out.results.map((row) => ({
        id: row.id,
        text: row.text,
        type: row.type,
        score: Math.round(row.score * 10_000) / 10_000,
        createdAt: row.createdAt,
      }))
      // An empty result set is not an answer: `answerable` must not be true
      // just because the guard could not reject a candidate it never saw.
      const empty = results.length === 0
      // Record before returning: the flywheel needs the miss as much as the hit,
      // and an exception here must never fail the search itself.
      try {
        store.recordRetrieval({
          query: args.query,
          topId: results[0]?.id ?? null,
          hit: !empty,
          answerable: out.answerable,
          keyword: out.keyword ?? 0,
          vector: out.vector ?? 0,
          injected: wasInjected(results[0]?.text),
        })
      } catch {
        // Diagnostics are optional; retrieval is not.
      }
      // The flywheel's feedback edge: a knowledge row that keeps being retrieved is
      // the one that may later earn a promotion proposal. This is a counter bump on
      // rows that exist; a search that finds only plain facts writes nothing.
      try {
        const bump = store.db.prepare('UPDATE knowledge SET used_count = used_count + 1 WHERE memory_id = ?')
        for (const row of results) bump.run(row.id)
      } catch {
        // A missing `knowledge` table (v1 store opened read-only) must not fail search.
      }
      return {
        results,
        answerable: out.answerable === false ? false : !empty,
        note: out.note ?? (empty ? 'no matching memories in this scope' : ''),
      }
    },
  }

  const add = {
    name: 'memory_add',
    description: 'Store one long-term memory verbatim. Use for a fact the automatic extraction would miss; '
      + 'scope (user_id / agent_id / run_id) is required so the memory is findable later.',
    parameters: ADD_PARAMETERS,
    output: jsonOutput(ADD_OUTPUT),
    async execute(args) {
      validateAddArgs(args)
      const scope = scopeOf(args)
      if (!scope.userId && !scope.agentId && !scope.runId) {
        throw new Error('memory_add requires a scope: at least one of user_id / agent_id / run_id')
      }
      if (args.type !== undefined && !MEMORY_TYPES.includes(args.type)) {
        throw new Error(`memory_add: unknown memory type ${JSON.stringify(args.type)} (user|agent|procedural)`)
      }
      const memory = store.addMemory({
        ...scope,
        text: args.text,
        type: args.type ?? 'user',
        metadata: args.metadata ?? {},
        origin: 'manual',
        actor: 'manual',
      })
      const base = { id: memory.id, text: memory.text, type: memory.type, persisted: true }
      if (!embedder) {
        return { ...base, embedded: false, embeddingRequested: false }
      }
      try {
        const vector = await embedder.embedOne(memory.text)
        if (vector) store.saveEmbedding(memory.id, embedder.model, vector)
        return {
          ...base,
          embedded: Boolean(vector),
          embeddingRequested: true,
          ...(vector ? {} : { embeddingError: 'embedder returned no vector' }),
        }
      } catch (error) {
        return {
          ...base,
          embedded: false,
          embeddingRequested: true,
          embeddingError: error?.message ?? String(error),
        }
      }
    },
  }

  /**
   * Propose a core-block change. **This never writes the block.**
   *
   * Deliberately the only block-facing tool: there is no `memory_approve`, and
   * the absence is the mechanism, not an omission. A model that could approve its
   * own proposal would make the human's veto decorative — and a prompt injection
   * in a fetched page could then rewrite the always-injected block permanently.
   */
  const proposeTool = {
    name: 'memory_propose',
    description: 'Propose a change to a CORE MEMORY BLOCK (the always-injected block). '
      + 'This does NOT write: the user must approve it in the MemVault panel first. '
      + 'Use it only for stable rules or preferences that belong in every turn, and include the quotes that justify it.',
    parameters: PROPOSE_PARAMETERS,
    output: jsonOutput(PROPOSE_OUTPUT),
    async execute(args) {
      validateProposeArgs(args)
      const out = propose(store, args)
      if (!out.ok) throw new Error(`memory_propose: ${out.error}`)
      return {
        id: out.id,
        status: out.status,
        merged: out.merged === true,
        note: out.merged
          ? 'the existing proposal absorbed this evidence; it still needs human approval'
          : 'queued for human approval in the MemVault panel; the block has not changed',
      }
    },
  }

  /** Read the queue. Read-only, so the model can tell the user what is waiting. */
  const pendingTool = {
    name: 'memory_pending',
    description: 'List core-block proposals waiting for the user\'s decision. Read-only. '
      + 'Use it to answer "what is waiting for me?" or to avoid proposing something already queued.',
    parameters: PENDING_PARAMETERS,
    output: jsonOutput(PENDING_OUTPUT),
    async execute(args) {
      validatePendingArgs(args)
      const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 20)
      const out = listProposals(store, { status: args.status === 'all' ? 'all' : 'pending', limit })
      return {
        total: out.summary.pending,
        stale: out.summary.stale,
        pending: out.items.slice(0, 20).map((item) => ({
          id: item.id,
          target: `${item.scopeType}/${item.scopeId}/${item.label}`,
          changeKind: item.changeKind,
          status: item.status,
          confidence: Math.round(item.confidence * 100) / 100,
        })),
      }
    },
  }

  return [search, add, proposeTool, pendingTool]
}

/** Register both tools on a tools service; returns one disposer for both. */
export function registerTools(tools, store, { logger = null, embedder = null, adjudicator = null, injectedText = null, defaultScope = null, allowAllScopes = false, minVectorScore = 0.2 } = {}) {
  if (!tools || typeof tools.register !== 'function') throw new Error('tools service is not available')
  const disposers = buildMemoryTools(store, { embedder, adjudicator, injectedText, defaultScope, allowAllScopes, minVectorScore }).map((tool) => tools.register(tool))
  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch (error) {
        logger?.warn?.('dsh-memvault: failed to dispose a memory tool', error)
      }
    }
  }
}

/** Register on a context's `tools` service (the shape tests and apply use). */
export function registerMemoryTools(ctx, { store, logger = null, embedder = null, adjudicator = null, injectedText = null, defaultScope = null, allowAllScopes = false, minVectorScore = 0.2 } = {}) {
  return registerTools(ctx?.tools, store, { logger, embedder, adjudicator, injectedText, defaultScope, allowAllScopes, minVectorScore })
}
