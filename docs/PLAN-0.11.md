# dsh-memvault 0.11 方案：自进化 + 领域垂直记忆

> 状态：**已批准，实施中**。进度：**P0 ✅ · P1 ✅ · P2 ✅ · P3 ✅**（2026-11-29）；P4 进行中；**P5 面板重构待最后做**。

---

## 0.5 追加需求（2026-11-29，哲提出，排在 P4 之后）

**P5：把面板重构成「知识编队」看板**，参照 DSH 自带的「多 Agent 编队」页：

| 那个页面的做法 | 移植到 MemVault |
|---|---|
| 顶部一排指标卡（Agent / 运行中 / 工作项 / 消息） | 记忆条数 / 本轮注入字符 / 待批提议 / 开放闸门 |
| 左栏网络图：每个 Agent 一张卡，带模型、token、费用、时长、事件数、进度条 | 知识网络：核心块 / 领域包 / 知识条目 / 提议四类节点，边表示「晋升」「覆盖」「证据」；节点显示置信度、被用次数、证据数 |
| 右栏「跨 Agent 协作」矩阵 + 下钻列表 | 知识流转：捕获→固化→注入→验证→晋升的时间线，点击节点看证据链与历史 |
| 左侧筛选（全部/进行中/待处理/已完成） | 按 kind/status/domain 过滤 |

结论：这是**纯前端 + 现有只读路由**能做的（P4 会补 `/knowledge` 与统计），不需要新的写路径；
留到 P4 收口后再做，避免与数据层改动互相打架。
> 输入：四份并行调研（架构盘点 / 六类暗知识 / 核心块审批 / 领域包与强制力）+ 对安装版 DSH 源码的逐条核实。
> 理论来源：Naur《Programming as Theory Building》与会议材料里的「暗知识六类 / 知识飞轮」。

---

## 0. 三个必须正视的宿主事实（决定了一切设计边界）

| # | 事实 | 依据 | 对设计的影响 |
|---|---|---|---|
| F1 | `ctx.systemPrompt.context()` 产出的是**持久的 user-role 运行时快照**，不是系统提示里的段落 | `dsh-system-prompt` 的 `PromptContext` 声明注释 | 「注入 system prompt」是简写。想长期稳定只能靠这段快照；要真正的 system 段落得换 `section()`（互斥、受集中顺序表管）——本方案不用 |
| F2 | **插件的任何代码都无法阻断一次模型请求** | `dsh-agent-loop` / `dsh-tools` 契约 | 「约束强制」的天花板 = **工具层拦截**。模型不调工具直接输出文字，谁也拦不住 |
| F3 | `ctx.approval.request()` 需要 **agent + 打开中的回合**；面板是 HTTP，两者都没有 | `dsh-user-approval/lib/types/index.js:137-154` | **审批主通道只能是我们自己的面板**。宿主审批（`{kind:'ask'}`）只在策略为 `ask` 时可用，作可选快路径 |

顺带纠正一条既有认知：本插件现在**并不是**往 system prompt 里写记忆，而是往那条 `<system-reminder>` 用户消息里写。文档与 README 后续统一改口径。

---

## 1. 目标架构

四个平面 + 一个闭环。核心思想：**常驻的越少越好，强制的下沉到工具层，进化的必须经人。**

```mermaid
flowchart TB
  subgraph DSH["DSH 运行时"]
    SP["systemPrompt.context<br/>每步 assemble"]
    TL["tools 执行管线<br/>pre-execute → guard → dispatch"]
  end

  subgraph INJ["注入平面（只读）"]
    C1["memvault:core  order 210  required:true<br/>≤2400 字符"]
    C2["memvault:domain  order 215  required:true<br/>≤480×2 字符"]
    P1["待批提议一行  ≤120 字符"]
  end

  subgraph DOM["领域平面"]
    D1["domains 表<br/>index_text / detail_text / gates / redlines"]
    D2["激活打分器<br/>确定性，阈值 1.0"]
    D3["domain_detail 工具<br/>详情按需，≤2500"]
  end

  subgraph KNW["知识平面"]
    K1["knowledge 表<br/>memories 的 1:1 侧面表"]
    K2["knowledge_evidence<br/>可回到会话/工具调用"]
    K3["retrievals<br/>命中与未命中留痕"]
  end

  subgraph ENF["强制平面"]
    G1["ctx.tools.guard<br/>同步单调拒绝"]
    G2["domain_gate 工具<br/>申报证据"]
  end

  subgraph APR["审批平面"]
    A1["block_proposals"]
    A2["blocks_history"]
    A3["面板 POST /proposal<br/>人批准"]
  end

  DB[("SQLite 单库<br/>schema v2")]

  SP --> C1
  SP --> C2
  C1 --> P1
  C1 --> DB
  C2 --> DB
  D2 --> D1
  C2 --> D2
  TL --> G1
  G1 -. 读取 gate 状态 .-> G2
  G2 --> D1
  TL --> D3
  D3 --> D1
  K1 --> DB
  K2 --> K1
  K3 --> DB
  A1 --> A3
  A3 --> A2
  A2 --> DB
  C1 -. 只读生效块 .-> DB
  A3 ==>|批准后写 blocks| C1
```

