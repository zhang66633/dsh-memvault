/** Bounded sidebar flow, date grouping, type filters and the complete timeline drawer. */
const FLOW_PAGE_SIZE = 10
const FLOW_LOAD_STEP = 20
const FLOW_MAX_ITEMS = 200
const FLOW_FILTERS = ['all', 'knowledge', 'retrieval', 'proposal', 'domain']

function flowCategory(kind) {
  const value = String(kind ?? '')
  if (value === 'knowledge' || value.startsWith('knowledge:')) return 'knowledge'
  if (value === 'retrieval' || value.startsWith('retrieval:')) return 'retrieval'
  if (value === 'proposal' || value === 'decision' || value.startsWith('proposal:')) return 'proposal'
  if (value.startsWith('domain:')) return 'domain'
  return 'other'
}

function filterFlowEvents(events, filter = 'all') {
  const list = Array.isArray(events) ? events : []
  return list
    .filter((event) => filter === 'all' || flowCategory(event?.kind) === filter)
    .slice()
    .sort((a, b) => String(b?.at ?? '').localeCompare(String(a?.at ?? '')))
}

function groupFlowEvents(events) {
  const groups = []
  const byKey = new Map()
  for (const event of events) {
    const date = new Date(event?.at)
    const valid = !Number.isNaN(date.getTime())
    const key = valid
      ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
      : `unknown:${event?.at ?? ''}`
    let group = byKey.get(key)
    if (!group) {
      group = { key, at: event?.at, valid, items: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.items.push(event)
  }
  return groups
}

function flowKindLabel(kind) {
  const value = String(kind ?? '')
  if (value === 'knowledge' || value.startsWith('knowledge:')) return t('kindKnowledge')
  if (value === 'retrieval' || value.startsWith('retrieval:')) return t('kindRetrieval')
  if (value === 'proposal' || value.startsWith('proposal:')) return t('kindProposal')
  if (value === 'decision') return t('kindDecision')
  if (value.startsWith('domain:')) return t('kindDomain')
  return value || '—'
}

function flowTone(kind) {
  const category = flowCategory(kind)
  if (category === 'knowledge') return C.warn
  if (category === 'proposal') return C.brand
  if (category === 'domain') return C.ok
  if (category === 'retrieval') return C.muted
  return C.muted
}

function FlowTimeline({ events, error, initialLimit = FLOW_PAGE_SIZE, showFilters = true, onOpenTimeline, unlimited = false }) {
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(initialLimit)
  useEffect(() => { setLimit(initialLimit) }, [filter, initialLimit])

  if (error) return h('div', { style: S.banner(C.warn), role: 'alert' }, t('flowError', { error }))
  const filtered = filterFlowEvents(events, filter)
  if (filtered.length === 0) {
    return h(Fragment, null,
      showFilters && h(FlowFilters, { filter, setFilter }),
      h('div', { style: S.empty }, t('flowEmpty')),
    )
  }

  const cap = unlimited ? filtered.length : Math.min(limit, FLOW_MAX_ITEMS)
  const shown = filtered.slice(0, cap)
  const groups = groupFlowEvents(shown)
  const canLoadMore = !unlimited && shown.length < Math.min(filtered.length, FLOW_MAX_ITEMS)
  return h(Fragment, null,
    showFilters && h(FlowFilters, { filter, setFilter }),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } },
      groups.map((group) => h('section', { key: group.key, style: S.timelineGroup, 'aria-label': group.valid ? formatDate(group.at) : t('unknownDate') },
        h('div', { style: S.timelineGroupHead },
          h('span', null, group.valid ? formatDate(group.at) : t('unknownDate')),
          h('span', null, t(group.items.length === 1 ? 'eventCountOne' : 'eventCount', { count: formatNumber(group.items.length) })),
        ),
        group.items.map((event, index) => h('div', {
          key: `${event.at}-${index}`,
          style: S.timelineRow,
        },
          h('time', { style: S.hint, dateTime: event.at }, formatTime(event.at)),
          h('span', { style: { ...S.badge(flowTone(event.kind)), fontSize: '10px' } }, flowKindLabel(event.kind)),
          h('span', { style: { minWidth: 0 } },
            h('span', { style: { fontWeight: 500 } }, truncate(event.label, 28)),
            event.detail ? h('span', { style: { ...S.hint, marginLeft: '6px' } }, truncate(event.detail, 48)) : null),
        )),
      )),
    ),
    h('div', { style: { ...S.rowActions, marginTop: '8px' } },
      h('span', { style: S.hint }, t('showingCount', { shown: formatNumber(shown.length), total: formatNumber(filtered.length) })),
      canLoadMore && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted),
        onClick: () => setLimit((value) => Math.min(FLOW_MAX_ITEMS, value + FLOW_LOAD_STEP)),
      }, t('loadMore')),
      onOpenTimeline && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: onOpenTimeline }, t('fullTimeline')),
    ),
  )
}

function FlowFilters({ filter, setFilter }) {
  return h('div', { style: S.filterRow, role: 'group', 'aria-label': t('timeline') },
    FLOW_FILTERS.map((value) => h('button', {
      key: value,
      type: 'button',
      className: 'mv-focus',
      style: S.small(filter === value ? C.brand : C.muted, filter === value),
      'aria-pressed': filter === value,
      onClick: () => setFilter(value),
    }, t(`flow${value[0].toUpperCase()}${value.slice(1)}`))),
  )
}

function TimelineDrawer({ open, events, error, onClose }) {
  const closeRef = useRef(null)
  const drawerRef = useRef(null)
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const previous = document.activeElement
    closeRef.current?.focus?.()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
      if (event.key !== 'Tab' || !drawerRef.current) return
      const focusable = [...drawerRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((element) => !element.disabled)
      if (focusable.length === 0) { event.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.focus) previous.focus()
    }
  }, [open])
  if (!open) return null
  return h('div', { style: S.overlay, onClick: onClose },
    h('aside', {
      ref: drawerRef,
      role: 'dialog', 'aria-modal': 'true', 'aria-label': t('timelineTitle'),
      style: S.drawer, onClick: (event) => event.stopPropagation(),
      onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation?.(); onClose?.() } },
    },
      h('div', { style: S.drawerHead },
        h('strong', null, t('timelineTitle')),
        h('span', { style: S.spacer }),
        h('button', { ref: closeRef, type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: onClose, 'aria-label': t('close') }, t('close')),
      ),
      h('div', { style: { ...S.hint, marginBottom: '10px' } }, t('timelineDrawerHint')),
      h(FlowTimeline, { events, error, unlimited: true, showFilters: true }),
    ),
  )
}

Object.assign(MV, {
  FLOW_PAGE_SIZE, FLOW_LOAD_STEP, FLOW_MAX_ITEMS, FLOW_FILTERS,
  flowCategory, filterFlowEvents, groupFlowEvents, flowKindLabel, flowTone,
  FlowTimeline, FlowFilters, TimelineDrawer,
})
