#!/usr/bin/env node
/**
 * Seed the four starter domain packs.
 *
 * They exist so the mechanism is demonstrable before anyone authors a pack: each
 * one is written as a `draft` and printed with the command that would approve it.
 * Nothing here activates anything — approving a pack is a human decision, and a
 * script that both writes and approves would be exactly the self-approval loop the
 * design forbids.
 *
 * Usage:
 *   node scripts/seed-domains.mjs                    # dry run: show what would be written
 *   node scripts/seed-domains.mjs --apply            # write them as drafts
 *   node scripts/seed-domains.mjs --apply --db <path>
 *
 * The store path defaults to the plugin's own (`DSH_MEMVAULT_CORE_DB`, then
 * `MEMVAULT_DB_PATH`, then `~/.dsh/memvault/memvault.db`).
 */
import { existsSync } from 'node:fs'

import { CoreStore } from '../lib/core/store.js'
import { DEFAULT_DB_PATH } from '../lib/blocks.js'
import { listDomains, upsertDomain } from '../lib/domain.js'

const PACKS = [
  {
    domain_id: 'game',
    name: '游戏开发',
    index_text: '游戏机制类任务：实现前先查目标引擎当前版本的官方文档（API 与物理/碰撞层配置），'
      + '再动手；引擎版本与导出设置要写进注释。适合按引擎分文件组织，不把玩法逻辑塞进 UI 层。',
    detail_text: [
      '## 常见坑',
      '- Godot 4：2D 物理用 CharacterBody2D + move_and_slide，不要再用 KinematicBody2D。',
      '- Unity：Rigidbody2D 与 Collider2D 的 Layer 碰撞矩阵要显式配置，默认全开会让触发器互相干扰。',
      '- 帧率相关逻辑必须用 delta，不要用固定像素位移。',
      '## 参考',
      '- Godot 官方文档「Physics introduction」。',
      '- Unity Manual「Layer-based collision detection」。',
    ].join('\n'),
    signals: {
      keywords: ['游戏', '玩法', 'godot', 'unity', '碰撞', '关卡', '帧率'],
      pathGlobs: ['games', 'game/', 'godot', 'unity'],
      fileMarkers: ['project.godot', 'Assets', 'ProjectSettings'],
      deps: ['phaser', 'three', 'pixi.js', 'godot'],
    },
    // A gate, not a red line: the write tools are refused until the model records
    // the document it read. Red lines are advice; this one has teeth.
    gates: [{
      id: 'engine-docs',
      text: '实现游戏机制前先查目标引擎当前版本的官方文档（API 与物理/碰撞层配置）',
      blocks: ['write', 'edit', 'apply_patch', 'memory_add'],
      evidence: { requireUrl: true, minQuote: 40 },
    }],
    redlines: ['不要在没查引擎版本的情况下替换 API', '物理相关改动必须给出 delta 处理'],
    sources: [
      { title: 'Godot docs: Physics introduction', url: 'https://docs.godotengine.org/en/stable/tutorials/physics/' },
    ],
  },
  {
    domain_id: 'study',
    name: '学习与课程',
    index_text: '学习类任务：先确认课程/教材版本与考核范围，再整理；笔记按周归档，复习优先看错题。'
      + '没给范围时先问，不要按自己的假设铺开。',
    detail_text: [
      '## 约定',
      '- 一周一个文件，命名 `YYYY-Www.md`；错题单独一栏目。',
      '- 复习顺序：错题 → 概念图 → 课后题。',
      '- 引用教材要给章节号，方便回查。',
    ].join('\n'),
    signals: {
      keywords: ['课程', '作业', '复习', '笔记', '考试', '教材'],
      pathGlobs: ['notes', 'study', 'course', 'school'],
      fileMarkers: ['syllabus.md', 'notes.md'],
      deps: [],
    },
    redlines: ['不要替用户决定考核重点', '引用教材必须带章节号'],
    sources: [{ title: '用户既有笔记约定' }],
  },
  {
    domain_id: 'modeling',
    name: '建模与 3D',
    index_text: '建模类任务：导出前检查单位、法线与缩放；glTF 的轴向约定要显式说明。'
      + '涉及依赖安装时先看 Blender 版本对应的 Python API。',
    detail_text: [
      '## 常见坑',
      '- Blender 导 glTF 默认 +Y up，与 Unity 的左手系要注意二次翻转。',
      '- 法线反了在引擎里表现为“黑面”，不在建模软件里报错。',
      '- 单位统一为米；缩放要在物体上应用（apply scale）。',
    ].join('\n'),
    signals: {
      keywords: ['建模', 'blender', 'gltf', 'fbx', '材质', '法线'],
      pathGlobs: ['models', 'blender', 'art'],
      // Literal paths only: the probe checks existence, it does not glob.
      fileMarkers: ['scene.blend', 'model.blend'],
      deps: ['three', 'babylonjs'],
    },
    gates: [{
      id: 'export-check',
      text: '导出前核对单位、法线与轴向约定，并把结论写进交付说明',
      blocks: ['write', 'apply_patch'],
      evidence: { requireUrl: true, minQuote: 40 },
    }],
    redlines: ['导出前必须检查法线与单位', '轴向约定要写进交付说明'],
    sources: [{ title: 'Blender Manual: glTF 2.0 export' }],
  },
  {
    domain_id: 'project',
    name: '工程与项目',
    index_text: '工程类任务：改动前先读仓库约定（AGENTS.md / 提交规范），一个逻辑改动一个提交，'
      + '提交信息写清“为什么”。跨模块改动先确认调用方，不要顺手重构。',
    detail_text: [
      '## 约定',
      '- 提交前缀：feat / fix / docs / test / chore。',
      '- 一个逻辑改动一个提交；临时脚本只放 TEMP，不入库。',
      '- 改公共接口前先 grep 调用方；不确定就先问。',
      '- 测试不进 CI 前先本地跑通，别把“跑不了”写进交付说明。',
    ].join('\n'),
    signals: {
      keywords: ['接口', '部署', '迁移', '重构', '提交', '测试'],
      pathGlobs: ['src', 'api', 'lib', 'packages'],
      fileMarkers: ['package.json', 'AGENTS.md', 'Cargo.toml', 'pyproject.toml'],
      deps: ['express', 'fastify', 'react', 'vue'],
    },
    redlines: ['不要 force push', '不要在没有调用方清单时改公共接口'],
    sources: [{ title: '仓库 AGENTS.md 与既有提交规范' }],
  },
]

