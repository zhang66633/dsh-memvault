/** Main panel shell, injection/blocks view and write actions. */
function VectorCard({ url, writable }) {
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState('')
  const call = async (apply) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(apply ? { apply: true } : {}),
      })
      const json = await res.json().catch(() => null)
      const report = json?.report
      if (!res.ok || !report) {
        setLine(t('reindexFailed', { error: json?.error ?? `HTTP ${formatNumber(res.status)}` }))
        return
      }
      setLine(apply
        ? t('reindexApplied', { count: formatNumber(report.embedded ?? 0), model: report.model })
        : t('reindexMissing', { count: formatNumber(report.missing ?? 0), model: report.model }))
    } catch (err) {
      setLine(t('reindexFailed', { error: String(err?.message ?? err) }))
    } finally {
      setBusy(false)
    }
  }
  return h(Card, { title: t('reindexTitle') },
    h('div', { style: S.hint }, t('reindexHint')),
    h('div', { style: { ...S.rowActions, marginTop: '8px' } },
      h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), disabled: busy || !writable, onClick: () => call(false) }, t('checkGaps')),
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.warn), disabled: busy || !writable,
        onClick: () => {
          if (!window.confirm(t('reindexConfirm'))) return
          call(true)
        },
      }, t('reindex')),
    ),
    !writable && h('div', { style: { ...S.hint, marginTop: '6px' } }, t('readOnlyReindex')),
    line && h('div', { style: { ...S.hint, marginTop: '6px' } }, line),
  )
}

function BlockRow({ block, writable, busy, onWrite }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(block.value)
  const over = block.limit ? block.chars > block.limit : false

  const save = async () => {
    const done = await onWrite({
      action: 'set', type: block.scopeType, id: block.scopeId, label: block.label, value: text,
    })
    if (done) setEditing(false)
  }
  const remove = async () => {
    if (!window.confirm(t('deleteBlockConfirm', { scope: `${block.scope}/${block.label}` }))) return
    await onWrite({ action: 'delete', type: block.scopeType, id: block.scopeId, label: block.label })
  }

  return h('div', { style: S.block },
    h('div', { style: S.blockHead },
      h('span', { style: S.tag }, `[${block.scope}/${block.label}]`),
      h('span', { style: S.badge(over ? C.warn : C.idle) },
        block.limit ? t('charsWithLimit', { count: formatNumber(block.chars), limit: formatNumber(block.limit) }) : t('charCount', { count: formatNumber(block.chars) })),
      over && h('span', { style: S.badge(C.warn) }, t('overLimit')),
      writable && !editing && h('span', { style: S.spacer }),
      writable && !editing && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => { setText(block.value); setEditing(true) } }, t('edit')),
      writable && !editing && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.err), disabled: busy, onClick: remove }, t('delete')),
    ),
    editing
      ? h('div', { style: S.editor },
          h('textarea', {
            style: S.textarea, value: text, spellCheck: false, 'aria-label': t('label'),
            onChange: (e) => setText(e.target.value),
          }),
          h('div', { style: S.rowActions },
            h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand, true), disabled: busy, onClick: save }, busy ? t('saving') : t('save')),
            h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setEditing(false) }, t('cancel')),
            h('span', { style: S.hint }, t('writeBackHint', { scope: `${block.scope}/${block.label}` })),
          ),
        )
      : h('div', { style: S.body }, block.value),
  )
}

function AddBlock({ writable, busy, onWrite, defaults }) {
  const [open, setOpen] = useState(false)
  const [scopeType, setScopeType] = useState(defaults.scopeType)
  const [scopeId, setScopeId] = useState(defaults.scopeId)
  const [label, setLabel] = useState('')
  const [text, setText] = useState('')

  if (!writable) return null
  if (!open) return h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: () => setOpen(true) }, t('addBlock'))
  const submit = async () => {
    const done = await onWrite({ action: 'set', type: scopeType, id: scopeId, label, value: text })
    if (done) { setLabel(''); setText(''); setOpen(false) }
  }
  return h('div', { style: { ...S.block, borderStyle: 'dashed' } },
    h('div', { style: S.rowActions },
      h('select', { style: S.input, value: scopeType, 'aria-label': t('writeScope'), onChange: (e) => setScopeType(e.target.value) },
        h('option', { value: 'user' }, 'user'),
        h('option', { value: 'agent' }, 'agent'),
      ),
      h('input', { style: { ...S.input, width: '160px' }, value: scopeId, placeholder: t('scopeId'), 'aria-label': t('scopeId'), onChange: (e) => setScopeId(e.target.value) }),
      h('input', { style: { ...S.input, width: '140px' }, value: label, placeholder: t('label'), 'aria-label': t('label'), onChange: (e) => setLabel(e.target.value) }),
    ),
    h('div', { style: S.editor },
      h('textarea', { style: S.textarea, value: text, spellCheck: false, placeholder: t('blockPlaceholder'), 'aria-label': t('blockPlaceholder'), onChange: (e) => setText(e.target.value) }),
      h('div', { style: S.rowActions },
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand, true), disabled: busy, onClick: submit }, busy ? t('writing') : t('addOrReplace')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setOpen(false) }, t('cancel')),
      ),
    ),
  )
}

