/** Human approval surfaces: core-block proposals and domain packs. */
const PROPOSAL_TONE = {
  pending: C.brand,
  stale: C.warn,
  approved: C.brand,
  applied: C.ok,
  rejected: C.err,
  rolled_back: C.warn,
  expired: C.idle,
}

const DOMAIN_STATUS_TONE = {
  active: C.ok,
  draft: C.idle,
  stale: C.warn,
  suspended: C.muted,
  retired: C.muted,
}

function proposalStatusLabel(status) {
  const keys = {
    pending: 'pending', stale: 'stale', approved: 'approved', applied: 'applied',
    rejected: 'statusRejected', rolled_back: 'statusRolledBack', expired: 'statusExpired',
  }
  return keys[status] ? t(keys[status]) : (status ?? '—')
}

function domainStatusLabel(status) {
  const keys = { active: 'statusActive', draft: 'statusDraft', stale: 'stale', suspended: 'statusSuspended', retired: 'statusRetired' }
  return keys[status] ? t(keys[status]) : (status ?? '—')
}

function ProposalRow({ item, writable, busy, onDecide }) {
  const tone = PROPOSAL_TONE[item.status] ?? C.muted
  const open = item.status === 'pending' || item.status === 'stale'
  const evidence = Array.isArray(item.evidence) ? item.evidence : []
  return h('div', { style: { ...S.card, marginBottom: '8px' } },
    h('div', { style: S.toolHead },
      h('span', { style: S.v }, `${item.scopeType}/${item.scopeId}/${item.label}`),
      h('span', { style: S.small(tone) }, proposalStatusLabel(item.status)),
      h('span', { style: S.toolMeta }, `${item.changeKind} · ${item.proposer} · ${t('confidence', { value: formatPercent(item.confidence ?? 0) })}`),
      h('span', { style: S.toolMeta }, t('ago', { age: formatAge(Date.now() - Date.parse(item.createdAt)) })),
    ),
    item.changeKind === 'delete'
      ? h('div', { style: S.toolText }, t('deleteThisBlock'))
      : h('div', null,
        item.baseValue !== null && item.baseValue !== undefined && h('div', { style: S.toolRaw }, `− ${item.baseValue}`),
        h('div', { style: S.toolRaw }, `+ ${item.proposedValue}`),
      ),
    evidence.length > 0 && h('div', { style: S.toolMeta },
      t('evidenceLabel', { value: evidence.map((e) => e.quote ?? '').filter(Boolean).slice(0, 3).join(' / ') })),
    item.decisionNote && h('div', { style: S.toolMeta }, t('reason', { value: item.decisionNote })),
    h('div', { style: { ...S.rowActions, marginTop: '6px' } },
      open && h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(writable ? C.ok : C.muted),
        disabled: !writable || busy,
        title: writable ? t('writeCoreBlock') : t('readOnlyConfig'),
        onClick: () => onDecide(item.id, 'approve'),
      }, t('approve')),
      open && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.err),
        disabled: !writable || busy,
        onClick: () => onDecide(item.id, 'reject'),
      }, t('reject')),
      item.status === 'applied' && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.warn),
        disabled: !writable || busy,
        onClick: () => onDecide(item.id, 'rollback'),
      }, t('rollback')),
    ),
  )
}

function DomainRow({ pack, injected, writable, busy, onStatus }) {
  const tone = DOMAIN_STATUS_TONE[pack.status] ?? C.muted
  const approve = pack.status === 'draft' || pack.status === 'stale' || pack.status === 'suspended'
  return h('div', { style: { ...S.card, marginBottom: '8px' } },
    h('div', { style: S.toolHead },
      h('span', { style: S.v }, pack.domainId),
      h('span', { style: S.toolMeta }, pack.name),
      h('span', { style: S.small(tone) }, domainStatusLabel(pack.status)),
      injected && h('span', { style: S.small(C.brand) }, t('injected')),
      pack.useCount > 0 && h('span', { style: S.toolMeta }, t('usedTimes', { count: formatNumber(pack.useCount) })),
    ),
    h('div', { style: S.toolRaw }, pack.indexText),
    h('div', { style: S.toolMeta },
      t('triggers', { value: (pack.signals?.keywords ?? []).slice(0, 6).join('、') || '—' })
      + `　${t('markers', { value: (pack.signals?.fileMarkers ?? []).slice(0, 4).join('、') || '—' })}`
      + `　${t('sources', { count: formatNumber((pack.sources ?? []).length) })}`),
    h('div', { style: { ...S.rowActions, marginTop: '6px' } },
      approve && h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(writable ? C.ok : C.muted),
        disabled: !writable || busy,
        title: writable ? t('approveAfter') : t('readOnly'),
        onClick: () => onStatus(pack.domainId, 'active'),
      }, pack.status === 'draft' ? t('approve') : t('restore')),
      pack.status === 'active' && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted),
        disabled: !writable || busy,
        onClick: () => onStatus(pack.domainId, 'suspended'),
      }, t('suspend')),
    ),
  )
}

