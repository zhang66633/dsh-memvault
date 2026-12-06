/** Read-only, localized tool.call.toolview cards for memory_search and memory_add. */
function toolArg(block, key) {
  const reader = block?.args
  if (!reader || typeof reader.text !== 'function') return ''
  try {
    const value = reader.text(key)
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

function toolResult(block) {
  const parts = Array.isArray(block?.content) ? block.content : []
  const raw = parts
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
  if (raw.trim() === '') return { value: null, raw: '' }
  try {
    const parsed = JSON.parse(raw)
    return { value: parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null, raw }
  } catch {
    return { value: null, raw }
  }
}

function scopeLabel(block) {
  return [toolArg(block, 'user_id'), toolArg(block, 'agent_id'), toolArg(block, 'run_id')]
    .filter(Boolean)
    .join(' · ')
}

function ToolShell({ title, tone, meta, children }) {
  return h('div', { style: S.toolCard },
    h('div', { style: S.toolHead },
      h('span', { style: S.badge(tone) }, title),
      meta ? h('span', { style: S.toolMeta }, meta) : null),
    children)
}

function renderRaw(block, raw) {
  if (block?.isError) {
    return h('div', { style: { ...S.toolText, color: C.err } }, block.error?.reason ?? block.error?.code ?? t('callFailed'))
  }
  if (raw === '') return h('div', { style: S.hint }, t('noResult'))
  return h('pre', { style: S.toolRaw }, raw)
}

function MemorySearchCard({ phase, block }) {
  const [expanded, setExpanded] = useState(false)
  const query = toolArg(block, 'query')
  const scope = scopeLabel(block)

  if (phase !== 'result') {
    return h(ToolShell, { title: t('memorySearch'), tone: C.brand, meta: scope },
      h('div', { style: S.toolText }, query || t('noQuery')),
      h('div', { style: { ...S.hint, marginTop: '4px' } }, phase === 'preparing' ? t('waitingArgs') : t('searching')))
  }

  const { value, raw } = toolResult(block)
  if (block?.isError || value === null) {
    return h(ToolShell, { title: t('memorySearch'), tone: block?.isError ? C.err : C.warn, meta: scope },
      h('div', { style: S.toolText }, query || t('noQuery')),
      renderRaw(block, raw))
  }

  const results = Array.isArray(value.results) ? value.results.filter((row) => row && typeof row === 'object') : []
  const answerable = value.answerable !== false
  const shown = expanded ? results : results.slice(0, 5)
  const hidden = results.length - shown.length
  const note = typeof value.note === 'string' ? value.note : ''
  const meta = [scope, t(results.length === 1 ? 'toolResultOne' : 'toolResults', { count: formatNumber(results.length) }) + (answerable ? '' : ` · ${t('toolNotAnswerable')}`)].filter(Boolean).join(' · ')

  return h(ToolShell, { title: t('memorySearch'), tone: answerable ? C.brand : C.warn, meta },
    h('div', { style: S.toolText }, query || t('noQuery')),
    results.length === 0
      ? h('div', { style: { ...S.hint, marginTop: '4px' } }, note || t('toolNoMatches'))
      : shown.map((row, index) => h('div', { key: row.id ?? index, style: S.toolRow },
          h('span', { style: { ...S.mono, color: C.muted, flex: '0 0 auto' } }, String(row.id ?? '').slice(0, 10)),
          h('span', { style: S.toolText }, String(row.text ?? '')),
          typeof row.score === 'number' ? h('span', { style: { ...S.hint, flex: '0 0 auto' } }, formatNumber(row.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 })) : null)),
    hidden > 0 ? h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: () => setExpanded((value) => !value) }, expanded ? t('collapse') : t('expandAllCount', { count: formatNumber(hidden) })) : null,
    h('details', { style: { ...S.hint, marginTop: '4px' } },
      h('summary', { style: { cursor: 'pointer' } }, t('rawResult')),
      h('pre', { style: S.toolRaw }, raw)),
    note && results.length > 0 ? h('div', { style: { ...S.hint, marginTop: '4px' } }, note) : null)
}

function MemoryAddCard({ phase, block }) {
  const text = toolArg(block, 'text')
  const type = toolArg(block, 'type') || 'user'
  const scope = scopeLabel(block)

  if (phase !== 'result') {
    return h(ToolShell, { title: t('remember'), tone: C.brand, meta: [typeLabel(type), scope].filter(Boolean).join(' · ') },
      h('div', { style: S.toolText }, text || t('emptyText')),
      h('div', { style: { ...S.hint, marginTop: '4px' } }, phase === 'preparing' ? t('waitingArgs') : t('writing')))
  }

  const { value, raw } = toolResult(block)
  if (block?.isError || value === null) {
    return h(ToolShell, { title: t('remember'), tone: block?.isError ? C.err : C.warn, meta: scope },
      h('div', { style: S.toolText }, text || t('emptyText')),
      renderRaw(block, raw))
  }

  return h(ToolShell, {
    title: t('remember'),
    tone: value.embedded === false ? C.warn : C.ok,
    meta: [typeLabel(type), scope, typeof value.id === 'string' ? value.id.slice(0, 12) : ''].filter(Boolean).join(' · '),
  },
    h('div', { style: S.toolText }, String(value.text ?? text ?? '')),
    value.embedded === false && h('div', { style: S.hint }, `${t('savedNoVector')}${value.embeddingError ? ` · ${value.embeddingError}` : ''}`))
}

const MEMORY_TOOL_VIEWS = {
  memory_search: MemorySearchCard,
  memory_add: MemoryAddCard,
}

Object.assign(MV, {
  toolArg, toolResult, scopeLabel, ToolShell, renderRaw,
  MemorySearchCard, MemoryAddCard, MEMORY_TOOL_VIEWS,
})
