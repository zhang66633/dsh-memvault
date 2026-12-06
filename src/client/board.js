/** Overview board, knowledge network and relation graph. */
const TYPE_COLOR = { user: C.brand, agent: C.ok, procedural: C.warn }

function TypeBar({ byType, height = 8 }) {
  const total = Object.values(byType ?? {}).reduce((sum, n) => sum + n, 0)
  if (total === 0) return null
  return h('div', {
    style: { display: 'flex', height, borderRadius: '4px', overflow: 'hidden', margin: '6px 0', background: C.layer2 },
  }, Object.entries(byType).filter(([, n]) => n > 0).map(([type, n]) => h('span', {
    key: type,
    title: `${typeLabel(type)}: ${formatNumber(n)}`,
    style: { width: `${(n / total) * 100}%`, background: TYPE_COLOR[type] ?? C.idle },
  })))
}

const GRAPH_BOX = { width: 720, height: 400, pad: 30 }
const GRAPH_MAX_EDGES = 48

function hash01(text) {
  let hash = 2166136261 >>> 0
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0x5bd1e995)
  hash ^= hash >>> 15
  return (hash >>> 0) / 4294967296
}

const escapeXml = (text) => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function simulateComponent(ids, edges, { size = 160, iterations = 220 } = {}) {
  const n = ids.length
  const pos = ids.map((id) => {
    const angle = hash01(`${id}:angle`) * Math.PI * 2
    const radius = Math.sqrt(hash01(`${id}:radius`)) * (size * 0.42)
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
  })
  const local = new Map(ids.map((id, i) => [id, i]))
  const links = edges
    .filter((edge) => local.has(edge.source) && local.has(edge.target))
    .map((edge) => ({ s: local.get(edge.source), t: local.get(edge.target), weight: edge.weight }))

  const k = Math.sqrt((size * size) / Math.max(1, n)) * 0.8
  const limit = size * 0.48
  const moveX = new Float64Array(n)
  const moveY = new Float64Array(n)

  for (let step = 0; step < iterations; step += 1) {
    moveX.fill(0)
    moveY.fill(0)
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let dx = pos[i].x - pos[j].x
        let dy = pos[i].y - pos[j].y
        let d2 = dx * dx + dy * dy
        if (d2 < 1e-4) {
          dx = hash01(`${ids[i]}|${ids[j]}`) - 0.5
          dy = hash01(`${ids[j]}|${ids[i]}`) - 0.5
          d2 = dx * dx + dy * dy || 1e-4
        }
        const d = Math.sqrt(d2)
        const force = (k * k) / d
        const fx = (dx / d) * force
        const fy = (dy / d) * force
        moveX[i] += fx
        moveX[j] -= fx
        moveY[i] += fy
        moveY[j] -= fy
      }
    }
    for (const link of links) {
      const a = pos[link.s]
      const b = pos[link.t]
      const dx = a.x - b.x
      const dy = a.y - b.y
      const d = Math.hypot(dx, dy) || 0.01
      const force = ((d * d) / k) * (0.75 + link.weight * 0.8)
      const fx = (dx / d) * force
      const fy = (dy / d) * force
      moveX[link.s] -= fx
      moveX[link.t] += fx
      moveY[link.s] -= fy
      moveY[link.t] += fy
    }
    const cooling = 1 - step / iterations
    const stepLimit = k * cooling * 1.3
    for (let i = 0; i < n; i += 1) {
      const dx = Math.max(-stepLimit, Math.min(stepLimit, moveX[i]))
      const dy = Math.max(-stepLimit, Math.min(stepLimit, moveY[i]))
      pos[i].x = Math.max(-limit, Math.min(limit, pos[i].x + dx))
      pos[i].y = Math.max(-limit, Math.min(limit, pos[i].y + dy))
    }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of pos) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  const offsetX = -(minX + maxX) / 2
  const offsetY = -(minY + maxY) / 2
  return {
    positions: pos.map((point) => ({ x: point.x + offsetX, y: point.y + offsetY })),
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

function layoutRelationGraph(graph, {
  width = GRAPH_BOX.width,
  height = GRAPH_BOX.height,
  pad = GRAPH_BOX.pad,
  maxEdges = GRAPH_MAX_EDGES,
} = {}) {
  const byId = new Map((graph?.nodes ?? []).map((node) => [node.id, node]))
  const chosen = (graph?.edges ?? [])
    .filter((edge) => edge && byId.has(edge.source) && byId.has(edge.target) && edge.source !== edge.target)
    .sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0))
    .slice(0, maxEdges)

  const nodes = []
  const seen = new Set()
  for (const edge of chosen) {
    for (const id of [edge.source, edge.target]) {
      if (seen.has(id)) continue
      seen.add(id)
      nodes.push(byId.get(id))
    }
  }
  if (nodes.length === 0) return { width, height, nodes: [], edges: [], maxDegree: 0 }

  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const edges = chosen.map((edge) => ({
    source: edge.source,
    target: edge.target,
    weight: Number(edge.weight) || 0,
    s: index.get(edge.source),
    t: index.get(edge.target),
  }))
  const degree = new Array(nodes.length).fill(0)
  const adjacency = nodes.map(() => [])
  for (const edge of edges) {
    degree[edge.s] += 1
    degree[edge.t] += 1
    adjacency[edge.s].push(edge.t)
    adjacency[edge.t].push(edge.s)
  }

  const visited = new Set()
  const components = []
  for (let i = 0; i < nodes.length; i += 1) {
    if (visited.has(i)) continue
    const stack = [i]
    const members = []
    visited.add(i)
    while (stack.length > 0) {
      const current = stack.pop()
      members.push(current)
      for (const neighbour of adjacency[current]) {
        if (visited.has(neighbour)) continue
        visited.add(neighbour)
        stack.push(neighbour)
      }
    }
    components.push(members)
  }

  const islands = components
    .map((members) => {
      const ids = members.map((i) => nodes[i].id)
      const size = Math.min(210, 64 + 22 * Math.sqrt(members.length))
      const simulated = simulateComponent(ids, edges, { size })
      return {
        members,
        xs: simulated.positions.map((p) => p.x),
        ys: simulated.positions.map((p) => p.y),
        width: simulated.width,
        height: simulated.height,
      }
    })
    .sort((a, b) => b.height - a.height)

  const gapX = 24
  const gapY = 22
  let cursorX = 0
  let cursorY = 0
  let rowHeight = 0
  let widestRow = 0
  for (const island of islands) {
    const spanX = island.width + 12
    if (cursorX > 0 && cursorX + spanX > width - pad * 2) {
      widestRow = Math.max(widestRow, cursorX - gapX)
      cursorX = 0
      cursorY += rowHeight + gapY
      rowHeight = 0
    }
    island.offsetX = cursorX + spanX / 2
    island.offsetY = cursorY + island.height / 2
    cursorX += spanX + gapX
    rowHeight = Math.max(rowHeight, island.height + 12)
  }
  const usedWidth = Math.max(1, widestRow, cursorX - gapX)
  const usedHeight = Math.max(1, cursorY + rowHeight)
  const scale = Math.min((width - pad * 2) / usedWidth, (height - pad * 2) / usedHeight, 1)
  const shiftX = (width - usedWidth * scale) / 2
  const shiftY = (height - usedHeight * scale) / 2

  const placed = new Array(nodes.length)
  const islandOf = new Array(nodes.length).fill(0)
  islands.forEach((island, islandIndex) => {
    island.members.forEach((nodeIndex, i) => {
      islandOf[nodeIndex] = islandIndex
      placed[nodeIndex] = {
        x: shiftX + (island.offsetX + island.xs[i]) * scale,
        y: shiftY + (island.offsetY + island.ys[i]) * scale,
      }
    })
  })

  const maxDegree = Math.max(1, ...degree)
  const laid = nodes.map((node, i) => ({
    id: node.id,
    type: node.type,
    flagged: node.flagged === true,
    degree: degree[i],
    island: islandOf[i],
    chars: node.chars,
    text: node.text,
    x: placed[i].x,
    y: placed[i].y,
    r: Math.max(3.6, (4.6 + Math.min(6.2, (degree[i] / maxDegree) * 6.2)) * scale),
  }))

  return {
    width,
    height,
    nodes: laid,
    edges: edges.map((edge) => ({
      source: laid[edge.s].id,
      target: laid[edge.t].id,
      weight: edge.weight,
      x1: laid[edge.s].x,
      y1: laid[edge.s].y,
      x2: laid[edge.t].x,
      y2: laid[edge.t].y,
    })),
    maxDegree,
  }
}

