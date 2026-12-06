<p align="center"><img src="docs/overview.webp" alt="dsh-memvault 项目介绍" width="100%"></p>

# dsh-memvault

<p align="center">
  <strong>DeepSeek Harness 的长期记忆。</strong><br>
  核心块进提示 · 回合与暗知识进一个 SQLite · 领域包 · 一块看板
</p>

<p align="center">
  <a href="README.md">English</a> | <strong>中文</strong>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.12.1-4a6cf7">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-30a46c">
  <img alt="runtime deps" src="https://img.shields.io/badge/runtime%20deps-zero-888">
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A524.9-339933">
  <img alt="stars" src="https://img.shields.io/github/stars/zhang66633/dsh-memvault?style=flat&color=e3b341">
</p>

---

MCP 只能拉不能推，所以「记忆已经加载好」不可能靠服务端实现。这个插件在 DSH 内部做到它，并且自己拥有这个库：一个 SQLite 文件，没有 Python，没有第二个进程。

| 半边 | 做什么 | 机制 |
|---|---|---|
| **注入** | 核心块 + 当前适用的领域包，每一步都在 | 两个 `ctx.systemPrompt.context()` 贡献 |
| **抽取** | 结束的回合 → 一个窗口 → 事实 **与** 暗知识各一次 | `session/event` → 窗口 → `add`/`supersede`/`none` |
| **召回** | `memory_search` / `memory_add` | FTS5 trigram + 向量，RRF，可答性守卫 |
| **进化** | `memory_propose` / `memory_pending`，人批准 | 提议队列 + 面板 |
| **强制** | 领域闸门在记录证据前拒绝动作工具 | `ctx.tools.guard()` |
| **查看** | 总览 / 注入 / 记忆 / 结构 / 进化 | 宿主路由 + 会话页签 / 设置页 |

## ✨ 特性

| | |
|---|---|
| 🗄️ **一个库** | 提示、抽取、工具、面板都读 `~/.dsh/memvault/memvault.db` |
| 🧠 **不用调工具** | 块随运行时上下文注入，按 TTL 缓存 |
| 🧬 **只提议，不落写** | 模型能起草核心块修改，只有人能批准。**刻意不存在批准工具** |
| 🗂️ **领域包** | 某个垂直领域的背景知识，只在命中（路径 + 标记文件）或被显式激活时注入；详情按需 `domain_detail` |
| ✍️ **模型可以起草包** | `domain_draft` 只能写 `draft`、必须有来源、永远不能改写已批准的包 |
| ⛔ **会拒绝的闸门** | 未通过 `domain_gate` 记录 url + ≥40 字符引用前，write/edit/apply_patch/memory_add 被工具管线拒绝；读工具永不拦 |
| 🕸️ **六类暗知识** | 原因 · 契约 · 失败 · 依赖 · 解法 · 习惯 —— 独立 prompt、独立预算；重复出现变成更强证据，晋升只产出提议 |
| 📊 **一块看板** | 四个数、一张知识网络，以及限量、可过滤、按日期分组的流转与完整时间线抽屉 |
| 🌐 **双语与可访问性** | 完整中英文、按 locale 格式化日期，知识网络/关系图支持键盘操作 |
| 🧭 **作用域浏览** | user/agent/run 筛选与固定当前作用域 badge |
| 🧬 **Session read model** | 可选 host-only `memvault.signals` / `memvault.window` 投影；JSON outbox 仍负责持久恢复 |
| 🃏 **原生工具卡片** | `memory_search` / `memory_add` 在会话里渲染自己的卡片，支持展开隐藏结果 |
| 🪶 **零运行时依赖** | `node:sqlite` + 手写客户端 bundle |

## 🚀 安装

```powershell
dsh plugin --profile desktop add dsh-memvault
```

本地自持安装会在 profile 的 `package.json` 里链接 checkout（`dsh-memvault: link:…`），并在 `node_modules` 下建 junction——见 `docs/DEVLOG.md`。新 bundle 需要 **重启 DSH**；改完客户端先 `npm run build`。