**四层一句话**

| 层 | 放什么 | 什么时候进上下文 | 谁能改 |
|---|---|---|---|
| **L0 常驻** | 人格、硬规则、项目铁律（现有 `user/lenovo/{human,persona,rules}`） | 每步 | **只有人**（经审批） |
| **L1 领域** | 当前激活领域的索引层：gate 摘要 + 触发词 + 红线 | 激活期间每步 | 人批准 `active` 后才生效 |
| **L2 知识** | 六类暗知识（Rationale/Contract/Failure/Dependency/Solution/Persona） | **按需检索**，不常驻 | 抽取器写，人复核 |
| **L3 行为** | gate 状态 → 工具层拦截 | 不占上下文 | 模型申报，系统判定 |

---

## 2. 数据层：schema v1 → v2（纯新增，不改现有表）

六张新表。全部 `CREATE TABLE IF NOT EXISTS`，加在 `DDL` 末尾即可在旧库自动补齐。

### 2.1 审批平面

```sql
CREATE TABLE IF NOT EXISTS block_proposals (
  id              TEXT PRIMARY KEY,              -- prop_<12hex>
  scope_type      TEXT NOT NULL CHECK (scope_type IN ('user','agent')),
  scope_id        TEXT NOT NULL,
  label           TEXT NOT NULL,
  change_kind     TEXT NOT NULL CHECK (change_kind IN ('create','rewrite','delete','merge')),
  base_value      TEXT,                          -- 起草时的值快照
  base_updated_at TEXT,                          -- 乐观并发：批准时比对
  base_row        TEXT,                          -- 完整行 JSON，回滚要用
  proposed_value  TEXT NOT NULL DEFAULT '',
  merge_from      TEXT,                          -- merge 时被并入的两块快照
  evidence        TEXT NOT NULL DEFAULT '[]',    -- [{sessionId,seq,memoryId,quote,quoteVerified}]
  confidence      REAL NOT NULL DEFAULT 0,
  proposer        TEXT NOT NULL CHECK (proposer IN ('extract','manual','panel')),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','stale','approved','applied',
                                    'rolled_back','rejected','expired')),
  dedupe_key      TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT, decision_note TEXT,   -- decided_by 只允许 human:*
  applied_at TEXT, applied_value TEXT, rolled_back_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS proposals_active ON block_proposals(dedupe_key)
  WHERE status IN ('pending','stale','approved');
CREATE INDEX IF NOT EXISTS proposals_queue ON block_proposals(status, expires_at);

CREATE TABLE IF NOT EXISTS blocks_history (
  id INTEGER PRIMARY KEY,
  scope_type TEXT NOT NULL, scope_id TEXT NOT NULL, label TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('set','update','delete','rollback','migrate')),
  row_before TEXT, row_after TEXT,
  proposal_id TEXT,                              -- 面板直接编辑为 NULL
  actor TEXT NOT NULL,                           -- panel | human:approve | human:rollback
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS blocks_history_block
  ON blocks_history(scope_type, scope_id, label, id);
```

**为什么不复用现有表**：`history.action` 的 CHECK 只有 5 个值且 `memory_id NOT NULL`（无可空 FK），装不下块事件；SQLite 不能 ALTER CHECK，改它就等于重建表。`blocks` 主键只有 `(scope_type,scope_id,label)`，没有版本列。

### 2.2 知识平面