function renderRelationGraphSvg(layout, { theme, selectedId = null, hoveredId = null } = {}) {
  const { nodes, edges, width, height } = layout
  if (nodes.length === 0) return ''
  const focus = hoveredId ?? selectedId
  const linked = new Set()
  if (focus) {
    for (const edge of edges) {
      if (edge.source === focus) linked.add(edge.target)
      else if (edge.target === focus) linked.add(edge.source)
    }
  }
  const parts = []
  for (const edge of edges) {
    const active = focus ? (edge.source === focus || edge.target === focus) : true
    const strokeWidth = 0.7 + edge.weight * 2.1
    const opacity = focus ? (active ? 0.85 : 0.06) : 0.22 + edge.weight * 0.5
    parts.push(`<line x1="${edge.x1.toFixed(1)}" y1="${edge.y1.toFixed(1)}" x2="${edge.x2.toFixed(1)}" y2="${edge.y2.toFixed(1)}" style="stroke:${theme.edge};stroke-width:${strokeWidth.toFixed(2)};opacity:${opacity.toFixed(2)};stroke-linecap:round"/>`)
  }

  for (const node of nodes) {
    const color = theme.typeColor[node.type] ?? theme.idle
    const selected = node.id === selectedId
    const dim = focus !== null && focus !== undefined && !linked.has(node.id) && node.id !== focus
    const style = [
      `fill:${color}`,
      `fill-opacity:${selected ? 0.34 : 0.26}`,
      `stroke:${color}`,
      `stroke-width:${selected ? 2.2 : 1.3}`,
    ]
    if (dim) style.push('opacity:0.18')
    parts.push(`<g data-id="${escapeXml(node.id)}" style="cursor:pointer">`)
    parts.push(`<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${node.r.toFixed(1)}" style="${style.join(';')}"/>`)
    if (selected) {
      parts.push(`<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${(node.r + 4).toFixed(1)}" style="fill:none;stroke:${color};stroke-width:1;opacity:0.45"/>`)
    }
    if (node.flagged) {
      parts.push(`<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${(node.r + 2.6).toFixed(1)}" style="fill:none;stroke:${theme.warn};stroke-width:1.2;stroke-dasharray:2 2"/>`)
    }
    if (node.id === focus) {
      const text = String(node.text ?? node.id)
      const label = text.length > 22 ? `${text.slice(0, 22)}…` : text
      const labelWidth = [...label].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e80 ? 9.6 : 5.7), 0)
      const spots = [
        { x: node.x + node.r + 6, y: node.y + 3.4, anchor: 'start' },
        { x: node.x - node.r - 6, y: node.y + 3.4, anchor: 'end' },
        { x: node.x, y: node.y - node.r - 8, anchor: 'middle' },
        { x: node.x, y: node.y + node.r + 14, anchor: 'middle' },
      ]
      const overlapsNode = (box) => nodes.some((other) => other.id !== node.id
        && box.x < other.x + other.r + 2 && other.x - other.r - 2 < box.x + box.w
        && box.y < other.y + other.r + 2 && other.y - other.r - 2 < box.y + box.h)
      let spot = spots[0]
      for (const candidate of spots) {
        const left = candidate.anchor === 'start' ? candidate.x
          : candidate.anchor === 'end' ? candidate.x - labelWidth : candidate.x - labelWidth / 2
        const box = { x: left, y: candidate.y - 8, w: labelWidth, h: 13 }
        const inside = box.x >= 4 && box.x + box.w <= width - 4 && box.y >= 4 && box.y + box.h <= height - 2
        if (inside && !overlapsNode(box)) { spot = candidate; break }
      }
      parts.push(`<text x="${spot.x.toFixed(1)}" y="${spot.y.toFixed(1)}" text-anchor="${spot.anchor}" style="font:10px ui-monospace,SFMono-Regular,Consolas,monospace;fill:${theme.fg};paint-order:stroke;stroke:${theme.bg};stroke-width:3.5;stroke-linejoin:round">${escapeXml(label)}</text>`)
    }
    parts.push(`<title>${escapeXml(t('graphNodeSummary', { text: node.text ?? node.id, type: typeLabel(node.type), chars: formatNumber(node.chars), degree: formatNumber(node.degree) }))}</title>`)
    parts.push('</g>')
  }

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escapeXml(t('relationGraphTitle', { nodes: formatNumber(nodes.length), edges: formatNumber(edges.length) }))}" style="display:block;max-width:${width}px;margin:0 auto">${parts.join('')}</svg>`
}

