/** Memory provenance, review queue and stored-memory browser. */
const PAGE_SIZES = [10, 20, 50, 100]

function auditActionTone(action) {
  return String(action).toLowerCase() === 'delete' ? C.err : C.ok
}

function MemoryDetails({ id }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    fetch(`${MEMORY_URL}?id=${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
      .then(({ res, json }) => {
        if (!alive) return
        if (!res.ok || json?.ok !== true) setError(httpError(res, json))
        else { setError(null); setData(json) }
      })
      .catch((err) => { if (alive && err?.name !== 'AbortError') setError(String(err?.message ?? err)) })
    return () => { alive = false; controller.abort() }
  }, [id])

  return h('div', { style: { ...S.block, background: C.layer2, marginTop: '6px' } },
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readMemoryError', { error })),
    !error && !data && h('div', { style: S.empty }, t('loading')),
    !error && data && h(Fragment, null,
      h('div', { style: S.cardTitle }, t('historyCount', { count: formatNumber(data.history?.length ?? 0) })),
      (data.history?.length ?? 0) === 0
        ? h('div', { style: S.empty }, t('noHistory'))
        : data.history.map((entry, i) => h('div', { key: i, style: { marginBottom: '8px' } },
            h('div', { style: S.mono },
              h('span', { style: S.badge(auditActionTone(entry.action)) }, entry.action ?? '?'),
              ' ',
              entry.at ? formatDate(entry.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'),
            entry.old && h('div', { ...S.body, style: { ...S.body, color: C.muted } }, t('oldValue', { value: entry.old })),
            entry.new && h('div', { style: S.body }, t('newValue', { value: entry.new })),
          )),
      h('div', { style: S.cardTitle }, t('relationsCount', { count: formatNumber(data.relations?.length ?? 0) })),
      (data.relations?.length ?? 0) === 0
        ? h('div', { style: S.empty }, t('noRelations'))
        : data.relations.map((rel) => h('div', { key: `${rel.direction}-${rel.id}`, style: { ...S.block, background: C.bg } },
            h('div', { style: S.blockHead },
              h('span', { style: S.badge(C.idle) }, rel.direction === 'out' ? t('outgoing') : t('incoming')),
              h('span', { style: S.mono, title: rel.id }, `${String(rel.id).slice(0, 12)}…`),
              h('span', { style: S.badge(rel.alive ? C.idle : C.warn) }, rel.weight === null ? '—' : t('weight', { value: formatNumber(rel.weight, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) })),
              !rel.alive && h('span', { style: S.badge(C.warn) }, t('missingOther')),
            ),
            rel.text && h('div', { style: S.body }, rel.text),
          )),
    ),
  )
}

async function loadReview({ fetch: fetchImpl, signal }) {
  const res = await fetchImpl(REVIEW_URL, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, t('pendingReview')))
  return json
}

function ReviewCard({ refreshToken = 0, onChanged, onError, writable = false, controller = null, data: providedData, error: providedError }) {
  const state = usePollResource(controller, 'review', loadReview, [refreshToken])
  const data = providedData ?? state.data
  const error = providedError ?? state.error
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')
  const [extractor, setExtractor] = useState('inherit')
  const [busy, setBusy] = useState(false)

  useEffect(() => { onError?.(error ?? null) }, [error, onError])

  const copyRequest = async () => {
    try {
      await navigator.clipboard.writeText(data?.request ?? '')
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) { onError?.(String(err?.message ?? err)) }
  }

  const openReplay = (item) => {
    setEditing(item)
    setDraft(item.inputText ?? '')
    setExtractor('inherit')
  }

  const unflag = async (id) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(FLAG_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, flagged: false }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else {
        onError?.(null)
        controller?.refresh()
        onChanged?.()
      }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const runReplay = async () => {
    if (!writable || data?.replayEnabled !== true) return
    if (!window.confirm(t('replayConfirm'))) return
    setBusy(true)
    try {
      const res = await fetch(REPLAY_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: editing.window.inputKey, text: draft, extractor }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setEditing(null); controller?.refresh(); onChanged?.() }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const items = data?.items ?? []
  if (error) return h('div', { style: S.banner(C.err), role: 'alert' }, t('readReviewError', { error }))
  if (items.length === 0) return null

  return h(Card, { title: t('reviewCount', { count: formatNumber(data.total), truncated: data.truncated ? '+' : '' }) },
    h('div', { style: S.rowActions },
      h('span', { style: S.hint }, t('reviewHint')),
      h('span', { style: S.spacer }),
      h('button', { type: 'button', className: 'mv-focus', style: S.small(copied ? C.ok : C.brand), onClick: copyRequest },
        copied ? t('copied') : t('copyRequest')),
    ),
    items.map((item) => h('div', { key: item.id, style: { ...S.block, borderColor: C.warn, marginTop: '8px' } },
      h('div', { style: S.blockHead },
        h('span', { style: S.badge(C.warn) }, t('pendingReview')),
        h('span', { style: S.mono, title: item.id }, `${String(item.id).slice(0, 12)}…`),
        item.note && h('span', { style: S.badge(C.idle) }, item.note),
        h('span', { style: S.spacer }),
        item.replayable && data?.replayEnabled === true && writable && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), disabled: busy, onClick: () => openReplay(item) }, t('replayWindow')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy || !writable, onClick: () => unflag(item.id) }, t('unflag')),
        h(CopyId, { id: item.id }),
      ),
      h('div', { style: S.body }, item.memory),
      h('div', { style: { ...S.hint, marginTop: '4px' } },
        [
          item.window ? t('fromWindow', { seq: formatNumber(item.window.seq ?? '?'), time: item.window.at ? formatDate(item.window.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : t('unknownTime') }) : t('windowExpired'),
          item.replayable ? (data?.replayEnabled !== true ? t('replayDisabled') : !writable ? t('readOnlyReplay') : t('replayable')) : t('replayExpired'),
          item.history?.length ? t('audit', { actions: item.history.map((entry) => entry.action ?? '?').join('→') }) : null,
        ].filter(Boolean).join('  ·  ')),
      editing?.id === item.id && h('div', { style: S.editor },
        h('textarea', {
          style: { ...S.textarea, minHeight: '140px' }, value: draft, spellCheck: false,
          onChange: (e) => setDraft(e.target.value),
        }),
        h('div', { style: S.rowActions },
          h('select', { style: S.input, value: extractor, onChange: (e) => setExtractor(e.target.value) },
            h('option', { value: 'inherit' }, t('extractorInherit')),
            h('option', { value: 'rule' }, t('extractorRule')),
            h('option', { value: 'llm' }, t('extractorLlm'))),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.warn, true), disabled: busy, onClick: runReplay }, busy ? t('queued') : t('confirmReplay')),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setEditing(null) }, t('cancel')),
          h('span', { style: S.hint }, t('replayHint')),
        ),
      ),
    )),
  )
}

function MemoryRow({ row, flagged, busy, onFlag, onError, window: producedBy, writable = false }) {
  const [open, setOpen] = useState(false)
  const meta = [
    row.user ? `user=${row.user}` : null,
    row.agent ? `agent=${row.agent}` : null,
    row.run ? `run=${row.run}` : null,
    producedBy ? t('fromWindowReplay', { seq: formatNumber(producedBy.seq ?? '?') }) : null,
    row.updatedAt ? t('updated', { time: formatDate(row.updatedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }) : null,
  ].filter(Boolean).join('  ·  ')
  return h('div', { style: { ...S.block, borderColor: flagged ? C.warn : undefined } },
    h('div', { style: S.blockHead },
      h('span', { style: S.badge(C.idle) }, typeLabel(row.type)),
      h('span', { style: S.mono, title: row.id }, `${String(row.id).slice(0, 12)}…`),
      h('span', { style: S.badge(C.idle) }, t('charCount', { count: formatNumber(row.chars) })),
      row.metadata?.retyped_from && h('span', {
        style: S.badge(C.idle),
        title: t('autoRetypeHint', { from: row.metadata.retyped_from, to: row.type }),
      }, t('autoRetyped')),
      flagged && h('span', { style: S.badge(C.warn) }, t('pendingReview')),
      h('span', { style: S.spacer }),
      h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setOpen((v) => !v), 'aria-expanded': open }, open ? t('collapse') : t('details')),
      h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(flagged ? C.ok : C.warn, flagged),
        disabled: busy || !writable,
        title: t('flagHint'),
        onClick: () => onFlag(row.id, !flagged),
      }, flagged ? t('reviewed') : t('markReview')),
      h(CopyId, { id: row.id }),
    ),
    h('div', { style: S.body }, row.memory),
    h('div', { style: { ...S.hint, marginTop: '4px' } }, meta),
    row.metadata && h('div', { style: { ...S.mono, color: C.muted, marginTop: '4px' } }, JSON.stringify(row.metadata)),
    open && h(MemoryDetails, { id: row.id }),
  )
}

function loadMemories({ fetch: fetchImpl, signal }, { query, ids, onlyFlagged, onlyRetyped, scopes }) {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.type) params.set('type', query.type)
  if (ids) params.set('ids', ids)
  if (onlyFlagged) params.set('flagged', '1')
  if (onlyRetyped) params.set('retyped', '1')
  if (scopes.user) params.set('user', scopes.user)
  if (scopes.agent) params.set('agent', scopes.agent)
  if (scopes.run) params.set('run', scopes.run)
  params.set('limit', String(query.limit))
  params.set('offset', String(query.offset))
  return fetchImpl(`${MEMORIES_URL}?${params}`, { signal })
    .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
    .then(({ res, json }) => {
      if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, t('memories')))
      return json
    })
}

function MemoriesView({ onError, initialIds = '', writable = false, refreshToken = 0, controller = null }) {
  const [draft, setDraft] = useState('')
  const [ids, setIds] = useState(initialIds)
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [onlyRetyped, setOnlyRetyped] = useState(false)
  const [scopes, setScopes] = useState({ user: '', agent: '', run: '' })
  const [busy, setBusy] = useState(false)
  const [reviewToken, setReviewToken] = useState(0)
  const [query, setQuery] = useState({ q: '', type: '', limit: 20, offset: 0 })
  const state = usePollResource(
    controller,
    'memories',
    (context) => loadMemories(context, { query, ids, onlyFlagged, onlyRetyped, scopes }),
    [query, ids, onlyFlagged, onlyRetyped, scopes, refreshToken],
  )
  const data = state.data
  const error = state.error
  const loading = state.loading

  useEffect(() => { onError?.(error ?? null) }, [error, onError])

  const flagRow = async (id, flagged) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(FLAG_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, flagged }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else {
        onError?.(null)
        setReviewToken((n) => n + 1)
        controller?.refresh()
      }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const submit = (event) => {
    event?.preventDefault?.()
    setQuery((current) => ({ ...current, q: draft, offset: 0 }))
  }
  const total = data?.total ?? 0
  const from = total === 0 ? 0 : (data?.offset ?? 0) + 1
  const to = Math.min(total, (data?.offset ?? 0) + (data?.rows?.length ?? 0))
  const flags = data?.flags ?? {}
  const scopeEntries = Object.entries(scopes).filter(([, value]) => value)
  const scopeText = scopeEntries.length > 0 ? scopeEntries.map(([key, value]) => `${key}=${value}`).join(' · ') : t('allScopes')
  const setScope = (key, value) => {
    setScopes((current) => ({ ...current, [key]: value }))
    setQuery((current) => ({ ...current, offset: 0 }))
  }

  return h(Fragment, null,
    h(ReviewCard, {
      refreshToken: `${reviewToken}:${query.offset}`,
      onError,
      writable,
      controller,
      onChanged: () => { setReviewToken((n) => n + 1); controller?.refresh() },
    }),
    h(Card, { title: t('browseTitle') },
      h('form', { style: { ...S.rowActions, marginBottom: '10px' }, onSubmit: submit },
        h('input', {
          style: { ...S.input, flex: 1, minWidth: '180px' },
          value: draft, placeholder: t('substringPlaceholder'), 'aria-label': t('substringPlaceholder'),
          onChange: (e) => setDraft(e.target.value),
        }),
        h('select', {
          style: S.input, value: query.type, 'aria-label': t('typeDistribution'),
          onChange: (e) => setQuery((c) => ({ ...c, type: e.target.value, offset: 0 })),
        },
          h('option', { value: '' }, t('allTypes')),
          ...Object.entries(TYPE_LABEL_KEYS).map(([value, key]) => h('option', { key: value, value }, t(key))),
        ),
        h('select', {
          style: S.input, value: String(query.limit), 'aria-label': t('pageSize', { count: formatNumber(query.limit) }),
          onChange: (e) => setQuery((c) => ({ ...c, limit: Number(e.target.value), offset: 0 })),
        }, ...PAGE_SIZES.map((size) => h('option', { key: size, value: String(size) }, t('pageSize', { count: formatNumber(size) })))),
        h('button', { type: 'submit', className: 'mv-focus', style: S.small(C.brand, true), disabled: loading }, loading ? t('querying') : t('query')),
      ),
      h('div', { style: { ...S.rowActions, marginBottom: '8px' }, role: 'group', 'aria-label': t('scopeFilter') },
        ...['user', 'agent', 'run'].map((key) => h('label', { key, style: { ...S.hint, display: 'flex', gap: '5px', alignItems: 'center' } },
          h('span', null, key),
          h('input', {
            style: { ...S.input, width: '120px' }, value: scopes[key], placeholder: t('scopeId'),
            'aria-label': `${key} ${t('scopeId')}`,
            onChange: (event) => setScope(key, event.target.value),
          }))),
        scopeEntries.length > 0 && h('button', {
          type: 'button', className: 'mv-focus', style: S.small(C.muted),
          onClick: () => { setScopes({ user: '', agent: '', run: '' }); setQuery((current) => ({ ...current, offset: 0 })) },
        }, t('clearScopes')),
      ),
      h('div', { style: { ...S.rowActions, marginBottom: '8px' } },
        h('span', { style: S.badge(C.brand), title: t('currentScope') }, `${t('currentScope')}: ${scopeText}`),
        h('label', { style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' } },
          h('input', {
            type: 'checkbox', checked: onlyFlagged,
            onChange: (e) => { setOnlyFlagged(e.target.checked); setQuery((c) => ({ ...c, offset: 0 })) },
          }),
          t('onlyFlagged', { count: formatNumber(data?.flaggedCount ?? 0) })),
        (data?.retypedCount ?? 0) > 0 && h('label', {
          style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' },
          title: t('retypedHint'),
        },
          h('input', {
            type: 'checkbox', checked: onlyRetyped,
            onChange: (e) => { setOnlyRetyped(e.target.checked); setQuery((c) => ({ ...c, offset: 0 })) },
          }),
          t('onlyRetyped', { count: formatNumber(data?.retypedCount ?? 0) })),
        h('span', { style: S.spacer }),
        h('span', { style: S.hint },
          total === 0 ? t('noMatches') : t('rangeSummary', { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total) })),
        ids && h('span', { style: S.badge(C.brand) },
          t('producedOnly', { count: formatNumber(ids.split(',').filter(Boolean).length) }),
          ' ',
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => { setIds(''); setQuery((c) => ({ ...c, offset: 0 })) } }, t('clear'))),
      ),
    ),
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readMemoriesError', { error })),
    !error && (data?.rows?.length ?? 0) === 0 && h('div', { style: S.empty }, t('noMatchingMemories')),
    !error && (data?.rows ?? []).map((row) => h(MemoryRow, {
      key: row.id, row, busy,
      flagged: Object.hasOwn(flags, row.id),
      window: data?.produced?.[row.id] ?? null,
      onFlag: flagRow,
      onError,
      writable,
    })),
    !error && total > (data?.limit ?? 0) && h('div', { style: { ...S.rowActions, marginTop: '10px' } },
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: (data?.offset ?? 0) === 0,
        onClick: () => setQuery((c) => ({ ...c, offset: Math.max(0, c.offset - c.limit) })),
      }, t('previousPage')),
      h('span', { style: S.hint }, `${formatNumber((data?.offset ?? 0) / (data?.limit ?? 1) + 1)} / ${formatNumber(Math.ceil(total / (data?.limit ?? 1)))}`),
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: to >= total,
        onClick: () => setQuery((c) => ({ ...c, offset: c.offset + c.limit })),
      }, t('nextPage')),
    ),
  )
}

Object.assign(MV, { PAGE_SIZES, auditActionTone, MemoryDetails, loadReview, ReviewCard, MemoryRow, loadMemories, MemoriesView })