```sql
CREATE TABLE IF NOT EXISTS knowledge (
  memory_id     TEXT PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN
                  ('rationale','contract','failure','dependency','solution','persona')),
  scope_level   TEXT NOT NULL DEFAULT 'project'
                  CHECK (scope_level IN ('global','domain','project')),
  domain        TEXT NOT NULL DEFAULT '',        -- 空串而非 NULL：SQLite 的 UNIQUE 认为 NULL 互不相等
  dedupe_key    TEXT NOT NULL,
  confidence    REAL NOT NULL DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
  status        TEXT NOT NULL DEFAULT 'proposed'
                  CHECK (status IN ('proposed','active','stale','retired')),
  review_after  TEXT, expires_at TEXT,
  used_count    INTEGER NOT NULL DEFAULT 0,      -- 被检索命中
  refuted_count INTEGER NOT NULL DEFAULT 0,      -- 命中后被标错
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (scope_level, domain, dedupe_key)
);
CREATE INDEX IF NOT EXISTS knowledge_kind_status ON knowledge(kind, status);
CREATE INDEX IF NOT EXISTS knowledge_domain ON knowledge(domain, status) WHERE status='active';
CREATE INDEX IF NOT EXISTS knowledge_review ON knowledge(review_after) WHERE status IN ('active','stale');

CREATE TABLE IF NOT EXISTS knowledge_evidence (
  id INTEGER PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES knowledge(memory_id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN
    ('turn','tool_call','tool_result','diagnostic','panel_flag','retrieval_miss','manual')),
  session_id TEXT NOT NULL DEFAULT '', seq INTEGER,
  tool_name TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL CHECK (length(excerpt) <= 280),
  weight REAL NOT NULL DEFAULT 1.0,
  captured_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_memory ON knowledge_evidence(memory_id);

CREATE TABLE IF NOT EXISTS retrievals (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL,
  query TEXT NOT NULL,                 -- 截断 200 字符
  top_id TEXT, hit INTEGER NOT NULL,
  answerable INTEGER,                  -- NULL 未知 / 0 否 / 1 是（保留现有三态）
  channel_kw INTEGER NOT NULL DEFAULT 0, channel_vec INTEGER NOT NULL DEFAULT 0,
  injected INTEGER NOT NULL DEFAULT 0  -- 命中内容是否已在当步注入文本里
);
CREATE INDEX IF NOT EXISTS retrievals_at ON retrievals(at DESC);
```

**关键决定：`knowledge` 是 `memories` 的 1:1 侧面表**，主键就是 `memory_id`。这样 FTS5 trigram、向量、RRF 融合、supersede、`relations` 全部原样复用，只在拿到 top-K 后做一次 join。代价：`memories.memory_type` 仍是三值，知识行统一记 `agent`，真正的语义轴是 `knowledge.kind`。

**`retrievals` 是飞轮唯一缺的输入。** 现在 `memory_search` 命中/未命中不落盘（`lib/core/tools.js:104-126` 只 return），「一条知识有没有用」不可观测。没有这张表，下面所有晋升阈值都是空转。

### 2.3 领域平面

```sql
CREATE TABLE IF NOT EXISTS domains (
  domain_id   TEXT PRIMARY KEY,                  -- game | study | project | modeling
  name        TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  status      TEXT NOT NULL DEFAULT 'draft'
              CHECK (status IN ('draft','active','stale','suspended','retired')),
  index_text  TEXT NOT NULL CHECK (length(index_text) <= 600),   -- 进注入
  detail_text TEXT NOT NULL DEFAULT '',                          -- 只经工具
  signals     TEXT NOT NULL DEFAULT '{}',        -- {keywords[],pathGlobs[],fileMarkers[],deps[]}
  gates       TEXT NOT NULL DEFAULT '[]',        -- [{id,text,blocks:[...],evidence:{requireUrl,minQuote}}]
  redlines    TEXT NOT NULL DEFAULT '[]',
  sources     TEXT NOT NULL DEFAULT '[]',        -- [{title,url,fetchedAt}]
  ttl_days    INTEGER NOT NULL DEFAULT 90,
  use_count   INTEGER NOT NULL DEFAULT 0, ok_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT, checked_at TEXT,
  approved_by TEXT, approved_at TEXT,            -- 为空 → 永不注入
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS domain_events (
  id INTEGER PRIMARY KEY, domain_id TEXT NOT NULL,
  kind TEXT NOT NULL,                            -- activate|shadow|gate_pass|gate_deny|stale|approve
  detail TEXT NOT NULL DEFAULT '{}', at TEXT NOT NULL
);
```

**真相在表里，`.md` 只作人工编辑的镜像**（导入/导出脚本）。理由：注入路径必须同步读、面板要 HTTP 读，两者都已有 `node:sqlite` 通道；若文件当真相，就要额外处理「文件改了但注入没变」。