const GRAPH_THEME = {
  bg: C.bg,
  fg: C.fg,
  muted: C.muted,
  edge: C.border2,
  idle: C.idle,
  warn: C.warn,
  typeColor: TYPE_COLOR,
}

function RelationGraph({ graph, selectedId, onPick }) {
  const [hovered, setHovered] = useState(null)
  const localeId = MV.getLocaleId()
  const layout = useMemo(() => layoutRelationGraph(graph), [graph])
  const svg = useMemo(() => renderRelationGraphSvg(layout, {
    theme: GRAPH_THEME,
    selectedId,
    hoveredId: hovered,
  }), [layout, selectedId, hovered, localeId])

  if (layout.nodes.length === 0) {
    return h('div', { style: S.empty },
      (graph?.isolated ?? 0) > 0
        ? t('graphEmptyIsolated', { count: formatNumber(graph.isolated) })
        : t('graphEmptyNoEdges'))
  }

  const nearestNode = (event) => {
    const group = event.target?.closest?.('g[data-id]')
    if (!group) return null
    const id = group.getAttribute('data-id')
    return layout.nodes.find((node) => node.id === id) ?? null
  }

  return h(Fragment, null,
    h('div', {
      onClick: (event) => {
        const node = nearestNode(event)
        if (node) onPick(node)
      },
      onMouseMove: (event) => {
        const node = nearestNode(event)
        setHovered((current) => (current === (node?.id ?? null) ? current : (node?.id ?? null)))
      },
      onMouseLeave: () => setHovered(null),
      style: { lineHeight: 0, padding: '6px 0 2px' },
      dangerouslySetInnerHTML: { __html: svg },
    }),
    h('div', { style: S.nodeList, role: 'group', 'aria-label': t('graphNodeList') },
      layout.nodes.map((node) => h('button', {
        key: node.id,
        type: 'button',
        className: 'mv-focus',
        style: S.nodeButton,
        'aria-pressed': selectedId === node.id,
        onClick: () => onPick(node),
      }, t('graphNodeButton', { text: truncate(node.text ?? node.id, 42), type: typeLabel(node.type), degree: formatNumber(node.degree) }))),
    ),
    h('div', { style: { ...S.rowActions, marginTop: '10px', gap: '16px' } },
      Object.entries(TYPE_COLOR).map(([type, color]) => h('span', {
        key: type,
        style: { ...S.hint, display: 'flex', gap: '5px', alignItems: 'center' },
      },
        h('span', { style: { width: '8px', height: '8px', borderRadius: '50%', background: color, opacity: 0.8 } }),
        typeLabel(type))),
      h('span', { style: S.hint }, t('graphLegendHint')),
    ),
  )
}

