# dsh-memvault 0.11.2 全面审查

> 日期：2026-12-05
> 审查对象：`dsh-memvault@0.11.2`（commit `32c5603`）
> 宿主：DeepSeek Harness `0.2.2-rc.5`（本机安装包）
> 运行时：Node `v24.15.0` / npm `11.13.0`
> 结论：**现有测试全绿，但确认存在安全边界、数据完整性、跨会话隔离和发布可移植性问题；不建议在未修复 P0/P1 前继续堆功能。**
>
> 后续：哲已确认 A+B；修复与验证记录见 [PLAN-0.12.md](PLAN-0.12.md) 与 [DEVLOG §62](DEVLOG.md)。

## 1. 基线与证据

| 项目 | 结果 |
|---|---|
| 工作区 | 干净，`main` 与 `origin/main` 同步 |
| `npm test` | **386 条 smoke 断言 + 129 条单测全部通过** |
| `npm pack --dry-run --json` | 72 个文件，压缩包 **4,489,857 bytes**；`docs/overview.png` 单文件 3,177,911 bytes |
| 实时面板 | 4 个核心块、1 个已批准领域包；领域当前 `active=[]` |
| 实时窗口 | **40 个单轮 pending 窗口**，`overCap=22`、`expired=1` |
| 实时知识 | 45 条知识、45 条证据；近 7 天仅 3 次检索，知识 `used_count` 全为 0 |
| 实时诊断 | 存在模型返回 YAML 导致知识通道解析失败的记录 |
| 安全子代理 | 两次启动均失败；本报告的安全部分由主代理人工审查 + 只读探针完成 |

