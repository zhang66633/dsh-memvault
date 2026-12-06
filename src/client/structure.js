/** Structure view: scope dimensions, relation graph and selected-memory provenance. */
async function loadStructure({ fetch: fetchImpl, signal }) {
  const res = await fetchImpl(STRUCTURE_URL, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, t('structure')))
  return json
}

function StructureView({ onError, refreshToken = 0, controller = null }) {
  const state = usePollResource(controller, 'structure', loadStructure, [refreshToken])
  const [selected, setSelected] = useState(null)
  const data = state.data
  const error = state.error
  const loading = state.loading

  useEffect(() => { onError?.(error ?? null) }, [error, onError])
  useEffect(() => {
    if (!selected || typeof document === 'undefined') return undefined
    const onKeyDown = (event) => { if (event.key === 'Escape') setSelected(null) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selected])

  if (error) return h('div', { style: S.banner(C.err), role: 'alert' }, t('readStructureError', { error }))
  if (data === null) return h('div', { style: S.empty }, loading ? t('loading') : '—')

  const totals = data.totals ?? {}
  const graph = data.graph ?? {}
  const typeEntries = Object.entries(totals.byType ?? {}).filter(([, n]) => n > 0)

  return h(Fragment, null,
    h('style', null, FOCUS_CSS),
    h(Card, { title: t('structureOverview') },
      h('div', { style: S.grid },
        h(KV, { k: t('totalMemories'), v: formatNumber(totals.memories ?? 0) }),
        h(KV, { k: t('typeDistribution'), v: typeEntries.map(([type, n]) => `${typeLabel(type)} ${formatNumber(n)}`).join(' · ') || '—' }),
        h(KV, { k: t('pendingReview'), v: formatNumber(totals.flagged ?? 0) }),
        h(KV, { k: t('autoRetyped'), v: formatNumber(totals.retyped ?? 0) }),
        h(KV, { k: t('coreBlocks'), v: t('coreBlocksSummary', { total: formatNumber(totals.blocks ?? 0), injected: formatNumber(totals.injectedBlocks ?? 0) }) }),
        h(KV, { k: t('relations'), v: t('relationsSummary', { edges: formatNumber(graph.totalEdges ?? 0), isolated: formatNumber(graph.isolated ?? 0) }) }),
      ),
      data.initialized === false && h('div', { style: { ...S.hint, marginTop: '8px' } }, t('notInitialized')),
      graph.sampled && h('div', { style: { ...S.hint, marginTop: '8px' } },
        t('graphTruncated', { nodes: formatNumber(graph.nodes.length), totalNodes: formatNumber(graph.totalNodes), edges: formatNumber(graph.edges.length), totalEdges: formatNumber(graph.totalEdges) })),
      h('div', { style: { ...S.rowActions, marginTop: '10px' } },
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), disabled: loading, onClick: () => controller?.refresh() }, loading ? t('refreshing') : t('refresh')),
        h('span', { style: S.hint }, t('dimensionHint')),
      ),
    ),

    h('div', { style: S.grid },
      (data.dimensions ?? []).filter((dim) => dim.values.length > 0).map((dim) => {
        const isMain = (value) => value.memories >= 10 || value.blocks.some((block) => block.injected)
        const shown = dim.values.filter(isMain).slice(0, 8)
        const folded = dim.values.filter((value) => !isMain(value))
        const foldedMemories = folded.reduce((sum, value) => sum + value.memories, 0)
        const foldedBlocks = folded.reduce((sum, value) => sum + value.blocks.length, 0)
        return h(Card, { key: dim.key, title: t('dimensionTitle', { dimension: dim.key, count: formatNumber(dim.values.length) }) },
          shown.map((value) => h('div', { key: value.id, style: S.block },
            h('div', { style: S.blockHead },
              h('span', { style: S.badge(C.idle) }, dim.key),
              h('span', { style: S.mono }, value.id),
              h('span', { style: S.spacer }),
              h('span', { style: S.badge(C.idle) }, t('memoryCount', { count: formatNumber(value.memories) })),
              value.blocks.length > 0 && h('span', { style: S.badge(C.brand) }, t('blockCount', { count: formatNumber(value.blocks.length) })),
            ),
            h(TypeBar, { byType: value.byType }),
            value.blocks.length > 0 && h('div', { style: { marginTop: '6px' } },
              value.blocks.map((block) => h('div', { key: block.label, style: { marginTop: '4px' } },
                h('div', { style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center' } },
                  h('span', { style: S.mono }, block.label),
                  h('span', { style: S.badge(block.injected ? C.ok : C.idle) }, block.injected ? t('injected') : t('notInjected')),
                  h('span', { style: S.spacer }),
                  h('span', null, `${formatNumber(block.chars)} / ${formatNumber(block.limit)}`),
                ),
                h('div', { style: { height: '4px', background: C.layer2, borderRadius: '2px', marginTop: '2px' } },
                  h('div', {
                    style: {
                      width: `${Math.min(100, Math.round((block.chars / Math.max(1, block.limit)) * 100))}%`,
                      height: '100%', borderRadius: '2px',
                      background: block.chars > block.limit * 0.9 ? C.warn : C.ok,
                    },
                  })),
              )),
            ),
          )),
          folded.length > 0 && h(Details, {
            summary: t('otherScopes', { count: formatNumber(folded.length), memories: formatNumber(foldedMemories), blocks: formatNumber(foldedBlocks) }),
          },
            folded.map((value) => h('div', { key: value.id, style: S.grid },
              h(KV, { k: value.id, v: t('memoryBlockSummary', { memories: formatNumber(value.memories), blocks: formatNumber(value.blocks.length) }) }))),
          ),
        )
      }),
    ),

    h(Card, { title: t('relationGraphTitle', { nodes: formatNumber(graph.nodes.length), edges: formatNumber(graph.edges.length) }) },
      h(Details, { summary: t('expandGraph') },
        h(RelationGraph, { graph, selectedId: selected?.id, onPick: setSelected }),
        h('div', { style: { ...S.hint, marginTop: '8px' } }, t('graphHint')),
        (graph.totalEdges ?? 0) > 0 && (graph.edges?.length ?? 0) >= 40 && h('div', { style: { ...S.hint, marginTop: '4px' } },
          t('graphTruncatedEdges', { edges: formatNumber(graph.edges.length), total: formatNumber(graph.totalEdges) })),
      ),
    ),

    selected && h(Card, { title: t('selectedMemory') },
      h('div', { style: S.blockHead },
        h('span', { style: S.badge(TYPE_COLOR[selected.type] ?? C.idle) }, typeLabel(selected.type)),
        h('span', { style: S.mono, title: selected.id }, `${String(selected.id).slice(0, 12)}…`),
        h('span', { style: S.badge(C.idle) }, t('degreeCount', { chars: formatNumber(selected.chars), degree: formatNumber(selected.degree) })),
        selected.flagged && h('span', { style: S.badge(C.warn) }, t('pendingReview')),
        selected.retyped && h('span', { style: S.badge(C.idle) }, t('autoRetyped')),
        h('span', { style: S.spacer }),
        h(CopyId, { id: selected.id }),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setSelected(null), 'aria-label': t('close') }, t('close')),
      ),
      h('div', { style: S.body }, selected.text),
      h(MemoryDetails, { id: selected.id }),
    ),

    h(Card, { title: t('highestRelations') },
      (() => {
        const pairs = data.topRelations ?? []
        if (pairs.length === 0) return h('div', { style: S.empty }, t('noRelationsShort'))
        const seen = new Set()
        const groups = new Map()
        for (const pair of pairs) {
          const key = [pair.a.id, pair.b.id].sort().join('~')
          if (seen.has(key)) continue
          seen.add(key)
          const group = groups.get(pair.a.id) ?? { id: pair.a.id, text: pair.a.text, others: [] }
          group.others.push({ weight: pair.weight, id: pair.b.id, text: pair.b.text })
          groups.set(pair.a.id, group)
        }
        return [...groups.values()].map((group) => h('div', { key: group.id, style: { ...S.block, marginTop: '6px' } },
          h('div', { style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center' } },
            h(CopyId, { id: group.id }),
            h('span', { style: S.spacer }),
            h('span', { style: S.badge(C.warn) }, t('relationCount', { count: formatNumber(group.others.length) })),
          ),
          h('div', { style: { ...S.body, marginTop: '2px' } }, group.text),
          group.others.map((other) => h('div', {
            key: other.id,
            style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'baseline', marginTop: '4px' },
          },
            h('span', { style: S.badge(other.weight >= 0.7 ? C.warn : C.idle) }, formatNumber(other.weight, { minimumFractionDigits: 3, maximumFractionDigits: 3 })),
            h('span', { style: S.mono }, other.id.slice(0, 10)),
            h('span', { style: { flex: '1 1 auto', wordBreak: 'break-word' } }, other.text),
          )),
        ))
      })(),
    ),
  )
}

Object.assign(MV, { loadStructure, StructureView })