const MAP = { width: 780, height: 300, rowH: 50, nodeW: 164, nodeH: 38 }
const MAP_COLUMNS = [
  { key: 'blocks', x: 6, title: 'mapBlocks' },
  { key: 'domains', x: 204, title: 'mapDomains' },
  { key: 'knowledge', x: 402, title: 'mapKnowledge' },
  { key: 'proposals', x: 600, title: 'mapProposals' },
]

function buildMapModel({ blocks, domains, knowledge, proposals }) {
  const nodes = []
  const edges = []
  const byCol = { blocks: 0, domains: 0, knowledge: 0, proposals: 0 }
  const columnOf = (key) => MAP_COLUMNS.find((column) => column.key === key)
  const add = (col, id, label, sub, tone) => {
    const row = byCol[col]
    const column = columnOf(col)
    if (row >= 5 || !column) return null
    byCol[col] += 1
    const node = { id, col, label: truncate(label, 18), sub: truncate(sub, 24), tone, x: column.x, y: 40 + row * MAP.rowH }
    nodes.push(node)
    return node
  }
  const find = (id) => nodes.find((node) => node.id === id)

  const blockList = Array.isArray(blocks) ? blocks : []
  blockList.slice(0, 4).forEach((block) => {
    add('blocks', `block:${block.label}`, block.label, t('charCount', { count: formatNumber(String(block.value ?? '').length) }), C.brand)
  })
  if (blockList.length > 4) add('blocks', 'blocks:more', `+${formatNumber(blockList.length - 4)} ${t('blockCount', { count: formatNumber(blockList.length - 4) })}`, t('budgetOutside'), C.idle)

  const packs = Array.isArray(domains) ? domains : []
  const approved = packs.filter((pack) => pack.status === 'active')
  ;(approved.length > 0 ? approved : packs).slice(0, 4).forEach((pack) => {
    const gates = Array.isArray(pack.gates) ? pack.gates.length : 0
    add('domains', `domain:${pack.domainId}`, pack.domainId,
      `${domainStatusLabel(pack.status)}${gates > 0 ? ` · ${t('gateCount', { count: formatNumber(gates) })}` : ''}`,
      pack.status === 'active' ? C.ok : C.idle)
  })

  const kinds = knowledge?.kinds ?? []
  kinds.slice(0, 4).forEach((row) => {
    add('knowledge', `knowledge:${row.kind}`, row.kind, t('knowledgeActiveEvidence', { active: formatNumber(row.active), total: formatNumber(row.total), used: formatNumber(row.used ?? 0) }), C.warn)
  })
  if (kinds.length > 4) add('knowledge', 'knowledge:more', `+${formatNumber(kinds.length - 4)}`, '', C.idle)

  const pending = proposals?.summary?.pending ?? 0
  const stale = proposals?.summary?.stale ?? 0
  const items = proposals?.items ?? []
  if (pending + stale === 0) {
    add('proposals', 'proposals:none', t('emptyQueue'), t('noPendingProposals'), C.idle)
  } else {
    add('proposals', 'proposals:pending', t('pendingCount', { count: formatNumber(pending) }), t('waitingDecision'), C.brand)
    if (stale > 0) add('proposals', 'proposals:stale', t('staleCount', { count: formatNumber(stale) }), t('baselineChanged'), C.idle)
  }
  items.filter((item) => item.status === 'pending').slice(0, 2).forEach((item) => {
    add('proposals', `proposal:${item.id}`, item.label, `${item.change_kind} · ${t('pending').toLowerCase()}`, C.brand)
  })

  for (const item of items.filter((entry) => entry.status === 'pending').slice(0, 3)) {
    const from = find(`proposal:${item.id}`) ?? find('proposals:pending')
    const to = find(`block:${item.label}`)
    if (from && to) edges.push({ from, to, tone: C.brand, dashed: false, label: t('wouldRewrite') })
  }
  for (const row of kinds.slice(0, 4)) {
    const to = find(`block:learned-${row.kind}`)
    const from = find(`knowledge:${row.kind}`)
    if (from && to) edges.push({ from, to, tone: C.warn, dashed: true, label: t('promotion') })
  }
  for (const pack of approved.slice(0, 3)) {
    if ((pack.gates ?? []).length > 0) {
      const from = find(`domain:${pack.domainId}`)
      const to = find('proposals:pending') ?? find('knowledge:contract')
      if (from && to) edges.push({ from, to, tone: C.idle, dashed: true, label: t('gate') })
    }
  }
  return { nodes, edges }
}