function parseArgs(argv) {
  const out = { apply: false, force: false, dbPath: DEFAULT_DB_PATH }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--apply') out.apply = true
    else if (argv[i] === '--force') out.force = true
    else if (argv[i] === '--db') out.dbPath = argv[++i]
  }
  return out
}

const args = parseArgs(process.argv.slice(2))

if (!existsSync(args.dbPath)) {
  console.error(`store does not exist: ${args.dbPath}`)
  console.error('start the plugin once (or point --db at a database) before seeding drafts.')
  process.exit(1)
}

const store = new CoreStore(args.dbPath)
try {
  const existing = new Set(listDomains(store, { status: 'all' }).map((domain) => domain.domainId))
  for (const pack of PACKS) {
    const skip = existing.has(pack.domain_id) && !args.force
    const state = skip ? 'exists (skipped)' : (args.apply ? 'draft written' : 'would write draft')
    if (args.apply && !skip) {
      // `status: 'draft'` is load-bearing: seeding must not approve anything.
      const out = upsertDomain(store, { ...pack, status: 'draft' }, { proposer: 'script' })
      if (!out.ok) {
        console.error(`${pack.domain_id}: ${out.error}`)
        continue
      }
    }
    console.log(`${pack.domain_id.padEnd(10)} ${state}  signals: ${Object.keys(pack.signals).join('+')}`)
  }
  console.log('')
  console.log('approve one after reading it:')
  console.log('  curl -X POST http://127.0.0.1:<port>/memvault/api/domain \\')
  console.log('    -H "content-type: application/json" \\')
  console.log('    -d \'{"action":"status","domain_id":"game","status":"active"}\'')
  console.log('or use the 进化 tab in the MemVault panel.')
} finally {
  store.close()
}
