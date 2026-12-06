/**
 * Host wiring for the memory tools: one store, opened only when the tool
 * service actually exists, closed when the plugin unloads.
 *
 * Why lazy: the store file is a new artifact on disk. Opening it during
 * `apply()` would create `~/.dsh/memvault/memvault.db` even for a headless
 * composition that never registers a tool. The `ctx.inject(['tools'], ...)`
 * callback only runs when the service is present, so the file appears exactly
 * when the capability does.
 *
 * A failure to open the store logs and returns; it must not take block
 * injection or extraction down with it.
 */
import { DEFAULT_DB_PATH } from '../blocks.js'
import { CoreStore } from './store.js'
import { resolveEmbedder } from './env.js'
import { resolveAdjudicator } from './adjudicate.js'
import { registerTools } from './tools.js'

/**
 * Default location of the in-plugin store: the same database the prompt reads
 * (`blocks.js`), so "what is injected" and "what the tools search" cannot drift.
 * One resolution lives in `blocks.js` now; this is an alias so existing imports
 * and the documented `DSH_MEMVAULT_CORE_DB` override keep working.
 */
export const DEFAULT_CORE_DB = DEFAULT_DB_PATH

export function attachMemoryTools(ctx, {
  storePath = DEFAULT_CORE_DB,
  projectDir = '',
  logger = null,
  // Resolved the same way the Python engine resolved it: the project `.env`
  // selects the OpenAI-compatible endpoint when a key is present, otherwise the
  // offline hashing embedder keeps a fresh install working with no key.
  // `index.js` passes the pipeline's embedder in, so extraction and `memory_add`
  // cannot end up writing two different `model` rows for the same vector space.
  embedder = null,
  adjudicator = null,
  // Reads the text currently injected for the prompt. The search tool uses it to
  // record whether the memory it returned was already in front of the model.
  injectedText = null,
  defaultScope = null,
  allowAllScopes = false,
  minVectorScore = 0.2,
} = {}) {
  if (!ctx || (typeof ctx.inject !== 'function' && typeof ctx.get !== 'function')) {
    throw new Error('ctx.inject or ctx.get is required')
  }
  const effectiveEmbedder = embedder ?? resolveEmbedder({ projectDir, dbPath: storePath })
  // Same .env, same rule: an endpoint means the semantic answerability check is
  // available; `MEMVAULT_ADJUDICATOR=off` turns it back off.
  const effectiveAdjudicator = adjudicator ?? resolveAdjudicator({ projectDir, dbPath: storePath })

  const attach = (toolCtx, tools) => {
    let store
    try {
      store = new CoreStore(storePath)
    } catch (error) {
      logger?.warn?.('dsh-memvault: could not open the memory store; tools stay off', error)
      return
    }
    toolCtx.effect(() => {
      let dispose = null
      try {
        dispose = registerTools(tools, store, {
          logger,
          embedder: effectiveEmbedder,
          adjudicator: effectiveAdjudicator,
          injectedText,
          defaultScope,
          allowAllScopes,
          minVectorScore,
        })
      } catch (error) {
        logger?.warn?.('dsh-memvault: memory tools could not be registered', error)
      }
      return () => {
        try {
          dispose?.()
        } finally {
          store.close()
        }
      }
    })
    logger?.info?.(`dsh-memvault: memory tools registered (${storePath})`)
  }

  // Two shapes are supported on purpose: a plain context exposes the service
  // through `get`, while an injected child context receives it as a property.
  // Checking `get` first keeps the common case synchronous and makes a missing
  // service a no-op instead of a pending injection that never fires.
  const direct = typeof ctx.get === 'function' ? ctx.get('tools') : null
  if (direct) {
    attach(ctx, direct)
    return () => {}
  }
  return ctx.inject(['tools'], (toolCtx) => attach(toolCtx, toolCtx.tools))
}