function KnowledgeMap({ model, selected, onPick }) {
  const { nodes, edges } = model
  const edgePath = (edge) => {
    const x1 = edge.from.x + MAP.nodeW
    const y1 = edge.from.y + MAP.nodeH / 2
    const x2 = edge.to.x
    const y2 = edge.to.y + MAP.nodeH / 2
    const mid = (x1 + x2) / 2
    return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`
  }
  return h(Fragment, null,
    h('svg', {
      viewBox: `0 0 ${MAP.width} ${MAP.height}`,
      style: { width: '100%', height: 'auto', display: 'block' },
      role: 'img',
      'aria-label': t('networkAria'),
    },
      MAP_COLUMNS.map((column) => h('text', {
        key: `head-${column.key}`,
        x: column.x + 2, y: 18, fill: C.muted, fontSize: '10.5px', letterSpacing: '.06em',
      }, t(column.title))),
      edges.map((edge, index) => h('path', {
        key: `edge-${index}`,
        d: edgePath(edge),
        fill: 'none',
        stroke: edge.tone,
        strokeWidth: 1.2,
        strokeDasharray: edge.dashed ? '4 4' : 'none',
        opacity: 0.55,
      })),
      nodes.map((node) => h('g', {
        key: node.id,
        onClick: () => onPick(node),
        style: { cursor: 'pointer' },
      },
        h('rect', {
          x: node.x, y: node.y, width: MAP.nodeW, height: MAP.nodeH, rx: 9,
          fill: C.layer1,
          stroke: selected === node.id ? node.tone : C.border,
          strokeWidth: selected === node.id ? 2 : 1,
        }),
        h('rect', { x: node.x + 1, y: node.y + 8, width: 3, height: MAP.nodeH - 16, rx: 1.5, fill: node.tone }),
        h('text', { x: node.x + 12, y: node.y + 16, fill: C.fg, fontSize: '12px', fontWeight: 600 }, node.label),
        h('text', { x: node.x + 12, y: node.y + 30, fill: C.muted, fontSize: '10px' }, node.sub),
      )),
    ),
    h('div', { style: S.nodeList, role: 'group', 'aria-label': t('networkNodeList') },
      nodes.map((node) => h('button', {
        key: node.id,
        type: 'button',
        className: 'mv-focus',
        style: S.nodeButton,
        'aria-pressed': selected === node.id,
        onClick: () => onPick(node),
      }, t('networkNodeButton', { label: node.label, sub: node.sub }))),
    ),
  )
}

function BoardStat({ label, value, sub, tone = C.brand }) {
  return h('div', { style: { ...S.card, marginBottom: 0, padding: '10px 12px' } },
    h('div', { style: { fontSize: '10.5px', color: C.muted, letterSpacing: '.08em', textTransform: 'uppercase' } }, label),
    h('div', { style: { fontSize: '22px', fontWeight: 650, lineHeight: 1.3, color: C.fg } },
      h('span', { style: { ...S.dot(tone), display: 'inline-block', marginRight: '8px' } }), typeof value === 'number' ? formatNumber(value) : value),
    sub ? h('div', { style: { fontSize: '11px', color: C.muted } }, sub) : null,
  )
}

async function readBoardJson(fetchImpl, url, signal, label) {
  const res = await fetchImpl(url, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, label))
  return json
}

function loadBoardSummary({ fetch: fetchImpl, signal }) {
  return Promise.all([
    readBoardJson(fetchImpl, `${PROPOSALS_URL}?status=all&limit=50`, signal, t('pendingProposals')),
    readBoardJson(fetchImpl, DOMAIN_URL, signal, t('domainPacks')),
    readBoardJson(fetchImpl, KNOWLEDGE_URL, signal, t('darkKnowledge')),
  ]).then(([proposals, domain, knowledge]) => ({
    proposals: { items: proposals.items ?? [], summary: proposals.summary ?? null, unavailable: proposals.unavailable === true },
    shelf: { domains: domain.domains ?? [], active: domain.active ?? [] },
    knowledge,
  }))
}

function loadTimeline({ fetch: fetchImpl, signal }) {
  return readBoardJson(fetchImpl, `${TIMELINE_URL}?limit=200`, signal, t('timeline'))
}

const BOARD_GRID_CSS = '@media (max-width:760px){.mv-board-grid{grid-template-columns:minmax(0,1fr)!important}}'

function BoardView({ data, writable, onError, onOpen, refreshToken = 0, controller = null }) {
  const summaryState = usePollResource(controller, 'summary', loadBoardSummary, [refreshToken])
  const timelineState = usePollResource(controller, 'timeline', loadTimeline, [refreshToken])
  const [selected, setSelected] = useState(null)
  const [timelineOpen, setTimelineOpen] = useState(false)
  const summary = summaryState.data
  const proposals = summary?.proposals ?? { items: [], summary: null }
  const shelf = summary?.shelf ?? { domains: [], active: [] }
  const knowledge = summary?.knowledge ?? null
  const flow = timelineState.data?.events ?? null
  const flowError = timelineState.error ?? summaryState.error

  useEffect(() => {
    onError?.(flowError ?? null)
  }, [flowError, onError])
  useEffect(() => {
    if (!selected || typeof document === 'undefined') return undefined
    const onKeyDown = (event) => { if (event.key === 'Escape') setSelected(null) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selected])

  const read = data?.read
  const blocks = data?.blocks ?? []
  const pending = proposals.summary?.pending ?? 0
  const stale = proposals.summary?.stale ?? 0
  const gateCount = shelf.domains
    .filter((pack) => shelf.active.includes(pack.domainId))
    .reduce((sum, pack) => sum + (Array.isArray(pack.gates) ? pack.gates.length : 0), 0)
  const knowledgeTotal = (knowledge?.kinds ?? []).reduce((sum, row) => sum + row.total, 0)
  const model = buildMapModel({ blocks, domains: shelf.domains, knowledge, proposals })

  const detail = () => {
    if (!selected) return null
    const [kind, ...rest] = selected.id.split(':')
    if (kind === 'block') {
      const block = blocks.find((entry) => entry.label === rest.join(':'))
      return block && h('div', { style: S.block },
        h('div', { style: S.blockHead },
          h('span', { style: S.tag }, block.label),
          h('span', { style: S.hint }, t('injectionPreview')),
          h('span', { style: S.spacer }),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setSelected(null), 'aria-label': t('close') }, t('close'))),
        h('div', { style: S.body }, truncate(block.value, 300)))
    }
    if (kind === 'domain') {
      const pack = shelf.domains.find((entry) => entry.domainId === rest.join(':'))
      return pack && h('div', { style: S.block },
        h('div', { style: S.blockHead },
          h('span', { style: S.tag }, pack.domainId),
          h('span', { style: S.badge(DOMAIN_STATUS_TONE[pack.status] ?? C.muted) }, domainStatusLabel(pack.status)),
          shelf.active.includes(pack.domainId) && h('span', { style: S.badge(C.brand) }, t('injectedThisTime')),
          h('span', { style: S.spacer }),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setSelected(null), 'aria-label': t('close') }, t('close'))),
        h('div', { style: S.body }, truncate(pack.indexText, 240)),
        (pack.gates ?? []).length > 0 && h('div', { style: S.hint }, t('gates', { value: pack.gates.map((gate) => gate.id).join(' / ') })))
    }
    if (kind === 'knowledge') {
      const row = (knowledge?.kinds ?? []).find((entry) => entry.kind === rest.join(':'))
      return row && h('div', { style: S.block },
        h('div', { style: S.blockHead },
          h('span', { style: S.tag }, row.kind),
          h('span', { style: S.hint }, t('totalActiveProposed', { total: formatNumber(row.total), active: formatNumber(row.active), proposed: formatNumber(row.proposed) })),
          h('span', { style: S.spacer }),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setSelected(null), 'aria-label': t('close') }, t('close'))),
        h('div', { style: S.hint }, t('usedRefuted', { used: formatNumber(row.used), refuted: formatNumber(row.refuted) })))
    }
    const item = proposals.items.find((entry) => entry.id === rest.join(':'))
    return item && h('div', { style: S.block },
      h('div', { style: S.blockHead },
        h('span', { style: S.tag }, item.label),
        h('span', { style: S.badge(item.status === 'pending' ? C.brand : C.muted) }, proposalStatusLabel(item.status)),
        h('span', { style: S.spacer }),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setSelected(null), 'aria-label': t('close') }, t('close'))),
      h('div', { style: { ...S.hint, marginBottom: '4px' } }, t('proposedBy', { change: item.change_kind, proposer: item.proposer })),
      h('div', { style: S.body }, truncate(item.proposed_value, 240)))
  }

  return h(Fragment, null,
    h('style', null, FOCUS_CSS + BOARD_GRID_CSS),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginBottom: '14px' } },
      h(BoardStat, { label: t('injection'), value: read ? formatNumber(read.renderedChars) : '—',
        sub: read ? t('injectionSummary', { blocks: formatNumber(read.blockCount), rendered: formatNumber(read.renderedChars), max: formatNumber(read.maxChars) }) : '',
        tone: (read?.droppedBlocks ?? 0) > 0 ? C.warn : C.brand }),
      h(BoardStat, { label: t('pendingProposals'), value: pending, sub: stale > 0 ? t('staleCount', { count: formatNumber(stale) }) : t('noStaleBaseline'),
        tone: pending > 0 ? C.brand : C.muted }),
      h(BoardStat, { label: t('openGates'), value: gateCount,
        sub: shelf.active.length > 0 ? t('injecting', { value: shelf.active.join(', ') }) : t('noDomainsInjected'),
        tone: gateCount > 0 ? C.warn : C.muted }),
      h(BoardStat, { label: t('darkKnowledgeShort'), value: knowledgeTotal,
        sub: t('evidenceCount', { evidence: formatNumber(knowledge?.evidence ?? 0), eligible: formatNumber(knowledge?.eligible ?? 0) }),
        tone: knowledgeTotal > 0 ? C.ok : C.muted }),
    ),
    summaryState.error && h('div', { style: S.banner(C.err), role: 'alert' }, summaryState.error),
    h('div', { className: 'mv-board-grid', style: { display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: '14px', alignItems: 'start' } },
      h(Card, { title: t('knowledgeNetwork') },
        h(KnowledgeMap, { model, selected: selected?.id ?? null, onPick: setSelected }),
        h('div', { style: { ...S.hint, marginTop: '4px' } }, t('solidDashedHint')),
        detail()),
      h(Card, { title: t('flowRecent', { count: formatNumber(FLOW_PAGE_SIZE) }) },
        h(FlowTimeline, { events: flow, error: timelineState.error, onOpenTimeline: () => setTimelineOpen(true) }),
        h('div', { style: { ...S.rowActions, marginTop: '8px' } },
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => onOpen('memories') }, t('openMemories')),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => onOpen('proposals') }, t('goEvolution'))),
      ),
    ),
    h(TimelineDrawer, { open: timelineOpen, events: flow, error: timelineState.error, onClose: () => setTimelineOpen(false) }),
  )
}

Object.assign(MV, {
  TYPE_COLOR, TypeBar, GRAPH_BOX, GRAPH_MAX_EDGES, hash01, escapeXml,
  simulateComponent, layoutRelationGraph, renderRelationGraphSvg, GRAPH_THEME,
  RelationGraph, MAP, MAP_COLUMNS, buildMapModel, KnowledgeMap, BoardStat,
  loadBoardSummary, loadTimeline, BoardView,
})