function ProposalsView({ writable, onError, refreshToken = 0, controller = null }) {
  const state = usePollResource(controller, 'summary', loadBoardSummary, [refreshToken])
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const summary = state.data
  const items = summary?.proposals?.items ?? []
  const counts = summary?.proposals?.summary ?? null
  const domains = summary?.shelf?.domains ?? []
  const injectedDomains = summary?.shelf?.active ?? []
  const knowledge = summary?.knowledge ?? null
  const error = state.error

  useEffect(() => { onError?.(error ?? null) }, [error, onError])
  useEffect(() => { if (tick > 0) controller?.refresh() }, [tick, controller])

  const setDomainStatus = async (domainId, status) => {
    setBusy(true)
    try {
      const res = await fetch(DOMAIN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'status', domain_id: domainId, status }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setTick((n) => n + 1) }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const decide = async (id, action) => {
    let note = ''
    if (action === 'reject') {
      const answer = window.prompt(t('rejectReason'), '')
      if (answer === null) return
      note = answer
    } else if (action === 'rollback') {
      const answer = window.prompt(t('rollbackNote'), '')
      if (answer === null) return
      note = answer
    }
    setBusy(true)
    try {
      const res = await fetch(PROPOSALS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, action, note, force: action === 'rollback' && note !== '' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setTick((n) => n + 1) }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  if (summary?.proposals?.unavailable) {
    return h('div', { style: S.card }, t('proposalUnavailable'))
  }
  return h('div', null,
    h(Card, { title: t('coreProposals') },
      h('div', { style: S.grid },
        h(KV, { k: t('pending'), v: formatNumber(counts?.pending ?? 0) }),
        h(KV, { k: t('stale'), v: formatNumber(counts?.stale ?? 0) }),
        h(KV, { k: t('applied'), v: formatNumber(counts?.applied ?? 0) }),
        h(KV, { k: t('oldestPending'), v: counts?.oldestAgeMs == null ? '—' : t('ago', { age: formatAge(counts.oldestAgeMs) }) }),
      ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('approvalHint')),
    ),
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readProposalsError', { error })),
    !writable && h('div', { style: S.banner(C.idle) }, t('readOnlyProposals')),
    items.length === 0
      ? h('div', { style: S.card }, t('noProposals'))
      : items.map((item) => h(ProposalRow, { key: item.id, item, writable, busy, onDecide: decide })),
    h(Card, { title: t('domainPacks') },
      h('div', { style: S.grid },
        h(KV, { k: t('packCount'), v: formatNumber(domains.length) }),
        h(KV, { k: t('approved'), v: formatNumber(domains.filter((d) => d.status === 'active').length) }),
        h(KV, { k: t('injectedThisTime'), v: injectedDomains.length === 0 ? t('none') : injectedDomains.join(', ') }),
      ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('domainInjectionHint')),
    ),
    domains.length === 0
      ? h('div', { style: S.card }, t('noDomains'))
      : domains.map((pack) => h(DomainRow, {
          key: pack.domainId,
          pack,
          injected: injectedDomains.includes(pack.domainId),
          writable,
          busy,
          onStatus: setDomainStatus,
        })),
    h(Card, { title: t('darkKnowledge') },
      knowledge === null || knowledge.unavailable === true
        ? h('div', { style: S.toolMeta }, t('noKnowledge'))
        : h('div', null,
          h('div', { style: S.grid },
            h(KV, { k: t('entries'), v: formatNumber((knowledge.kinds ?? []).reduce((sum, row) => sum + row.total, 0)) }),
            h(KV, { k: t('evidence'), v: formatNumber(knowledge.evidence ?? 0) }),
            h(KV, { k: t('eligible'), v: formatNumber(knowledge.eligible ?? 0) }),
            h(KV, { k: t('promotions'), v: formatNumber(knowledge.promotions ?? 0) }),
          ),
          h('div', { style: S.grid, marginTop: '6px' },
            h(KV, { k: t('retrievalDays', { days: formatNumber(knowledge.retrievals?.days ?? 7) }), v: formatNumber(knowledge.retrievals?.total ?? 0) }),
            h(KV, { k: t('hitRate'), v: knowledge.retrievals?.hitRate === null || knowledge.retrievals?.hitRate === undefined ? '—' : formatPercent(knowledge.retrievals.hitRate) }),
            h(KV, { k: t('injectedHits'), v: formatNumber(knowledge.retrievals?.injected ?? 0) }),
            h(KV, { k: t('refused'), v: formatNumber(knowledge.retrievals?.refused ?? 0) }),
          ),
          (knowledge.kinds ?? []).length > 0 && h('div', { style: S.toolMeta, marginTop: '6px' },
            knowledge.kinds.map((row) => `${row.kind} ${formatNumber(row.active)}/${formatNumber(row.total)}`).join('　')),
        ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('promotionHint')),
    ),
  )
}

Object.assign(MV, {
  PROPOSAL_TONE, DOMAIN_STATUS_TONE, proposalStatusLabel, domainStatusLabel,
  ProposalRow, DomainRow, ProposalsView,
})
