# dsh-memvault 0.12 加固与优化计划

> 状态：**A + B 已实施并完成真实宿主重载验收**（2026-12-06）
> 输入：[全面审查报告](AUDIT-0.11.2.md)
> 基线：`0.11.2` / DSH `0.2.2-rc.5` / Node `24.15.0`
> 原则：先保数据与权限边界，再做隔离和检索质量；每批独立测试、文档和提交。

## 1. 目标与非目标

### 目标

1. 修复已确认的数据丢失、跨会话污染、权限边界和迁移问题。
2. 让自动抽取在 subagent、并发会话、重启和失败场景下可预测。
3. 提升检索准确度，避免无关记忆被当成答案。
4. 让测试默认不读取、不打印、不修改真实用户库。
5. 保留零运行时依赖、单 SQLite、人审批核心块等现有架构。

### 非目标

- 不做多设备同步、加密库、自动遗忘/TTL 删除。
- 不把领域 gate 宣传成沙箱；PTC/任意 shell 的边界继续明确说明。
- 不在本轮重写整个插件或更换 UI 技术栈。
- 不默认增加第三次 LLM 调用；`LLMDecider` 如接入必须可关且说明成本。

## 2. 方案总览

```mermaid
flowchart TD
    A[阶段 A：安全与数据完整性] --> A1[面板认证与只读语义]
    A --> A2[窗口身份与事务写入]
    A --> A3[迁移与结构化校验]
    A --> A4[测试隔离与文档纠偏]
    A1 --> B[阶段 B：隔离与质量]
    A2 --> B
    A3 --> B
    A4 --> B
    B --> B1[按 Session 隔离领域状态]
    B --> B2[持久化抽取 outbox 与重试]
    B --> B3[检索阈值、作用域与向量空间]
    B --> B4[性能、UI 本地化与包瘦身]
    B1 --> C[验收与发布]
    B2 --> C
    B3 --> C
    B4 --> C
```

## 3. 阶段 A：安全与数据完整性（必须先做）

### A1 · 面板安全与只读语义

对应问题：F01、F02、F16（body 部分）、F19（路径一致性）

- 请求时优先调用 `ctx.connection.requestRejection(req)` / `admit(req)`，复用 DSH 签名 Cookie 认证。
- 无 `connection` 的旧宿主回退现有 trust fence，并在状态页显示降级。
- JSON body 按字节累计；超限停止读取但保持响应可写，确保客户端收到 413。
- `flush`、`reindex` 同时要求 `panelWrites && extract.enabled`；前端同步禁用。
- `attachMemoryTools()` 显式传 `storePath: coreDbPath`。

**验收**：无 Cookie 拒绝；正确 Cookie 200；只读模式所有写路由 403；中文/emoji 超限 body 413；工具与 prompt 同库。

### A2 · 窗口身份与事务写入

对应问题：F05、F06、F10、F17、F25、F27、F29、F38、F39

- pending 以稳定 `windowId`/`(sessionId,lastSeq)` 标识；完成/失败按窗口身份条件更新。
- 同批 supersede 按 target 分组链式处理；`CoreStore.supersede()` 拒绝旧版本重复更新。
- 保留 memory 的 `metadata/sourceRef/confidence`，空对象不再覆盖。
- `rememberKnowledge()` 每项事务；非法 kind/scope 零孤儿。
- knowledge dedupe 纳入 scope 指纹；迁移旧行 dedupe key，避免跨用户串号。
- embedding 失败改为“已持久化、待补向量”的部分成功，或先 embedding 再事务写入。
- proposal reject/expire/rollback 后允许重新提名。
- fact 或 knowledge 任一非空就持久化；短窗口早退也落诊断。

**验收**：A 在途→B 形成→A 完成，B 仍可恢复；一批两个同槽位更新最终只有一个 current；非法知识零孤儿；embedding 失败重试幂等。

### A3 · 迁移、结构化校验与输入边界

对应问题：F07、F08、F09、F14、F18、F31、F32

- 迁移前读取原始 schema 版本；无 `meta` 视为 v0；按列幂等迁移；拒绝未来版本。
- 最后一个 active pack 消失时清空 `openGates/reasons/passed`。
- 工具 `execute` 入口显式验证参数类型、范围和 JSON 形状。
- 用户消息优先按 `source.kind === 'user'` 白名单；旧事件才回退前缀规则。
- 超长 transcript 行截断后 packing，不再返回空串。
- 校验 LLM `choices/message/content` 与 embedding 数量/index/dim。
- RuleExtractor 过滤疑问句、否定和 generic“我是”职业误抽。

**验收**：无 meta v2 库补列；schema v99 拒绝；停用最后 pack 后 write 放行；非法工具参数零写入；机器来源不进事实通道。

### A4 · 测试隔离与文档纠偏

对应问题：F19、F20、F23

- `scripts/smoke.mjs` 默认使用临时 fixture；真实库检查改为显式 `--live`，只输出计数。
- 所有测试默认隔离 HOME、DB、state；添加“真实库哨兵”断言。
- 修正 `systemPrompt.context()` 为 user-role runtime snapshot 的术语。
- 明确 `extract.enabled:false` 只关闭自动抽取，不等于全插件只读。
- 更新 README 测试数量、构建命令和新增配置。
- 新增 `test/audit-regressions.test.mjs`，覆盖本报告 A 阶段全部复现。

