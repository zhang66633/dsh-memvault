/**
 * Core block writes: the one function that changes `blocks`.
 *
 * Two callers — the panel's direct edit and an approved proposal — must be
 * indistinguishable in what they leave behind: the new value, one history row
 * with the before-image, and nothing else. Two writers would mean two audit
 * trails and, eventually, a block whose history has a gap.
 *
 * The write also carries the *reason* it happened (`actor`) and, for approvals,
 * the proposal it came from, because "who changed this and why" is the whole
 * point of keeping a history table at all.
 */
/** Hard cap on a block value. */
export const BLOCK_VALUE_MAX = 8000

/** Hard cap on a block label. */
export const BLOCK_LABEL_MAX = 120

/** Accepted actions. */
export const BLOCK_ACTIONS = ['set', 'delete']

/**
 * Validate a panel write request.
 *
 * @returns `{ ok: true, action, type, id, label, value, limit }` or
 *   `{ ok: false, error }`. Never throws.
 */
export function validateBlockAction(input = {}) {
  const action = String(input?.action ?? '').trim()
  if (!BLOCK_ACTIONS.includes(action)) return { ok: false, error: `action must be one of ${BLOCK_ACTIONS.join(' | ')}` }

  const type = String(input?.type ?? '').trim()
  if (type !== 'user' && type !== 'agent') return { ok: false, error: 'type must be user or agent' }

  const id = String(input?.id ?? '').trim()
  if (id === '') return { ok: false, error: 'id is required' }
  if (id.length > 200) return { ok: false, error: 'id is longer than 200 characters' }

  const label = String(input?.label ?? '').trim()
  if (label === '') return { ok: false, error: 'label is required' }
  if (label.length > BLOCK_LABEL_MAX) return { ok: false, error: `label is longer than ${BLOCK_LABEL_MAX} characters` }
  if (/[\r\n]/.test(label)) return { ok: false, error: 'label must be a single line' }

  const value = input?.value === undefined || input?.value === null ? '' : String(input.value)
  if (value.length > BLOCK_VALUE_MAX) {
    return { ok: false, error: `value is ${value.length} characters; the panel limit is ${BLOCK_VALUE_MAX}` }
  }

  let limit
  if (input?.limit !== undefined && input?.limit !== null && input?.limit !== '') {
    limit = Number(input.limit)
    if (!Number.isInteger(limit) || limit < 1 || limit > 100_000) {
      return { ok: false, error: 'limit must be a positive integer' }
    }
  }

  if (action === 'delete') {
    if (value !== '') return { ok: false, error: 'delete takes no value' }
    return { ok: true, action, type, id, label, value: '', limit: undefined }
  }
  if (value.trim() === '') {
    return { ok: false, error: 'value is required: the prompt reader skips empty blocks, so an empty write would be invisible' }
  }
  return { ok: true, action, type, id, label, value, limit }
}

/**
 * Apply one block change and record it. The only writer of `blocks` in the plugin.
 *
 * @param {object} options
 * @param {object} options.store - an open `CoreStore`.
 * @param {string} options.scopeType - `user` | `agent`.
 * @param {string} options.scopeId
 * @param {string} options.label
 * @param {'set'|'delete'} options.action
 * @param {string} [options.value] - required for `set`.
 * @param {number} [options.valueLimit]
 * @param {number} [options.position] - preserved on rollback so ordering survives.
 * @param {string} [options.actor] - `panel` | `human:approve` | `human:rollback`.
 * @param {string|null} [options.proposalId]
 * @returns `{ ok, action, before, after, row }`.
 */
export function commitBlock({
  store,
  scopeType,
  scopeId,
  label,
  action,
  value = '',
  valueLimit = 2000,
  position = 0,
  actor = 'panel',
  proposalId = null,
  historyAction = null,
  at = null,
} = {}) {
  if (!store) throw new Error('commitBlock needs a store')
  const before = store.getBlock({ scopeType, scopeId, label }) ?? null

  return store.transaction(() => {
    let row = null
    if (action === 'delete') {
      store.db.prepare('DELETE FROM blocks WHERE scope_type = ? AND scope_id = ? AND label = ?')
        .run(scopeType, scopeId, label)
    } else {
      row = store.setBlock({ scopeType, scopeId, label, value, valueLimit, position })
    }

    // `set` means "there was nothing here", `update` means "this replaced a
    // value". The distinction is what lets a reviewer see a creation apart from
    // an edit without diffing two snapshots. A rollback looks like an update but
    // must read as `rollback`, or the history cannot answer "was this undone?".
    const recordedAction = historyAction ?? (action === 'delete' ? 'delete' : (before ? 'update' : 'set'))
    store.appendBlockHistory({ before, after: row ?? undefined, action: recordedAction, actor, proposalId, at })

    return { ok: true, action, before, after: row ?? undefined, row }
  })
}

export async function runBlockActionCore({ store, input } = {}) {
  const valid = validateBlockAction(input)
  if (!valid.ok) return { ok: false, status: 400, error: valid.error }

  const out = commitBlock({
    store,
    scopeType: valid.type,
    scopeId: valid.id,
    label: valid.label,
    action: valid.action,
    value: valid.value,
    valueLimit: valid.limit ?? 2000,
    actor: 'panel',
  })
  if (valid.action === 'delete') {
    return { ok: true, status: 200, action: 'delete', result: { deleted: true } }
  }
  return { ok: true, status: 200, action: 'set', result: out.row }
}
