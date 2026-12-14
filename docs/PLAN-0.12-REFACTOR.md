# 0.12 P2 + C 重构与发布计划

> 状态：**P2 + C 重构与真实宿主验收完成，待发布**（2026-12-06）
>
> 前置：0.11.2 审查加固已完成并通过真实桌面验收；当前 4 个提交尚未发布。

## 1. 目标

1. 优化右侧“流转”长列表，避免无限增长挤占面板。
2. 完成剩余 P2：完整 i18n、共享轮询退避、键盘可达性、scope 筛选、review provenance N+1。
3. 实施 C 类重构：拆分宿主运行时职责，将可投影的 Session 状态迁入 `sessionProjections`，保留 durable outbox 作为崩溃恢复层。
4. 版本升级到 `0.12.1`（npm `0.12.0` 已存在且不可覆盖），完成测试、真实宿主升级、打包与发布。

## 2. 非目标

- 不改变核心记忆的语义、作用域规则或检索算法。
- 不删除历史记忆、历史块、知识证据或审计记录。
- 不引入运行时依赖。
- 不在本轮做跨机器同步、加密或多用户服务端化。

## 3. 记忆安全不变量

重构会触碰运行时状态，但**不应改变已有记忆内容**。执行时遵守：

1. `memories`、`memory_embeddings`、`blocks`、`history`、`knowledge`、`knowledge_evidence`、`domain_packs` 不做 DROP/重写。
2. 如确需 schema v5，只允许 additive table/index；禁止对记忆表执行 UPDATE/DELETE 式“迁移”。
3. 旧 `dsh-memvault-state.json` 保留只读兼容层；迁移幂等，可重复执行。
4. `sessionProjections` 保存 live read model；现有 JSON outbox 继续作为 write-ahead log，直到投影 checkpoint 验证通过。
5. 首次真实启动前备份 DB、WAL、state JSON；记录逻辑 counts 与文件 SHA-256。
6. 启动后对比：memories/current/history/blocks/knowledge/evidence/domain packs 数量，核心块逐字值，embedding 模型与维度，`memory_search` 真实召回。
7. 回滚路径：停用插件 → 恢复备份 → 回到 `e265db5` 或发布 tag；不 force push。

### 3.1 已执行备份（2026-12-06）

- 目录：`C:\Users\lenovo\.dsh\memvault\backups\pre-0.12-2026-12-06T02-53-50-242Z`
- DB SHA-256：`98cfa918d4040f0eee6a31a03337f127f260ede963fe9bb7566e9b6f74ee1fdc`
- state SHA-256：`030cf20baabf395dd5d03bd7fc91c34676684feb91c6104588086940b64bb204`
- 基线：schema 4；memories/current 619；history 1167；embeddings 563；blocks 7；knowledge/evidence 56/56；domain packs 1。
- 核心块逻辑 SHA-256：`ab6876f0c861b5d32bfa672d4b04b1eced204a36188de185ff9bd88c68a053a0`。

## 4. 右侧“流转”优化方案

### 方案 A：限量 + 过滤 + 展开（推荐）

- 默认只渲染最近 10 条，旧条目折叠为“查看更早”。
- 顶部增加类型筛选：全部 / knowledge / retrieval / proposal / domain。
- 按日期分组，长天数列显示数量而非平铺。
- “加载更多”每次 20 条，最大 200 条；更多走独立时间线页。
- 窄屏时流转移到总览下方，不再与知识网络并排挤压。

优点：改动小、性能立刻见效、保留现有信息密度。

### 方案 B：虚拟滚动

- 保持完整列表，但只渲染视口内行。
- 需要固定行高、动态测量和滚动状态管理。

优点：可保留无限列表；缺点：当前手写 React 实现复杂度更高，收益不如 A 直接。

### 方案 C：摘要 + 详情抽屉

- 右侧只保留最近 5 条和分类计数，点击打开完整时间线。
- 最简洁，但用户找旧事件多一步。

**建议：A + C 的轻量组合**——默认 10 条、类型过滤、加载更多、完整时间线抽屉。

## 5. P2 工作项

### P2-1 完整 UI i18n

- 所有可见文案进入 `memvault` namespace，含错误、确认框、空状态、工具卡片。
- 日期/数字使用 DSH 当前 locale，而不是浏览器默认。
- 增加英文正文渲染断言，不只验证页签 label。

### P2-2 共享轮询与退避

- 一个轮询控制器服务 Panel/Board/子视图。
- 只轮询当前可见 tab 所需数据。
- visibility + in-flight + AbortController。
- 连续失败指数退避（1s → 2s → 4s → 8s → 15s 上限），成功立即复位。

### P2-3 键盘可达性