---

## 3. 四条状态机

### 3.1 核心块提议（P1，解决痛点 ①）

```mermaid
stateDiagram-v2
  [*] --> pending: 模型/人提出 · 校验通过 · 限流放行
  pending --> stale: 块在此期间被人工改动
  pending --> approved: 人类批准 · base 未漂移
  pending --> rejected: 人类拒绝 必须填理由
  pending --> expired: 14 天未处理
  stale --> pending: 人类 rebase 重算 diff
  stale --> rejected: 人类放弃
  approved --> applied: 事务写 blocks + blocks_history
  applied --> rolled_back: 人类回滚 块值未再变
  rejected --> [*]
  expired --> [*]
  rolled_back --> [*]
```

**批准权 100% 归人。不存在 `memory_approve` 工具。** 若允许模型自批，等于把 P1 痛点原样复刻一遍，且会把提示注入升级成跨会话永久污染。

- 模型只有：`memory_propose`（写提议）、`memory_pending`（读队列）。
- 人在面板确认；`commitBlock()` 是唯一写入口，面板手改与批准共用它。
- 并发：批准在 `BEGIN IMMEDIATE` 内复检 `blocks.updated_at`，漂移即 409，**绝不覆盖人工改动**。
- 回滚默认回上一版（`base_row`），不审批但必留痕。
- 限流：单块 pending ≤2、同块 24h ≤4、全库 24h ≤12、同目标 14 天内被拒 2 次→冷却 7 天。

### 3.2 领域包生命周期（P2，解决痛点 ③）

```mermaid
stateDiagram-v2
  [*] --> draft: 人工编写 / 记忆聚类 / 联网生成
  draft --> active: 人批准 必填来源
  draft --> retired: 废弃
  active --> stale: TTL 过期 / 成功率低 / flags≥2
  stale --> active: 人复核 更新 checked_at
  active --> suspended: 用户暂停
  stale --> suspended: 用户暂停
  suspended --> active: 用户恢复
  active --> retired: 90 天未用
  retired --> [*]
```

**`approved_by IS NULL` 的领域包永不注入。** 自动生成的包只是 `draft`，必须人审。

**stale 的关键设计**：stale 的域，gate 从**硬拦降级为软提示**——过时规则不该阻止正确工作。索引层加 `⚠ 可能过时（核验于 X）`（≤40 字符）。

### 3.3 知识条目与晋升（P4，飞轮闭环）

```mermaid
flowchart LR
  A["捕获<br/>eventLog 里的<br/>tool/result · assistant 段落"] --> B["固化<br/>分类 + 去重 + 证据"]
  B --> C["proposed<br/>不进注入"]
  C -->|人复核或阈值| D["active<br/>可被检索"]
  D --> E["检索命中<br/>retrievals 留痕"]
  E -->|used≥3 且 0 反驳| F["晋升条件达成"]
  F --> G["生成 block_proposal<br/>仍须人批"]
  E -->|被 flags 标错| H["refuted +1"]
  H -->|refuted≥2| I["stale → retired"]
  D -->|review_after 过期| I
  G -->|人批准| J["写入 L0 常驻块"]
```

**晋升条件（全部满足，缺一不可）**

| 条件 | 阈值 | 理由 |
|---|---|---|
| 状态 | `active` | proposed 不进注入 |
| 置信度 | ≥0.80 | 统计性抽取的下限 |
| 证据 | ≥2 条且来自 ≥2 个不同 session | 单次对话的结论通常是「这次」不是「以后」 |
| 被用 | `used_count` ≥3 | 靠 `retrievals` 才有意义 |
| 被反驳 | `refuted_count` = 0 | 出现过反驳就退回检索层 |
| 类别 | 仅 `contract` / `persona` | rationale/failure/solution 太长且强情境，**永久留在 L2** |
| 与现有块相似度 | <0.3 | 避免重复占用常驻预算 |

**冷启动是特性不是 bug**：新库要跑 2–4 周才可能产出第一条晋升。面板必须显示「距离晋升还差哪几条」，否则会被当成功能坏了。

### 3.4 一次请求的完整流转（P2+P3）

