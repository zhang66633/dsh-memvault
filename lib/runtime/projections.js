/** Optional SessionProjections read models for event-derived runtime state. */
import { foldSignalState, foldWindowState } from './events.js'

let schemaPromise = null
async function projectionSchema() {
  schemaPromise ??= (async () => {
    try {
      const mod = await import('@deepseek-ai/schemastery')
      return mod.default ?? mod
    } catch {
      return null
    }
  })()
  return schemaPromise
}

export function createProjectionDefinitions(Schema, { endReasons = new Set() } = {}) {
  return {
    'memvault.signals': {
      key: 'memvault.signals',
      stateVersion: 1,
      stateSchema: Schema.object({
        text: Schema.string(),
        tools: Schema.string(),
        subagent: Schema.boolean(),
      }),
      init: (header) => ({ text: '', tools: '', subagent: header?.origin === 'subagent' }),
      apply: (state, event) => foldSignalState(state, event),
    },
    'memvault.window': {
      key: 'memvault.window',
      stateVersion: 1,
      stateSchema: Schema.object({
        completedTurns: Schema.number(),
        lastSeq: Schema.any(),
        lastAt: Schema.any(),
        lastReason: Schema.any(),
        subagent: Schema.boolean(),
      }),
      init: (header) => ({ completedTurns: 0, lastSeq: null, lastAt: null, lastReason: null, subagent: header?.origin === 'subagent' }),
      apply: (state, event) => foldWindowState(state, event, endReasons),
    },
  }
}

/**
 * Register host-only projections when the host provides the service. The JSON
 * outbox remains the durable write-ahead log; these handles are only live reads.
 */
export function registerRuntimeProjections(ctx, { endReasons = new Set() } = {}) {
  const api = {
    signalHandle: null,
    windowHandle: null,
    signalsOf(session) {
      if (!api.signalHandle || !session) return null
      try {
        const state = api.signalHandle.stateOf(session)
        return state ? { text: state.text, tools: state.tools } : null
      } catch { return null }
    },
    windowOf(session) {
      if (!api.windowHandle || !session) return null
      try {
        const state = api.windowHandle.stateOf(session)
        return state ? {
          completedTurns: state.completedTurns,
          lastSeq: state.lastSeq,
          lastAt: state.lastAt,
          lastReason: state.lastReason,
        } : null
      } catch { return null }
    },
  }
  ctx.inject(['sessionProjections'], async (projectionCtx) => {
    try {
      const Schema = await projectionSchema()
      if (Schema === null) return
      const registry = projectionCtx.sessionProjections
      const definitions = createProjectionDefinitions(Schema, { endReasons })
      api.signalHandle = await registry.register(definitions['memvault.signals'])
      api.windowHandle = await registry.register(definitions['memvault.window'])
    } catch (error) {
      projectionCtx.logger?.warn?.('dsh-memvault: session projections unavailable; using runtime fallback', error)
    }
  })
  return api
}