- 知识网络/关系图节点提供按钮列表或完整 `tabIndex/role/键盘处理`。
- focus-visible 样式，Enter/Space 选择，Escape 关闭详情。
- 校验明暗主题与窄窗口。

### P2-4 scope 筛选

- 浏览页增加 user/agent/run 输入与清除按钮。
- 当前作用域 badge 固定在筛选区，不只放在行尾。
- URL 查询参数可复制分享。

### P2-5 review provenance N+1

- 批量读取 flagged id 的 memory/history/window provenance。
- 保持现有有界返回，不改变 review 语义。

## 6. C 重构范围

### C-1 宿主运行时拆分

将 `lib/index.js` 中混合职责拆为：

- `runtime/state.js`：state JSON、watermarks、diagnostics、flags、outbox 持久化。
- `runtime/window-outbox.js`：queued/running/retry/failed 状态机、重试、恢复。
- `runtime/domain-session.js`：每 Session 领域状态、gate、signal cache。
- `runtime/panel-reader.js`：status、timeline、review、structure 只读聚合。

`lib/index.js` 只保留组装与生命周期。

### C-2 SessionProjections

- 注册 host-only `memvault.signals` 与 `memvault.window` 投影。
- `memvault.signals` 折叠 user/message 与 tool/call；`memvault.window` 折叠合格 turn/end 的累计次数与最后序号。
- `apply(state, event)` 同步、纯函数；无关事件返回同一引用；subagent 在 init 阶段标记并忽略。
- 领域 active/shadow/gate 是工具驱动的状态，不是事件日志的纯函数，因此继续保留在按 Session 隔离的 runtime registry，不强行投影。
- 旧 JSON outbox 作为恢复源；投影 checkpoint 由宿主缓存负责，投影只承担 live read model。
- 投影服务缺失时保留旧路径，确保 DSH 0.2.1 兼容降级。

### C-3 客户端模块化

- 将 2400+ 行 `src/client/index.js` 按 panel/board/timeline/tool-cards/locale 拆模块。
- 保持零依赖和现有 ModuleLoader envelope。
- 构建脚本合并顺序有测试，不改变 bundle id。

## 7. 测试与验收

- 单元：状态机、投影 fold、checkpoint 恢复、批量 provenance、轮询退避、i18n、键盘语义。
- 迁移：v4 → 可选 v5；旧 state JSON；重复迁移；损坏/缺字段回退。
- 真实库：备份 → 升级 → counts/逐字块/向量/检索对比 → 回滚演练。
- 桌面：记忆页签、流转过滤/展开、英文界面、只读状态、locale 实时切换、明暗主题。
- 发布：`npm test`、`node --check`、`git diff --check`、`npm pack --dry-run --json`。

## 8. 发布计划

1. 版本 `0.11.2` → `0.12.1`（npm `0.12.0` 已先存在，保留不覆盖）。
2. 更新 README、DETAIL、DEVLOG、CHANGELOG（如有）。
3. 按逻辑拆分 conventional commits，全部使用 `git commit -F`。
4. 真实宿主升级验收后打包。
5. 发布渠道待确认：
   - A：npm publish + GitHub Release/tag（推荐）
   - B：GitHub Release/tag only
   - C：npm publish only
6. 不 force push；发布后保留可回滚 tag 与备份。

## 9. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 投影迁移漏状态 | 旧 JSON 双读兼容；投影 checkpoint 与全量 replay 对比 |
| 重构误改记忆表 | 迁移测试禁止 memory DROP/UPDATE/DELETE；真实库前后对比 |
| 客户端模块拆分破坏 bundle | 保留 envelope 构建测试与真实桌面验收 |
| 发布后发现问题 | tag 回滚 + DB/state 备份恢复；热修复版本 |

## 10. 已确认决策

哲已选择 **npm + GitHub Release**。按本计划执行 P2 + C 重构，并在同一轮完成 0.12.1 发布。npm 登录由用户在本机完成，不在聊天中传递凭据。

## 11. 验收结果

- `npm test`：**383 smoke + 199 单测全绿**。
- 真实宿主重载成功；未认证 status 为 401；记忆页签与新总览正常渲染。
- SessionProjections checkpoint 已实际写入 `memvault.signals` / `memvault.window`。
- schema 保持 v4；核心块 SHA-256 不变；619 个 baseline memory、1167 条 history、56 个 knowledge、563 个 embedding 均无缺失。
- `npm pack --dry-run`：**653,708 bytes / 83 files**。
- 下一步：提交、tag、npm publish、GitHub Release。
- 发布冲突：npm `0.12.0` 已先于最终树发布；哲确认改发 **0.12.1**，保留旧包不覆盖。