要求 DSH **0.2.1+**，已在 **0.2.2-rc.5** 上验证（`engines.dsh` 显式写了 0.2.2 这条线，因为对严格 semver 来说，裸的 `>=0.2.1-0 <0.3.0-0` 不含 `0.2.2-rc.5`；`>=0.2.2-0` 覆盖整条 0.2.2 预发布线）。Node 要求 **24.9+**：那是 DSH 0.2.2 的运行时下限，本插件用到 Node 24 的 `DatabaseSync` busy-timeout。工具卡片、非插值注入、`ctx.tools.guard()`、会话关闭时抽取都是 0.2.2 的能力；在 0.2.1 上退化为旧行为。

## ⚙️ 配置

| 字段 | 默认 |
|---|---|
| `scopes` | `[{user,lenovo},{agent,claude-code-memory}]` |
| `labels` / `maxChars` / `refreshMs` | `[]` / `4000` / `30000` |
| `extract.everyNTurns` / `idleMs` / `windowTurns` | `3` / `20000` / `8` |
| `extract.timeoutMs` / `minTranscriptChars` / `maxInputChars` | `60000` / `40` / `6000` |
| `extract.maxAttempts` / `retryBaseMs` | `3` / `5000`——瞬态失败有界指数退避 |
| `extract.decider.enabled` | `false`——可选的第三次 LLM 调用，用于 ADD/UPDATE/DELETE 决策 |
| `search.minVectorPct` / `allowAllScopes` | `20` / `false`——纯向量阈值与跨作用域显式开关 |
| `extract.projectDir` / `env` | 自动发现的 `.env` 目录 / `{}` |
| `extract.knowledge.enabled` | `true`——六类暗知识通道 |
| `extract.knowledge.includeAssistant` / `includeTools` | `true` / `true`（事实通道保持关闭） |
| `extract.knowledge.maxInputChars` / `minChars` | `8000` / `200`（与事实通道预算独立） |
| `extract.knowledge.timeoutMs` | `180000`——独立调用预算；实测 1.9k 字符窗口耗时 88 秒 |
| `extract.knowledge.promotion.minUsed` / `minEvidence` | `1` / `2` |
| `domain.enabled` / `maxDomains` | `true` / `2` |
| `domain.indexChars` / `maxChars` / `refreshMs` | `480` / `1000` / `10000` |
| `domain.probeDir` | `''`——使用当前 Session 的 `cwd`；显式路径可覆盖 |
| `domain.thresholdPct` | `100`（= 分数 1.0；路径 + 一个标记文件 = 1.1） |
| `domain.gate.enabled` / `tools` / `minQuote` / `maxAgeHours` | `true` / write,edit,apply_patch,memory_add / `40` / `24` |
| `domain.draftHint` / `maxPacks` | `true` / `20` |
| `panel.writes` | `true` |

库路径不通过插件配置（`~/.dsh/memvault/memvault.db`，或 `DSH_MEMVAULT_CORE_DB`）。`projectDir` 只用来找 `.env`，不启动任何进程。管线读取常见的 `.env` 键（`OPENAI_*`、`MEMVAULT_EXTRACTOR=rule|llm`、`MEMVAULT_EMBEDDER=local|openai`、`MEMVAULT_ADJUDICATOR=off`）。

过时的 patch 若还设置已删除的键（`dbPath`、`extract.pythonPath`、`extract.user/agent/run`），面板会显示为「未声明的键」而不是静默无效。写入作用域由 `scopes` 推导（第一个 user → `user_id`，第一个 agent → `agent_id`）。

## 🗄️ 库与迁移

`~/.dsh/memvault/memvault.db`（可用 `DSH_MEMVAULT_CORE_DB` 覆盖）。Schema **v4**：块 + 历史、记忆（FTS5 + 向量）、关系、检索记录、块提议、知识与证据、领域包与事件。

v1/v2/v3 的库在打开时自动迁移。v3→v4 会按记忆所属作用域重写知识去重键；保留原 unique 约束，不重建表。未来 schema 版本会被拒绝打开，避免旧代码写坏新库。从旧 Python 库一次性导入：

```bash
memvault export --from data/memvault.db --out export.json
node scripts/import-core.mjs export.json ~/.dsh/memvault/memvault.db --apply
node scripts/backfill-core.mjs ~/.dsh/memvault/memvault.db --project-dir <checkout> --apply
```

### 从 0.11.x 升级