```mermaid
flowchart TD
  S["一步开始"] --> A["采信号<br/>messages / cwd / 文件特征 / 工具历史"]
  A --> B{"激活打分 ≥1.0 ?"}
  B -- 否 --> C["注入只有核心块<br/>不加载任何领域"]
  B -- 是 --> D["选 top1~2 域<br/>sticky 整会话 · 冷却"]
  D --> E["memvault:domain 注入<br/>gate 摘要 + 触发词 + 红线 ≤480/域"]
  C --> F["模型开始工作"]
  E --> F
  F --> G{"调用动作类工具?"}
  G -- 否 --> H["放行"]
  G -- 是 --> I{"该域 gate 已通过?"}
  I -- 是 --> H
  I -- 否 --> J["guard 拒绝<br/>reason 写成可执行指令"]
  J --> K["模型调 domain_gate 提交证据<br/>url + quote≥40字 + 时间"]
  K --> L{"证据形态合法?"}
  L -- 否 --> J
  L -- 是 --> M["gate 通过 · 写 domain_events"]
  M --> H
  H --> N["tools/result 回写 use_count"]
```

---

## 4. 预算（硬约束，必须对得上）

`maxChars=4000`（`config.maxChars`），当前实测 `renderedChars=782`。

| 段 | 载体 | 上限 | 说明 |
|---|---|---|---|
| header + 省略注 | `formatCoreBlocks` | 220 | 现状 130 + 90 |
| 核心块 L0 | `memvault:core` | 2400 | 现 782，有约 1600 余量 |
| 待批提议一行 | 追加进 core 文本 | 120 | 有 pending 才出现 |
| 领域索引 L1 | `memvault:domain` | 480×2 = 960 | 最多 2 个域 |
| **合计** | | **3700** | 留 300 缓冲 |

**超预算时的裁剪顺序：领域索引 → 待批提议行 → 核心块。** 必须先砍领域，因为核心块是人审批过的铁律。

两个配套改动：
1. `formatCoreBlocks` 现在超预算会**静默丢块**，丢了几块只在字符串里留一行注记（`lib/blocks.js:118-126`）。改为返回 `{text, dropped, blocks}`，面板显示「本次注入丢了几块」。
2. 注入段的 `required` 位：domain 段设 `required: true`（空文本时自然不出现），避免 `suppressRuntimeContext()` 把 gate 提示静默丢掉。

---

## 5. 强制力：能做到什么，做不到什么

| 机制 | 能否真正阻止 | 依据 | 本方案是否采用 |
|---|---|---|---|
| 软提示（现状） | 否 | 已知无效 | 仅作包装 |
| `domain_gate` 申报 + 证据 | 半：形成可审计承诺，不改变行为也能过 | `ToolRunContext.deferContext` | ✅ 采用 |
| `ctx.tools.guard()` 同步拒绝 | **是**，且后续监听器无法翻案 | `dsh-tools/lib/index.js:649-662` | ✅ 核心手段 |
| `tools/pre-execute` 返回 ask | 是（人工），但策略为 `never` 时**自动拒绝** | `dsh-tools/lib/pipeline.js:619-622` | ⚠️ 可选，默认关 |
| `tools/post-execute` block | 半：把违规变成错误结果，纠正率更高 | `PostToolDecision` | ✅ 作兜底反馈 |
| 阻断模型请求 | **不可能** | F2 | ❌ 不做 |

**能拦**：`memory_add`、`write`、`edit`、`apply_patch`、可识别的 bash 写盘、`memory_propose`（可选）。
**拦不住**：模型不调工具直接给方案（此时没产生代码，风险可接受）、bash 变体与 PTC 里的原生文件 I/O、用户手动停用插件。

**不做**：`register(def,{when})` 按步切换工具可见性来做激活。原因：工具 schema 变化会从**第一个变化的 token 起失效 KV 缓存**，代价远高于收益；领域索引走 `context` 追加即可。

---

## 6. 分阶段与验收

每阶段独立可交付、可回滚，前三个阶段不改变现有注入行为。