**验收**：CI 无真实库可运行；日志不含私有文本；文档与行为一致。

## 4. 阶段 B：隔离与质量（A 通过后）

### B1 · 按 Session 隔离领域状态

对应问题：F03、F04、F12、F15（gate TTL）、F21、F30、F35、F36、F40

- 领域 state/signals/cache/gate 按 Session 或 agent scope 分片。
- guard 从当前 `exec.agent` 解析对应 Session。
- 默认跳过 `origin === 'subagent'` 的自动抽取，提供显式开关。
- domain signal observer 独立于 extraction 开关。
- `pwsh` 纳入写操作识别；PTC 的边界明确为整包拒绝或提示性 gate。
- gate 保存 `verifiedAt`，按 `maxAgeHours` 重开；执行 domain `ttl_days`。
- activate 遵守 `maxDomains`，不得静默丢弃显式激活。
- signals 数组/单项长度设上限；工具修改状态时失效缓存；失败退避。

**验收**：两个 Session 的激活、停用、gate、信号完全隔离；subagent 不占 root pending；超时 gate 重开。

### B2 · 持久化抽取 outbox 与重试

对应问题：F04、F05、F15、F16、F22、F28、F29、F39、F41

- 引入 `queued/running/succeeded/failed` outbox 状态和稳定 windowId。
- 失败有界指数退避；永久错误进入失败队列；重试幂等。
- pending 持久化上限与 `maxPendingSessions` 对齐；恢复时复用阈值/年龄规则。
- event buffer 容量不小于 pending 容量，dispose 时回收。
- 插件卸载停止接收任务、取消/drain 队列、最后关闭 store。
- 多进程 state 写锁或明确单写者约束。

**验收**：在抽取前、LLM 响应后、DB 提交后、清 pending 前分别注入崩溃；重启后业务效果恰好一次。

### B3 · 检索质量与作用域

对应问题：F13、F25、F26、F33、F34

- `memory_search` 默认使用配置 scope；跨 scope 必须显式 `all_scopes:true`。
- 增加可配置 `minVectorScore`；关键词命中不受向量阈值影响。
- 无 adjudicator 时低置信度结果保持 unknown/false，不增加 `used_count`。
- 可答性守卫检查所有候选，不只 top1。
- 向量 key 加入 endpoint 指纹；读取严格校验维度。
- `LLMDecider` 作为可选开关接入，默认关闭，文档说明第三次调用成本。

**验收**：无关查询不返回 answerable；跨用户不可见；endpoint 切换触发重建；低排名答案不被误杀。

### B4 · 性能、体验与发布

对应问题：F24、F37、F40、F41

- timeline 改 SQL `ORDER BY/LIMIT`；review 批量 provenance；共享轮询 + visibility/in-flight guard。
- Client UI 接入 locale namespace，支持 en/zh。
- backfill 跳过 superseded 历史版本。
- 将 `docs/overview.png` 替换为 `docs/overview.webp`，并用 `docs/.npmignore` 排除非运行时截图，目标压缩包 <1.5 MB。
- `npm pack --dry-run` 纳入 CI，校验 exports/locale/icon/patch/client bundle。

**验收**：10 万事件/50 flagged 规模测试；隐藏 tab 零轮询；en/zh 切换；pack 体积达标。

## 5. 数据迁移与回滚

- A2 的 knowledge scope dedupe 需要 schema v4 迁移：为现有 knowledge 行计算 scope 指纹并重写 dedupe key，保持旧 unique 约束不变，避免重建表。
- 迁移前备份 `~/.dsh/memvault/memvault.db` 与 state 文件。
- 迁移在事务内执行；失败回滚并保留原文件。
- 未来版本数据库直接拒绝打开，不静默降级写入。
- 每个阶段独立提交，可逐批回退代码；数据库迁移通过版本号前进，不在旧代码上回退 schema。

## 6. 测试与交付标准

1. 现有 386 smoke + 129 unit 保持全绿，新增回归测试全部通过。
2. 测试默认不读取、不打印、不修改真实 `~/.dsh/memvault`。
3. 关键故障注入：embedding rejection、LLM 401/429/timeout、迁移缺列、窗口竞争、并发 supersede、Session 隔离。
4. 真实宿主加载 smoke：安装目录链接不变，重启后插件 active，面板认证生效。
5. 每批更新 `docs/DEVLOG.md`、README 和本计划状态。
6. Git 提交遵循 conventional 前缀，`git commit -F <file>`，一个逻辑改动一个提交。

## 7. 已确认决策与当前结果

哲已选择 **A + B**，C（架构重构）暂缓。

- `npm test`：**383 smoke + 175 单测全绿**。
- `npm pack --dry-run`：**622,812 bytes / 65 files**，达到 <1.5 MB 目标。
- 真实宿主已通过 `include:memvault-core-context` 禁用/启用重载，`application=applied`。
- 未认证 `GET /memvault/api/status` 实时返回 **401**；真实数据库已迁移到 **schema v4**，重载后 pending 为空。
- 认证 GUI 的视觉检查受 agent 浏览器未登录限制，未冒充用户会话；剩余复核：locale 切换与面板视觉。
- UX 复复核无新增 P0/P1；后续 P2：完整 UI 文案本地化、图形键盘操作、共享轮询退避、scope 筛选、review provenance N+1。
- 详细实现与踩坑记录见 [DEVLOG §62](DEVLOG.md)。