- 先备份 `~/.dsh/memvault/memvault.db`（含 WAL）与 `~/.dsh/storages/dsh-memvault-state.json`。
- 0.12 保持 schema v4，不重建、不重写记忆表；核心块、记忆、向量、知识、证据与复核标记原地保留。
- 旧版按 sessionId 存储的 pending 窗口会幂等规范化为 `sessionId@seq`。
- SessionProjections 只是可选 live read model；JSON outbox 仍是崩溃恢复源。
- 升级后重启 DSH，检查“记忆”页签与 `/memvault/api/status`。

### 从 0.11.0 升级

- **知识通道现在真的会跑**。它此前从未成功调用过（参数形状错 → HTTP 400，被吞掉），所以 Store 里显示 0 条是预期的；重启后会开始积累。首次 flush 可能需要长达三分钟：六类通道有独立的 180 秒预算（实测单窗 88 秒）。
- **提议会更早出现**——检索一次即可提名，但仍需两条证据、跨两个会话。

### 从 0.10.x 升级

- **重启 DSH。** 宿主与客户端都变了：宿主注册两个上下文贡献与五个领域工具，`lib/client.js` 已重建。
- **库会自我迁移**到 schema v3（只做两个 `ALTER TABLE ADD COLUMN`）。在意这份文件的话先备份——`~/.dsh/memvault/` 里的这份是唯一副本。
- **在 DSH 0.2.1 上**没有 `ctx.tools.guard()`，领域闸门在那里只能提示、不能拒绝；其余功能正常，插件会打一条警告而不是加载失败。
- **配置不用改。** 若 patch 里还留着已删除的键（`dbPath`、`extract.pythonPath`、`extract.user/agent/run`），面板会把它列为「未声明的键」。

## 🏗️ 工作原理

```mermaid
flowchart LR
  T[turn/end] --> W[窗口]
  W --> F[事实通道]
  W --> K[六类暗知识通道]
  F --> S[(memories)]
  K --> KB[(knowledge + evidence)]
  S --> P[核心块 → 提示]
  KB --> R[检索命中 used_count]
  R --> PR[晋升 → 提议]
  PR --> H{人批准}
  H --> B[(blocks)]
  B --> P
  D[领域包] --> DS[打分: 路径 + 标记文件]
  DS --> P2[领域段]
  P2 --> G{闸门开?}
  G -->|是| GUARD[守卫拒绝动作工具]
  GUARD --> GE[domain_gate 记录来源]
  GE --> P2
```

## 🧪 验证

`npm test` —— **383 条 smoke 断言 + 199 条单测**。运行时：`/memvault/api/status` 显示最近结果；`/memvault/api/{proposals,domain,knowledge,timeline}` 是只读视图；`POST /memvault/api/replay` 重放；`memory_search` 召回。

面板也进了测试：用宿主同一条 `window.__ModuleLoader__` 路径加载构建产物并真实渲染，所以布局崩溃会让 `npm test` 失败，而不是重启后看到一个白屏页签。

## 🧠 决策

- **只有一个库**——不会出现「工具看到了、面板没看到」。
- **只 supersede，不删除**——历史留着审计。
- **只有人能批准**——不存在批准工具，晋升产出的是提议而不是写入。能让抽取器自批的设计，会让人否决权变成摆设。
- **记忆不许搞崩回合**——注入是 user-role 运行时上下文，且使用 `interpolate:false`，块里的 `{{name}}` 不会在 assemble 时抛错。
- **领域包绝不挤占核心块**——独立贡献、独立预算；没有包时段为空，与未启用该功能时逐字节一致。
- **闸门只拦写、不拦读**——闸门不能拦住它要求的调研；冷状态放行，因为「缓存空就拒绝一切」是更糟的失败。
- **固定列地图而不是力导向**——列本身是管线的含义，每次刷新读法一致。

## ⚠️ 边界

- 单机单库：不同步、不加密。
- 抽取质量取决于抽取器（规则确定但窄；LLM 取决于端点）。知识通道是每窗口**第二次**模型调用；可选 LLM 决策器会再增加一次。瞬态失败按有界退避重试，仍失败则保留为 failed 窗口供人工 replay。
- 闸门拦不住「不调工具直接回答」的模型，也拦不住它用本插件不识别为写入的路径写盘。gate 开启时会拒绝 `pwsh` 写操作和 PTC `run_code`，但这仍不是沙箱。
- `domain.probeDir` 留空时，领域自动激活使用当前 Session 的 `cwd`；显式配置则覆盖它。只有关键词与工具参数最多进入提示带，永远不会激活。

## 📄 License

MIT