| 阶段 | 内容 | 验收（可测，不是感受） | 预估 |
|---|---|---|---|
| **P0 地基** | schema v2 六张表 + 迁移器（补 `blocks_history` 的 `migrate` 行）；`retrievals` 落盘；修三处一致性：① 两条写路径的 embedder 统一 ② `MEMVAULT_DB_PATH` 与 `DSH_MEMVAULT_CORE_DB` 统一 ③ `formatCoreBlocks` 返回 dropped；记录 `store.flags` 为废弃、`relations` 两个空枚举待用 | ① `npm test` 全绿 ② 旧库启动自动升到 v2 且 `blocks` 逐行不变 ③ 同一窗口抽取与 `memory_add` 写出**同一个 model 行** ④ `memory_search` 每次调用恰增 1 行 `retrievals` ⑤ 注入文本与 0.10.1 逐字节一致 | 1 天 |
| **P1 核心块闭环** | `commitBlock()` 单一写者；`memory_propose`/`memory_pending`；面板第 4 页签「进化」+ 2 条路由；批准/拒绝/回滚 | ① propose 后 `blocks` 与注入文本**逐字节不变** ② approve 后值生效、`blocks_history` 恰 1 行 ③ 起草后人工改块再批 → 409 且转 stale ④ 回滚恢复原值且历史多一行 ⑤ 注册表里**不存在**名字含 approve 的工具 ⑥ `panel.writes:false` 时 approve 403、propose 仍可 | 2 天 |
| **P2 领域包** | `domains` 表与 CRUD；确定性打分 + 影子层；第二个 context；`domain_activate`/`domain_deactivate`/`domain_detail` | ① 不激活时注入与 P1 逐字节一致 ② 1 域 ≤480、2 域 ≤960 ③ 4 个 fixture 仓库（学习/项目/游戏/建模）命中正确域 ④ 20 次模拟会话误激活 ≤1 ⑤ 未批准的 draft 永不注入 ⑥ 全程无网络 | 2.5 天 |
| **P3 强制力** | `domain_gate` 工具 + `ctx.tools.guard()` + gate 状态进 domain 索引；`tools/post-execute` 兜底 | ① 未过 gate 时 `write`/`memory_add` 被 deny 且 reason 是可执行指令 ② 过 gate 后放行 ③ 只读工具 0 次被拦 ④ stale 域不拦 ⑤ gate 状态在同一步的注入里可见 | 2 天 |
| **P4 暗知识与飞轮** | 独立采集通道（独立 prompt / 独立预算 / 独立表）；六类写入 `knowledge` + `knowledge_evidence`；`used/refuted` 统计；晋升产出提议；面板健康度 | ① 固定语料产出预期类别与条数 ② 10 段纯技术噪声产出 0 条 ③ `used_count` 随检索真实增长 ④ 满足阈值时**只生成提议不写块** ⑤ 方向性验证：同一知识在注入后 `retrievals.injected=1` | 3 天 |

**总计约 10.5 天**，每个阶段可单独停。

---

## 7. 六个必须记住的「不做」

1. **不给模型批准权**（含「自动批准低风险」这种变体）。
2. **不为省事打开 `includeTools` 复用事实抽取通道**——那条 prompt 是「抽关于用户的长期事实」，DEVLOG 记过真实坏行（"智能体运行在 DSH 上"被当成用户属性）。暗知识要独立 prompt、独立预算、独立表。
3. **不改 `interpolate:false` / `required:true`**：记忆文本里的 `{{x}}` 会让 `renderPrompt` 抛错、整次请求失败。
4. **不按步切换工具可见性**做领域激活（KV 缓存从第一个 token 失效）。
5. **不让领域包挤掉核心块**：裁剪顺序固定为 领域 → 提议行 → 核心块。
6. **不宣称做到了做不到的事**：silent failure 缺运行期证据、Persona 缺跨项目统计、「知识是否被用上」本质不可观测——这三条只能给弱代理指标。

---

## 8. 待拍板的四个取舍（已给推荐值）

| # | 取舍 | 选项 | 推荐 | 理由 |
|---|---|---|---|---|
| 1 | 审批通道 | 面板 only / 面板 + 宿主 ask | **面板 only 为主**，宿主 ask 仅当策略为 `ask` | 本会话就是 `never`，依赖它会直接拒绝 |
| 2 | 暗知识是否采助手文本 | 开（+2000 字符/窗口）/ 不开 | **开，但独立预算 + 严格 prompt** | Rationale 的「被否决的方案」只存在于助手文本里；不采就永远只有结论没有理由 |
| 3 | 强制力范围 | 只拦动作工具 / 也拦 bash 写盘 | **动作工具 + 可识别的 bash 写盘，可按域关闭** | 漏拦等于没拦；但误伤正常 bash 的代价也真实 |
| 4 | 领域包冷启动 | 纯人工 / 记忆聚类生成 draft / 联网生成 draft | **人工为主 + 另外两条只产 draft** | 自动生成未经人审就 active，是最容易把错误固化成硬约束的路径 |