function loadStatus({ fetch: fetchImpl, signal }, force = false) {
  return fetchImpl(force ? REFRESH_URL : STATUS_URL, { method: force ? 'POST' : 'GET', signal })
    .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
    .then(({ res, json }) => {
      if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json))
      return json
    })
}

function MemoryPanel() {
  const [controller, setController] = useState(null)
  const forceStatusRef = useRef(false)
  const [view, setView] = useState('board')
  const [memoryIds, setMemoryIds] = useState('')
  const [writeError, setWriteError] = useState(null)
  const [viewError, setViewError] = useState(null)
  const [writeBusy, setWriteBusy] = useState(false)
  const status = usePollResource(controller, 'status', (context) => loadStatus(context, forceStatusRef.current), [])
  const data = status.data
  const error = status.error
  const busy = writeBusy || status.loading
  const openMemories = (ids) => { setMemoryIds(ids); setView('memories') }

  useEffect(() => {
    const instance = createPollController()
    setController(instance)
    return () => instance.dispose()
  }, [])
  useEffect(() => { setViewError(null) }, [view])

  const load = async (force) => {
    if (!controller) return
    if (force) {
      forceStatusRef.current = true
      try { await controller.refresh() } finally { forceStatusRef.current = false }
    } else {
      await controller.refresh()
    }
  }

  const write = async (payload) => {
    setWriteBusy(true)
    try {
      const res = await fetch(BLOCKS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) {
        setWriteError(httpError(res, json))
        return false
      }
      setWriteError(null)
      await controller.refresh()
      return true
    } catch (err) {
      setWriteError(String(err?.message ?? err))
      return false
    } finally {
      setWriteBusy(false)
    }
  }

  const flushNow = async () => {
    if (!data?.writable) return
    if (!window.confirm(t('flushConfirm'))) return
    setWriteBusy(true)
    try {
      const res = await fetch(FLUSH_URL, { method: 'POST' })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) setWriteError(httpError(res, json))
      else {
        setWriteError(null)
        await new Promise((resolve) => setTimeout(resolve, 400))
        await controller.refresh()
      }
    } catch (err) {
      setWriteError(String(err?.message ?? err))
    } finally {
      setWriteBusy(false)
    }
  }

  const read = data?.read
  const extract = data?.extract
  const tone = error ? C.err : read?.error ? C.warn : C.ok
  const state = error ? t('offline') : data === null ? t('loading') : read?.error ? t('readFailedCached') : read?.enabled === false ? t('injectionDisabled') : t('injectingState')
  const scopes = (read?.scopes ?? []).map((s) => s.split('/'))
  const defaults = { scopeType: scopes[0]?.[0] ?? 'user', scopeId: scopes[0]?.[1] ?? '' }
  const writable = !error && data?.writable === true

  return h('div', { style: S.root },
    h('style', null, FOCUS_CSS),
    h('div', { style: S.wrap },
      h('div', { style: S.bar },
        h('span', { style: S.dot(tone) }),
        h('span', { style: S.title }, t('bridgeTitle')),
        h('span', { style: S.hint }, state),
        h('span', { style: S.spacer }),
        h('span', { style: S.hint }, data?.at ? t('snapshot', { time: formatTime(data.at) }) : ''),
        h('button', { type: 'button', className: 'mv-focus', style: S.btn(true), disabled: busy, onClick: () => load(true), title: t('skipCache') }, busy ? t('reading') : t('refresh')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.warn), disabled: busy || !writable || extract?.enabled === false, onClick: flushNow, title: t('flushAllTitle') }, t('flush')),
      ),
      error && h('div', { style: S.banner(C.err), role: 'alert' }, t('statusError', { error })),
      writeError && h('div', { style: S.banner(C.err), role: 'alert' }, t('writeFailed', { error: writeError })),
      viewError && h('div', { style: S.banner(C.err), role: 'alert' }, t('viewError', { error: viewError })),
      read?.error && h('div', { style: S.banner(C.warn), role: 'alert' }, t('readDbFailed', { path: read.dbPath, error: read.error })),
      (data?.configIssues?.problems?.length > 0) && h('div', { style: S.banner(C.warn) }, t('configProblems', { value: data.configIssues.problems.join('；') })),
      (data?.configIssues?.unknown?.length > 0) && h('div', { style: S.banner(C.warn) }, t('unknownConfig', { value: data.configIssues.unknown.join(', ') })),
      data && !writable && h('div', { style: S.banner(C.idle) }, error ? t('statusReadFailedWritesDisabled') : t('readOnlyPanel')),

      h('div', { style: { ...S.rowActions, marginBottom: '12px' }, role: 'tablist', 'aria-label': t('bridgeTitle') },
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'board', style: S.small(view === 'board' ? C.brand : C.muted, view === 'board'), onClick: () => setView('board') }, t('board')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'blocks', style: S.small(view === 'blocks' ? C.brand : C.muted, view === 'blocks'), onClick: () => setView('blocks') }, t('inject')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'memories', style: S.small(view === 'memories' ? C.brand : C.muted, view === 'memories'), onClick: () => setView('memories') }, t('memories')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'structure', style: S.small(view === 'structure' ? C.brand : C.muted, view === 'structure'), onClick: () => setView('structure') }, t('structure')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'proposals', style: S.small(view === 'proposals' ? C.brand : C.muted, view === 'proposals'), onClick: () => setView('proposals') }, (data?.proposals?.pending ?? 0) > 0 ? `${t('evolution')} (${formatNumber(data.proposals.pending)})` : t('evolution')),
      ),

      view === 'board' ? h(BoardView, { data, writable, onError: setViewError, onOpen: setView, controller })
        : view === 'blocks' ? h(Fragment, null,
          h(Card, { title: t('storageInjection') },
            h('div', { style: S.grid },
              h(KV, { k: t('dbFile'), v: read?.dbPath }),
              h(KV, {
                k: t('file'),
                v: data?.db
                  ? (data.db.exists
                    ? t('fileSummary', { size: formatBytes(data.db.bytes), age: formatAge(Date.now() - Date.parse(data.db.modifiedAt)) })
                    : t('notCreated'))
                  : '—',
              }),
              h(KV, { k: t('injection'), v: read ? t('injectionSummary', { blocks: formatNumber(read.blockCount), rendered: formatNumber(read.renderedChars), max: formatNumber(read.maxChars) }) : '—' }),
              h(KV, { k: t('injectionScopes'), v: read?.scopes?.join('  ') }),
              h(KV, {
                k: t('writeScope'),
                v: (() => {
                  const w = data?.writeScope
                  if (!w) return '—'
                  const parts = [w.userId ? `user/${w.userId}` : '', w.agentId ? `agent/${w.agentId}` : '', w.runId ? `run/${w.runId}` : '']
                  return parts.filter(Boolean).join('  ') || t('extractorOnly')
                })(),
              }),
              h(KV, { k: t('extraction'), v: extract?.enabled === false ? t('disabledReadOnlyTools') : t('enabled') }),
            ),
            h(Details, { summary: t('pathWindowSelfCheck') },
              h('div', { style: S.grid },
                h(KV, { k: t('stateFile'), v: extract?.statePath }),
                h(KV, { k: t('windowPolicy'), v: extract?.window ? t('windowPolicy', { turns: formatNumber(extract.window.everyNTurns), idle: formatNumber(Math.round((extract.window.idleMs ?? 0) / 1000)), window: formatNumber(extract.window.windowTurns) }) : '—' }),
                h(KV, { k: t('pendingExtraction'), v: extract?.window?.pending?.length
                  ? extract.window.pending.map((p) => t('pendingWindow', { session: String(p.sessionId).slice(-8), turns: formatNumber(p.turns) })).join('   ')
                  : t('empty') }),
                h(KV, { k: t('droppedWindows'), v: (() => {
                  const d = extract?.window?.pendingDropped
                  if (!d) return t('unknown')
                  const caps = t('droppedCaps', { sessions: formatNumber(d.maxPendingSessions), minutes: formatNumber(Math.round(d.maxPendingAgeMs / 60000)) })
                  return (d.overCap || d.expired)
                    ? t('droppedOverCap', { over: formatNumber(d.overCap), expired: formatNumber(d.expired), caps })
                    : t('droppedNone', { caps })
                })() }),
                h(KV, { k: t('transcriptBudget'), v: extract ? t('transcriptBudget', { max: formatNumber(extract.maxInputChars), min: formatNumber(extract.minTranscriptChars) }) : '—' }),
                h(KV, { k: t('sendAssistantTools'), v: `${extract?.includeAssistant ? t('yes') : t('no')} / ${extract?.includeTools ? t('yes') : t('no')}` }),
                h(KV, { k: t('endReasons'), v: extract?.endReasons?.join(' / ') }),
                h(KV, { k: t('watermarkSessions'), v: formatNumber(extract?.sessions) }),
              ),
              (data?.paths?.length > 0) && h('div', { style: { marginTop: '10px' } },
                h('div', { style: { ...S.hint, marginBottom: '4px' } },
                  t('pathSource', { value: data?.discovery?.source === 'env' ? t('pathSourceEnv') : data?.discovery?.source === 'discovered' ? t('pathSourceDiscovered') : t('pathSourceNone') })),
                data.paths.map((item) => h('div', {
                  key: item.key,
                  style: { display: 'flex', gap: '8px', alignItems: 'baseline', marginTop: '3px' },
                  title: item.target || undefined,
                },
                  h('span', { style: S.badge(item.ok ? C.ok : C.err) }, item.ok ? '✓' : '✗'),
                  h('span', { style: { ...S.hint, minWidth: '110px' } }, item.label),
                  h('span', { style: { ...S.hint, color: item.ok ? undefined : C.err } }, item.detail),
                )),
              ),
              (data?.db && data.db.exists === false) && h('div', { style: { ...S.banner(C.warn), marginTop: '8px' } }, t('dbNotExists')),
            ),
          ),
          h(Card, { title: t('coreBlocksCount', { count: formatNumber(data?.blocks?.length ?? 0) }) },
            (data?.blocks?.length ?? 0) === 0
              ? h('div', { style: S.empty }, t('noBlocks'))
              : data.blocks.map((b, i) => h(BlockRow, { key: `${b.scope}/${b.label}/${i}`, block: b, writable, busy, onWrite: write })),
            h(AddBlock, { writable, busy, onWrite: write, defaults }),
          ),
          h(VectorCard, { url: REINDEX_URL, writable }),
          h(Card, { title: t('recentExtractions', { count: formatNumber(extract?.diagnostics?.length ?? 0) }) },
            (extract?.diagnostics?.length ?? 0) === 0
              ? h('div', { style: S.empty }, t('noDiagnostics'))
              : h('div', { style: S.diag },
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('time')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('turns')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('chars')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('result')),
                extract.diagnostics.flatMap((d, i) => [
                  h('span', { key: `t${i}`, style: S.mono, title: d.seq === null || d.seq === undefined ? '' : `seq @${formatNumber(d.seq)}` }, formatDate(d.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
                  h('span', { key: `s${i}`, style: S.mono }, formatNumber(d.turns ?? '—')),
                  h('span', { key: `c${i}`, style: S.mono }, formatNumber(d.transcriptChars ?? '—')),
                  h('span', { key: `o${i}`, style: S.mono, title: d.outcome },
                    h('span', { style: { ...S.dot(outcomeTone(d.outcome)), display: 'inline-block', marginRight: '6px' } }),
                    `${d.recovered === true ? '↻ ' : ''}${d.extractor ? `[${d.extractor}] ` : ''}${d.outcome}`,
                    ...(d.produced?.length
                      ? [' ', h('button', {
                          key: 'p', type: 'button', className: 'mv-focus', style: S.small(C.brand),
                          onClick: () => openMemories(d.produced.map((p) => p.id).join(',')),
                        }, t('viewProduced', { count: formatNumber(d.produced.length) }))]
                      : [])),
                ]),
              ),
          ),
        ) : view === 'structure' ? h(StructureView, { onError: setViewError, controller })
          : view === 'proposals' ? h(ProposalsView, { writable, onError: setViewError, controller })
            : h(MemoriesView, { key: memoryIds, onError: setViewError, initialIds: memoryIds, writable, controller }),
    ),
  )
}

Object.assign(MV, { VectorCard, BlockRow, AddBlock, loadStatus, MemoryPanel })
