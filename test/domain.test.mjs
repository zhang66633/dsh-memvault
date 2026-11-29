/**
 * P2 acceptance: domain packs, deterministic activation, and the second segment.
 *
 * What is pinned here:
 *
 * - The same workspace selects the same pack, with no host and no model involved.
 * - A pack that has not been approved is never injected — a generated guess must
 *   not become a rule by accident.
 * - Four real-ish workspaces (game / study / project / modelling) pick the right
 *   pack, and an unrelated one picks nothing.
 * - The segment honours its budget and disappears entirely when nothing applies,
 *   which is what keeps "core injection unchanged" true for installs with no packs.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CoreStore } from '../lib/core/store.js'
import {
  DOMAIN_THRESHOLD, draftDomain, getDomain, listDomains, logDomainEvent, probeWorkspace,
  rankDomains, renderDomainIndex, renderShadow, scoreDomain, selectDomains,
  setDomainStatus, toDomain, touchDomain, upsertDomain,
} from '../lib/domain.js'
import { buildDomainTools, computeDomainSegment, createDomainState, createSignalRing } from '../lib/domain-host.js'

function openStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'memvault-domain-'))
  const store = new CoreStore(join(dir, 'memvault.db'))
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return store
}

const PACKS = [
  {
    domain_id: 'game',
    name: 'Game development',
    index_text: '实现游戏机制前先查目标引擎的官方文档，确认该版本 API。',
    detail_text: 'Godot 4 用 CharacterBody2D；Unity 用 Rigidbody2D。碰撞层要显式配置。',
    status: 'active',
    sources: [{ title: 'Godot docs', url: 'https://docs.godotengine.org' }],
    signals: {
      keywords: ['游戏', 'godot', 'unity', '碰撞'],
      pathGlobs: ['games', 'game/'],
      fileMarkers: ['project.godot', 'Assets'],
      deps: ['phaser', 'three'],
    },
  },
  {
    domain_id: 'study',
    name: 'Study notes',
    index_text: '笔记按周归档，复习先看错题。',
    detail_text: '每周日晚整理，错题进单独文件。',
    status: 'active',
    sources: [{ title: 'own convention' }],
    signals: { keywords: ['课程', '作业', '复习', '笔记'], pathGlobs: ['notes', 'study', 'course'], fileMarkers: ['syllabus.md'], deps: [] },
  },
  {
    domain_id: 'modeling',
    name: '3D modelling',
    index_text: '导出前检查法线与缩放，单位统一为米。',
    detail_text: 'Blender 导出 glTF 时关掉 +Y up 的第二次翻转。',
    status: 'active',
    sources: [{ title: 'Blender manual' }],
    signals: { keywords: ['建模', 'blender', 'gltf'], pathGlobs: ['models', 'blender'], fileMarkers: ['scene.blend'], deps: [] },
  },
  {
    domain_id: 'project',
    name: 'Project work',
    index_text: '改动前先读 AGENTS.md；提交按 conventional 前缀。',
    detail_text: '一次逻辑改动一个提交。',
    status: 'active',
    sources: [{ title: 'repo convention' }],
    signals: { keywords: ['接口', '部署', '迁移'], pathGlobs: ['src', 'api'], fileMarkers: ['package.json'], deps: ['express', 'fastify'] },
  },
]

const WORKSPACES = {
  game: { dir: 'D:/work/games/pacman', files: ['project.godot'], deps: '{}', text: '实现游戏里的碰撞机制', tools: '' },
  study: { dir: 'D:/school/notes', files: ['syllabus.md'], deps: '', text: '帮我复习课程', tools: '' },
  modeling: { dir: 'D:/art/models', files: ['scene.blend'], deps: '', text: '建模导出 glTF', tools: '' },
  project: { dir: 'D:/work/api', files: ['package.json'], deps: '{"express":"4.19"}', text: '改一下接口', tools: '' },
  unrelated: { dir: 'D:/tmp/scratch', files: [], deps: '{}', text: '今天天气不错', tools: '' },
}

function asDomains(store) {
  return listDomains(store, { status: 'active' })
}

test('each workspace activates its own pack and nothing else', (t) => {
  const store = openStore(t)
  for (const pack of PACKS) assert.equal(upsertDomain(store, pack).ok, true, pack.domain_id)
  const packs = asDomains(store)

  for (const [name, probe] of Object.entries(WORKSPACES)) {
    const ranked = rankDomains(packs, probe)
    const picked = selectDomains({ ranked })
    const expected = name === 'unrelated' ? [] : [name]
    assert.deepEqual(picked.active.map((entry) => entry.domainId), expected, `${name}: ${JSON.stringify(ranked.slice(0, 2))}`)
  }
})

test('an unrelated workspace scores zero against every pack', (t) => {
  const store = openStore(t)
  for (const pack of PACKS) upsertDomain(store, pack)
  const ranked = rankDomains(asDomains(store), WORKSPACES.unrelated)
  assert.equal(ranked.every((entry) => entry.score === 0), true)
})

test('twenty unrelated workspaces produce no false activation', (t) => {
  const store = openStore(t)
  for (const pack of PACKS) upsertDomain(store, pack)
  const packs = asDomains(store)
  // Different directories, no marker files, prose that mentions none of the topics.
  // False positives are the failure mode that injects wrong rules, so this is the
  // direction worth counting.
  const falsePositives = []
  for (let i = 0; i < 20; i += 1) {
    const probe = {
      dir: `D:/workspace/proj-${i}`,
      files: ['README.md'],
      deps: '{"typescript":"5"}',
      text: `第 ${i} 个任务：整理一下这个服务，看看日志`,
      tools: 'read src/index.ts',
    }
    const picked = selectDomains({ ranked: rankDomains(packs, probe) })
    if (picked.active.length > 0) falsePositives.push(`${i}:${picked.active.map((e) => e.domainId).join('+')}`)
  }
  assert.deepEqual(falsePositives, [])
})

test('path plus one marker file is enough; path alone is not', () => {
  const pack = {
    domainId: 'game',
    signals: { pathGlobs: ['games'], fileMarkers: ['project.godot'], keywords: [], deps: [] },
  }
  const dirOnly = scoreDomain(pack, { dir: 'D:/work/games/x', files: [] })
  assert.ok(dirOnly.score < DOMAIN_THRESHOLD, `dir alone scored ${dirOnly.score}`)
  const dirAndMarker = scoreDomain(pack, { dir: 'D:/work/games/x', files: ['project.godot'] })
  assert.ok(dirAndMarker.score >= DOMAIN_THRESHOLD, `dir+marker scored ${dirAndMarker.score}`)
  assert.match(dirAndMarker.reasons.join(','), /file:project\.godot/)
})

test('two keywords are never enough on their own', () => {
  const pack = { domainId: 'game', signals: { keywords: ['游戏', 'godot', 'unity'], pathGlobs: [], fileMarkers: [], deps: [] } }
  const scored = scoreDomain(pack, { dir: 'D:/x', text: '游戏 godot unity 都提到', files: [] })
  assert.ok(scored.score < DOMAIN_THRESHOLD, `keywords alone scored ${scored.score}`)
})

test('a sticky pack survives a workspace that no longer matches', (t) => {
  const store = openStore(t)
  for (const pack of PACKS) upsertDomain(store, pack)
  const ranked = rankDomains(asDomains(store), WORKSPACES.unrelated)
  const picked = selectDomains({ ranked, sticky: new Set(['game']) })
  assert.deepEqual(picked.active.map((entry) => entry.domainId), ['game'])
})

test('the segment is capped by maxDomains and reports the rest as overflow', (t) => {
  const store = openStore(t)
  for (const pack of PACKS) upsertDomain(store, pack)
  const probe = { dir: 'D:/work/games/notes/models', files: ['project.godot', 'syllabus.md', 'scene.blend'], deps: '{}', text: '游戏 课程 建模' }
  const ranked = rankDomains(asDomains(store), probe)
  const picked = selectDomains({ ranked, maxDomains: 2 })
  assert.equal(picked.active.length, 2)
  assert.ok(picked.overflow.length >= 1, 'matching packs beyond the cap are reported, not dropped')
})

test('the renderer honours its budget and returns empty for no packs', () => {
  assert.equal(renderDomainIndex([]), '')
  assert.equal(renderDomainIndex([{ domainId: 'x', indexText: '' }]), '')
  const one = renderDomainIndex([{ domainId: 'game', indexText: '规则一' }])
  assert.match(one, /\[game\] 规则一/)
  const two = [{ domainId: 'a', indexText: 'x'.repeat(300) }, { domainId: 'b', indexText: 'y'.repeat(300) }]
  // Wide enough for one pack plus the omission note…
  const roomy = renderDomainIndex(two, { maxChars: 600, indexChars: 300 })
  assert.ok(roomy.length <= 600, `segment was ${roomy.length} chars`)
  assert.match(roomy, /omitted/)
  // …and narrow enough that even the note cannot fit: dropping it is the point.
  const tight = renderDomainIndex(two, { maxChars: 420, indexChars: 300 })
  assert.ok(tight.length <= 420, `segment was ${tight.length} chars`)
  assert.equal(renderShadow([]), '')
  assert.match(renderShadow([{ domainId: 'study' }]), /study/)
})

test('probing reports the markers that exist without walking the tree', () => {
  const existing = new Set(['project.godot'])
  const probe = probeWorkspace({
    dir: 'D:/work/games',
    domains: [{ signals: { fileMarkers: ['project.godot', 'Assets'] } }],
    exists: (path) => existing.has(path.split(/[\\/]/).pop()),
    readText: () => '{"phaser":"3"}',
    joinPath: (...parts) => parts.join('/'),
  })
  assert.deepEqual(probe.files, ['project.godot'])
  assert.match(probe.deps, /phaser/)
  assert.deepEqual(probeWorkspace({ dir: '' }).files, [])
})

test('a pack needs a source before it may be active, and drafts are allowed', (t) => {
  const store = openStore(t)
  const refused = upsertDomain(store, { domain_id: 'game', index_text: 'x', status: 'active', sources: [] })
  assert.equal(refused.ok, false)
  assert.match(refused.error, /source/)

  const draft = upsertDomain(store, { domain_id: 'game', index_text: 'x', status: 'draft' })
  assert.equal(draft.ok, true)
  assert.equal(draft.domain.status, 'draft')

  const activated = setDomainStatus(store, 'game', 'active')
  assert.equal(activated.ok, false, 'a draft with no source still cannot be activated')

  upsertDomain(store, { domain_id: 'game', index_text: 'x', status: 'draft', sources: [{ title: 'doc' }] })
  assert.equal(setDomainStatus(store, 'game', 'active').ok, true)
  assert.equal(setDomainStatus(store, 'game', 'suspended').ok, true)
  assert.equal(getDomain(store, 'game').status, 'suspended')
})

test('hand-written rows survive toDomain without throwing', (t) => {
  const store = openStore(t)
  upsertDomain(store, { domain_id: 'game', index_text: 'x', status: 'draft' })
  store.db.prepare("UPDATE domains SET signals = 'not json' WHERE domain_id = 'game'").run()
  const domain = getDomain(store, 'game')
  assert.deepEqual(domain.signals, {})
  assert.equal(toDomain(null), null)
  assert.equal(touchDomain(store, 'game') === undefined, true)
  logDomainEvent(store, 'game', 'test', { ok: true })
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM domain_events').get().n >= 1, true)
})

test('the segment only ever contains approved packs', (t) => {
  const store = openStore(t)
  // An approved pack and a draft for the same workspace.
  upsertDomain(store, { ...PACKS[0] })
  upsertDomain(store, { ...PACKS[1], domain_id: 'study-draft', status: 'draft' })

  const state = createDomainState()
  const settings = { probeDir: 'D:/work/games/pacman', refreshMs: 0, maxChars: 1000, indexChars: 480 }
  const probe = () => ({ dir: settings.probeDir, files: ['project.godot', 'syllabus.md'], deps: '' })
  const out = computeDomainSegment({ store, state, settings, signals: { text: '游戏 课程', tools: '' }, probe })
  assert.match(out.text, /\[game\]/)
  assert.equal(out.text.includes('study-draft'), false, 'a draft must never be injected')
  assert.deepEqual(out.active.map((entry) => entry.domainId), ['game'])
})

test('no packs means an empty segment, which is what keeps core injection unchanged', (t) => {
  const store = openStore(t)
  const state = createDomainState()
  const out = computeDomainSegment({ store, state, settings: { probeDir: '' }, signals: { text: '', tools: '' } })
  assert.equal(out.text, '')
  assert.deepEqual(out.active, [])
})

test('the tools refuse to activate an unapproved pack and clamp detail', async (t) => {
  const store = openStore(t)
  upsertDomain(store, { ...PACKS[0], detail_text: 'D'.repeat(4000) })
  upsertDomain(store, { ...PACKS[1], domain_id: 'drafty', status: 'draft' })

  const state = createDomainState()
  const tools = buildDomainTools({ store, state, detailChars: 500 })
  assert.deepEqual(tools.map((tool) => tool.name), ['domain_activate', 'domain_deactivate', 'domain_detail', 'domain_gate', 'domain_draft'])

  await assert.rejects(() => tools[0].execute({ domain_id: 'drafty' }), /only an approved/)
  const activated = await tools[0].execute({ domain_id: 'game', reason: 'working on the game' })
  assert.deepEqual(activated.active, ['game'])
  assert.match(activated.index, /引擎/)

  const detail = await tools[2].execute({ domain_id: 'game' })
  assert.equal(detail.detail.length, 500)
  assert.equal(detail.truncated, true)

  const off = await tools[1].execute({ domain_id: 'game' })
  assert.deepEqual(off.active, [])
})

test('a signal ring keeps only the tail', () => {
  const ring = createSignalRing({ maxChars: 20 })
  ring.pushUser('a'.repeat(30))
  ring.pushTool('tool-args')
  const { text, tools } = ring.snapshot()
  assert.equal(text.length, 20)
  assert.match(tools, /tool-args/)
})

test('a tool-drafted pack is always a draft and needs a source', (t) => {
  const store = openStore(t)
  const noSource = draftDomain(store, { domain_id: 'godot-2d', index_text: '2D 物理用 CharacterBody2D。' })
  assert.equal(noSource.ok, false)
  assert.match(noSource.error, /source/)

  const blankSource = draftDomain(store, {
    domain_id: 'godot-2d', index_text: '2D 物理用 CharacterBody2D。', sources: [{ title: '  ' }],
  })
  assert.equal(blankSource.ok, false, 'a whitespace-only source is not a source')

  const ok = draftDomain(store, {
    domain_id: 'godot-2d',
    index_text: '2D 物理用 CharacterBody2D。',
    sources: [{ title: 'session-1f51fe9f', quote: '项目用 Godot 4' }],
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.domain.status, 'draft')
  assert.match(ok.note, /human must approve/)

  // Even if the caller asks for active, the writer downgrades it.
  const forced = draftDomain(store, {
    domain_id: 'godot-2d', index_text: 'x'.repeat(10), status: 'active', sources: [{ title: 'doc' }],
  })
  assert.equal(forced.domain.status, 'draft')
})

test('a tool may not rewrite an approved pack', (t) => {
  const store = openStore(t)
  upsertDomain(store, {
    domain_id: 'godot-2d', index_text: '已批准的内容。', status: 'active', sources: [{ title: 'doc' }],
  })
  const refused = draftDomain(store, {
    domain_id: 'godot-2d', index_text: '想偷偷改掉的注入内容。', sources: [{ title: 'doc' }],
  })
  assert.equal(refused.ok, false)
  assert.match(refused.error, /approved/)
  assert.equal(getDomain(store, 'godot-2d').indexText, '已批准的内容。')
})

test('the draft shelf refuses new packs when it is full', (t) => {
  const store = openStore(t)
  upsertDomain(store, { domain_id: 'one', index_text: 'a', status: 'draft' })
  upsertDomain(store, { domain_id: 'two', index_text: 'b', status: 'draft' })
  const refused = draftDomain(store, {
    domain_id: 'three', index_text: 'c', sources: [{ title: 'doc' }],
  }, { maxPacks: 2 })
  assert.equal(refused.ok, false)
  assert.equal(refused.status, 429)
  assert.match(refused.error, /full/)
  // Updating an existing draft is still allowed: the cap is on the shelf, not churn.
  const updated = draftDomain(store, {
    domain_id: 'one', index_text: 'a2', sources: [{ title: 'doc' }],
  }, { maxPacks: 2 })
  assert.equal(updated.ok, true)
  assert.equal(updated.domain.indexText, 'a2')
})
test('domain_draft goes through the tool surface without gaining approval rights', async (t) => {
  const store = openStore(t)
  const state = createDomainState()
  const tools = buildDomainTools({ store, state, config: { maxPacks: 20 } })
  const draftTool = tools.find((tool) => tool.name === 'domain_draft')
  assert.ok(draftTool, 'domain_draft must be registered')

  const saved = await draftTool.execute({
    domain_id: 'godot-2d',
    name: 'Godot 2D',
    index_text: '2D 物理用 CharacterBody2D。',
    sources: [{ title: 'session-1f51fe9f', quote: '项目用 Godot 4' }],
  })
  assert.equal(saved.ok, true)
  assert.equal(saved.status, 'draft')

  // The approval tool does not exist, and the draft cannot activate itself.
  assert.equal(tools.some((tool) => /approv/i.test(tool.name)), false)
  await assert.rejects(
    () => tools.find((tool) => tool.name === 'domain_activate').execute({ domain_id: 'godot-2d' }),
    /only an approved/,
  )

  await assert.rejects(
    () => draftTool.execute({ domain_id: 'godot-2d', index_text: 'no source' }),
    /source/,
  )
})
test('the drafting hint rides the domain segment and never the empty one', (t) => {
  const store = openStore(t)
  upsertDomain(store, { ...PACKS[0] })
  const state = createDomainState()
  const settings = { probeDir: '', refreshMs: 0, maxChars: 1000, indexChars: 480 }
  const probe = () => ({ dir: '', files: [], deps: '' })
  state.active.add('game')

  const withPack = computeDomainSegment({ store, state, settings, signals: { text: '', tools: '' }, probe })
  assert.match(withPack.text, /domain_draft/)
  assert.match(withPack.text, /人工批准/)

  // No packs means no segment at all: the hint must not manufacture one.
  const empty = openStore(t)
  const emptyOut = computeDomainSegment({ store: empty, state: createDomainState(), settings, signals: { text: '', tools: '' } })
  assert.equal(emptyOut.text, '')

  // The hint can be switched off, and it disappears when the shelf is full.
  const off = computeDomainSegment({
    store, state: createDomainState(), settings: { ...settings, draftHint: false },
    signals: { text: '', tools: '' }, probe,
  })
  assert.equal(off.text.includes('domain_draft'), false)

  const full = openStore(t)
  upsertDomain(full, { ...PACKS[0] })
  const fullState = createDomainState()
  fullState.active.add('game')
  const fullOut = computeDomainSegment({
    store: full, state: fullState, settings: { ...settings, maxPacks: 1 },
    signals: { text: '', tools: '' }, probe,
  })
  assert.equal(fullOut.text.includes('domain_draft'), false, 'a full shelf must not invite more drafts')
})