探针与校准脚本只放在 `%TEMP%\dsh-memvault-review\`，未写入仓库；除明确说明的只读实时查询外，均使用临时库或 `:memory:`。

## 2. 严重度定义

- **P0**：可造成数据丢失、权限边界失效、跨会话污染或持续阻断工作，必须优先修。
- **P1**：明确的功能错误、可靠性或可移植性问题，应随本轮修复。
- **P2**：性能、文档、体验和工程加固，可在后续迭代处理。

## 3. 确认的问题

### F01 · P0 · 面板自定义路由绕过 DSH 浏览器认证

**位置**：[lib/panel.js:109–115](../lib/panel.js#L109-L115)、[lib/index.js:660–942](../lib/index.js#L660-L942)

`isTrustedRequest()` 只检查 loopback `Host`、`Origin` 和 `Sec-Fetch-Site`，不验证 DSH 的签名浏览器 Cookie。WebServer 本身明确不提供统一认证，路由所有者负责请求策略。因此任何本机进程都可以伪造 `Host: 127.0.0.1:<port>` 且不带 `Origin`，读取全部记忆、改核心块、批准提议或触发付费抽取。

**探针证据**

- `isTrustedRequest({host:'127.0.0.1:49745'}) === true`
- 实时 `GET /memvault/api/status` 在无 Cookie 情况下返回 200 和完整核心块。

**最小修复**

- 通过 `ctx.inject(['webServer'], ...)` 的子上下文在请求时读取 `ctx.connection.requestRejection(req)` 或 `ctx.connection.admit(req)`，复用宿主的 Host/Origin + 签名 Cookie 认证。
- 旧宿主没有 `connection` 时回退到现有 trust fence，并在状态页明确显示降级。
- 不把 token 放进 URL 或前端存储。

**回归测试**：无 Cookie 401/403、错误 authority 403、正确 Cookie 200、Desktop 转发请求、HTTP/HTTPS/IPv6/trusted host。

---

### F02 · P0 · `panel.writes:false` 仍可抽取和回填向量

**位置**：[lib/index.js:683–696](../lib/index.js#L683-L696)、[lib/panel.js:389–405](../lib/panel.js#L389-L405)、[lib/panel.js:589–607](../lib/panel.js#L589-L607)

`flush` 与 `reindex` 只检查 `extract.enabled`，没有检查 `panelWrites`。用户关闭面板写入后，仍能触发 LLM/嵌入网络请求和数据库写入，违背“只读面板”承诺。

**最小修复**：两条路由都要求 `panelWrites && extract.enabled`；前端按 `writable` 隐藏/禁用按钮。

**回归测试**：只读模式下 `/flush`、`/reindex` 返回 403，队列、数据库和 embedding 调用数均不变。

---

### F03 · P0 · 领域状态、信号、缓存和 gate 全是进程全局，跨 Session 串扰

**位置**：[lib/index.js:409–457](../lib/index.js#L409-L457)、[lib/index.js:1352–1360](../lib/index.js#L1352-L1360)、[lib/domain-host.js:33–51](../lib/domain-host.js#L33-L51)

只有一个 `domainState`、`domainSignals`、`domainCache`，并注册全局 context。一个 subagent 提到游戏，可能让父会话注入游戏规则；一个会话通过 gate 后，其他会话也视为通过；一个会话 `domain_deactivate` 会影响所有会话。

宿主明确支持 `agent.ctx` 作用域注册，`session/event` 也支持 scope-filtered dispatch。

**最小修复**

- 以 `session.id` 或 agent scope 分片领域状态、信号、缓存和 gate。
- guard 从当前 `exec.agent` 解析对应 Session 状态。
- 若产品只允许根会话，应在入口拒绝非根 Session 并文档化。

**回归测试**：两个 Session 交替发送事件、激活/停用/过 gate，断言上下文与 guard 完全隔离。

---

### F04 · P0 · subagent 会话被自动抽取，正在挤爆真实 pending 窗口

**位置**：[lib/index.js:1352–1378](../lib/index.js#L1352-L1378)、[lib/window.js:49–55](../lib/window.js#L49-L55)

`session/event` 不检查 `session.header.origin`。DSH 的 `SessionHeader.origin === 'subagent'` 是明确的子代理标记。实时面板显示 **40 个单轮 pending 窗口、overCap=22**，与大量单轮 subagent 会话形态高度一致；正常根会话的三轮窗口反而可能被淘汰。

**探针证据**：向 fake host 投递 `header.origin='subagent'` 的 `user/message` + `turn/end` 后，该会话被写入 pending 状态文件。

**最小修复**

- 默认跳过 `origin === 'subagent'` 的自动事实抽取。
- 提供 `extract.includeSubagents` 开关，默认 `false`；如保留知识通道，应使用独立作用域，不写用户事实。
- `session/disposed` 同步跳过非根会话。

**回归测试**：subagent 单轮/多轮均不进入 pending、不调用 extractor、不消耗 root 窗口配额。

---

### F05 · P0 · 旧窗口完成会删除同会话的新窗口

**位置**：[lib/index.js:1073–1077](../lib/index.js#L1073-L1077)、[lib/index.js:1281](../lib/index.js#L1281)

`clearPending(sessionId)` 不校验 seq/window id。窗口 A 在途时若同会话形成窗口 B，A 完成后会把 B 的 pending 删除，崩溃恢复时 B 永久丢失。

**受控复现输出**

```json
{"duringSeq":4,"afterPending":{},"diagnostics":[{"seq":2,"outcome":"ok added=1"}]}
```

**最小修复**

- pending 以 `windowId` 或 `(sessionId,lastSeq)` 标识。
- `clearPending(sessionId, windowId/seq)` 条件删除。
- flush 时先持久化 running 状态；完成/失败都按窗口身份更新。

**回归测试**：deferred extraction 控制 A 在途 → push B → 完成 A → 断言 B pending 仍在 → 崩溃恢复只恢复 B。

---

### F06 · P0 · 一批多个决策 supersede 同一旧行，产生多个 current 并丢元数据

**位置**：[lib/core/write.js:32–54](../lib/core/write.js#L32-L54)、[lib/core/store.js:318–341](../lib/core/store.js#L318-L341)

所有 decision 基于同一个旧 pool 生成；若两条新事实都指向同一旧行，顺序执行会重复更新旧行，前一个新行保持 `superseded_by=NULL`，最终出现两个 current。`remember()` 还传入空 `metadata`，覆盖旧行的 `metadata/sourceRef`。

**探针输出**

```text
added=0, superseded=2
old.supersededBy -> 王五
currentMemories = [李四, 王五]
两条 metadata 都变成 {}
```

**最小修复**

- 按 targetId 分组，在事务内逐组处理并重新读取最新 current。
- 同 target 的后续事实 supersede 前一决策产生的新版本（链式），或合并/拒绝冲突。
- 保留旧 `metadata/sourceRef`，除非调用方显式提供新值。
- `CoreStore.supersede()` 拒绝已经 superseded 的旧行，防止并发重复更新。

**回归测试**：一批两个名字/城市更新同槽位，最终只有一个 current，历史链线性，元数据不丢。

---

### F07 · P0 · 迁移会静默跳过缺列，且接受未来版本数据库

**位置**：[lib/core/store.js:90–97](../lib/core/store.js#L90-L97)、[lib/core/store.js:126–156](../lib/core/store.js#L126-L156)

构造函数先执行 DDL，再 `INSERT OR IGNORE schema_version=3`，之后才读取版本。若旧库没有 `meta` 表，会被直接盖章为 v3，`from < SCHEMA_VERSION` 不成立，`knowledge.promoted_at/proposal_id` 不会补建。未来 schema_version=99 的库也不会被拒绝，旧插件可能继续写入不兼容结构。

**探针输出**

```json
{"from":3,"steps":[],"columns":["memory_id","kind","scope_level","domain","dedupe_key","confidence","status","review_after","expires_at","used_count","refuted_count","created_at","updated_at"]}
{"version":99,"error":null}
```

**最小修复**

- DDL 前先读取原始版本；无 `meta` 视为 v0。
- 迁移步骤按列是否存在幂等执行，不只看版本号。
- `from > SCHEMA_VERSION` 明确拒绝打开并提示升级/恢复备份。
- 构造函数失败时关闭已打开的连接。

**回归测试**：无 meta 的 v2 库、v1→v3、重复打开、未来版本拒绝、DDL 失败连接释放。

---

### F08 · P0 · 最后一个领域包停用后，旧 gate 可永久阻断写工具

**位置**：[lib/domain-host.js:98–103](../lib/domain-host.js#L98-L103)、[lib/gate.js:178–193](../lib/gate.js#L178-L193)

`packs.length === 0` 分支只清 `active/shadow`，不清 `openGates`。guard 继续按旧状态拒绝 `write/edit/apply_patch/memory_add`。

**探针输出**

```json
"before":{"active":["game"],"openGates":1,"denial":"domain gate not satisfied..."}
"after":{"active":[],"openGates":1,"text":"","denial":"domain gate not satisfied..."}
```

**最小修复**：空集合分支清空 `openGates` 和过期 `reasons`；按 pack 版本清理无用 `passed`。

**回归测试**：active gated pack → 停用最后一个 pack → 再计算 → `openGates=[]` 且 write 放行。

---

### F09 · P0 · 原始 ToolDefinition 绕过宿主参数校验

**位置**：[lib/core/tools.js:172–312](../lib/core/tools.js#L172-L312)、[lib/core/host.js:51–78](../lib/core/host.js#L51-L78)

插件直接注册普通对象。宿主 `ToolsService.register()` 只检查 `output` 等注册条件，不校验模型参数；参数校验原本由 `defineTool()` 包装。现有测试直接调用 `execute()`，也绕过了真实 pipeline。

**影响**：`text` 对象可被 `String()` 成 `[object Object]` 记忆；非法 `metadata/limit/confidence` 可进入执行。

**最小修复**

- 若动态导入 `@deepseek-ai/dsh-tools` 在目标宿主可用，改用 `defineTool()`。
- 否则在每个 `execute` 入口增加显式类型/范围/JSON 校验，并保持零运行时依赖。

**回归测试**：非法参数返回 `INVALID_ARGS`，数据库零写入；使用真实 ToolsService/tool testkit 再跑一遍。

---

### F10 · P0 · 先写记忆、后嵌入；嵌入失败被报告为整体失败

**位置**：[lib/core/tools.js:241–255](../lib/core/tools.js#L241-L255)、[lib/core/write.js:79–84](../lib/core/write.js#L79-L84)、[lib/core/pipeline.js:103–120](../lib/core/pipeline.js#L103-L120)

`memory_add` 和抽取管线都先提交 SQLite，再 await embedding。嵌入失败时工具/抽取返回失败，但数据已经落库；模型重试可能产生重复记忆，面板显示失败却没有 produced 索引。

**探针输出**

```json
{"beforeAdd":1,"afterAdd":2,"addError":"embed down"}
```

**最小修复**

- 方案 A：先 embedding，再事务写入 memory + vector。
- 方案 B（更稳）：持久化成功、嵌入失败作为“部分成功”返回，保留 memory id 和 `embedded:false`，诊断明确。
- 抽取批次同样区分 `persisted` 与 `embedded`，不要用 `ok:false` 掩盖已写入事实。

**回归测试**：embedding rejection、重试、produced 索引、诊断准确性。

---

### F11 · P1 · 发布包硬编码作者身份和绝对路径

**位置**：[cordis.patch.yml:29–31](../cordis.patch.yml#L29-L31)、[cordis.patch.yml:57](../cordis.patch.yml#L57)、[cordis.patch.yml:68](../cordis.patch.yml#L68)、[lib/blocks.js:45–48](../lib/blocks.js#L45-L48)、[lib/config.js:53–60](../lib/config.js#L53-L60)

bundle patch 是真实配置层，不是示例。其他用户安装后会注入 `lenovo/claude-code-memory` 作用域，并探测作者机器路径。当前 smoke 还把作者路径列入允许清单，固化了不可移植性。

**最小修复**

- 发布 patch 只插入空配置或通用默认值。
- scope 默认空，首次配置时给明确提示；保留本机 profile 覆盖。
- 删除作者绝对路径；`projectDir` 走发现逻辑，`probeDir` 优先取当前 Session cwd。

**回归测试**：临时 HOME、无 D: 盘的干净环境安装 bundle，不读取作者目录、不写作者 scope。

---

### F12 · P1 · Windows 的 `pwsh` 不在硬闸门拦截范围

**位置**：[lib/gate.js:76–95](../lib/gate.js#L76-L95)

只对名为 `bash` 的工具识别 shell 写操作。当前 Windows DSH 实际注册 `pwsh`，`Set-Content`、`Remove-Item`、`Out-File` 等可直接绕过 gate。PTC `run_code` 也不在识别范围。

**最小修复**

- 至少把 `pwsh` 纳入同一 command 提取和写操作正则。
- 对 PTC 明确选择“gate 开启时整包拒绝 `run_code`”或文档化只能作为提示性 gate。
- 不要宣称正则拦截是沙箱。

**回归测试**：真实工具名 `pwsh/bash/run_code`，读命令放行、写命令拒绝。

---

### F13 · P1 · 向量通道把全部记忆都当候选，无关问题也会“有结果”

**位置**：[lib/core/search.js:86–97](../lib/core/search.js#L86-L97)、[lib/core/search.js:151–190](../lib/core/search.js#L151-L190)

`vectorRanking()` 返回整个 pool 的排序结果，没有相似度阈值。即使查询与记忆完全无关，RRF 也会产生 result；没有 adjudicator 时 `memory_search` 直接返回 `answerable:true`。

**探针证据**：只有一条“用户偏好中文回答”记忆时，查询“红烧肉怎么做”仍返回该条，`vectorRank=0`、`score=0.0164`。

**真实库校准（608 条 current memories，LocalEmbedder）**

| 查询 | 最高余弦 | ≥0.2 条数 | ≥0.3 条数 |
|---|---:|---:|---:|
| 红烧肉怎么做 | 0.152 | 0 | 0 |
| 今天天气怎么样 | 0.181 | 0 | 0 |
| 量子纠缠是什么 | 0.212 | 1 | 0 |
| 如何更换汽车轮胎 | 0.158 | 0 | 0 |
| 用户偏好中文回答 | 0.495 | 61 | 7 |
| MemVault 插件 | 0.382 | 19 | 3 |
| 南京审计大学软件工程 | 0.650 | 3 | 1 |

**最小修复**

- 增加可配置 `minVectorScore`，过滤明显无关向量；关键词命中仍保留。
- 没有 adjudicator 时，低置信度结果不要宣称 `answerable:true`。
- 向量模型键加入 endpoint 指纹，避免“同名模型、不同端点”混用向量空间。

**回归测试**：无关查询、语义改写、关键词命中、endpoint 切换、adjudicator 关闭。

---

### F14 · P1 · 用户消息过滤依赖前缀黑名单，未使用 DSH 的 source.kind

**位置**：[lib/extract.js:47–64](../lib/extract.js#L47-L64)、[lib/extract.js:86–90](../lib/extract.js#L86-L90)

DSH `user/message` 有明确 `source.kind`：`user` 是真人，其他 producer 是合成上下文。插件忽略 source，只用文本前缀黑名单，既会漏掉新机器来源，也可能误删真人以 `<system-reminder>` 开头的正常内容。

**探针证据**：`source.kind='cron'`、文本以 `The following information describes your current session:` 开头的消息被渲染成“用户: …”。

**最小修复**：优先按 `source.kind === 'user'` 白名单；旧事件无 source 时才回退前缀规则。领域信号环使用同一过滤。

**回归测试**：user、cron、runtime-context、skill、checkpoint、旧格式无 source。

---

### F15 · P1 · pending 持久化上限 4 与配置 40 不一致，恢复还会绕过阈值/年龄策略

**位置**：[lib/index.js:558–559](../lib/index.js#L558-L559)、[lib/index.js:1043–1070](../lib/index.js#L1043-L1070)、[lib/index.js:1326–1348](../lib/index.js#L1326-L1348)

只持久化最新 4 个 Session，但配置允许 40 个；其余窗口重启后静默消失。恢复逻辑不检查 `everyNTurns` 和 `maxPendingAgeMs`，不足阈值或已过期的窗口也会在重启后被抽取。

**最小修复**

- 按配置上限持久化，或明确记录被截断数量。
- 恢复时复用窗口准入规则，并记录 skip 原因。
- 状态写入失败要可见，不能静默返回 false。

**回归测试**：5/40 个 pending、低于阈值、过期窗口、崩溃恢复、状态文件写失败。

---

### F16 · P1 · 抽取失败后 pending 被清，未保留输入窗口

**位置**：[lib/index.js:1238–1281](../lib/index.js#L1238-L1281)

无论 `result.ok` 与否都会 `clearPending(sessionId)`。瞬时 401/429/5xx/超时后，窗口既不在内存也不在 pending，只能靠人工 replay。

**最小修复**

- 失败时按窗口身份保留 pending，并记录 attempt/nextRetryAt。
- 有界指数退避 + 最大尝试次数；永久错误（4xx 除 429）直接进入失败队列。
- 重试复用同一 inputKey，利用幂等写入避免重复。

**回归测试**：401、429、timeout、重试成功、达到上限、卸载取消。

---

### F17 · P1 · 知识写入孤儿行、统计阈值漂移、晋升证据丢 sessionId

**位置**：[lib/core/knowledge.js:265–335](../lib/core/knowledge.js#L265-L335)、[lib/core/knowledge.js:359–363](../lib/core/knowledge.js#L359-L363)、[lib/core/promotion.js:60–81](../lib/core/promotion.js#L60-L81)、[lib/core/promotion.js:142–145](../lib/core/promotion.js#L142-L145)

三个独立问题：

1. `rememberKnowledge()` 先 `addMemory()` 再写 `knowledge`/evidence，没有每项事务；非法 scope 会留下孤儿 memory。
2. `knowledgeStats().eligible` 硬编码 `used_count >= 3`，晋升默认已是 `minUsed=1`，面板与真实候选不一致。
3. 晋升 SQL 未Select `session_id`，提议证据里的 `sessionId` 永远是空串。

**探针输出**

```json
{"beforeOrphan":3,"afterOrphan":4,"summary":{"added":0,"skipped":1,"errors":["CHECK constraint failed"]}}
{"stats":0,"candidates":1}
{"evidence":[{"sessionId":"","quote":"..."}]}
```

**最小修复**：每项事务、复用 `findPromotionCandidates()` 计算 eligible、SQL 返回并写入代表 sessionId。

**回归测试**：非法 scope 零孤儿、阈值 1/3 与面板一致、晋升证据含两个会话。

---

### F18 · P1 · 超长最新行会让整个转写返回空串

**位置**：[lib/extract.js:104–110](../lib/extract.js#L104-L110)

从最新行向前 packing 时，如果最新行本身超过 `maxChars`，直接 `break`，返回空串，连前面较小的有效行也丢失。

**最小修复**：超长行先截断到预算，再 packing；或跳过该行继续保留较旧行。

**回归测试**：最新行 10k、预算 6k，前面有有效事实；断言结果非空且不超预算。

---

### F19 · P1 · 工具与 prompt 可能使用不同库路径，测试会碰真实用户库

**位置**：[lib/index.js:955–966](../lib/index.js#L955-L966)、[lib/core/host.js:28–30](../lib/core/host.js#L28-L30)、[scripts/smoke-panel.mjs:330](../scripts/smoke-panel.mjs#L330)

`attachMemoryTools()` 调用没有传 `storePath: coreDbPath`，默认值在模块导入时计算。测试在导入后才设置 `DSH_MEMVAULT_CORE_DB`，prompt/extraction 指向临时库，但 memory tools 可能打开并迁移真实 `~/.dsh/memvault/memvault.db`。

**最小修复**：显式传 `storePath: coreDbPath`；测试设置“真实库哨兵”，运行后断言未打开/迁移。

**回归测试**：工具、prompt、extraction 路径一致性。

---

### F20 · P1 · 默认测试读取并打印真实核心块

**位置**：[scripts/smoke.mjs:10–23](../scripts/smoke.mjs#L10-L23)

`npm test` 默认读取 `~/.dsh/memvault/memvault.db` 并打印所有核心块。本次基线输出就把用户核心记忆写进了会话日志；空库时多项断言还会空过。

**最小修复**：默认使用临时 fixture 库；真实库检查改为显式 `--live`，只输出计数不输出内容。

**回归测试**：CI 无真实库、HOME 隔离、日志不含 fixture 以外私有文本。

---

### F21 · P2 · 领域缓存失败每步重试，activate/deactivate 不失效文本缓存

**位置**：[lib/index.js:420–445](../lib/index.js#L420-L445)、[lib/domain-host.js:244–276](../lib/domain-host.js#L244-L276)

异常分支不更新 `domainCache.at`，探针持续失败时每个 assemble 都同步重试。工具修改 active 状态时不失效文本缓存，下一步可能仍看到旧段。

**最小修复**：失败也记录退避时间；activate/deactivate/gate pass 显式失效缓存。

**回归测试**：TTL 内激活/停用、持续探针失败、gate pass 后下一步上下文。

---

### F22 · P2 · 抽取队列不是生命周期资源，卸载后仍可继续

**位置**：[lib/index.js:365–377](../lib/index.js#L365-L377)、[lib/index.js:1020–1024](../lib/index.js#L1020-L1024)

`enqueue()` 的 Promise 链不属于插件 effect。HMR/禁用后旧队列仍可写状态、调用网络，或通过 `coreStore()` 重新打开已关闭连接。

**最小修复**：`disposed` 标记 + `AbortController`；停止接收新任务、等待/取消队列、最后关闭 store。

**回归测试**：LLM/embedding promise 未 settled 时卸载，断言无新 DB handle、无后续状态写入。

---

### F23 · P2 · 文档与实际宿主契约不一致

- `systemPrompt.context()` 是 **user-role runtime snapshot**，不是 system prompt 节点，也不是 system KV 前缀。README、locale 和注释多处仍称“system prompt”。
- `extract.enabled:false` 只关闭自动抽取，不关闭 `memory_add`、`memory_propose`、`domain_draft` 或面板写入；文档“read-only”表述过强。
- README 验证数量仍是 384 + 124，实际为 386 + 129。
- `scripts/smoke-panel.mjs` 提示不存在的 `npm run build:client`，实际脚本是 `npm run build`。

**最小修复**：统一术语、明确开关语义、更新测试数量和命令。

---

### F24 · P2 · 发布包偏大、运行 UI 未本地化、面板查询有无界扫描

- `npm pack` 4.49 MB，主要被 `docs/overview.png`（3.18 MB）撑大；可压缩图片或从发布包移除非运行时截图。
- Client `inject` 只有 `slots`，运行 UI 全中文；`locale/en.json` 只服务 Plugin Manager 元数据。
- timeline 全表读后在 JS 排序；review 每条 provenance 重新开连接；Board 与 Panel 各自轮询，隐藏 tab 不停止、慢请求可重叠。

**最小修复**：图片优化、Client locale namespace、SQL `ORDER BY/LIMIT`、批量 provenance、共享轮询 + visibility/in-flight guard。

### F25 · P0 · `memory_search` 不传 scope 时检索所有用户/Agent

**位置**：[lib/core/tools.js:113–121](../lib/core/tools.js#L113-L121)、[lib/core/tools.js:178–184](../lib/core/tools.js#L178-L184)、[lib/core/store.js:295–307](../lib/core/store.js#L295-L307)

省略 scope 时三个 ID 都是 `null`，`currentMemories()` 不过滤，等于全库检索。探针中 `u1` 的查询可返回 `u2` 的“用户住在南京”，并增加其他作用域知识的 `used_count`。

**最小修复**：至少要求一个 scope，或由宿主注入配置的 `writeScope`；确需全局检索时增加显式 `all_scopes:true` 并独立审计。

**回归测试**：两个用户 + 两个 Agent；省略 scope 拒绝；指定 scope 只返回本 scope；显式全局开关才可跨 scope。

---

### F26 · P1 · 向量 model key 不含 endpoint/dim，同名模型跨服务混用向量空间

**位置**：[lib/core/embed.js:65–78](../lib/core/embed.js#L65-L78)、[lib/core/search.js:99–103](../lib/core/search.js#L99-L103)、[lib/core/store.js:408–418](../lib/core/store.js#L408-L418)

两个 `OpenAIEmbedder` 使用相同模型名、不同 baseUrl 时，key 都是 `openai/<model>`。切换端点或同模型维度升级后，旧向量与新查询静默混算；`cosineOf()` 还取 `min(length)`，backfill 会错误报告 `missing:0`。

**最小修复**：model key 包含 endpoint 指纹/模型版本/dim，或使用独立 vector-space id；读取时严格校验维度，不兼容则重建。

**回归测试**：同模型名切 endpoint、2D→3D；旧空间不被复用，backfill 能识别并重建。

---

### F27 · P0 · knowledge 去重全局跨 scope，第二个用户得不到记忆且证据串号

**位置**：[lib/core/knowledge.js:282–293](../lib/core/knowledge.js#L282-L293)、[lib/core/schema.js:185–210](../lib/core/schema.js#L185-L210)、[lib/core/promotion.js:60–81](../lib/core/promotion.js#L60-L81)

`knowledge` 的 unique 是 `(scope_level, domain, dedupe_key)`，不含 user/agent/run。同一 contract 先写 `u1`、再写 `u2` 时，第二次被当成 duplicate，`u2.currentMemories()` 为空，但证据同时挂到 `u1` 的 memory 上。

**最小修复**：dedupe key/unique 约束包含 user/agent/run，或为 knowledge 增加明确 scope 列；候选和 promotion 查询按 scope 隔离。

**回归测试**：两用户同文本 → 两条独立 memory/evidence；互不可见。

---

### F28 · P1 · event buffer 32 会话淘汰会截掉尚未结束轮次的 user message

**位置**：[lib/extract.js:155–168](../lib/extract.js#L155-L168)、[lib/index.js:1352–1360](../lib/index.js#L1352-L1360)

pending 配置允许 40 个 Session，但 event buffer 只保留 32 个。探针先缓存 A 的 user message，再插入 32 个其他 Session，最后 append A 的 `turn/end`，A 的 span 只剩 `turn/end`。

**最小修复**：LRU 且容量不小于 pending 容量；按会话保留最近 turn boundary；必要时从持久 session log 补片段。

**回归测试**：33 会话交错，A 的 user message 仍进入 A 的 span。

---

### F29 · P1 · fact transcript 为空但 knowledge transcript 非空的窗口完全不持久化

**位置**：[lib/index.js:1043–1067](../lib/index.js#L1043-L1067)

`if (text === '') continue` 在检查 `knowledgeText` 之前执行。user message 是机器上下文、assistant 有长知识内容时，pending 完全不会落盘，重启后纯知识窗口丢失。

**最小修复**：`text` 或 `knowledgeText` 任一非空就持久化；两者独立记录。

**回归测试**：fact-empty/knowledge-nonempty 窗口重启后仍执行知识通道。

---

### F30 · P1 · gate evidence 过期和 domain `ttl_days` 都没有真正执行

**位置**：[lib/gate.js:107–132](../lib/gate.js#L107-L132)、[lib/gate.js:144–163](../lib/gate.js#L144-L163)、[lib/domain-host.js:37–51](../lib/domain-host.js#L37-L51)

`passed` 只存 gateKey，不存时间；探针把 now 推进 10 年，已通过 gate 仍关闭。全仓对 `ttl_days` 只有 DDL/读写，没有过期判断。24 小时 evidence 和 90 天 domain TTL 配置形同虚设。

**最小修复**：passed 保存 `verifiedAt`，`openGates` 按 `maxAgeHours` 重新打开；按 `checked_at + ttl_days` 标记 stale。

**回归测试**：时钟推进超过 maxAge/ttl，gate 重开或 pack 停止注入。

---

### F31 · P1 · HTTP 200 的畸形/部分 LLM、embedding 响应被当作成功空结果

**位置**：[lib/core/llm.js:33–44](../lib/core/llm.js#L33-L44)、[lib/core/embed.js:99–104](../lib/core/embed.js#L99-L104)、[lib/core/write.js:79–83](../lib/core/write.js#L79-L83)

chat response `{}` → `complete()` 返回 `''` → extractor `[]` → pipeline `ok:true, added:0`；embedding 请求 2 条只返回 1 条也正常返回。网关协议错误、截断响应、字段变更会被误判为“没有事实/已全部嵌入”。

**最小修复**：校验 `choices/message/content` 类型、embedding 数量/index/dim；只有显式合法空内容才算空结果，其余抛协议错误。

**回归测试**：缺 choices、content 非字符串、embedding 少条/维度不一致都必须失败并可见。

---

### F32 · P1 · 默认 RuleExtractor 把疑问句抽成长期事实

**位置**：[lib/core/extract.js:33–46](../lib/core/extract.js#L33-L46)、[lib/core/extract.js:108–128](../lib/core/extract.js#L108-L128)

探针结果：

- “我是否喜欢辣椒？” → “用户的职业是否喜欢辣椒”
- “我是不是程序员？” → “用户的职业是不是程序员”
- “我的名字是不是张三？” → “用户的名字是不是张三”

无 API key 的默认离线路径会自动写入错误职业/偏好。

**最小修复**：增加疑问句、否定、双重否定过滤；generic“我是”不应直接映射职业。

**回归测试**：上述疑问句及英文问句不得产生 fact。

---

### F33 · P1 · 可答性守卫只看 top1，低排名但含答案的记忆被整体拒绝

**位置**：[lib/core/search.js:31–44](../lib/core/search.js#L31-L44)、[lib/core/search.js:156–168](../lib/core/search.js#L156-L168)

top1 提到“端口”但无数字，top2 是“用户的服务端口是 8780”时，查询“端口”会直接 `answerable:false`。

**最小修复**：需求检查覆盖所有候选；top1 不满足但低排名满足时交给 adjudicator 或保留结果。

**回归测试**：低排名候选含端口/时间/数量时不得直接拒绝。

---

### F34 · P2 · 生产 pipeline 从未构造/传入 `LLMDecider`，模型判决路径是死代码

**位置**：[lib/core/pipeline.js:71–81](../lib/core/pipeline.js#L71-L81)、[lib/core/pipeline.js:103–111](../lib/core/pipeline.js#L103-L111)、[lib/core/write.js:12–32](../lib/core/write.js#L12-L32)

`buildPipeline()` 只返回 fact/knowledge extractor 和 embedder；`runCoreExtraction()` 调 `remember()` 不传 `decider`。即使配置 LLM，所有 update/delete 仍靠正则/相似度启发式。

**最小修复**：pipeline 构造 `LLMDecider(client)` 并透传；保留按条回退。注意这会增加每窗一次模型调用，应作为可选开关评估成本。

**回归测试**：fake chat 返回 update/delete，断言第二个模型调用发生且目标操作生效。

---

### F35 · P1 · `domain_activate` 可激活超过 maxDomains，下一步静默丢掉显式激活

**位置**：[lib/domain-host.js:244–257](../lib/domain-host.js#L244-L257)、[lib/domain.js:171–191](../lib/domain.js#L171-L191)

`maxDomains=2` 时依次 activate alpha/beta/gamma，工具返回 `active=[alpha,beta,gamma]`，下一次 segment 却只剩 alpha/beta。

**最小修复**：activate 时执行容量策略，明确拒绝或淘汰；不要在下游静默删除显式集合。

**回归测试**：第 3 次激活返回明确结果，最终 state 与注入一致。

---

### F36 · P1 · 关闭 extraction 同时关闭了 domain 的会话信号观察

**位置**：[lib/index.js:974–1014](../lib/index.js#L974-L1014)、[lib/index.js:1352–1361](../lib/index.js#L1352-L1361)

`if (!extract.enabled) return` 位于 `session/event` observer 注册之前。`extract.enabled=false` 但 `domain.enabled=true` 时，keyword/tool 自动激活失效，只剩文件探针和显式 activate。

**最小修复**：把 domain signal observer 提前注册；只对抽取窗口部分做 enabled gate。

**回归测试**：extraction off/domain on，发送 user/tool 事件仍能激活 domain。

---

### F37 · P2 · backfill 给已 supersede 的历史版本也花 embedding 预算

**位置**：[lib/core/backfill.js:13–17](../lib/core/backfill.js#L13-L17)

1 个 current + 1 个 superseded 时，report 为 `missing:2, embedded:2`，但检索永远不会使用历史版本向量。

**最小修复**：SQL 增加 `superseded_by IS NULL`。

**回归测试**：旧版本不嵌入，current 版本嵌入。

---

### F38 · P2 · promotion 提案被拒绝/过期后永不重新提名

**位置**：[lib/core/promotion.js:119–160](../lib/core/promotion.js#L119-L160)

proposal 创建后设置 `promoted_at`；reject 后再次 promotion 仍 `created:0`。被拒绝/过期规则无法随新证据再次进入队列。

**最小修复**：reject/expire/rollback 时清理 `promoted_at/proposal_id`，或按有效 proposal 推导。

**回归测试**：拒绝后允许重新提名；panel eligible 与 `findPromotionCandidates()` 一致。

---

### F39 · P2 · 短窗口立即 flush 时 skip 诊断不落盘

**位置**：[lib/index.js:1195–1222](../lib/index.js#L1195-L1222)、[lib/index.js:1073–1078](../lib/index.js#L1073-L1078)

`windowTurns=1` 且文本短于 `minTranscriptChars` 时，pending 已被立即 flush 清掉，但早退路径没有 `persistState()`，重启后 diagnostics 为空。

**最小修复**：早退前统一 `persistState()`。

**回归测试**：短窗口立即 flush 后重启仍有 skip diagnostic。

---

### F40 · P2 · domain signals 数组无长度限制

**位置**：[lib/domain-host.js:331–357](../lib/domain-host.js#L331-L357)、[lib/domain.js:257–270](../lib/domain.js#L257-L270)、[lib/domain.js:360–362](../lib/domain.js#L360-L362)

tool schema 的 `keywords/path_globs/file_markers` 没有 `maxItems`/item 长度；`upsertDomain()` 原样存储，probe 对每个 marker 做一次存在性检查。模型可写入巨大 signals，导致 DB 膨胀和每 TTL 大量 stat 调用。

**最小修复**：限制数组数量、单项长度、marker 相对路径格式。

**回归测试**：超限 signals 返回 400，探针次数有上限。

---

### F41 · P2 · 多进程共享 state/proposal 存在条件性竞态

**位置**：[lib/extract.js:248–268](../lib/extract.js#L248-L268)、[lib/core/proposals.js:378–390](../lib/core/proposals.js#L378-L390)

state 使用固定 `.tmp` 路径，read-merge-write 无锁；proposal 决策在事务外读状态，UPDATE 不带状态条件。当前设计是单进程，风险较低，但多个 DSH 进程共享同一 profile 时可能丢 state 或重复 history。

**最小修复**：state 写锁/单写者约束；proposal UPDATE 带 expected status，决策读取移入事务。

**回归测试**：两进程/连接并发写不同 key、并发 approve/reject。

## 4. 网络与官方来源

- [DSH system-prompt README](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/packages/core/system-prompt/README.md)：context 是 user-role snapshot；scoped 注册；`interpolate:false`。
- [DSH session-projection README](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/packages/session/session-projection/README.md)：日志派生状态应使用投影，框架驱动、领域计算。
- [Node.js v24 SQLite 文档](https://nodejs.org/docs/latest-v24.x/api/sqlite.html)：`DatabaseSync` 的 `readOnly`、`timeout`、同步 API 和 busy timeout。
- [SQLite FTS5 官方文档](https://www.sqlite.org/fts5.html)：trigram、MATCH 语法、external content 与 bm25。
- [OWASP DNS Rebinding](https://wstg.owasp.org/latest/15-Client-side/19-DNS_Rebinding/)：本地服务必须验证 Host 并要求认证，不能只依赖 loopback。
- [OWASP LLM01 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)：不可信内容可能改变智能体行为；记忆投毒会把影响持久化。

本机安装包源码是宿主契约的最终依据，重点读取：

- `@deepseek-ai/dsh-client-connection/src/rpc.ts`、`src/api-request-trust.ts`、`README.md`
- `@deepseek-ai/dsh-system-prompt/src/index.ts`、`README.md`
- `@deepseek-ai/dsh-session/src/types.ts`、`README.md`
- `@deepseek-ai/dsh-session-projection/README.md`
- `@deepseek-ai/dsh-tools/src/index.ts`、`README.md`
- `@deepseek-ai/dsh-host-webserver/README.md`

## 5. 审查边界

- 未做真实浏览器渗透、DNS rebinding 实战或多用户权限测试。
- 未验证 DSH 0.2.1 的运行时兼容；当前宿主只有 0.2.2-rc.5。
- 未对生产 LLM 端点做大规模质量评测；只读取了实时诊断和已有记录。
- 未修改真实数据库；实时 API 查询为只读 GET。
- 两个安全审查子代理启动失败，安全结论由主代理代码审查和探针补足。
