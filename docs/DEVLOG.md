# dsh-memvault 开发文档

> DeepSeek Harness 插件：把 MemVault 的核心记忆块注入 system prompt，并把每个回合的对话交给 MemVault 的抽取管线。
> 本文件记录**计划、迭代过程与踩坑**（工程规则 ②）。所有结论都有实测或官方来源支撑，不靠推断。

## 1. 目标与设计

| 半边 | 做什么 | 机制 |
|---|---|---|
| **注入（读）** | 核心记忆块每步可见，模型不必调工具 | `ctx.systemPrompt.context()`（动态 runtime 上下文，与 `skill-catalog` 同一条通道） |
| **抽取（写）** | 每 N 个完成回合，把该回合对话交给 MemVault 的抽取 + 向量化管线 | `ctx.on('session/event')` → `turn/end` → CLI `add --stdin` |

**为什么必须是插件**：MemVault 是 stdio MCP server，而 MCP 是 **pull** 协议——服务端没有任何渠道往模型上下文里放东西，只能被调用。注入只能由客户端做。

## 2. 关键取舍（都实测过）

- **读走 `node:sqlite` 直读**库文件（只读、约 1ms）。不走 HTTP：REST 需要 FastAPI 常驻 8780，服务挂掉记忆就**静默消失**；也不起子进程（每次 200–300ms）。
- **写走 CLI `add --stdin`**。不直写 SQLite：那会**跳过抽取与向量化**，写进去的行检索不到。不用 argv：整轮对话远超命令行长度上限。
- **注入文本按 TTL 缓存（30s）**：`assemble()` 每步都跑，而 system prompt 是 KV cache 前缀——每步重渲染是白费，任何字节变化还会让缓存从该点起失效。核心块是人以小时为尺度改的东西。
- **只注入核心块，不做每轮语义召回**：召回结果每次都变，放 system prompt 前缀会每步毁缓存；那部分应走带来源的 user 消息。

## 3. 迭代与踩坑（按发现顺序）

1. **CLI 的 `--user/--agent` 是互斥组**，而引擎里它们是正交维度（API 与 MCP 都同时用）。插件同时传 user+agent → `error: argument --agent: not allowed with argument --user` → **每次抽取都失败，用户只能看到一条 warn**。已修 MemVault CLI（三个独立可选参数）+ 补测试。
   *教训*：集成测试比单测更早暴露这类「接口语义与调用方假设不一致」。
2. **预算契约有漏洞**：`formatCoreBlocks` 的 header 恒输出，而省略提示会把总长顶超 `maxChars`。已改成「提示放不下就不放」，并把契约写成精确不变式：**`maxChars` 约束整串**（含 header），仅当 `maxChars < header 长度` 时退化为只出 header。
3. **`turn/end` 的 reason 不止 `completed`**（读 `@deepseek-ai/dsh-agent-loop` 源码）：还有 `max-tokens` / `blocked` / `aborted` / `error`（repair 路径另有 `interrupted`）。沿用「只收 completed」会**静默丢掉因 max-tokens 结束的回合**——那同样有真实用户内容。现已可配置，默认 `['completed','max-tokens']`。
4. **`node:sqlite` 在 Node 24 仍是 experimental**（context7 拉到的 Node 官方 API 文档：v23.4/v22.13 起不再需要 `--experimental-sqlite` 标志但仍 experimental；**升为 release candidate 是 v25.7.0**）。缓解：写半边完全不依赖它；真出问题就把读半边也换成 CLI。
5. **同一份官方文档还纠正了一个遗漏**：`new DatabaseSync(path, { timeout })` 是 **busy timeout**（v24.0.0 起）。库与 MemVault 服务共享，只读查询撞上写者会抛 SQLITE_BUSY 给提示词组装器。已加 `timeout: 2000`。
6. **`session.events` 在观察者拿到的对象上不是数组**（`Array.isArray` 为假）。这让**两种**切片策略都产出 `events: 0`——两轮修复都打在了错的地方。改为插件自建受限的事件日志（`createEventBuffer`，单会话 400 条 / 32 会话上限）。
7. **`seq` 是会话日志下标**（`dsh-session`：`seq: SessionSeq(this.log.length)`），不是全局计数。用它做窗口比较会塌成空集（实测 `after === endSeq`）。改为**按 turn 边界切片**（当前事件下标往前找上一个 `turn/end`），幂等、跨重启稳定、不再需要水位状态。
8. **CLI 把 stdin 按本机码页解码**（中文 Windows = cp936）：转写文本里的 `✅` 变成**孤立代理字符**，httpx 发往网关时崩 `surrogates not allowed`。两侧都修：插件给子进程强制 `PYTHONUTF8=1` + `PYTHONIOENCODING=utf-8`；MemVault CLI 改为按字节读取、显式 UTF-8 解码（管道=机器输入；非 UTF-8 才回退本机码页）。**这与 MemVault Sprint 13 的 MCP stdio 编码坑同类**。
9. **诊断本身踩了坑**：stderr 只取**头部** 400 字符，而 Python traceback 的异常在**尾部**——导致一次失败定位需要一个额外来回。现取尾部 900 字符，并把 `buffered`/`sessionKeys` 记入诊断。
10. **热加载行为**：插件**源码**改动需要 host 进程**真正重启**才加载（改配置同理）；「刷新界面」不算。表现为诊断字段缺失/行为不变。

## 4. 验证方式

```powershell
cd D:\_Projects\skill_mcp\dsh-memvault
node scripts\smoke.mjs           # 读取器 / 格式化器 / 预算契约（对真实库只读）
node scripts\smoke-extract.mjs   # transcript 渲染 / 边界切片 / 事件缓冲 / 水位 / 真实端到端写入（临时库）
```

端到端写入那条会用**临时库**并强制离线 embedder，不会碰真实库、不联网。

**观测外部状态**（插件在 host 进程里，日志不落地）：
- `~/.dsh/storages/dsh-memvault-state.json` → 水位 + 最近 5 次抽取诊断（`outcome` 会区分「钩子没触发 / 回合太短 / 跑成功抽到 N 条 / 失败」）

## 5. 未完成与已知边界

- **抽取已改成异步 + 窗口**（0.5.0，见 §8）：攒够 N 轮后等安静或满窗，一次调用覆盖整窗；等待中的窗口落盘，跨重启不丢。
- **`everyNTurns` 验证期临时为 1**，稳定后应改回 3（`cordis.patch.yml` 现已是 3）。
- **插件源码改动需重启 host**（见踩坑 10），没有热加载。
- **面板已补齐**（0.3.0，见 §7）：GUI 里有 记忆 页签与 Plugins 设置页两处入口；它只读，不写块、不触发抽取。

---

## 6. 0.2.0：包身份、兼容声明与公开发布（2026-09-28）

发布到 `github.com/zhang66633/dsh-memvault` 这一轮做的**非功能**改动，以及每一条的判据。

### 6.1 包名：`@local/dsh-memvault` → `dsh-memvault`

`@local/` 是本地开发的临时作用域，不能发布、也不适合作为公开身份。改为不带作用域的名字（与 `dsh-pixel-ui` 同一模式）：

1. `package.json.name`、`cordis.patch.yml` 行的 `name`、`lib/index.js` 的 `export const name` **三处必须一致**——不一致时行解析不到模块，症状是「记忆静默不再注入」，和故障长得一模一样。
2. 本机装机同步迁移：新建 junction `profiles/desktop/node_modules/dsh-memvault`，profile 的 `dependencies` 与 `dsh.profile.bundles` 两处 `@local/dsh-memvault` 一起改名（**保持数组原位置**，bundle 顺序即配置优先级），最后删掉旧 junction（用 `cmd /c rmdir`，避免 `Remove-Item -Recurse` 递归删到目标目录）。

**判据不是推断，是实测**：desktop profile 的 `patchReload: live`，改完 manifesto 后 host 会重组；随后 `plugin_manager list_plugins` 里 `include:memvault-core-context` 的 `moduleName` 已变成 `dsh-memvault` 且 `fiberPhase: active`——改名后插件仍活着。

### 6.2 兼容声明：只声明真正会被检查的 peer

读 `@deepseek-ai/dsh-app-boot` 源码（`evaluatePluginCompatibility`，见 §7 的读法）得到三条**确切**语义：

- 只检查 `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-*` 家族；`@deepseek-ai/cordis` 之类的 peer **不检查**（作者其它插件里那条 `cordis` peer 实际是装饰）。
- 比较用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`——预发布版参与匹配。**这点很关键**：不带 `includePrerelease` 时 `0.1.7-rc.2` 不满足 `>=0.1.0-rc.1 <0.2.0-0`（semver 只允许同一 `major.minor.patch` 上的预发布），实测已确认。
- `peerDependencies` 整体缺失 = **没有任何约束**（直接 return undefined）。

于是本插件声明 `"@deepseek-ai/dsh-system-prompt": ">=0.1.0-rc.1 <0.2.0-0"`（它注入的唯一服务），并用运行时同版本的 `semver@7.8.5` + 同样的 `includePrerelease` 验过区间；随后 host 重组时该 bundle 未被 skip，判据复现。另加 `dsh.manifestVersion: 1` 与 `engines.node >= 22.13`（后者是 `node:sqlite` 免标志的版本下限）。

### 6.3 路径可移植：三个环境变量

代码默认值原本写死作者本机路径。现在读环境变量，回落到同一条本机路径（因此本机行为不变）：

| 配置项 | 环境变量 | 回落 |
|---|---|---|
| `dbPath` | `MEMVAULT_DB_PATH` | `D:/Claude_code/memory/data/memvault.db` |
| `projectDir` | `MEMVAULT_DIR` | `D:/Claude_code/memory` |
| `pythonPath` | `MEMVAULT_PYTHON` | `$MEMVAULT_DIR/.venv/{Scripts/python.exe, bin/python}`（Windows / POSIX 两种 venv 布局） |

即：**Windows 开箱可用，其它平台只需给变量**。`scopes`（`lenovo` / `claude-code-memory`）仍是本机值与显式配置项。

### 6.4 新增第三套自检：`scripts/smoke-package.mjs`

前两套只测「跑起来对不对」，缺的是**跑之前** DSH 读的那些东西。新套件断言：manifest 必填字段、`dsh.bundle.patch` 存在、patch 行名 = 包名 = 导出名、`inject[]` 里的每个服务都有对应的 `dsh-*` peer 声明、`files[]` 每项真实存在、没有运行时依赖、没有 `dsh.client`。`npm test` 现在三套连跑。

### 6.5 新踩的坑

11. **`Set-Content -Encoding utf8` 写出 BOM**：用它改 `~/.dsh/profiles/desktop/package.json` 后文件带 `EF BB BF`，host 直接报 `Unexpected token '', "﻿{..." is not valid JSON`——**profile 清单读不了**。改用 `[IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false)))`，并校验首字节是 `{`。
    *教训*：改 host 的 JSON 清单要用能指定「无 BOM」的写法，且改完立刻用 `ConvertFrom-Json` 复核。
12. **DSH 的源码在 `app.asar` 里**（`D:\_Downloads\Installers\dsh\resources\app.asar`），PowerShell 看不见；系统提示里那个 `app.asar\dsh\` 路径不能直接列。读法见 §7。

### 6.6 验证清单（本轮）

```powershell
npm test   # smoke:package + smoke + smoke:extract 三套全绿
```

外加两次 host 侧观测：`plugin_manager list_plugins` 看到 `include:memvault-core-context` / `dsh-memvault` / `active`；本会话运行时上下文里直接出现 `MemVault core memory (...)` 那段注入文本。

---

## 7. 0.3.0：面板（客户端半边）+ 两条 host 路由

目标：把「此刻注入了什么」「抽取最近干了什么」从 JSON 文件搬进 GUI，**同时不牺牲无头可用性**。

### 7.1 先把协议从源码确认清楚（规则 ①）

| 结论 | 出处 |
|---|---|
| 客户端产物只认一种封装：`window.__ModuleLoader__.load({ id, factory: (require) => exports })` | `dsh-client-modules` README + 兄弟插件的 `lib/client.js` 实际产物 |
| host 只提供**已构建**的产物，`lib/client.js` 缺失会明确报错并要求先构建 | `dsh-client-modules` README：host serves built client bundles |
| `dsh.client` 里真正被解析的字段只有 `platform`（必须 `'web'`）与可选 `external` | `dsh-client-modules/lib/index.js`：`decl.platform`、`optionalStringArray(pkgName, "dsh.client.external", decl.external)` |
| 路由：`ctx.webServer.register({ kind: 'exact', path, handler(req,res) })`；匹配顺序 exact → 最长 prefix → fallback | `dsh-host-webserver` README |
| 浏览器认证只覆盖 index 交换与 `/api` 桥（`?token=` → 签名 cookie，`SameSite=Strict`、`Path=/`），**不覆盖**自己注册的 exact 路由 | `dsh-client-connection` README（admit/authorizeIndex） |
| 插槽注册参数是 `{ id, order, label }`，`label` 可为 thunk（每次投影重读，随语言切换） | live `client Slots` inspect（`conversation.view`、`settings.plugins.tab` 的 catalog） |
| 主题色用 `--dsw-alias-*` 真实 token | live `client Theme` inspect |

实测到的两个卡位事实：`conversation.view` 已占用 `cf#chat(0)`、`cf#trajectory(10)`；`settings.plugins.tab` 已占用 `cf#all(10)`、`dsh-market(60)`。所以 `id: memvault`、`order: 30` 落在两者之间，不与任何现有条目抢格子。

### 7.2 取舍

- **手写客户端产物，不引 esbuild。** 面板只要 `require('react')`，而它由外壳的平台模块表满足；「打包」的全部内容就是那两行封装。于是 `scripts/build-client.mjs` 只做包裹 + 写入源码 sha256，包仍然零依赖。代价是多了一个「产物必须与源码同步」的约束，用测试堵住（见 7.3）。
- **`webServer` 用 `ctx.inject(['webServer'], …)` 取，而不是写进 `inject`。** 写进 `inject` 会让无头组合里整个插件一直等依赖——**记忆注入会跟着面板一起失效**，这是不能接受的耦合。
- **状态文件在启动时 `loadState()` 读进来**（水位 + 最近 5 条诊断），而不是只从空数组开始追加：否则每次重启后面板都像「从来没抽过」。
- **面板路由自己校验调用方。** 既然不在认证门内，就按 `api-request-trust` 的同一条规则自检（loopback host、`Origin` 一致、非 cross-site）。这是边界不是身份，服务器仍只绑 loopback。
- **面板只读。** 能看、能强制重读（把 `cache.at` 置 0），不能写块、不能手动触发抽取。

### 7.3 验证（规则 ③）

新增 `scripts/smoke-panel.mjs`（38 条断言，不需要 DSH 也不需要浏览器）：

- 信任规则 7 条：loopback/localhost/Origin 一致放行，外域 host、外域 origin、cross-site、缺 host 全部拒绝；
- 载荷：作用域拍平、超长块「真长度 + 裁剪值」分离、空快照两半边都在；
- handler：200/403/405/500 四条路径，`cache-control: no-store`，抛错不会变成未处理 rejection；
- **真行为**：在临时库上挂载插件 → 断言 `systemPrompt.context` 注册名与注入文本 → 子插件只有 `webServer` 一个依赖 → 两条 exact 路由注册成功 → `GET status` 拿到 2 块与磁盘上的诊断 → **TTL 未到期时新写入的行不出现** → `POST refresh` 把它捞进来（3 块）→ 注入文本随之包含新块 → 库缺失时仍 200 且带错误与上次已知的块 → `extract.enabled: false` 时面板照常工作；
- 客户端产物：`lib/client.js` 必须等于 `src/client/index.js` 的构建结果 → 在 `vm` 里用 stub `window.__ModuleLoader__` + stub `require('react')` 真跑一遍 → 断言 bundle id = 包名、导出 `name/inject/apply`、`apply()` 在两个插槽各注册一次且组件是函数。

### 7.4 新踩的坑

13. **参考插件带着无效字段。** `dsh-project-hub`、`dsh-pixel-ui`、`dsh-memory` 的 `package.json` 里都写了 `dsh.client.inject: [...]`，但 `dsh-client-modules` 只解析 `platform` 与 `external`——那个字段**什么也没声明**；真正生效的是客户端模块自己导出的 `export const inject`。照抄它会让人误以为依赖已经被声明。（本包因此不写它，只在 `peerDependencies` 里声明真正会被兼容性检查的 `@deepseek-ai/dsh-client-ui-slots`。）
14. **新加的客户端半边不会热加载。** 启动图（`window.__DSH_BOOT__`）是渲染进 index 响应的，所以「重启 host + 刷新页面」缺一不可；只改产物内容时，host 侧重启仍是必需的（跨进程边界）。
15. **别用 `Get-Content` 判断 UTF-8 生成物坏没坏。** 控制台按本机码页（cp936）解码，`lib/client.js` 里的破折号会显示成乱码（`鈥?`）。用 Node 读字节或用 `git diff` 复核，不要据此改文件编码。

---

### 7.5 面板变成可写（0.4.0）

需求：光看不够，得能在面板里改核心块。写入路径的选择沿用同样的推理，先读源码确认语义：

| 结论 | 出处 |
|---|---|
| `blocks-set --type {user\|agent} --id <scope> <label> [value] [--limit N]` → `core_append`；`blocks-delete ...` → `core_delete` | `memvault/cli.py`（argparse 定义 + dispatch） |
| `core_append` 是**按 `(scope_type, scope_id, label)` 的 upsert**，label 必填，会 emit `block.updated`，`value_limit` 缺省取 `config.default_block_limit` | `memvault/memory.py` |
| `upsert_block` 是 UPDATE/INSERT，**不按 value_limit 截断**（它是建议值），块写入不触发向量化 | `memvault/storage.py` |

取舍：

- **仍然走 CLI，不直写库、也不走 REST。** 块写入没有 LLM 与向量化，但仍然必须经过 `core_append`（upsert 语义 + `block.updated` 事件 + value_limit）。直写等于把这三样都跳过；REST 又要求 FastAPI 常驻。
- **多两条比 MemVault 更严的校验**，都是「否则会静默无事发生」的失败：空值（读取器跳过空块）与超 8000 字符（argv 长度是真限制，值是 argv 位置参数）。
- **`--` 分隔符**：`blocks-set` 的 label/value 是位置参数，值以 `-` 开头时会被 argparse 当选项；位置参数前插 `--` 就不会。
- **写完立刻把渲染缓存的 `at` 置 0**，否则用户会看到「刚保存的块没进提示词」（30 秒 TTL）。
- **`panel.writes: false`** 让整条写路由回 403，面板自己切换成只读样式。

验证（新增/扩展，均在 `smoke-panel.mjs`）：校验 12 条、argv 3 条（含 `--not-a-flag`）、受长度限制的 body 读取 6 条、路由 403/405/400/413/200 五条，以及**对临时库的真实 CLI 写入闭环**：建块 → 热 TTL 仍是旧的 → `POST /refresh` 看到新块 → 注入文本包含它 → 同 label 再写仍是 upsert（块数不变、值变了）→ 删除后消失。

新踩的坑（本轮）：

16. **同名常量在不同模块里含义不同，会让测试「假过」。** `panel.js` 的 `BLOCK_VALUE_MAX`（发给浏览器的裁剪长度 2000）与 `blocks-write.js` 的 `BLOCK_VALUE_MAX`（写入上限 8000）同名；测试里导错了那个，断言用 2001 字符去撞 8000 的上限，于是「超长值被拒」这条**应该失败却通过了**（实际是没触发）。改名为 `BLOCK_VALUE_CLAMP` / `BLOCK_VALUE_MAX` 后才真正咬住。*教训*：跨模块常量的名字要带意图（clamp vs max），测试里宁可显式写数字并加注释。
17. **`readJsonBody` 要显式拒绝数组。** `typeof [] === 'object'`，最初的非空对象判断放过了 JSON 数组；路由契约是「body 必须是一个对象」，所以判断落在 `Array.isArray` 上。

---

## 8. 0.5.0：异步 + 窗口化抽取

需求（0.2–0.4 的遗留账）：抽取是**同步的、送单轮**。一轮一次调用既贵（一个 Python 进程 + 一次 LLM 调用）又吵——「好，就这么办」这种单轮几乎没有信息量，而围绕一个决定的三四轮里全是信息。

### 8.1 策略（`lib/window.js`，纯函数）

| 触发 | 条件 |
|---|---|
| 继续等 | 窗口轮数 < `everyNTurns` |
| 武装空闲计时器 | 窗口轮数 ≥ `everyNTurns` → `idleMs` 后未再完成新回合就交出整窗；**新回合会重新计时** |
| 立即交出 | 窗口轮数 ≥ `windowTurns`（硬上限，保证从不安静的会话也会被抽到） |

关键取舍：

- **把策略抽成不带 harness 的模块**：它只接受普通对象、一个 `flush` 回调和**可注入的计时器**，所以整套「什么时候抽」用假时钟测，不靠 sleep。这是本轮最大的可测性收益。
- **空闲计时器 `unref()`**：不能让一个「等安静」的定时器把进程退出拖住。
- **窗口落盘**：窗口化把「在途」时间从一轮拉长到最多 8 轮 + 一个计时器，只在内存里放着的东西正好是重启会丢的。落盘的是**渲染后的文本**（受 `maxInputChars` 约束，最多 4 个会话），不是原始事件——状态文件保持小。
- **挂载时恢复**：状态文件里还在等待的窗口在挂载时被抽取，诊断带 `recovered: true`；超过 5 个的部分记一条 skipped 诊断，而不是静默消失。
- **`everyNTurns` 语义变化**（0.4 → 0.5）：从「每 N 轮抽一次单轮」变成「至少 N 轮才考虑抽取」，一次调用覆盖 3–8 轮。这是本轮唯一的行为破坏性变化，所以版本进到 0.5.0。
- **面板给一个「立即抽取」**：空闲触发意味着「刚说的话」要等，必须给一个当场触发的出口（`POST /memvault/api/flush`，确认框里写明会花掉一次 LLM 调用）。

### 8.2 验证（规则 ③）

- `smoke-extract.mjs`：窗口策略 **假时钟** 全套——不足 N 轮不动、到 N 轮武装、新回合重新计时、满窗立即交、空闲触发交、每会话独立、`flushAll`、`dispose` 清计时器、参数校验、默认值；外加「一个窗口渲染成一份有序转写文本、超预算时丢旧行」。
- `smoke-panel.mjs`：**真端到端**——把两个完成的回合喂进真实的 `session/event` handler → 状态路由报告窗口里等着 2 轮 → 状态文件里落了这份窗口（含渲染文本）→ `POST /flush` 交出去 → 诊断出现 `turns: 2`、`ok added=2` → 窗口清空、水位推进到第 4 个事件 → 两条事实（吃辣 / 住南京）真的进了临时库。**两个回合，一次调用**，这就是本轮要证明的东西。

### 8.3 新踩的坑

18. **这台机器的「pwsh」其实是 Windows PowerShell 5.1，`Get-Content -Raw` 按 ANSI(cp936) 解码。** 我用 `Get-Content -Raw` + `[IO.File]::WriteAllText` 做一次批量改名替换，把 `lib/index.js` 里**所有非 ASCII 字符**（10 个 em dash 等）转成了 `鈥?` 这类乱码——文件当时还没提交，`git restore` 回滚后改用它路重做。判据：改名前 em dash 10 个，改名后 0 个、非 ASCII 数从 116 涨到 215。
    *教训*：**不要用 shell 的文本管道做仓库内的文本替换**（PS 5.1 的读入编码不是 UTF-8）；要用编辑器工具或 Node。顺带修正踩坑 11 的说法：`-Encoding utf8` 写出 BOM 也是 5.1 的行为（7 是无 BOM）。
19. **TDZ 近失**：面板的 `snapshot()` 里读了 `turnWindow.pendingWindows()`，而 `turnWindow` 是**后面**才 `const` 声明的；一旦 `extract.enabled: false`，提前 return 会跳过那条声明，之后每次 `GET status` 都会抛 `Cannot access 'turnWindow' before initialization`。（`typeof` 也救不了 TDZ。）改为先声明一个占位访问器 `let pendingWindows = () => []`，创建窗口后再指向真实窗口——面板在抽取关闭时仍然可用，这也正是它的设计目标。

---

## 9. 0.6.0：配置 schema（一份描述，三处产出）

需求：旋钮已经 16 个以上，手写 patch 调参开始变成负担；同时默认值散在常量、patch、README 三处，天然会漂。

### 9.1 先从源码确认机制（规则 ①）

| 结论 | 出处 |
|---|---|
| DSH 从插件模块上读的字段就叫 `Config`：`Reflect.get(plugin, "Config")` | `dsh-app-boot` 源码 `configOf` / `collectConfigSchemas` |
| 「原生 schema」的判据是三条：`Reflect.get(value, Symbol.for('schemastery')) === true`、`typeof value.type === 'string'`、`meta` 是非 null 对象 | 同上 `isNativeConfigSchema` |
| 不是原生 schema 时：`entry.status` 不置为 `schema`，并记一条 "Config is not a native Schemastery schema" | 同上 |
| `generateConfigSchema(profile, layers, installAnchor)` 把 schema 投影成 JSON Schema（`x-cordis` 下带 refs） | 同文件导出表 + 定义 |
| 本机有一份**文件系统上的** `@deepseek-ai/schemastery@3.18.4`（含 `src/index.ts` 与 ESM/CJS 双构建） | `~/.dsh/profiles/node_modules/@deepseek-ai/schemastery` |

用那份真 Schemastery 实测到的语义（不是猜的）：

- `Schema.object({...})` 嵌套：`S({})` 会**填入嵌套默认值**，所以代码侧不必再深合并一遍；
- `Schema.natural().min(200)` 会以清晰信息拒绝过小值；
- **`step` 是相对 `min` 计量的**：`isMultipleOf(data, meta.min ?? 0, step)`；
- `Schema.string().default(null)` 等于「没有默认值」，该键在输出里消失；`dict` 的默认值是 `{}`，必须显式 `.default(...)` 才能带上自己的默认字典。

### 9.2 设计

- **`lib/config.js`：一份 spec（零外部依赖）**——每字段 `{ kind, default, description, min?, max?, step?, role?, integer? }`。从它派生：`configDefaults()`（代码默认值）、`resolveConfig()`（宽容解析：合并、强制转换数字字符串、报告未知键与类型错误，永不抛）。
- **`lib/schema.js`：把同一份 spec 变成原生 schema**，导出为 `Config`。`buildConfigSchema(Schema, spec)` 是纯函数，所以测试可以拿真 Schemastery 喂它。
- **import 是可选的**（`try { await import('@deepseek-ai/schemastery') } catch {}`）：这个包由 DSH 运行时提供。静态 import 会让**每一个** smoke 测试在裸 Node 上加载不了插件模块——那是本轮最不能接受的代价。DSH 里永远解析得到；解析不到时 `Config` 为 `undefined`（DSH 视作「没声明 schema」，插件照常加载）并且 `apply()` 明确警告一次。
- **`window.js` 的默认值**保持独立（它不依赖任何东西），由测试断言与 spec 一致——这是唯一保留的重复常量。
- **面板**新增两条警告横幅（未知键 / 类型错误），因为这些错误以前只会进 host 日志。

### 9.3 验证（规则 ③，新增 `scripts/smoke-config.mjs`）

- spec 本身：默认值、描述齐全、每个节点的 kind 都被构建器实现、数字字段声明 integer、**`step` 必须整除 `min` 与默认值之差**；
- 单一事实来源：`DEFAULT_EXTRACT === configDefaults().extract`、`window.js` 与 spec 一致、`DEFAULT_DB_PATH`/`DEFAULT_SCOPES`/`DEFAULT_STATE_PATH` 都来自各自模块；
- 解析器：空配置＝默认值、嵌套合并、数字字符串强制转换并报告、未知键报告并忽略、类型错误回落并报告、dict 过滤非字符串、`null` 视为「未设置」；
- **真 Schemastery**（本机有则跑，没有则 `[SKIP]` 并打印搜索路径）：schema 通过 app-boot 的三条原生判据、**空配置校验结果与代码默认值逐字段相等**、部分配置填默认、越界与类型错误被拒、描述进入 metadata、`toJSON()` 图里能找到窗口旋钮；
- **随包 patch**：用 DSH 那份 `js-yaml` 解析 `cordis.patch.yml`，断言没有任何未声明键、没有任何类型问题。

### 9.4 这条测试立刻赚回了成本

第一次跑就红了，而且是**真 bug**：`maxInputChars` 我写了 `step: 500`、`min: 200`、默认 `6000`，而 Schemastery 的 `step` 是相对 `min` 判定的——`6000 - 200 = 5800` 不是 500 的倍数，**校验会直接失败**。如果没这条测试，这次改动会在用户重启后让 `Config` 校验不通过、插件行无法激活，症状是「记忆突然不再注入」。修法是 `step: 100`（`5800 % 100 === 0`），并把这条规则写成断言，让以后任何新旋钮都逃不过。

另外两处也由测试暴露：`dict` 需要显式 `.default()`（否则 `env` 的默认字典消失），`run` 的默认 `null` 在 schema 里会被当作「无默认」而整个键消失——改成 `''`（空值即省略该 CLI 标志），两边语义就一致了。

---

## 10. 0.7.0：面板里浏览记忆（只读）

需求（路线的最后一块空白）：面板能看「注入了什么」「抽取干了什么」，但看不到**库里到底存了哪些记忆**——只能让模型去调 `memory_search`。

### 10.1 先看库的真实形状（规则 ①）

| 结论 | 出处 |
|---|---|
| `memories(id TEXT PK, user_id, agent_id, run_id, memory TEXT NOT NULL, memory_type TEXT DEFAULT 'user', hash, embedding BLOB, metadata TEXT DEFAULT '{}', created_at, updated_at)` | `memvault/storage.py` 的建表脚本 |
| 索引只有 user_id / agent_id / run_id / hash / created_at——**`memory` 文本列没有索引** | 同上 |
| MemVault 自己的维护路径用显式列名而不是 `SELECT *`，理由就是 embedding blob | `storage.iter_memory_meta` 的 docstring |
| 元数据是自由格式的 JSON 文本 | 建表默认值 `'{}'` |

### 10.2 取舍

- **子串浏览，不是语义召回。** 语义排序要 embedder，`memory_search` 的混合模式还要关键词索引；那是模型的工具，面板轮询它等于每次刷新做一次召回。所以：`LIKE` + 有界页（默认 20、上限 200）+ 报告总数 + 载荷里写 `mode: 'substring'`，面板上也把「非语义检索」写在提示里。
- **绝不 `SELECT *`。** 只取要显示的九列（沿用 MemVault 自己的理由）。实测在作者的真实库（289 条）上浏览完全不碰 embedding。
- **每个值都是占位符，`%`/`_` 转义。** 搜索「50%」必须只匹配真的含 `50%` 的行；`'; DROP TABLE memories; --` 只是一段查不到东西的文本。测试里两条都断言了（真实库上 `q=%` 返回 10 条而不是全部 289 条）。
- **宽容而不报错。** 未知 `order` 回落到 `created`、`limit` 夹到 200、负 `offset` 当 0；生效的过滤在 `applied` 里回显——一个静默丢掉过滤条件的浏览比一个说清楚自己干了什么的浏览更糟。
- **只读。** 删除/修改仍由模型的 `memory_delete`/`memory_update` 或 CLI 负责；面板给「复制 id」把它交出去，而不是自己动手。

### 10.3 验证（规则 ③）

- `lib/memories.js` 纯函数部分：SQL 里不出现任何值（只有占位符）、LIKE 转义、limit/offset 解析与位置、`applied` 回显、上限夹取、未知 order 回落、count 查询与主查询共享过滤但不带分页、超长文本裁剪但报告真实长度、坏 metadata 不炸。
- 面板端到端（复用抽取测试刚写出的临时库，里面有两条真实记忆）：
  - 默认浏览返回 2 条、字段集合恰好是那九列、载荷里**没有 embedding**、`mode` 是 substring；
  - 子串搜「南京」命中 1 条；
  - `q=%` 返回 0（转义生效）；
  - `type=user` → 2 条、`type=bogus` → 0 条且 `applied.type` 如实回显；
  - `limit=1` 与 `limit=1&offset=1` 两条 id 不同、总数都报 2；
  - 注入形状的查询返回 200、0 条，且**表没被破坏**（再查一次仍是 2 条）；
  - POST → 405、不可信 Host → 403。
- 真实库抽查（不进测试）：289 条、子串命中 206 条、`q=%` 10 条、页 2 id 不同、limit 夹到 200。

### 10.4 一处工程教训（写下来避免重犯）

重构客户端时我用「替换 `function MemoryPanel() {` 这一行」的方式插入了新组件，结果把旧组件体**劈成了两半**——它在语法上仍是一个合法的函数调用序列，所以只看 diff 不容易发现。修法是回到原结构再插：先把旧组件体接回去，再把四张卡片包进 `view === 'blocks' ? h(Fragment, null, …) : h(MemoriesView, …)`。
*教训*：对「函数头」这类结构性锚点做整体替换，比锚在行内文本上更容易把文件切成两段；改完必须**跑一次解析**（本轮用了 `node --check` 与 `new Function(...)` 预检客户端工厂体），而别指望 bundling 会替你报错——它只是把源文件原样包一层。

---

## 11. 0.8.0：抽取质量闭环（产出可追溯 + 人工复核标记）

需求（0.7.0 之后自己看出来的缺口）：面板能看「窗口抽了什么」（诊断）也能看「库里存了什么」（浏览），但**两端之间没有连线**——诊断里只有计数，没有 id；也没有任何地方能记下「这条抽错了」。

### 11.1 先确认抽取侧到底能拿到什么（规则 ①）

| 结论 | 出处 |
|---|---|
| `add()` 返回 `{results: [_public(row)…], relations: [...]}`，每行含 `id`/`memory`/`memory_type`/`created_at`，已去掉 embedding | `memory.py` 的 `add` 与 `_public` |
| 每次决策都落在 `history(memory_id, action, old_memory, new_memory, changed_at)`，矛盾落成 `relations(source_id, target_id, weight)` | `memory.py` 文件头注释 + `storage.py` 建表 |

所以「窗口 → 产出的记忆 → 这条记忆的历史与关系」这条链**数据一直都在**，只是没人读它。

### 11.2 取舍

- **诊断记录产出 id（+ 裁剪后的文本）**：`produced: [{id, type, chars, text}]`，上限 20 条 × 200 字符。这让「ok added=2」变成可审计的东西，面板上就是一个「看这 2 条产出」的按钮，点了就把浏览视图过滤成那两条。
- **复核标记写在本插件状态文件，不写库。** 这是本轮最关键的取舍：只有人能提供「这条是错的」，把它记下来有用，**对它动手**危险。所以标记 = 状态文件里 `{id: {at, note}}`（有界 200 条、保留最新、note 裁剪 300 字符），可筛选、将来可导出；删除/改写仍然只属于 `memory_delete`/`memory_update`/CLI。面板「绝不修改你的记忆」因此仍然字面成立。
- **标记与块编辑共用 `panel.writes` 开关**：只读就意味着只读，不搞「只读但能改一点」这种模糊承诺。
- **来源视图 = history + relations 一起给**：一次请求 `GET /memory?id=` 返回三样（行、审计、关系）。关系里对方可能已被删除（删行不保证删边），所以显式给 `alive: false` 而不是画一张空卡片。
- **`?ids=` 过滤**：诊断里的 id 列表要能变回行；ids 是值，一样走占位符，并且有上限（200）。

### 11.3 验证（规则 ③）

纯函数：flag 表归一化（坏输入丢弃）、标记/清除、note 裁剪、空 id 忽略、**按时间保留最新 200 条**；`ids` 过滤生成占位符并有上限、空列表不加子句；`shapeProduced` 裁剪、丢无 id 行、封顶。

面板端到端（临时库 + 真实 CLI）：抽取诊断里 `produced` 恰好两条且文本被裁剪 → 用这两个 id 去浏览正好返回这两条 → `GET /memory` 返回 `history: ["ADD"]` 且不带 embedding → 未知 id 404 → 标记后状态文件里有它、**库里没有**（note 文本不出现在浏览结果里）→ `?flagged=1` 只返回那一条 → 取消后为空 → 坏 body 400 / GET 405 / 不可信 Host 403。

### 11.4 自己踩的坑（写下来）

20. **`live-check` 类临时脚本调了写路由，写到了真实状态文件。** 我用默认配置（即真实 `~/.dsh/storages/dsh-memvault-state.json`）跑了一次 `POST /memvault/api/flag`，于是标记被写进了生产状态文件——虽然紧跟着取消、文件复查完好（watermarks 17 / diagnostics 5 / flags {}），但这是侥幸：写路由必须在**临时 statePath** 上验，或者只验读路由。教训与 0.4.0 那次「改 profile 清单带 BOM」同类：**验证脚本也是要在生产目录里动手的程序**。

---

## 12. 0.9.0：复核闭环可操作化（①A + ②C）

用户拍板的方向：**①A 重抽走 MemVault 自己的判定**（继承它的 ADD/UPDATE/DELETE、审计与关系），**②C 模型提议、人批准**（不把改库权交给面板）。

### 12.1 先把写策略读清楚（规则 ①）

| 结论 | 出处 |
|---|---|
| `_decide(fact, vec, index)` 与作用域内**最相似的一条**比较：无候选（<0.55）→ ADD；否定关系 → DELETE；同一属性槽位或 ≥0.82 → UPDATE；否则 ADD | `memory.py` |
| `SIM_UPDATE=0.82`、`SIM_CANDIDATE=0.55`、`SIM_CONSOLIDATE=0.92`；**0.55–0.82 的近义改写是刻意并存的**，由 consolidate 收敛 | `memory.py` 顶部常量与其注释 |
| `upsert_memory` 按 **id** 冲突更新（`ON CONFLICT(id) DO UPDATE`），而 `add()` 默认新生成 `mem_<uuid12>`（除非传入已有 id） | `storage.py` / `memory.py` |
| `content_hash(text, user, agent, run)` 存在并有索引 | `memory.py` / `storage.py` |
| `MEMVAULT_EXTRACTOR` = `rule`（默认，离线）\| `llm`；`MEMVAULT_EMBEDDER` = `local` \| `openai` | `config.py` |

### 12.2 设计

- **留存输入（最多 5 份，裁剪）**：重抽需要文本，而抽完就丢的旧行为让重抽不可能；顺带让**失败的抽取**也能重抽，并允许人先改对输入再送。
- **反向索引 `produced: memoryId → {seq, sessionId, inputKey, at, replayOf}`（最多 200）**：诊断只留最近 5 条，没有反向索引的话「这条记忆来自哪个窗口」会随诊断滚出而失效。
- **重抽走 CLI `add()`**：`extractor` 选项 = `inherit`（默认，什么都不加）\| `rule` \| `llm`（后者落成 `MEMVAULT_EXTRACTOR` 环境覆盖）。路由回 **202**——它排队，不阻塞。
- **`/review` 队列**：标记项 + 来源 + 窗口 + 原文是否还在（`replayable`）+ 可编辑的 `inputText` + **`request`**（一份可粘给模型的说明）。队列上限 50，因为每项要三次 provenance 查询。
- **改库的门在哪里**：面板不提议、不删、不改；它把证据交出去，模型用自己的 MemVault 工具提议，DSH 的批准提示是那道门（②C）。重抽是**唯一**会写库的面板动作，并且与块编辑共用 `panel.writes` 开关。

### 12.3 验证（规则 ③）

纯函数：留存输入的边界/裁剪/元数据/不可变、坏输入丢弃、反向索引的上限与"重抽标记"、`validateReplay` 的五种拒绝（未知 key 404、坏 extractor 400、超长 400、低于 minTranscriptChars 400、默认取回原文）与环境覆盖的映射、`shapeReviewItem` / `buildReviewRequest` 的形状与措辞。

端到端（临时库 + 真实 CLI，全是离线 rule 抽取器）：窗口抽取后状态文件里正好 1 份输入（37 字符）→ 反向索引两条都指向它 → 浏览载荷带上反向索引 → 空队列无 request → 标记一条后队列解析出窗口/来源/`replayable: true`/`inputText`/`request` → 重抽被接受（202、key、extractor）→ 新诊断带 `replayOf` 且 `ok added=2` → **同一段文本重抽后 id 完全一致、库仍是 2 行**（证明 ①A 落在 UPDATE 而不是复制）→ 留存输入没被覆盖 → `panel.writes:false` 时重抽 403。

### 12.4 两点小教训（写下来）

21. **测试助手把"主体"写死了。** 上一轮我加的 `browse()` 助手内部固定走 `MEMORIES_PATH`，这一轮复用它去读 `/review` 与 `/replay` 时**悄悄读错了路由**（只会得到 404/405 之类看似正常的失败）。改成 `hit(path, opts)` 后各种路由都能测。教训：测试助手不要隐含路由/资源，参数化它。
22. **测试文件里的重复标识符。** 我把新助手命名为 `hit`，与文件里已有的 `const hit = await browse(...)`（搜索命中）冲突，Node 直接 `SyntaxError: Identifier 'hit' has already been declared`——好在 ESM 立即报错，比运行期才发现好。教训：给测试里的"结果变量"起有含义的名字（`substringHit`），别用 `hit`/`res`/`data` 这类通用名。

---

## 13. 0.9.1：部分写入抹掉兄弟键（真数据丢失，读线上文件才发现）

**症状**：线的状态文件 `~/.dsh/storages/dsh-memvault-state.json` 只有
`watermarks,diagnostics,pending` 三个键——`flags`、`inputs`、`produced` 全都不见了，
而 0.8.0/0.9.0 明明写过它们。

**根因**：`saveState` 用「只把我拿到的键拼成文档」的写法，而 `saveWatermarks`（窗口每次
flush / persistPending / clearPending 都走它）只传 `{watermarks, diagnostics?, pending?}`。
于是**每一次窗口记账都会重写整个文档，顺手抹掉它不认识的三个键**：

```js
const payload = {}                      // 从空开始
if (watermarks) payload.watermarks = …
if (flags) payload.flags = flags        // saveWatermarks 不传 → 键消失
```

后果分三级：复核标记（0.8.0）被静默清空；留存输入与反向索引（0.9.0）被清空，于是
**「重抽」对早于本次修复的窗口永远不可用**；而面板上看起来一切正常——这正是最坏的一类
bug：不报错、不抛异常，只是数据慢慢变少。

**为什么测试没抓到**：面板套件验的是「标记后状态文件里有它」，没验「随后一次窗口 flush
之后它还在」。**跨功能的顺序才是缺陷所在，而单功能的断言看不到顺序。**

**修复**：`saveState` 改为**读盘再合并**（新增 `readStateDocument`），任何调用者都只能覆盖
自己带的键，无法抹掉兄弟键。合并语义下「删除」必须用整份集合作表达——`flags`/`pending`/
`inputs`/`produced` 本来就总是整份传入，所以语义没变。新增 4 条断言：整份写入六键齐全、
部分写入后三键仍在、清空的标记不会被合并「复活」。

**教训**（与 12.4 的 21/22 同类，但更贵）：**多个写入者共享一个文档时，「缺省即删除」是最
危险的默认值**。要么由一个写入者持全量状态，要么写入即合并——不能两者都不做。

---

## 14. 0.9.2：复核队列的两处现场反馈（2026-09-29）

用户截了面板四个视图（浏览 / 详情 / 复核 / 核心块）并给了两条真实体验。两条都是我的问题，不是设计选择：

**① 标记之后，上方的复核块不会立即出现** —— 必须切走再切回才刷新。

- 根因：`ReviewCard` 只在 `refreshToken` 变化时重取队列，而那个 token 的 bump **只写在重抽路径的 `onChanged` 里**；`flagRow` 成功后只更新了本地的 `flags`/`flaggedCount`，没有 bump token。于是同一视图内队列永不重取——数据其实早就写进了状态文件（`/review` 立刻能读到），纯粹是前端没去读。
- 修法：`flagRow` 成功后 `setReviewToken((n) => n + 1)`。

**② 复核块里没有取消标记的入口** —— 只能离开复核视图、去浏览列表里把那一行切回来。

- 这是设计上的错位：队列正是"这条我看过了、没问题"的地方，却把唯一的出口放在别处。
- 修法：复核项新增「**取消标记**」按钮（`POST /flag {flagged:false}` → 重新读队列 + 通知浏览视图刷新徽标）。
- **边界没有变**：它清的是*标记*，从不删记忆。删除/改写仍然只走模型 + DSH 批准——面板"绝不修改你的记忆"这句话继续成立。

### 测试与生效

- 客户端是浏览器代码，Node 端跑不了行为测试，所以加了两条**源码级守卫**并注明性质：`flagRow` 必须同时 `setData` 与 bump token（原来只有重抽路径有 bump），构建产物必须含「取消标记」。它们是防线，不是行为验证——写清楚比假装覆盖了好。
- 全套：**302** 条（package 32 + config 35 + reader 11 + extract 50 + panel 174），FAIL 0。
- 生效方式：**只改了客户端半边** → 刷新一次页面即可，**不需要重启宿主**。

顺带确认了两件在截图里看得到的正常行为：详情的「历史 + 关系」把 ADD 审计与两条矛盾关系（权重 0.576 / 0.627）都列了出来；核心块三个（human / rules / persona）都带编辑、删除与新增入口。

### 收录投稿与截图声明（2026-09-30）

- **投稿形态**：awesome-dsh-plugin 的收录是「一个插件一个 YAML 文件」——`data/plugins/<owner>__<repo>.yml`，两个 README 由脚本从这些数据生成，所以 PR 只加**一个文件**（我这次 diff 恰好 6 行）。已提 PR **#6254**，category `memory`；CI 两项（Submission gate / check）均 success。
- **门槛与本仓库现状**：① 仓库需在 `package.json` 声明 `dsh.bundle`——我们有 `bundle.patch: ./cordis.patch.yml`，而**只声明 `dsh.client` 会被 CI 直接拒**（这是他们最常见的拒稿原因）；② 需 `dsh-plugin` topic（已有）；③ 仓库需创建满 1 天（本仓库 09-28 12:12Z 创建，09-30 提交时约 50.7 小时）。
- **描述必须属实**：他们的评审会逐句对着代码核，夸大是主要打回原因。所以 PR 正文里附了一张**「声明 → 代码位置」对照表**：注入 = `ctx.systemPrompt.context()`、写 = `memvault.cli add --stdin`、面板 = 七个 exact 路由。
- **截图声明在**自己**仓库**：新增 `screenshots.json` + `docs/screenshots/` 四张真实面板图（浏览 / 详情 / 复核 / 核心块）。理由他们也写了：写死在列表仓库的绝对 URL 会静默烂掉——已发布的 773 张里 41 张是 404。
- **顺带确认的一件事**：MemVault 本体（Python 服务）**不能单独收录**——它不是 DSH 插件、没有也不该有 `dsh.bundle`。所以「通用 MCP 服务 + DSH 专属插件」这个分层不只是文档写法，它直接决定了谁是那个能被收录的条目。

---

## 15. 0.9.3：让「自动改型」不再静默（A + D）

MemVault 的写路径有一条启发式：一条「用户…熟悉/掌握…」且内容像技术做法的记忆，会被从 `user` 改型成
`procedural`（Sprint 16 加的）。2026-09-30 它在线上第一次触发，而且**误报**——把一条真实的协作约定
判成了技术内容。

### A：把判定收窄到「同一个小句」

- 旧实现：`用户` 出现在全句 + 认知动词出现在全句 + 技术名词出现在全句 → 判定成立。于是
  「…不要代开发者发 PR——**用户会**主动关闭这类 PR…」里的 `会` 与另一小句里的「插件」共同凑齐了条件。
- 新实现：两个信号必须落在**同一个从句**里（按 `，。；！？,;` 与换行切分；`、` 与 `：` 留在句内，
  因为它们分隔的是同一句话的并列项）。
- 实测：三条真·技术条（asar / PowerShell BOM / Git Data API）仍为 procedural，那条真实误报留在 `user`。
- **接受的取舍**：动词与名词分居两小句的真技术条会被漏掉——这条取舍有专门的测试钉住，也正因为
  启发式不可能完备，才必须有 D。
- 若把判定改准写进测试：`tests/test_memory_typing.py`（190 passed，原 187）。

### D：把改型过的行摆到人面前

- Store 侧：`buildMemoryQuery` 新增 `retyped=1` 过滤（`metadata LIKE '%"retyped_from"%'`，占位符之外
  是固定模式所以不需要转义），另加 `countRetyped()` 供徽标用；浏览载荷新增 `retypedCount`，`applied`
  也回显 `retyped`。
- 面板侧：被改型的行带「自动改型」徽标（`metadata.retyped_from`），过滤行新增「只看自动改型（N 条）」，
  悬停说明写着这是什么判定、判错该去哪标。判错的处置仍然走既有的复核队列——**改型不再静默**。
- 端到端断言（走真 CLI 写库，不是伪造行）：技术文本经 `add --no-infer --type user` 落库后
  `memory_type == procedural` 且 `metadata.retyped_from == "user"`；`?retyped=1` 恰好返回那一行；
  不带过滤的浏览不受影响；`retypedCount == 1`；再把那条真实误报按同样的路写一遍 → 它**仍是 `user`**、
  metadata 为空、retyped 计数不变。两个仓库的修复在同一条断言链上被验证。

### 测试与生效

- 面板套件 176 条（新增 8 条），全套 **304** 条（package 32 + config 35 + reader 11 + extract 50 + panel 176），FAIL 0。
- 顺手修掉一条**既有断言的脆弱处**：它假设 temp 库里只有 2 行（`rowsAfter === originalIds.length`），
  我新写的两行数据一来就把它撞坏了。改成「重抽前后行数不变」（`rowsBeforeReplay`）——断言的重抽性质
  本就不该依赖库里还有别的什么行。
- 生效方式：**A 不需要重启**（MemVault 的 CLI/MCP 每次调用都是新进程，下次抽取就用新规则）；
  **D 需要重启宿主**（host 半边改了 `lib/memories.js`、`lib/index.js`），外加刷新页面加载客户端半边。

---

## 16. 0.9.4：结构视图（看清记忆的形状，而不只是内容）

用户的原话：「没有那种可以看清记忆结构的可视化页面」。列表能告诉你"有什么"，说不了"长什么样"——于是加了第三个标签页**结构**，一条新路由 `/memvault/api/structure`，以及 `lib/structure.js` 一个纯装配模块。

### 三个列表回答不了的问题

1. **作用域是维度，不是分区。** 同一行同时带 `user_id` / `agent_id` / `run_id`，所以它会被**同时**计入这三栏。视图如实这么做，并在界面上写清这一点——如果按"分区"展示，就等于把隔离模型讲错了（`user 3 条 + agent 3 条 = 6` 会让人以为库里有两份）。
2. **哪些块真的在注入。** 库里存着块，插件只注入它配置的作用域里的块。两者分别显示、并逐块标「已注入 / 未注入」——这个差集在别处完全看不见：块写进去了、看着没问题，但就是没进提示词。
3. **关系图的形状，包括没有边的那部分。** 节点大小随度数、连线粗细随权重、悬停给原文；更关键的是**完全没有关系边的记忆条数**——孤立记忆通常正是坏抽取的藏身处（没有任何东西与它冲突）。

### 设计取舍

- **圆环布局，不上力导向。** 力导向要动画循环加一个库，而这里要回答的是"哪些记忆属于同一团矛盾、哪些独自待着"；固定圆环是确定性布局——同一个库画两次是同一张图，便于对比与截图。
- **按度数截断（默认 120 节点 / 120 边）并回报 `sampled`。** 宁可画得清，也不画成线团；截断是明示的，不是悄悄丢。
- **空库 = 正常态。** 我第一版对"库文件还不存在"直接抛错、路由回 500——对一个刚装好还没写过记忆的人，那就是"面板坏了"。现在文件不存在或没有 `memories` 表都返回 `initialized: false` + 全零（200），只有**存在但读不了**才报错。同理，缺 `blocks` / `relations` 表的半建库也能渲染（逐表检查）。
- **悬空关系边丢弃。** 删记忆会留下指向已不存在行的边；画出不存在的节点比少画一条线更糟。

### 验证

- 纯模块四种库形态：缺文件 / 空文件 / 只有 `memories` / 完整库（含块、注入标记、`retyped_from` 标记、悬空边、孤立计数、文本裁剪）。
- 路由端到端（临时库 + 真实 CLI 写入的数据）：`totals` 与库一致、两个维度的合计都等于总数（证明"维度不分区"）、每条边两端都在节点里、孤立计数 ≤ 总数、POST 回 405、缺文件回 200 + `initialized:false`。
- 全套 **316** 条（package 33 + config 35 + reader 11 + extract 50 + panel 187），FAIL 0；客户端构建产物另加一条源码守卫（必须含结构路由与「关系图」）。
- 生效方式：**host + client 都改了 → 重启宿主 + 刷新页面**。

---

## 17. 0.9.5：初始化时该知道的事（路径、作用域、改哪里）

用户的追问一针见血：「前端能改那些核心文件的位置吗？或者说用户初始化的时候至少需要知道吧」。

### 先把问题拆成两半

- **能不能改**：面板**不能**（也不该）。能改的只有两处：DSH 插件配置（`read.dbPath` / `read.scopes` /
  `extract.user` / `extract.agent` / `extract.projectDir` …）与 MemVault 的 `.env`（`MEMVAULT_DB_PATH`
  / `MEMVAULT_DEFAULT_*` / `MEMVAULT_SCOPE_*`）。多开第三个配置面（面板里也能改）会让"到底哪个在生效"
  变成最难查的 bug 类型——这与"配置只描述一次"的既有原则一致。
- **知不知道**：这才是真缺口。以前面板只在状态卡里显示一个 `dbPath` 字符串，看不出**它背后有没有文件**。

### 于是加了什么

- **host**：`buildStatus` 新增 `db: { exists, bytes, modifiedAt }`，由 `dbFileInfo(dbPath)` 供给（`statSync` 包在
  try 里，`stat` 失败就是 `exists:false`，绝不抛）。
- **面板**：新的「位置与初始化」卡片，一屏列清——库文件（读）、文件状态（存在/大小/最后修改，或"不存在
  （首次写入时创建；若路径写错会一直是这个状态）"）、插件状态文件、Python、项目目录（子进程 cwd）、
  **注入作用域**与**写入作用域**，并写明"改这些只有两个入口"。

### 为什么"文件状态"这一栏值得单独做

`路径写错` 与 `库是空的` 在一行计数里**长得完全一样**：都是 0 条。区分它们的唯一线索是路径背后有没有文件。
这正是用户说"初始化时至少需要知道"的具体所指——不是要一个文档段落，而是要在界面上能一眼看出
"我配的路径落地了吗"。同理，`不存在` 被写成正常态解释（首次写入时创建），而不是红色错误。

### 验证

- 纯函数：`buildStatus` 带/不带 `dbFile` 两种入参（缺省为 `exists:false/bytes:0`）。
- 路由：临时库真实存在 → `db.exists=true` 且 `bytes>0`；不存在的路径 → `exists:false` 且不抛。
- 全套 **319** 条（package 34 + config 35 + reader 11 + extract 50 + panel 189），FAIL 0；构建产物守卫
  （必须含「位置与初始化」与「两个改动入口」）。
- 生效方式：host + client 都改了 → **重启宿主 + 刷新页面**。

---

## 18. 0.9.6：库路径单源 + 路径自检（把"能指定"变成"知道指定对了"）

用户连着追问了三轮路径问题，最后一轮问到了根上：「用户一开始是否可以指定各路径」。答案是**能**（插件 Config
里的每一项都在 Plugins 配置页里，写第一条记忆之前就能设），但当时有一个真问题和一个真缺口。

### 真问题：库路径其实是两条独立解析路径

- `read.dbPath` 是给插件自己读的（硬编绝对路径，node:sqlite 直读）；
- 插件启动的子进程（`runBlockAction` 与 `runExtraction`）拿到的是 `env: extract.env`，**默认 `{}`**——
  也就是说插件**没有**把库路径传下去，子进程是靠 `cwd = extract.projectDir` + MemVault 的相对默认
  `data/memvault.db` 找到库的。

两边今天指向同一个文件，**纯属两个默认值恰好一致**。改任何一边（换机器、换目录、改 `.env`）就会把记忆
分成两半，而症状是"我明明存过"——最难查的一类。

修法：`childEnv = { ...extract.env, MEMVAULT_DB_PATH: extract.env.MEMVAULT_DB_PATH ?? dbPath }`，
`writeConfig` 与抽取调用都改用它。**显式写在 `extract.env` 里的 `MEMVAULT_DB_PATH` 仍然优先**——那是
刻意覆盖，不是意外。

**回归测试的做法值得记一笔**：我没有写"断言这个 env 变量存在"，而是**把测试里那句
`MEMVAULT_DB_PATH: windowDb` 删掉**，让整个窗口块（真 CLI 抽取 + 真库断言）本身成为证明——如果单源
接线回退，子进程会落到相对默认路径，那一整块断言都会红。**测试里的冗余配置，是测试在替产品兜底。**

### 真缺口：能指定 ≠ 知道指定对了

新增 `checkPaths()`（纯函数，永不抛），四项逐条给 `{ ok, detail }`：Python 可执行文件存在、
MemVault 项目目录里能找到 `memvault/` 包、库文件存在**或其父目录存在**、状态文件或其父目录存在。
命中 `status.paths`，面板「位置与初始化」里逐条标 ✓/✗ 并给人话说明。

刻意区分"文件不存在"与"父目录不存在"：**前者是正常态**（首次写入时创建），后者才是会静默失败的配置错误。

### 顺手修掉一个测试自身的资源泄漏

收尾 `rmSync` 报 `EPERM`，第一反应是"Windows 上子进程句柄没释放"的竞态，加了重试仍然失败——于是去看：
**是我新写的两处 `new DatabaseSync(...)` 没 `close()`**，句柄一直占着目录。重试掩盖了它，改成 `close()`
之后残余目录归零（`INFO=0`）。教训：**"偶发失败"有时只是还没找到确定性原因**；先查自己的资源，再怀疑平台。

### 验证

- 全套 **325** 条（package 34 + config 35 + reader 11 + extract 50 + panel 195），FAIL 0，无残留临时目录。
- `checkPaths` 实测：本机真实配置四项全 ✓；伪造路径四项给出具体原因（"父目录不存在：Z:/no/such/dir"）。
- 生效方式：host + client 都改了 → **重启宿主 + 刷新页面**。

---

## 19. 附：怎么读 DSH 自己的源码（踩坑 12 的解法）

要「优先参考源码」时，DSH 的包都在 `app.asar` 这个打包文件里，asar 只是「JSON 头 + 拼接的文件数据」：

- 头：偏移 `12` 处是 4 字节小端 `headerSize`，其后 `headerSize` 字节是 UTF-8 的 JSON 目录树。
- 数据区起点：`16 + align4(headerSize)`——**必须 4 字节对齐**（本机 headerSize 正好差 2 字节，忘了对齐会读出一段错位前缀）。
- 每个叶子节点带 `offset`（相对数据区）与 `size`。

本轮读到的关键文件：`dsh/node_modules/@deepseek-ai/dsh-app-boot/lib/index.js`（profile/bundle 加载、peer 兼容判定）、`dsh-package-manifest/README.md`（manifest 必填字段）、`dsh-system-prompt/README.md`（`ctx.systemPrompt` 与动态上下文的语义）、`dsh-plugin-manager/README.md`（bundle 选择、版本豁免、安装流程）。脚本是一次性工具，不入库。

---

## 20. 为什么没有 ConnectorDescriptor（③B 的结论：不做）

原计划是往仓库里放一个 `dsh-connector.json`，让用户花一条 `mcp_connector_install_from_url`
就接上 MCP。核过 schema 之后决定不做，理由是格式本身不支持我们的场景：

- `registry/schema/connector.schema.json` 里 server 的 `command` 是**字面字符串**
  （`minLength: 1`，无占位符机制）；能由用户填的只有 `auth.credentialFields`，而它们经
  `credentialBindings` 绑定到 **env 变量**，绑定不到 command。
- 于是描述文件只能：① 写死我这台机器的 `D:/Claude_code/memory/.venv/Scripts/python.exe`（对别人错），
  或 ② 写 `python`（赌别人系统解释器能 `import memvault`，而 MCP 依赖其实装在 venv 里）。
  两条都会把「装完就能用」变成「装完报一个看不懂的错」。
- 连接器自己的文档也是这个口径：目录中的 stdio 条目面向**无密钥、可移植**的服务（npx 那类）；
  自定义本地 stdio 走手动/JSON 导入那条路。

**所以 ③B 的交付改成**：仓库里放一个可直接导入的 `docs/mcp/memvault.mcp.json`（与 README 里那段
一致），并在 README 写明"不想装连接器就跳过这一节"。真正稳定的部分是**插件这半边**（注入 + 按轮抽取 +
面板），MCP 只是可选的一层——这一点已经写进 README，也写在这里。

教训归一句：**能一条 URL 装上的东西的前提是它不含本机特有的值**。MemVault 是本地服务，
它的本机性无法被描述文件消掉；与其做一个会误导人的一键，不如把一个诚实的粘贴做好。

---

## 21. 0.9.9：服务端那份库路径也纳入自检（含两条方法论教训）

④ 的目标是消掉最后一处不一致：插件已经把库路径明说给它启动的子进程（0.9.6），但**服务端自己还会读项目的
`.env`**，而任何不经过插件的调用（MCP 工具、直接跑 CLI）用的是那一份。两份答案问同一个问题，正是 0.9.6
花了一整版消除的那种混乱。

### 设计：先找已有承载面，再考虑加新东西

- 第一版设计是**加一个新字段** `serviceStore`：要动 `config.js`（快照函数）、`index.js`（载荷）、
  `panel.js`（白名单透传）、`client/index.js`（新行）、测试——**五个文件**。
- 实际落成的是**把它塞进已有的 `paths` 自检数组**，成为第 5 条：面板对那张清单本来就是通用遍历渲染，
  于是只动 `lib/index.js` 两处（一个 import、一个 check），**客户端一行都没改**。
- 这不是省事，是少一处将来会漂移的地方：**新渲染分支 = 新的不一致来源**。顺序应当是"先问已有结构能不能承载，
  再决定要不要加"。

### 判断本身的两个讲究

- **比大小写、比斜杠**：Windows 上 `D:\x\y.db` 与 `d:/x/y.db` 是同一个文件。**假报"不一致"也是一种撒谎**，
  和不报一样有害。
- **不只打叉，还要说后果**：不一致时写的是"不经插件的调用（MCP 工具等）读的是它，不是面板显示的这份"——
  让人知道该改哪边，而不是对着一个红叉猜。

### 教训一：省调用的批处理脚本，代价是"出错时一处都留不下"

我为了让 ④ 一轮做完，写了一个脚本一次改五个文件，脚本里又要**嵌套模板字符串 + 正则转义**
（`\\`、反引号、`${}` 三层叠在一起）——结果脚本**自己的语法先崩了**，`node` 在解析阶段就退出，
`if ($LASTEXITCODE -ne 0) { throw }` 拦住了后续提交，所以**仓库一处都没被改动**（核对过：dirty=0、与远端同步）。

前面几轮我一个文件一个 `edit`（哪怕多花几轮）从没出过这种问题。**把效率放在可控性前面，就会得到
"失败得彻底、但至少要能干净地失败"**——这次的幸运是失败发生在写入之前。规则：**批量脚本只在纯机械、
无需转义的替换上用；含代码/正则/中文的改动，逐个文件改。**

### 教训二：用 argv 传中文做判断，本身就是不可靠的探针

我为了确认浏览器加载的是新 bundle，在命令行里直接写中文去 `Contains` 判断，得到"没有新代码"——**假信号**：
PowerShell 把 argv 里的中文搞坏了，而文件内容本身完好。换 `\u` 转义（纯 ASCII 传参）重测，四项全在。

同一天里这已经是第二次同类误判（前面一次是 `-Encoding ascii` 写探针把中文替换成 `?`）。
**规则：探针里不要出现 CJK 字面量。要么写成 `.mjs`/`.py` 文件再跑，要么用 `\uXXXX`。**
**并且：探针报"没有"时，先怀疑探针，再怀疑代码。**

### 验证与生效

- 真实配置：五项自检全 ok（`.env` 声明的那条与插件一致）；故意把 `dbPath` 改成别处：该条被标红并给出后果。
- 面板套件 **196** 条，FAIL 0；版本 0.9.9。
- 生效方式：host 半边改动 → **重启宿主**；客户端无改动，刷新页面即可。

---

## 路径、守卫、单一写入口与两个可见性修正

### 默认库路径来自自动发现（不再来自作者机器）

spec 里 `dbPath` 的默认值原本是**本机字面量**（经 `blocks.js` 传进来）。现在它由 discovery 推导：
`MEMVAULT_DIR + /data/memvault.db`——这正是 MemVault 自己的相对默认值落在**被发现的 checkout** 上，
所以 MemVault 在别处的机器就得到别处的路径，`MEMVAULT_DB_PATH` 仍然优先。

**为什么没有让 `blocks.js` 直接 import discovery**：那会形成循环（`config.js` → `blocks.js` → `config.js`），
而 `DEFAULT_DB_PATH` 在模块加载时求值，循环下会拿到未初始化的绑定。改在 config 一侧修的是
**用户实际拿到的那个值**，一个文件搞定。`blocks.js` 里的字面量保留为“直接调用 `readCoreBlocks` 且不传
`dbPath`”的兜底（`index.js` 永远会传），等 discovery 抽成独立模块后再清理。

### 绝对路径守卫：允许清单，而不是禁令

包契约套件现在扫描源码里的盘符路径，**只允许四个文件**（discovery 候选列表 / blocks.js 兜底 /
一条注释 / 随包示例配置），每条都写明理由；另加两条元检查：正则不许把 `http://` 当盘符
（第一版就把 `panel.js` 里三处 URL 误报成绝对路径），以及**允许清单里的每条必须仍然成立**——
**僵尸豁免比没有豁免更危险**，它看起来像"已经考虑过"，实际早已失效。

### 写状态只有一个入口（`persistState`）

原本有两处 `saveState` 调用，参数逐字相同。这正是"新键只写在一处、被另一处抹掉"的温床——
而这类 bug 我们见过：局部写入曾把 flags / inputs / produced 一起擦掉。新加的键（嵌入器设置）
会立刻踩进同一个洞，所以先收敛成`persistState()` 再谈功能。

### 两个"看不见"变成看得见

- **服务端嵌入器**：插件自己不嵌入，干活的是服务端与任何 MCP/CLI 调用方；"这库的向量是谁算的"
  在面板里**完全没有显示**。位置自检现在多一行「服务端嵌入器（.env）」：
  `openai · qwen3-embedding-8b · 维度未写死，由模型首次调用时确定`。读 `.env` 的代码收敛成一个函数
  （`declaredVar`），而不是再抄一遍解析循环。
- **窗口丢弃**：`maxPendingSessions` / `maxPendingAgeMs` 原本是 `window.js` 里的常量，**连调用点都没传**，
  面板自然也无从显示。现在两项都是配置项（0 = 不限制），面板显示「窗口丢弃：超上限 N · 过期 M（上限 X 个 / Y 分钟）」。
  **会静默吃掉会话的上限，比没有上限更糟** —— 计数一直在记，只是外面读不到。

### 这一段的错误清单（都是"观察工具"而非产品逻辑）

1. 三处补丁锚点**靠猜缩进**而失败（一次 8 空格 vs 4 空格，一次 `return checks` 后面的文本）。
   结论：写补丁前先读那 10 行，比猜三次便宜。
2. **嵌套模板字符串 + `$` 的转义**把插入的代码弄坏（`new RegExp(`...${name}...`)`）。
   改成**字符串切片**（`startsWith` + `slice`）之后没有任何转义可错。
3. 契约套件的 import 里**没有**断言需要的 helper（`mkdtempSync` 等）——差一点插进一段会崩的断言。
   改成显式 import。
4. 失败处理里的 `git checkout` **把我上一轮已通过的改动一起回滚了**（树本来是脏的）。
   教训：守卫必须在"应用补丁之前"先确认起点干净，并把"起点状态"打出来。

---

## 22. 0.9.10：把「兼容 DSH 0.2.1-rc.3」写成声明，并用三种判定器各验一遍

桌面端升到 **0.2.1-rc.3** 后，插件市场顶部会写「已隐藏 N 个与 DSH 0.2.1-rc.3 不兼容的插件」。
这一轮要回答的是两件事：**本插件在那套判定里是什么结论**，以及**这个结论是不是声明本身给出的**。

### 22.1 先读判定器，而不是先改字段

读 `app.asar` 里三处（读法见 §19）：

| 判定器 | 读什么 | 怎么比 |
|---|---|---|
| host gate：`dsh-app-boot/lib/index.js` 的 `evaluatePluginCompatibility` → `unmetRequirements` | **有 `engines.dsh` 就只看它**，否则看全部 `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` peer | `semver.satisfies(runtime, range, { includePrerelease: true })` |
| 市场：`dshmarket/lib/discovery-compatibility.js` 的 `deriveHostCompatibility` | 先 `engines.dsh`（顶层或 `dsh.engines.dsh`），再把**本机装了的** DSH 包 peer 一起算 | 同样 `includePrerelease: true`，并对旧式 caret 上限给方向性宽容 |
| npm / pnpm 的 peer 解析 | 只读 `peerDependencies` | **不带** `includePrerelease` |

第三条是这轮真正的差异来源。`0.2.1-rc.3` 是预发布，而 semver 规定「带预发布的版本只匹配**同一
major.minor.patch** 上带预发布的比较器」；`>=0.2.0-rc.1 <0.3.0-0` 里没有任何落在 0.2.1 上的比较器，
所以**严格判定下 0.2.1-rc.3 不满足**。宿主与市场都开了 includePrerelease，于是它们说"兼容"；
npm/pnpm 说"不满足"。同一份声明，两个答案——这就是要消掉的东西。

### 22.2 改法：同一区间，三个读者

- **补 `engines.dsh`**：它是 host gate 的**第一优先**字段，也是 `dsh-package-manifest` 文档里作者声明兼容性的正式位置。
  之前不写它是因为当时只有 peer 会被检查（§6.2）；现在写，是因为 0.2.1 的 gate 会优先读它。
- **两处 DSH peer 与它写同一个字符串**：
  `>=0.1.0-rc.1 <0.2.0-0 || >=0.2.0-rc.1 <0.3.0-0 || >=0.2.1-0 <0.3.0-0`
- **新增的第三段只服务严格判定器**（宿主本来就能过）：比较器落在 0.2.1 上且自带预发布，于是
  `0.2.1-rc.3` 在**不带** includePrerelease 时也匹配。生态里同类插件也是这么写的（`dsh-cost-meter` 的 peer 就带这一段）。
- **保留 0.1 段**：0.1 的预发布（如 `0.1.7-rc.2`）在严格判定下同样匹配不了，但宿主一直带 includePrerelease 判，
  所以 0.1 主机不受影响；删掉它反而会让声明说谎。

这是**纯声明改动**：没有一行运行时代码变了，所以版本只进 patch（0.9.9 → 0.9.10）。

### 22.3 验证（规则 ③）

1. **semver 7.8.5 矩阵**（`includePrerelease` 开/关各跑一遍）：

   | 版本 | 严格 | includePrerelease |
   |---|---|---|
   | 0.1.7-rc.2 | ✗ | ✓ |
   | 0.2.0 / 0.2.0-rc.1 | ✓ | ✓ |
   | 0.2.1-rc.3 / 0.2.1 | ✓ | ✓ |
   | 0.2.5 | ✓ | ✓ |
   | 0.3.0 | ✗ | ✗ |

2. **host gate 语义复现**：按 `unmetRequirements` 的规则（有 `engines.dsh` 就只看它）对 `0.2.1-rc.3` 判 → 通过。
3. **市场自己的代码**：直接 import 已安装的 `dshmarket/lib/discovery-compatibility.js`，用本包的 manifest facts 调
   `deriveHostCompatibility(facts, '0.2.1-rc.3', hostPackages)` → `compatible`，`requirement` 就是那一条区间。
4. **活的宿主**：`0.2.1-rc.3` 桌面端上 `/memvault/api/status` 回 200（注入与面板路由都在），
   注入文本出现在本会话的 runtime 上下文里。
5. **`npm test` 全绿**；契约套件新增 3 条：`engines.dsh` 存在、区间含 `>=0.2.1-0`、三条声明**必须同一个字符串**
   （防的是"三处各写一遍、改了一处"——那种漂移正是把"兼容"变成猜的来源）。

### 22.4 踩坑

20. **`/plugins/<包名>/client.js` 在 0.2.1 里裸访问是 404，这是设计不是故障。** 客户端模块路由只认组合出的
    `??...&rev=...` 批地址与带 `rev` 的 chunk 地址（`bundleResource` 先查响应表，查不到就 404）。
    拿不带 `rev` 的地址去探"面板有没有被服务"只会得到假信号——和 §21 教训二同一类：**探针报"没有"时，先怀疑探针**。
21. **市场里的"未声明"和"不兼容"是两种结论。** `basis: 'unavailable'`（清单取不到，比如刚发布、索引还没抓到）与
    `basis: 'undeclared'`（没有任何 DSH 声明）都**保持可见**，只有拿到清单且判定为 false 才隐藏。
    所以"在市场里找不到自己"要先看有没有发布，而不是先怀疑兼容性。

### 22.5 上架记录（2026-10-25）

- **包名 `dsh-memvault`（无 scope），版本 0.9.10**，`npm publish --registry https://registry.npmjs.org --access public`，
  发布账号 `zheexinn`。发布前 `npm view` 是 404（名字可用），发布后 `dist-tags.latest = 0.9.10`。
- **发布物自检，而不是仓库自检**：把 registry 上的 tgz 拉下来解包，在解包目录里跑 `node scripts/smoke-package.mjs` → ALL PASS。
  仓库绿不等于别人装到的东西绿，这一步验的是后者（tarball 4,263,095 字节，与本地 `npm pack` 一致）。
- **市场里的条目早就在，不全是因为这次发布**：`awesome-dsh-plugin.com/plugins.json` 里
  `zhang66633/dsh-memvault` 从 **2026-10-13** 起就是一条 GitHub 条目（`npm: null`），由站点自己的每日探测补
  `npm`/`version`（`build-site.yml`：只有 nightly 02:23 UTC 与手动 dispatch 会全量探测，push 构建不探测）。
  所以 npm 安装入口会出现在**下一次 nightly 之后**；这不在本仓库能触发的范围内。
- **市场自己的兼容判定不依赖那个索引**：它会直接查 npm 清单。发布后对
  `/dsh-market/discovery-compatibility` 传 `dsh-memvault`，返回 `compatible`，`declarations` 就是 §22.2 那一条区间。
- 一个 registry 细节：新包发布时 packument 里会短暂出现 `0.0.0-stage`（比正式版本早 66 秒的占位条目），
  `dist-tags.latest` 不受影响；不要去 `npm unpublish` 它。

## 23. 0.2.1-rc.5 适配（v0.9.11，2026-11-01）

### 23.1 为什么只升补丁

宿主从 `0.2.1-rc.3` 升到 `0.2.1-rc.5`，但插件侧没有运行时改动：`engines.dsh` 与两条 DSH peer 的
`>=0.2.1-0 <0.3.0-0` 区间本来就覆盖整条 0.2.1 预发布线（§22 已把严格 SemVer 的洞补齐），
bundle、注入与面板路由都不依赖 rc.3 → rc.5 之间的差异。所以这是一次**实测后的声明更新**，不是行为变更。

### 23.2 在 0.2.1-rc.5 上实测（规则 ③）

1. **活宿主**：桌面端 `0.2.1-rc.5`，保留 `desktop` profile。`/memvault/api/status` 回 **200**；
   返回里 `read.enabled=true`、`blocks=3`、`configIssues` 为空，六项路径自检（python / projectDir / db /
   state / 服务端库 / 服务端嵌入器）全部 ok。
2. **注入**：本会话 system prompt 的 runtime 上下文里有 `memvault:core`，内容与 `status` 返回的三块一致。
3. **`npm test`**：六个 smoke 全绿（package / config / 主流程 / extract / panel / panel-routes）。
4. **面板**：浏览器半边没有在本轮重新截图取证。裸访问 `/plugins/<包名>/client.js` 是 404 属于设计要求
   （§22.4 教训 20），host 侧路由已证，客户端能力由构建产物契约测试覆盖。

### 23.3 改了哪些字

- `package.json` 0.9.10 → 0.9.11；两版 README 的版本徽章与安装行同步。
- README 兼容性表：实测宿主 `0.2.1-rc.3` → `0.2.1-rc.5`（中英各一处；严格判定器的示例同步）。

### 23.4 发版记录（2026-11-01）

- **`npm publish --registry https://registry.npmjs.org --access public`**，账号 `zheexinn`，
  发布 `dsh-memvault@0.9.11`；`dist-tags.latest` 在约 50 秒后变为 `0.9.11`。
- **发布物自检**（§22.5 的流程）：从 registry 拉下 tgz 解包后跑 `node scripts/smoke-package.mjs` → ALL PASS；
  字节数 4,264,727，sha512 与本地 `npm pack`、registry 的 `dist.integrity` 三者一致。
- **传播延迟**：packument / `dist-tags` 先更新，tarball 地址在约 3 分钟内仍回 404，之后变 200——
  与 §22.5 记录的 registry 传播特性同类，不是发布失败，不要因此重发或 `npm unpublish`。

## 24. 2026-11-01：抽取一直 `added=0`（v0.9.12）

### 24.1 现象

面板停在 10-26。状态文件里当天的 5 次抽取：2 次 `failed: httpx.ReadTimeout`，3 次 `ok added=0`；
库内 `max(created_at)` = `2026-10-26T15:11:36Z`。

### 24.2 根因（实测，不是推断）

1. **抽取只送 `user/message`，而 DSH 的 user 事件里混着机器文本**：runtime context（其中还嵌着
   MemVault 自己注入的核心块）、checkpoint 摘要、skill catalog、`<system-reminder>`、background job
   输出、`Time sampled` 时间戳。当天 5 个窗口里机器文本占 **32%–67%**；一个真实会话 97 条 user 消息，
   最长的是 **20,133 字**的 skill catalog 与 **13,118 字**的 checkpoint。
2. **真实用户回合极短**：同一会话里多为「现状」「继续做 R26」「现况，服务器docker现在有哪些」（2–55 字）。
3. **提示词只收「用户自述的长期事实」**，所以这些窗口返回 `[]` 是**符合契约**的结果，不是抽取器坏了。
   另有一层独立问题：`LLMExtractor` 的 HTTP 超时硬编码 60s，慢网关下会整窗失败（今天的 2 次）。

### 24.3 改了什么（v0.9.12）

- `renderTranscript` 在渲染 user 文本前丢弃机器前缀（runtime context / MemVault 核心块 / checkpoint /
  system-reminder / skill catalog / background job / 时间戳 / hindsight refresh），预算与模型注意力回到
  真人说的话上。
- `smoke-extract` 新增 2 条：机器文本被丢、真实回合存活。

### 24.4 没有改什么

- 没有打开 `includeAssistant`，也没有放宽抽取提示词——那会把项目过程写进记忆，属于产品取舍。
- 实测：把最近 8 条含助手结论的对话（4,262 字）喂给同一管线，仍返回 0 条。**所以「多送助手文本」本身
  不解决这个问题**；要让项目结论入库，需要显式 `memory_add`（procedural）或改抽取范围与提示词。
- 本轮手动写入 3 条 procedural 记忆（MCP 修复、发布流程、本根因），面板因此重新出现 11-01 的记录。

### 24.5 发版记录（2026-11-01）

- `npm publish --registry https://registry.npmjs.org --access public`，发布 `dsh-memvault@0.9.12`；
  `dist-tags.latest` 约 3 分钟后变为 `0.9.12`。
- 发布物自检：registry 的 tgz 解包后 `node scripts/smoke-package.mjs` → ALL PASS；
  4,267,121 字节，sha512 与本地 `npm pack` 一致。

## 25. 2026-11-01：M0 —— 新内核的 store 与导入器

**为什么先做这个**：Python 引擎退役后插件要自带存储；先把“数据能原样进新库”钉死，再谈抽取与检索。
旧库 schema 不继承（已定：旧库用完即弃，只保留新库）。

### 25.1 做了什么

- `lib/core/schema.js`：新 schema（memories / memory_embeddings / blocks / relations / history / flags /
  FTS5 trigram），SQL 与 `docs/CORE-DESIGN.md` 一致。
- `lib/core/store.js`：`CoreStore` —— add / supersede / current / blocks / relations / history / flags / stats。
  写入**从不原地改文本**：`supersede()` 插新行，旧行 `superseded_by` 指向它，历史因此可回放。
- `lib/core/importers.js`：四个导入器（memvault-export / mcp-memory / basic-memory / mem0），保留 id、
  scope、时间戳与来源；没有 id 的外部来源用 `sha1(scope+text)` 生成稳定 id，重复导入会跳过。
- `test/core.test.mjs`：9 条测试；`npm run test:core`，并接进 `npm test` 链。

### 25.2 实测（真实导出 → 新库）

把 `data/memvault.db` 的导出（468 条记忆 / 6 块 / 548 历史 / 766 关系）导入新库：

- added 468、blocks 6、relations 766、history 548；记忆/块/关系条数**全部一致**；
- 抽样记忆的文本与 `created_at`（`2026-09-14T12:23:50+00:00`）一致。

### 25.3 被真实数据推翻的一处设计

`history.memory_id` 原本写了 `REFERENCES memories(id) ON DELETE CASCADE`。真实导出里有
**记忆已删除、history 仍保留**的行——第一次跑就 `FOREIGN KEY constraint failed`。
结论：**审计必须比它记录的对象活得久**，history 不能挂外键（schema 与设计文档都已改）。
这也是“拿真库跑，而不是只跑构造 fixture”的价值。

### 25.4 下一步

M1：抽取（HTTP）+ 结构化决策 + supersede；M2：检索（FTS + 向量 + RRF + 可答性守卫）+ MCP 工具。

## 26. 2026-11-01：M1 —— 抽取、决策与 supersede

### 26.1 做了什么

- `lib/core/llm.js`：OpenAI 兼容 chat 客户端（fetch + AbortController 超时；`fetchImpl` 可注入，测试不碰网络）。
- `lib/core/extract.js`：`LLMExtractor`（提示词从 Python 原样搬，含第 6/7 条“不要把助手做过的事写成用户属性”），
  `RuleExtractor`（zh/en 常见自述正则的**子集**，宁可少抽不臆造）；`parseFacts` 容错解析。
- `lib/core/decide.js`：`ruleDecision`（完全重复 → none；否定词 → supersede；同槽位且文本重叠 → supersede；
  否则 add）+ `LLMDecider`（模型看候选选操作，答案**必须命中候选集**，否则按条回退规则）。
- `lib/core/write.js`：`remember()` 一条链路：抽取 → 决策 → add/supersede/none → 同批关系；
  更新一律写 `supersede`，不原地改文本。

### 26.2 两个取舍

- **候选发现不用 FTS**：trigram 的 `MATCH` 是对查询 trigram 做 AND，改写事实（“…是李四” vs “…是张三”）
  一个都匹配不上——而写入决策恰恰要为这种句子服务。M1 直接在当前作用域（数百行）上算 bigram Jaccard 取 top-3；
  FTS 留给 M2 的检索召回。
- **同槽位阈值取 0.25**：换值必然低重叠（“编辑器是 VS Code”→“编辑器是 Neovim”，Jaccard≈0.33），
  阈值高了会把每次换值变成第二条事实；槽位本身就是证据。代价是同槽位但语义不同的句子可能被替换，
  所以模型可用时优先让模型判。

### 26.3 验证

- 新增 9 条测试（正则抽取、提示词输入只含 user、解析容错、相似度、规则决策、模型决策校验与回退、
  端到端 remember、重复跳过），全量 **18 条**；`npm test`（6 个 smoke + core）全绿。
- **真实网关抽查失败，但不是客户端的问题**：`LLMExtractor` 对真实端点两次分别 45s/90s 中止；
  用 curl 直连同一端点（合法 body 文件）25s 零字节超时。也就是说网关当前不响应生成，
  客户端的 abort 是正确行为（不卡住 turn），与 Python 引擎此前的 ReadTimeout 同源。

### 26.4 下一步

M2：检索（FTS + 向量 + RRF + 可答性守卫）+ MCP 工具 + 面板读新库。

## 27. 2026-11-01：M2 —— 混合检索与可答性守卫

### 27.1 做了什么

- `lib/core/embed.js`：Python `LocalEmbedder` 的移植——ascii 词 + 单个 CJK 字 + CJK bigram，
  md5 有符号哈希到 384 维并归一化。离线、确定性，作为默认嵌入。
- `lib/core/search.js`：关键词（FTS5 bm25，≥3 字；短查询走 LIKE + bigram 重叠）+ 向量余弦，
  **RRF（k=60）融合**；作用域/当前版本过滤；可答性守卫（数字/时间/端口）。
- `store.saveEmbedding` / `store.vectorMap`：向量按 `(memory_id, model)` 存，换模型只加行。
- `remember(...)` 增加可选 `embedder`：写入时顺手落向量，下一次检索即可用。

### 27.2 为什么是 RRF

Python 引擎实测过两件事：加权混合分不可比（`0.7×cos + 0.3×kw` 可超 1.0），以及 0.55 这样的阈值
分不开“相关”和“能答”。RRF 只看名次，不碰绝对分，缺一路通道也不会把排序带偏——这是把那次教训
直接写进实现，而不是再调一次权重。

### 27.3 验证

- 新增 8 条测试（嵌入确定性/相似度、分词、中文子串命中、两字 LIKE 兜底、双通道并入 RRF、
  守卫拒绝无数字的数量问题、作用域与当前版本过滤、remember 落向量），全量 **26 条**，`npm test` 全绿。
- 工具面确认：DSH 的 asar 里存在 `defineTool` / `registerTool` / `toolRegistry` / `ctx.tools`，
  说明插件可以注册工具；下一步读签名后接 `memory_search` / `memory_add`，不靠二次安装 MCP。
- 尚未做：JS 侧的 LLM 裁判（现在只有离线守卫，`answerable` 只会是 `false` 或 `null`）；
  面板仍读旧库。

### 27.4 下一步

M2 收尾：接 DSH 工具注册（`memory_search` / `memory_add`）+ 面板改读新库；再往后 M3 退役 Python 路径。

## 28. 2026-11-01：工具定义（M2 收尾之一）

### 28.1 从运行时里挖出来的真实 API

DSH 的 asar 里没有可读文档，但字符串里能定位到工具系统的形状（**不是猜的**）：

- `ctx.tools.register(tool)` 注册、返回 disposer；`inject = ['tools']` 才拿得到服务。
- `defineTool({ name, description, parameters, output, execute })`，来自 `@deepseek-ai/dsh-tools`；
  `output` 必须给 `{ schema, render }`，官方样例的写法是
  `render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }]`。
- 参数是 DSL：`{ query: { type: 'string', required: true, description } }`，不是裸 JSON Schema。

### 28.2 做了什么

`lib/core/tools.js`：`buildMemoryTools(store, defineTool, { embedder })` 产出两个工具，
`registerMemoryTools(ctx, {...})` 注册并返回一个总 disposer。

- `memory_search`：query/limit/scope → `searchMemories`；`answerable === false` 时**返回空结果**，不让模型把最近几行当答案。
- `memory_add`：text/type/scope/metadata → `store.addMemory`；**无 scope 直接抛错**，不把记忆挂到隐式身份上。
- `defineTool` 作为参数注入：真实现来自运行时，测试传恒等函数，断言的是本插件拥有的契约（名字、必填参数、执行落到 store、disposer）。

### 28.3 验证

新增 5 条测试（构造/执行/无答案清空/无 scope 报错/注册与释放），全量 **31 条**。

### 28.4 为什么还没接进 `apply`

接线要回答三件事，否则会做成半成品：核心库放哪、何时打开（`ctx.effect` 关闭）、以及
`@deepseek-ai/dsh-tools` 在插件沙箱里能否解析到（它只在运行时里，普通 Node 进程验证不了）。
这三件在 `apply` 里落下去就无法只靠 smoke 证明；下一步单独做，并在 DSH 里实际调用一次工具。

## 29. 2026-11-01：把工具接进插件（M2 收尾）

### 29.1 做了什么

- `lib/core/host.js`：`attachMemoryTools(ctx, { storePath, defineTool })`——
  只在 `ctx.inject(['tools'], …)` 触发时打开核心库（默认 `~/.dsh/memvault/memvault.db`，
  可用 `DSH_MEMVAULT_CORE_DB` 覆盖），在 effect 的清理里注销工具并关闭库；
  打不开库只 warn，不拖垮注入/抽取。
- `lib/index.js`：底部新增一小节，**动态** `import('@deepseek-ai/dsh-tools')`，成功后接线，
  失败 `warnOnce` 并保持原样——插件退化成“没有工具”，而不是“坏掉”。
  另加 `ctx.effect` 记录卸载标志，避免 import 在插件卸载后才 resolve 又去注册。

### 29.2 验证

- 新增 3 条测试（注册、释放、库打不开只告警），全量 **34 条**；`node --check` 与
  `import('./lib/index.js')` 在普通 Node 下都能过（动态 import 不拖累模块加载）。
- **仍缺一步**：`@deepseek-ai/dsh-tools` 能否在 DSH 运行时里解析到，只能在 DSH 内验证。
  需要重启桌面端后实际调用一次 `memory_search`；在此之前，工具注册属于“已实现、未真机验证”。

### 29.3 下一步

真机验证工具 → 面板改读新库 → M3 退役 Python 路径。

## 30. 2026-11-01：工具接线的真因与去依赖修复

### 30.1 重启后没有库：不是注册逻辑，是模块解析

重启（第一版接线）后 `~/.dsh/memvault/memvault.db` 不存在。先排除代码路径，直接验证解析：

- 在插件目录里用 Electron-as-Node 试 `import('@deepseek-ai/dsh-tools')` 与 `import('@deepseek-ai/schemastery')`，
  **两个都失败**（`Cannot find package … imported from D:\_Projects\skill_mcp\dsh-memvault`）。
- 结论：插件跑在自己的目录里，peer 包**不会**被宿主注入解析；`dynamic import` 失败 → 走 `warnOnce`
  → 不打开库、不注册工具。这也解释了为什么 `schemastery` 的 Config schema 一直“可选”。

### 30.2 试过依赖，最后决定不要依赖

临时 `npm install @deepseek-ai/dsh-tools@0.2.1-rc.5` 后，用真 `defineTool` 探测，连续暴露两处 DSL 约束：

1. `parameters.limit.minimum` 不被支持（DSL 只认 type/description/required/enum 等）；
2. object schema **必须显式** `additionalProperties`，且 `items: { type: 'json' }` 也不合法。

修好 schema 后 `buildMemoryTools` 通过。但这会给插件加上一个运行时依赖，与
“零运行时依赖”的打包断言冲突（`smoke-package.mjs` 直接拦下）。于是读了装好的 0.2.1-rc.5 源码：

- `ToolRuntime.register(definition)` 只校验 `output { schema, render }`（`assertSupportedJsonSchema`）与
  `timeoutMs`/保留名，**不要求** definition 来自 `defineTool`；
- `parameters` 是 JSON Schema，工具 SDK 渲染走 `jsonSchemaToTs`。

因此改为**手写 definition**，删掉依赖与动态 import：插件仍是零依赖，失败模式也少了一个。
手写 schema 已用运行时自己的 `assertSupportedJsonSchema` / `jsonSchemaToTs` 验证通过。

### 30.3 顺手修掉的两个真 bug

- `lib/core/tools.js` 里一句中文示例被 PowerShell 5.1 按系统代码页重写成了乱码（`Get-Content -Raw` +
  `Set-Content -Encoding UTF8` 的坑）。已用 Node 重写并复查，文件里无残留乱码。
- `smoke-panel.mjs` 断言 `apply()` 只请求一个子插件；现在还会请求 `tools`，断言改为按名字找
  `webServer`，其余 smoke 行为不变。

### 30.4 状态

全量 `npm test` 绿（6 个 smoke + 34 条单测）。仍是“已实现、待真机验证”：需要再重启一次，
确认 `~/.dsh/memvault/memvault.db` 出现、`memory_search` 可调用。若仍不出现，下一个怀疑对象是
根 ctx 是否提供服务名 `tools`（届时用 `ctx.get('tools')` 做一次显式探测）。

## 31. 2026-11-01：首次真机跑通 + 真实数据搬迁

### 31.1 工具真机验证（重启后）

- `~/.dsh/memvault/memvault.db` 出现，11 张表（含 FTS5）；运行时出现 `memory_search` / `memory_add`
  的 schema。
- `memory_add` 写入 `mem_6bc66f6ed74c`（history: add / manual）；`memory_search` 命中同一条
  （score 0.0164，answerable true）。**零依赖实现成立**：没引入 `@deepseek-ai/dsh-tools`。

### 31.2 真实数据搬迁

`memvault export`（旧 Python 库）→ `scripts/import-core.mjs`（新库）：

| 内容 | 导出 | 导入到核心库 |
|---|---|---|
| memories | 468 | +468（库内共 469，含一条工具测试） |
| blocks | 6 | 6 |
| relations | 766 | 766 |
| history | 548 | 1017（468 条导入 add + 548 条 import 回放） |

二次 dry-run `wouldAdd: 0`——按 id 幂等，重复导入不会翻倍。

### 31.3 一个必须正视的发现：导入行没有向量，检索质量会退

用工具在真实库上查「违规事件」：返回 5 条，但 **top-1 与查询只是部分相关**。原因不是排序坏，
而是这批记忆**没有任何向量**（导出默认不带，导入也不重算），只剩关键词/重叠通道；469 条真实数据
上这会明显不如旧库（旧库用 qwen3-embedding-8b 的语义检索）。

所以顺序要改：**先补嵌入回填**（JS 侧加 OpenAI 兼容 embedder 批量回填，本地哈希兜底），
再切面板；否则面板与检索在真实数据上的体验是退步的。

### 31.4 状态与下一步

- 新增 `scripts/import-core.mjs`（dry-run 默认，`--apply` 幂等）。
- 下一步：① OpenAI 兼容 embedder + 回填；② 抽取路径切到核心库（需要把 LLM 端点/密钥从
  `extract.env` 接进 JS 核心）；③ 面板读核心库。三件事一起做才不会有“两个库各写一半”的过渡期。

## 32. 2026-11-01：嵌入回填 —— 迁移的最后一块

### 32.1 做了什么

- `lib/core/embed.js`：新增 `OpenAIEmbedder`（`/embeddings`、按 `index` 排序、归一化）；两个
  embedder 统一为 **async** 接口——网络嵌入本来就是异步的，让离线那个也返回 Promise，
  调用方就不需要“这个不会等”的特例。`searchMemories` 因此变成 async，调用方都已 await。
- `lib/core/env.js`：`resolveEmbedder()` 读项目 `.env`（真实环境变量优先，与 Python 的
  `load_dotenv` 一致）：有 `OPENAI_API_KEY` 就用 OpenAI 兼容端点，否则用本地哈希。
  **同一份 `.env`，不发明第二套配置。**
- `lib/core/backfill.js` + `scripts/backfill-core.mjs`：只挑“该模型没有向量”的行，按批嵌入，
  中断可续跑；默认 dry-run（报告缺少多少行，不花一次嵌入调用）。
- 检索对**网络失败降级**：向量通道抛错时只保留关键词通道，不把异常抛给模型。
- `host.js` / `index.js`：工具接线时按 `extract.projectDir` 解析 embedder。

### 32.2 真机结果

- 回填：`openai/qwen3-embedding-8b`，**469 条全部完成**（15 批），`embeddings: 469`。
- 混合检索 vs 纯关键词（真实 469 条库，抽样）：

| 查询 | 纯关键词 top-1 | 混合 top-1 |
|---|---|---|
| 抽取消音 | 一条不相关的插件架构记忆 | 「added=0 根因」✓ |
| MCP 连接断开 | 一条运行时描述 | 「MemVault MCP 修复」✓ |
| cordis 事件总线 | 命中的同一条 | 同一条（且第 2 条是 cordis 插件体系）✓ |
| 违规事件 | added=0 根因 | 语义上更接近“违规”的记忆（库里没有 violation_events 那条）|

结论：语义通道在真实数据上确实把“相关但词面不同”的记忆拉了回来。

### 32.3 状态与下一步

全量 `npm test` 绿（6 smoke + 42 单测）。工具在**下一次重启**后才会用上 OpenAI embedder
（当前进程加载的是旧代码）。剩余：抽取路径切核心库 + 面板读核心库，两者一起做。

## 33. 2026-11-02：写路径与读路径整体切到核心库

### 33.1 切换了什么

| 能力 | 之前 | 现在 |
|---|---|---|
| 抽取 | spawn Python `memvault.cli add` | `runCoreExtraction` → `remember()`（进程内） |
| 块写入 | Python `blocks-set` | `CoreStore.setBlock` |
| 块读取/注入 | 直读旧库 | 直读核心库（schema 同名，只换路径） |
| 面板 browse/provenance | `lib/memories.js` | `lib/core/panel-read.js`（`text AS memory` 兼容形状） |
| structure | 旧库 | 核心库（`PRAGMA table_info` 兼容新旧列名） |
| reindex | Python `reindex` | `backfillEmbeddings`（本地回填） |
| 状态里的库文件/路径检查 | 旧库 | 核心库 |

抽取器选择规则（`lib/core/pipeline.js`）：合并 `process.env` + `extract.env` + 项目 `.env`，
`MEMVAULT_EXTRACTOR=rule|llm` 强制选择；没 key 时回退规则抽取。嵌入同理，`MEMVAULT_EMBEDDER=local|openai`。

### 33.2 随之退役的东西

- **Python 的 retype 启发式没有移植**：核心库的 `memory_type` 由抽取器决定。面板仍会展示
  `metadata.retyped_from` 的行（导入进来的旧数据带着），只是新写入不会再被重分类。
  这是 M3 的取舍，已记在这里，需要时再补。
- `lib/cli.js` / `lib/reindex.js` / `lib/memories.js` 仍保留（被单测与冒烟引用），但插件主流程不再调用；
  等新核心稳定后统一删除。

### 33.3 冒烟测试的改造（这次最花时间的部分）

旧冒烟是围绕 Python CLI 写的：用 CLI 播种、断言旧列名、依赖引擎的 retype。改造后：

- 播种改用 `CoreStore`（块、retyped 行、convention 行）；
- 抽取相关 apply 前把 `DSH_MEMVAULT_CORE_DB` 指到临时库，`extract.env` 带
  `MEMVAULT_EXTRACTOR=rule` + `MEMVAULT_EMBEDDER=local`，全程离线；
- 直接 SQL 从 `memory` 改为 `text AS memory`；
- 回放断言从“同 id 更新”改为“不新增行”（核心库对完全重复的事实返回 `none`，这是更好的行为）；
- 找到一个真 bug：`recordProduced` 每条记录各取一次 `new Date()`，毫秒不同会让 prune 的排序
  在键序上不稳定；改为整批一个时间戳。

### 33.4 状态

`npm test` 全绿：6 个 smoke + 42 条单测。下一步只剩真机验证（重启后确认抽取写进核心库、
面板读的是同一个库、tools 与面板看到同一批记忆）。
## 34. 2026-11-02：删除 Python 传输层

主流程切到核心库后，这些模块只剩测试引用，已删除：

| 删除 | 原来做什么 | 现在由谁负责 |
|---|---|---|
| `lib/cli.js` | spawn `python -m memvault.cli` | 无（插件里不再有 Python 子进程） |
| `lib/reindex.js` | spawn CLI `reindex` | `core/backfill.js` |
| `lib/blocks-write.js` | 校验 + CLI argv 构造 | 校验搬进 `core/block-write.js`，argv 随 CLI 一起消失 |
| `lib/memories.js` | 旧 schema 的 browse/provenance 读取 | `core/panel-read.js`（连同 `shapeMemoryRow` 等展示契约） |

`lib/extract.js` 里的 `runExtraction` / `buildAddInvocation` 与 `runCli` 依赖一并删除；
`shapeProduced` 保留（核心 pipeline 用它把写入结果记进诊断）。

`package.json` 去掉了 `./memories` 导出（内部模块，随实现一起消失）；版本仍是 0.9.12。

### 34.1 测试同步

- `smoke-extract`：端到端改为 `runCoreExtraction` + 临时 `CoreStore`，断言 `text` 列与
  `memory_embeddings`（不再有 `memories.embedding` 列）。
- `smoke-package`：删除 `runReindex` 检查；绝对路径守卫的文件清单换成核心模块。
- `smoke-panel`：删掉 CLI argv 与旧 query builder 的检查，`validateBlockAction` 改从
  `core/block-write.js` 导入，保留行形状（`shapeMemoryRow`）与校验的断言。

`npm test` 全绿：6 个 smoke + 42 条单测。插件里已经没有任何指向 Python 的运行时依赖了。
## 35. 2026-11-02：抽取范围的决定（保持现状）

真机验证后暴露的盲区：切换后的抽取诊断全部是 `skipped: transcript below minTranscriptChars`
（窗口 15/24 字符），而这天的重构结论一条也没自动入库。原因是机制本身——抽取只送 user 消息、
且默认 `minTranscriptChars=40`；「继续 / 已重启」这类短指令本来就不带长期事实，而真正的知识在
assistant 消息与工具输出里。

摆过四个选项：

- A 把 assistant 消息也送进抽取（要硬化提示词；历史上抽出过「智能体运行在 DSH 上」这类噪声）
- B 会话结束/每 N 轮做一次摘要式入库（最贴“一句话指令 + 长工作”的形态，但多一次 LLM 调用）
- C 维持现状：收尾时显式 `memory_add`（AGENTS.md 已有这条规则）
- D 把 `minTranscriptChars` 降到 ~10（只捕得到短指令，收益小）

**决定：C。** 理由是成本与噪声都为零，且“什么值得记”由收尾时的人/代理判断，比自动摘要更准；
代价是依赖记得，所以这条与 AGENTS.md 的手动入库规则绑定。本决定只影响产品策略，不改代码。

对应地，这次切换的三条结论已手动写入（`mem_98efc42dc390` / `mem_373e19b3b599` / `mem_0376cb4354a9`）。
若将来 A 或 B 被重新提起，先看本节的原因，再决定是否推翻。
## 36. 2026-11-02：前端精简（概览页重做）

面板前端是 1121 行的单文件 React（`src/client/index.js`）。切换核心库之后，它的“概览”页积累了
三类问题，这次一起清掉：

1. **重复**：库路径、作用域各出现两次（“注入”卡与“位置与初始化”卡）。
2. **过期**：整卡 Python 时代的说明（解释器路径、子进程 cwd、discovery 候选、三段“怎么改路径”的长文）。
   插件已经不再 spawn Python，这些内容既占屏又误导。
3. **一个真 bug**：向量重算按钮读的是旧 CLI 报告的字段（`total` / `to_recompute` / `recomputed`），
   切到核心库后接口返回的是 `{model, missing, embedded}`，点下去只会弹出一串 `undefined`。

改法：

- 概览页从 4 张卡收成 3 张 + 1 张：**存储与注入**（路径/大小/注入量/作用域/抽取状态一行一个）、
  **核心块**（原样）、**向量回填**（检查缺口 / 回填两个按钮 + 行内结果，替换旧的 alert）、
  **最近抽取**（原样）。路径、窗口参数、自检细节收进一个默认折叠的 `<details>` 式开关。
- 顶部去掉重复的「立即重读」，只留一个「刷新」（强制跳过缓存）。
- 页签文字收短：概览 / 记忆 / 结构。
- 后端顺手删掉 `checkPaths` 里已无意义的 Python 检查项；项目目录检查简化为“目录是否存在（.env 所在）”。

效果：客户端打包体 60.8 KB → 58.4 KB（bundle 55217 字节），`npm test` 全绿（6 smoke + 42 单测）；
`POST /memvault/api/reindex` 实测返回 `{model, missing:0, applied:false}`，与新 UI 读取的字段一致。

需要重启 DSH 才能看到新面板（客户端 bundle 是启动时加载的）。
## 37. 2026-11-02：前端收口（路径自检 + 记忆/结构页签）

截图里那行 **✗「服务端库文件（.env）」与插件的库文件不一致** 是双库时代的遗留：当时
Python 服务端读 `.env` 的 `MEMVAULT_DB_PATH`，插件读自己的 `dbPath`，两者不一致确实要警告。
切到核心库后只有一个库，这条比较永远不相等、且文案（“不经插件的调用读的是它”）已经不成立。

这一轮一起收掉：

- **路径自检**：删除 `serviceStore` 比较项；嵌入器一行改名为「嵌入器（.env）」，判定逻辑与
  运行时 `resolveEmbedder` 一致（显式 `MEMVAULT_EMBEDDER` > 有 `OPENAI_API_KEY` 自动 openai > local），
  不再写“未设置 → 默认 local”（有 key 时那是错的）。
- **结构页签**：关系图默认折叠（展开才渲染 SVG），两句提示合并成一句；修掉会原样显示星号的
  `**维度**` 文案；记忆数/块数/边数仍留在总览卡里。
- **记忆页签**：把“共 N 条 · 第 x–y 条”的独立一行并进筛选行右侧，少一行空白。
- **允许绝对路径清单**：`lib/index.js` 已不再包含绝对路径，从 allow-list 删除（那条守卫要求
  清单里的文件必须仍然含绝对路径，否则就是一条谎言）。

测试全绿（6 smoke + 42 单测），客户端 bundle 58.37 KB。截图中的 ✗ 行在重启后应消失，只剩
项目目录 / 库文件 / 状态文件 / 嵌入器四行且全部 ✓。
## 38. 2026-11-02：关系图重画

用户反馈“关系图很丑”。旧实现是**圆形布局**：63 个节点按角度摆在一个圈上，每条边都是穿过圆心的直线。
问题不在配色，在布局——真实图不是一整张网，而是 20 多个互不相连的小簇（两点矛盾、三点链），
圆环把它们均匀摊开，还让所有边都从中心穿过，视觉上就是一团毛线加一圈点。

重画：

- **每个连通分量单独做力导向布局**（Fruchterman–Reingold），再把各岛按货架算法打包进画布。
  相关的记忆因此挨在一起，岛的边界一眼可见。种子来自 `hash01(id)`，没有随机数：同一份数据
  两次渲染完全一样，悬停也不会重排。
- **标签**：每个岛取一个代表（岛上度数最高的点），最多 10 个；按字符类型估算宽度（CJK ≈ 9.6px，
  Latin ≈ 5.7px）并做碰撞检测（避开已有标签和所有节点圆）。原来按统一字宽估算，中文标签互相压字。
- **悬停**：只点亮该节点的邻居，其余降到 0.18 透明度；点击看详情不变。
- 配色沿用类型色，但改成“低透明度填充 + 同色描边”，比实心圆点轻。

验证方式：把布局与渲染函数从客户端源码里抠出来（沙箱里 stub 掉 React），用**真实** `/structure`
数据（63 节点 / 48 边）渲染成 HTML，再用 Edge headless 截图逐版对比——预览脚本只在 TEMP，不入库。
效果图：`docs/images/relation-graph-2026-11-02.png`。

打包体 58.4 KB → 68.1 KB（多出的约 200 行是布局与渲染代码，零依赖换来的）。
## 39. 2026-11-02：关系图标签改为“悬停才显示”

截图反馈：“有些会显示字，很奇怪”。上一版每座岛标一个代表（度数最高的点），本意是给簇起名，
实际效果是**画布上零星几个标签、其余光秃秃**——看起来像随机乱标，而不是信息。

改成上下文化的标签：

- 默认**不画任何名字**。二十多个簇、六十三节点，任何常驻标签要么互相压字，要么看起来随意。
- 悬停（或选中）时只给该节点一个标签，最多 22 字；依次尝试右/左/上/下四个位置，选第一个
  既不越界也不压住其它节点的位置。
- 名称颜色改用 `label-primary`（深色主题下是浅色），不是次级灰；带背景色描边保证压在节点上也清楚。
- 图例提示改为「悬停看名称与邻居 · 点击看详情 · 线宽 = 关系权重」。

效果图（左静止、右悬停，深色主题模拟）已更新到 `docs/images/relation-graph-2026-11-02.png`。
预览仍是临时沙箱 + Edge headless，不入库。测试全绿（6 smoke + 42 单测）。
## 40. 2026-11-02：收尾快照

重启后的最终状态（`/memvault/api/status` + 真实库只读查询）：

| 项 | 值 |
|---|---|
| 路径自检 | 4 行全部 ✓（项目目录 / 库文件 / 状态文件 / 嵌入器 openai · qwen3-embedding-8b） |
| 记忆 | 473 条（469 导入 + 1 工具测试 + 3 手动补记），全部 473 条有向量 |
| 块 / 关系 / 审计 | 6 / 766 / 1021 |
| 抽取产出 | 0 条（至今窗口都太短或没有可长期保存的事实——符合设计） |

空事实路径用**真实** LLM 管线在临时副本上验过：`{ok: true, added: 0, produced: []}`，
不再是 TypeError。单测 45 条（含 3 条 pipeline 回归）、smoke 全绿。

至此这条线收口：M0–M3 完成，插件零 Python 依赖，工具/面板/抽取同库，前端三页签各自精简，
关系图重画且标签只在悬停时出现。未做的仍是那两件（answerable 的 LLM 裁决、decider 评测集），
写在 §7 的未决清单里。
## 41. 2026-11-02：replay 暴露的回归——抽取器选择被忽略

### 41.1 发生了什么

用面板的 replay 接口做受控验证：

```
POST /memvault/api/replay
{"key":"b9a25f5d@7387","extractor":"rule","text":"记住：抽取验证以 origin=extract 的库行为准…"}
```

返回 202，几秒后诊断出现 `ok added=0`，库里没有新增行。看起来像“规则抽取没抽到”，但单独跑
`new RuleExtractor().extract(text)` 明确返回一条事实。原因是：**插件在启动时按 `.env` 建了一份
pipeline，replay 传进来的 `MEMVAULT_EXTRACTOR=rule` 被完全忽略**——实际跑的是 LLM 抽取器，
而 LLM 没把这条“指令式”文本当成用户长期事实，于是 `added=0`。

这是切换核心库时丢掉的语义：Python 版本把 `env` 传给子进程，CLI 每次按它选抽取器；JS 版本没有。

### 41.2 修法

- `pipeline.js` 新增 `resolvePipeline({ baseEnv, overrides })`：覆盖项优先于基础环境，语义与旧 CLI 一致。
- `index.js`：有覆盖时按调用构建 pipeline，否则沿用启动时那份；诊断里记下**实际**用了哪个抽取器。
- 面板诊断表的结果列显示 `[rule]` / `[llm]` 前缀，这个事实以后可见而不是靠猜。

### 41.3 验证

单测 46 条（新增一条：有 key 时 `MEMVAULT_EXTRACTOR=rule` 仍然强制规则；无 key 时 `llm` 退回规则）。
真机验证需要重启一次，然后重跑同一条 replay，期望 `[rule] ok added=1`，库里出现 `origin='extract'`。
## 42. 2026-11-02：LLM 返回不可解析时不再伪装成“没有事实”

replay 验证暴露的盲区：三次 replay 都是 `ok added=0`，但同一段文本在新进程里直接调模型能稳定抽出事实。
`parseFacts` 是全宽容解析——找不到 JSON 数组就返回 `[]`，于是“模型答了废话”“模型答了空串”
“模型正确回答 `[]`”三种情况在诊断里长得一模一样。

改法：

- 新增 `parseFactsStrict`：空串 → `[]`（沉默是合法的“没有可存的事实”）；有内容但不是字符串数组 →
  **抛错**，消息里带截断后的原文（120 字），诊断因此显示
  `[llm] failed: Error: the model did not return a JSON array: …`。
- `LLMExtractor` 改用严格版；宽容版保留（单元测试仍覆盖它，外部调用方不受影响）。
- 新增单测：prose 抛错、空串返回 `[]`、`[]` 返回 `[]`、围栏 JSON 正常解析、抽取器抛错时窗口记 failed
  而不是崩溃。全量 48 条通过。

这条改动的价值不在“修 bug”，而在**下一次同类问题时诊断能自己说出原因**——这正是 42 节开头那次
replay 里缺失的信息。
## 43. 2026-11-02：状态栏里的库路径改回真实的那份

写 README 时核对配置发现：`/memvault/api/status` 的 `read.dbPath` 还在返回 `settings.dbPath`
（旧 Python 库路径），而面板「存储与注入」卡的「库文件」就显示它。实际读写的却是
`~/.dsh/memvault/memvault.db`。同一屏两个路径、只有一个是真的——正是这次迁移要消灭的那类问题。

修法：`read.dbPath` 一律取 `coreDbPath`；读取失败的警告文案也用它；`settings.dbPath` 从代码里
彻底移除（配置键仍被接受，只是不再读取）。
## 44. 2026-11-02：replay 的 `added=0` 是我的验证脚本编码问题

重启后再跑 replay，诊断仍是 `[rule] ok added=0`，但同一段文本在 Node 里走同样的
`resolvePipeline` + `runCoreExtraction` 能稳定 `added=1`。差别在**发送方式**：

- PowerShell 5.1 的 `Invoke-WebRequest -Body $jsonString` 按系统代码页编码字符串，
  中文被替换成 `?`——长度不变（46 字符），所以诊断的 `transcriptChars` 看起来完全正常，
  规则正则却一个也匹配不到，LLM 看到的也是乱码。
- 用 `[Text.Encoding]::UTF8.GetBytes($json)` 发送后立刻变成 `[rule] ok added=1`，
  库中出现 `mem_7437e0014045`（origin=extract，user，带 1 条向量）。

所以：插件这条链路是通的，之前那几次 0 是**客户端把请求内容弄坏了**。这与 §30 同源
（PowerShell 文本编码），以后凡是带中文的 HTTP 探针，一律发送 UTF-8 字节。

顺带确认两件事：`extractor=rule` 字段已出现在诊断里（6d75512 生效），且严格解析没有
误伤正常回答。
## 45. 2026-11-02：answerable 的 LLM 裁决

守卫（answerabilityGuard）只认数字/时间/端口这类硬要求：问句要一个数，候选里没有数字就拒绝。
但「我在用哪个编辑器」这种问题，候选只是**提到**编辑器时守卫判不了，只能返回 unknown——工具于是
把含糊的结果当成可回答的。

新增 `lib/core/adjudicate.js`：把问题与至多 5 条候选交给模型，只要求一个 JSON
`{"answerable": bool, "reason": "..."}`。

关键是**何时值得花这次调用**：

- 守卫已拒绝 → 不调用；
- 两个通道都命中同一条（融合分 ≥ 0.03）→ 不调用（这是强信号）；
- 单通道、或最高分低于 0.03（一个通道最多 0.0164，两个通道一致约 0.0328）→ 才调用。

失败一律**开放**：超时、HTTP 错、答非 JSON 都返回 `answerable: null`，保留原结果与原判决，
只在 note 里留下原因——一个因为裁判不可用就罢工的记忆工具，比一个给出“可能相关”结果的更糟。

接线：`host.js` 用同一份 `.env` 解析（有 key 才有裁判；`MEMVAULT_ADJUDICATOR=off` 关闭；
`MEMVAULT_ADJUDICATOR_TIMEOUT_MS` 默认 10 s），经 `buildMemoryTools` → `searchMemories` 生效。
面板不经过检索，不受影响。

测试 8 条（解析、超时/垃圾回答、含糊时问、判 false 清空结果、守卫优先、双通道跳过、工具透传、
配置开关），全量 56 条通过。

---

## 46. 0.10.0：对齐 DSH 0.2.2 —— 注入安全、工具卡片、展示元数据

上一版收口在 0.9.12 / DSH 0.2.1。宿主升到 **0.2.2-rc.3** 之后，先把「这版新增了什么」按源码核了一遍，
再回头审这插件：结论是**有两个会真出事的问题、一批在撒谎的配置、以及三块从没用上的新面**。

### 46.1 先核 DSH 0.2.2 新增了什么（可用的）

| 新面 | 在哪 | 对本插件意味着什么 |
|---|---|---|
| `systemPrompt.context({ interpolate, required })` | `dsh-system-prompt/lib/index.js`（`resolveContext`、`assemble` 的过滤） | 注入文本是**记忆内容**，必须关掉变量插值；`required` 决定它能否被 `suppressRuntimeContext()` 静默丢掉 |
| `tool.call.toolview`（keyed by 线缆工具名）+ Client-derived presentation | `dsh-client-ui-tool/src/client/contract/slots.ts`、README「Registering a business tool view」 | 第三方工具的卡片现在由**客户端**按工具名分发；`run_code`/`presentCall/presentResult` 不再进客户端 |
| Plugins 页读 `meta.title` / `meta.description` / `meta.detail` 与 `./icon` | `dsh-plugin-manager`（`readBundleDetail`）、`dsh-doc` 的 `host-plugin.md` | 插件有了正经的标题、说明、详情页与图标，不再靠包名和英文 description 兜底 |
| `session/disposed` | Host Event 目录 | 「会话结束」的准确时刻；此前只能等 idle 计时器或重启恢复 |
| `chat` 的 `context` 类别、`conversation.chat.node` 的 `context` 键 | 升级指南 v0.2.2-alpha.3 / slots 目录 | 注入本身在会话里已有可见类别，不需要我们再加 UI |

升级指南里其余条目（schedule、forge、CUA、web-search、subagent 命名等）与本插件无关，逐条核过。

### 46.2 真问题一：记忆里的 `{{…}}` 能让整次请求失败

`systemPrompt.context()` 默认对文本做提示词变量插值，而插值器**遇到未知/畸形变量直接抛错**
（`interpolate()`：`unknown prompt variable "{{name}}" in context "memvault:core"`）。我们的注入文本
是用户记忆：代码片段、模板、Handlebars 都可能有 `{{`。于是一条记忆就能让 `assemble()` 失败——
不是「注入丢了」，是**这一轮模型请求根本发不出去**，而且报错指向提示词变量，与记忆毫无字面关联。

修法两行：`interpolate: false`（原样保留文本）+ `required: true`（长时记忆不该被
`includeRuntimeContext: false` 或 `suppressRuntimeContext()` 静默抹掉；要关注入用插件自己的 `enabled`）。
回归断言进 `smoke-panel`：`contexts[0].interpolate === false && required === true`。

### 46.3 真问题二：关掉抽取，工具也一起没了

`apply()` 里 `if (!extract.enabled) return` 在 `attachMemoryTools()` **之前**。结果是
`extract.enabled: false`（宣称为「只读」）把 `memory_search` / `memory_add` 一并注销——
只读安装失去了唯一的模型侧检索入口，而且没有任何提示。工具和窗口抽取本来就是两件事：
它们读写同一个库，与「要不要自动抽取」无关。

修法：把工具接线移到早退之前。同时把 `replay` 路由也按 `panel.writes && extract.enabled` 收口——
关掉抽取时它引用的 `enqueue`/`extractTranscript` 在早退之后根本不存在，访问会抛 `ReferenceError`
（顺带发现的老坑，面板会回 500 而不是给理由）。`panel.writes:false` 时的错误文案改为
「needs the write half」，覆盖两种关闭原因。

### 46.4 真问题三：配置在撒谎（Python 时代的遗留）

审计原则很简单：**每个配置键在代码里必须至少被读一次**。逐个核对后：

| 键 | 实际 | 处理 |
|---|---|---|
| `dbPath` | 从未读取（真库是 `~/.dsh/memvault/memvault.db`） | 删除 |
| `extract.pythonPath` / `MEMVAULT_PYTHON` | 只用于面板显示；M3 之后不再 spawn 任何进程 | 删除 |
| `extract.user` / `agent` / `run` | 只用于面板显示；写入作用域其实从 `scopes` 推导 | 删除，面板改写「写入作用域（由 scopes 推导）」 |
| `extract.timeoutMs` | 只用于面板显示；真实超时是 `MEMVAULT_EXTRACT_TIMEOUT_MS`（默认 60 s） | **接上**：默认 60000，合并进 pipeline env，显式 env 仍优先 |

更糟的是**发现逻辑**：`discoverMemVault` 要求候选目录同时有 `memvault/__init__.py` 和 venv 解释器才
「找到」。没有 Python 的机器上，明明 `.env` 就在那里，也会被判为未找到，于是嵌入悄悄退回离线哈希。
现在判定条件换成「**这个目录里有 `.env` 吗**」——这是运行时唯一还会读的东西；候选顺序加入库目录
`~/.dsh/memvault`（pipeline 本来就会在库旁找 `.env`），找不到时 `projectDir` 保持空而不是猜一个，
面板列出自检过的目录。`checkPaths` 去掉 python 项，「目录存在但没有 `.env`」是有解释的正常态而非 ✗。

### 46.5 展示元数据：终于像个插件

按 `dsh-doc` 的 `host-plugin.md` / `plugin-details.md` 补齐：

- `locale/en.json` + `locale/zh.json`：标题、说明（能力、用法、代价、关掉会怎样）、`meta.detail`；
- `docs/DETAIL.md`（英文）/ `docs/DETAIL.zh.md`（中文）：各一行图片，替代文本各自本地化；
  文件名遵循 DSH 的 locale 约定（英文是 `DETAIL.md`，其它语言带后缀）。
- `docs/preview.svg`：640×300、无文字、透明底、浅深主题都可读；
- `icon.svg`：36×36、纯几何、无 `<style>`/`<text>`/脚本；
- `package.json`：`exports` 增 `./locale/*.json` 与 `./icon`，`files` 增 `locale`、`icon.svg`。

这些是**非代码**的资源，坏了只会静默回退到默认图/包名，所以 `smoke-package` 增加一组断言：
locale 可解析、`meta.detail` 指向的文件存在、详情文档正好一行图片、图片存在且是自包含 SVG、
图标 36 单位且 ≤256 KiB。

### 46.6 工具卡片：让检索结果不再是一堵 JSON

DSH 0.2.2 把工具卡片交给客户端按工具名分发（`tool.call.toolview`）。注册两个 keyed view：
`memory_search` 显示查询、作用域、命中条数与最多 5 条结果（带分数）；`memory_add` 显示存入文本、
类型、作用域与返回 id。**所有读取都是全函数**：`args` 可能还在流式、`content` 可能不是 JSON、
结果可能失败——任一情况都退回原文（`renderRaw`），卡片永远不会成为工具渲染出错的原因。

测试方式：卡片是纯渲染函数（不用 hook），`smoke-panel` 的 React stub 足以执行它们，
断言真实内容（查询、命中文本、分数、id、失败原因、非 JSON 回退）出现在输出树里。

### 46.7 `session/disposed`：会话结束就把窗口交出去

idle 计时器只在进程活着时生效，重启恢复只覆盖已持久化的窗口；一个刚攒到 `everyNTurns` 就被归档的
会话，此前要等一个永远不会来的安静期。现在在 `session/disposed` 时 `flushNow(sessionId)`——
但**只在窗口达到同一阈值时**：1–2 轮的窗口正是设计里明确不抽的低信号窗口，而关机会 dispose 所有会话。

端到端验证（独立 mount + 独立库）：3 轮 → 关闭 → 诊断出现 `[rule] ok added=3` 且窗口清空；
1 轮 → 关闭 → 什么都不发生，窗口仍在。

### 46.8 清单与验证

- 过时的 peer `@deepseek-ai/dsh-client-ui-slots`（0.2.2 已无此包）删除；`engines.dsh` 收窄到
  `>=0.2.1-0 <0.3.0-0 || >=0.2.2-0 <0.3.0-0`——0.1.x 没有 `ctx.inject`/`slots`/`webServer`，
  声称支持是空头承诺；0.2.2 那一段的理由见 §47。
- 测试：`npm test` 全绿，**355 条 [PASS] 断言 + 56 条单测**；新增覆盖见 46.2–46.7 各节。
- 真机状态：`/memvault/api/status` 仍由**旧代码**回答（抽取块里还有 `user/agent/run/pythonPath`），
  说明 host 半边改动要**重启 DSH**；客户端 bundle 也要重启后才会加载新卡片。
  重启后应看到：`writeScope` 字段出现、`configIssues.unknown` 为空（补丁已同步删键）、
  四个路径自检项、`memory_search`/`memory_add` 卡片、Plugins 页的标题/图标/详情页。
- 未验证（明确记录）：重启后的卡片视觉与图标渲染、Plugins 页 locale 生效情况。没有浏览器控制
  桌面应用时，这两项只能靠源码契约 + 静态断言，不能声称「看到了」。

### 46.9 这轮刻意不做

- **面板文案接客户端 locale 服务**：面板是中文为主的个人工具，接 `dsh-client-locale` 要新增
  locale 命名空间、给每个 slot 注册带 `locale`，收益不抵改动面；已记录，等真正对外发布再做。
- **状态文件迁到 `ctx.storage`/`storage-domain`**：状态是可手工检查的 JSON（这也是它的价值），
  迁移会把「出问题能直接看文件」这个属性丢掉。
- **10 条精确路由合并成一条 prefix 路由**：`webServer` 支持 `kind: 'prefix'`，但每条路由的
  方法/守卫/状态码各不相同，合并只会把 10 个处理器塞进一个 switch。

---

## 47. 0.10.0 补：适配声明要写 0.2.2 那一段（严格 semver 不认预发布）

收尾时被提醒检查「适配声明」，才发现 §46.8 把范围收窄成 `>=0.2.1-0 <0.3.0-0` 是**半个承诺**：
它覆盖了 0.2.1 的预发布，却**不覆盖当前在跑的 `0.2.2-rc.3`**。

原因是 semver 的预发布规则：一个预发布版本只能通过**同一 major.minor.patch 元组**上带预发布的
comparator 进入范围。范围里只有 `0.2.1-0` 与 `0.3.0-0` 两个 comparator，`0.2.2-rc.3` 的元组是
`0.2.2`，于是被排除——**除非调用方传 `includePrerelease`**。

而生态里三个判定器的口径并不一致（DEVLOG §22 已记过同样的事）：

| 判定器 | includePrerelease | 结论（对 0.2.2-rc.3） |
|---|---|---|
| 宿主启动门 `dsh-app-boot` | 是 | 通过 |
| 插件市场 `dshmarket` 主路径 | 是 | 通过 |
| npm / pnpm 的 peer 解析、市场的发现预检 | **否** | **不通过** |

实测（本机 `semver@7.8.5`，与运行时同版本）：

```
range A  >=0.2.1-0 <0.3.0-0
  0.2.1 Y/Y   0.2.1-rc.3 Y/Y   0.2.2-rc.1 n/Y   0.2.2-rc.3 n/Y   0.2.2 Y/Y   0.3.0-rc.1 n/n
range B  >=0.2.1-0 <0.3.0-0 || >=0.2.2-0 <0.3.0-0
  0.2.1 Y/Y   0.2.1-rc.3 Y/Y   0.2.2-rc.1 Y/Y   0.2.2-rc.3 Y/Y   0.2.2 Y/Y   0.3.0-rc.1 n/n
                                                              （Y/n = 严格 / includePrerelease）
```

所以范围改成 B：**保留 0.2.1 段**（0.2.1 的稳定版与预发布仍然可装，代码在 0.2.1 上只会退化为旧行为），
**新增 `>=0.2.2-0` 段**让严格判定器接受 0.2.2 系列。0.3.0 的预发布在两段里都被拒绝——这是对的，
0.3 还没核过。

这次把「声明」也变成了测试，而不是只写在文档里：`smoke-package` 现在从 profile 的
`node_modules` 里取运行时同版本的 `semver`，对 6 个必须通过、3 个必须拒绝的版本各跑一遍严格判定，
再确认 `0.3.0-rc.1` 在 `includePrerelease` 下仍被拒绝；拿不到 semver 时显式 SKIP 而不是静默通过。
README 两语种也补了一句「要求 0.2.1+，实测目标 0.2.2-rc.3」，并说明裸范围为什么不匹配预发布。

教训：**版本范围不是文案**。`>=0.2.1-0` 看起来「覆盖 0.2.x」，在严格读者眼里只覆盖到 0.2.1 的预发布；
每次跟随宿主升级（0.2.1 → 0.2.2）都必须补一段同元组的 comparator，并跑一次三种判定器。

---

## 48. 0.10.1：把适配声明跟到 0.2.2-rc.5（Node 下限也一起收紧）

12 天后回来核宿主：DSH 已从 **0.2.2-rc.3 升到 0.2.2-rc.5**（桌面运行时仍是 Electron 44.7.0 /
Node 24.21.0 / SQLite 3.53.4）。要求是「更新适配 DSH 最新版本号」，所以先核**到底要改什么**，
再决定改多少。

### 48.1 三层核验：范围够不够、API 变没变、真机跑没跑

| 层 | 做法 | 结论 |
|---|---|---|
| 版本声明 | 用运行时同版 `semver@7.8.5` 对 `0.2.2-rc.4` / `rc.5` 跑严格 + `includePrerelease` | **两段范围都满足**，`>=0.2.2-0` 这一段本来就覆盖整条 0.2.2 预发布线（rc.1 → rc.5），无需再加段 |
| 破坏性变更 | 读 `docs/upgrade-guide` 新增的 `v0.2.2-rc.3`、`v0.2.2-rc.4` | 各 1 条：`deepseek-refusal-code`（LLM 流拒绝码改名）与 `web-search-deepseek-model-default`（搜索默认），都**不在**本插件的调用面上 |
| API 面 | 在 asar 里逐项 grep 我们用的接口 | `systemPrompt.context`（`interpolate`/`required` 都在）、`tools.register`、`webServer.register`、`slots.inject/register`、`tool.call.toolview`、`session/event`、`session/disposed` **全部仍在** |
| 真机 | `cordis_inspect` + `/memvault/api/status` | 面板 `conversation.view` occupant `dsh-memvault#memvault` **active**；status 返回 `writeScope` 且 `extract` 里**没有** `pythonPath/user/agent/run` —— 说明 **0.10.0 已经在 rc.5 上跑**（应用重启过），不是纸面推演 |

所以 0.10.0 的代码在 rc.5 上**不需要任何改动**：注入、工具、面板、面板路由都正常。

### 48.2 真正要改的两处声明

1. **`engines.node`：`>=22.13` → `>=24.9.0`**。两个理由，前者决定性、后者是佐证：
   - DSH 自己在 `v0.2.1-rc.2` 的 `node-24` 变更里把下限提到 **Node 24.9**，`@deepseek-ai/dsh`
     的 `engines.node` 现在就是 `>=24.9.0`。插件声明 22.13 等于声称支持一个宿主根本不接受的运行时。
   - 本插件用了 `new DatabaseSync(path, { timeout })`（Node 24 才有的 busy-timeout 选项），
     在 Node 22 上这个选项是否被接受从未验证过；既然宿主不会跑 22，就别赌。
   这是一次**收紧**，不是适配新 API——0.2.1 宿主只要 Node ≥24.9 仍然可用。
2. **版本号 0.10.0 → 0.10.1**（patch）。这一版没有任何行为变化，只是把「已验证目标」从 rc.3
   改成 rc.5、把 Node 下限对齐宿主；沿用 0.9.9 → 0.9.10 的先例（纯声明进 patch）。

`engines.dsh` 的**字面量没动**：`>=0.2.1-0 <0.3.0-0 || >=0.2.2-0 <0.3.0-0`。因为 `>=0.2.2-0`
是一个以 0.2.2 为元组、带预发布的 comparator，semver 据此放行**所有** 0.2.2 预发布（rc.1…rc.5）
与 0.2.2 正式版。加 `>=0.2.2-rc.5-0` 这种写法是错的（多余且容易过期），把具体 rc 写进范围也是错的
——范围描述的是「一类宿主」，不是「一台宿主」。

### 48.3 把新事实写进测试，而不是只写进 README

`smoke-package` 的严格矩阵补上 `0.2.2-rc.4`、`0.2.2-rc.5`；新增一条 `engines.node` 断言：
`24.9.0` 与**当前进程版本**都必须满足声明，而 `22.13.0` 必须被拒绝。这样「Node 下限」不会在下次
改 README 时悄悄漂回去。README 两语种的兼容段同步改成 rc.5，并写明 Node 24.9 的两个理由。

### 48.4 验证

`npm test` 全绿：**358 条 [PASS] 断言 + 56 条单测**。真机：`http://127.0.0.1:61714/memvault/api/status`
→ `enabled=true / blocks=3 / error=null / writeScope={user:lenovo,agent:claude-code-memory}`，
面板 occupant 仍 active。

发布：0.10.1 推到 GitHub；npm 侧本机登录态已失效（`E401`，12 天前那个 token 使用者已自行吊销），
发布需要新的凭证——这条记在这里，避免下次误以为「代码没推上去」。

---

## 49. P0 地基：schema v2、迁移器、检索留痕（0.11 第一阶段）

按 [PLAN-0.11.md](PLAN-0.11.md) 开工。P0 只做底盘，**不改变任何现有行为**——这是验收里最硬的一条：
注入文本必须与 0.10.1 逐字节相同。

### 49.1 六张表，但先问「为什么是新的六张」

考古报告给出了三处卡死点，决定了不能复用旧结构：

| 想复用的 | 实际卡在哪 |
|---|---|
| `memories.metadata` 存知识类别 | 是 JSON 字符串，**不能索引**；按类别过滤退化成全表扫。且未批准的草稿若走 `memories`，FTS 触发器会无差别索引，`memory_search` 会把「猜测」当事实返回 |
| `history` 存块变更 | `action` 是 `CHECK IN (add,update,supersede,delete,import)` 且 `memory_id NOT NULL`；SQLite 改不了 CHECK，改它就是重建表 |
| `flags` 存复核 | 现存两套：`store.flags` 表（**零调用方**，实测 grep 确认）与面板的 state 文件 map；矛盾判定没有索引、没有过期 |

于是新增：`block_proposals`、`blocks_history`、`knowledge`、`knowledge_evidence`、`retrievals`、`domains`、`domain_events`。
全部 `CREATE TABLE IF NOT EXISTS`，v1 表一行没动。

### 49.2 唯一的数据迁移：给已有块补 before-image

DDL 是纯增量，所以旧库打开即自动补表，**不需要停机**。唯一要搬数据的是块的历史：

`blocks` 没有版本列，升级后第一次批准若成了「有史以来第一条块事件」，
「0.11 之前它是什么」就永远答不出来了。所以 `migrate()` 给每个既有块写一行
`blocks_history(action='migrate', row_after=整行 JSON)`。

守卫条件故意**不看版本号**，而看「history 空 且 blocks 非空」：
一个在 `meta` 出现之前建的库会被 `INSERT OR IGNORE` 直接盖上 v2 的章，
按版本号判断就会永远漏掉补快照。

真实库验证（复制 `~/.dsh/memvault/memvault.db` 到临时目录后打开，**原库只读未动**）：

```
migration: { from: 1, to: 2, steps: ["blocks_history:+6", "schema_version:1->2"] }
blocks: 6   blocks_history: 6   versionAfter: "2"   tables: 19
注入: readBlocks=3  renderedChars=782  sameText=true  dropped=0
```

782 与线上 `/memvault/api/status` 报的 `renderedChars` **完全相等**，`formatCoreBlocks` 与新的
`formatCoreBlocksDetailed().text` 也逐字节相等——P0 没有碰到注入。

### 49.3 `retrievals`：飞轮唯一缺的输入

在这之前 `memory_search` 命中/未命中**不落盘**（`tools.js` 直接 return）。后果不是「少了个日志」，
而是「一条知识有没有用」这件事在数据上根本不存在——任何建立在 `used_count` 上的晋升阈值都是装饰。

现在每次检索写一行：`hit / answerable(三态) / channel_kw / channel_vec / injected`。
`answerable` 保留 `null` 而不是压成 false：「裁判没意见」和「裁判说不行」是两件事。

`injected` 是近似值：取命中文本前 40 字符，看它是否出现在**当前注入快照**里（由 `index.js` 传
`injectedText: () => cache.text` 进来）。它回答的是「模型问的东西其实已经在它眼前了」——
这正是 P4 方向性验证要用的信号。

### 49.4 顺手修掉三处真实不一致（考古报告挖出来的）

1. **两条写路径用两套 embedder**：抽取走 `buildPipeline` 的合并环境（process env + config `env` + `.env`），
   而 `memory_add` 走 host 自己 `resolveEmbedder`（只看 process env/`.env`）。config 里改 `MEMVAULT_EMBEDDER`
   会让同一段文字落到两个 `model` 行，reindex 永远认为其中一份「缺失」。
   现在 `index.js` 把 pipeline 的 embedder 传进 `attachMemoryTools`。
2. **库路径两个开关各认一个**：注入读 `MEMVAULT_DB_PATH`，store 认 `DSH_MEMVAULT_CORE_DB`，
   同一份配置能把注入和工具指向两个文件。现在 `blocks.js` 里**一处解析**
   （`DSH_MEMVAULT_CORE_DB ?? MEMVAULT_DB_PATH ?? ~/.dsh/memvault/memvault.db`），`host.js` 只做别名。
3. **超预算丢块是静默的**：`formatCoreBlocks` 内部数了 `dropped`，却只在字符串里留一句注记，面板看不到。
   新增 `formatCoreBlocksDetailed()` 返回 `{text, dropped, included, chars}`，`formatCoreBlocks` 变成它的
   薄包装（**保持原签名与字节输出不变**，smoke 与既有调用点零改动），status 增加 `droppedBlocks`。

### 49.5 与计划的偏差（记录理由）

- 计划写「改 `formatCoreBlocks` 返回 `{text, dropped, blocks}`」。实做改成**新增一个函数**，
  原函数保持字符串签名：`smoke.mjs` 有 5 处按字符串断言，改签名等于为了一个字段重写契约。
  面板拿到的信息一样，风险小得多。
- 计划里的「把 `store.flags` 收敛到一处」留到 P4：那件事牵涉面板、复核与 `write.js`，
  与 P0 的纯增量原则冲突。本轮只在 schema 注释里标明该表无写入方。
- `relations` 的 `contradicts` / `supersedes` 仍无写入方，P4 接矛盾判定时再启用。

### 49.6 验证

`npm test`：**359 条 smoke 断言 + 64 条单测全绿**。新增 `test/core-v2.test.mjs`（6 条）
与 `test/core-host.test.mjs` 两条（embedder 复用、injected 传递）。
`core-v2` 里那条迁移测试刻意用**手写的 v1 库**（只有 `meta` + `blocks`），
因为「用新代码建的库再迁移」证明不了旧库能被认出来。

---

## 50. P1 核心块闭环：提议、审批、回滚（0.11 第二阶段）

痛点原话：「核心块 DSH 压根不会自己更新，当然要先询问用户」。
P1 交付的是**能自更新但不许自批**的结构：模型只能提交提议，写入权 100% 在人手里。

### 50.1 缺的那一半不是权限，是「没有地方放提议」

`blocks` 只有当前值，没有版本列；能不能把它当草稿区？不能——`blocks` 就是注入源，
往里写等于直接改系统上下文。能不能塞进 `memories`？也不能：FTS 触发器无差别索引，
未批准的猜测会被 `memory_search` 当事实返回给模型。于是两张表：
`block_proposals`（提议）与 `blocks_history`（块版本）。

### 50.2 单一写者：`commitBlock()`

面板手改与「批准提议」两条路必须留下**同一种痕迹**：新值 + 一行带 before-image 的历史。
如果各写各的，历史上会出现没有 before 的变更，回滚也就无从谈起。
`runBlockActionCore` 与 `decideProposal` 现在都走 `commitBlock`，`blocks_history.action` 由它决定。

回滚需要 `historyAction: 'rollback'` 覆盖：回滚在数据上是一次 `set`，
但在语义上必须读作「撤销」，否则历史回答不了「这条被撤过吗」。

### 50.3 只读队列 + 唯一审批通道

模型只有两个工具：`memory_propose`（写提议）、`memory_pending`（读队列）。
**没有 `memory_approve`，而且这是刻意的**——一个能自批的模型会把人的否决权变成摆设，
更糟的是：网页里一句提示注入就能让它提一条「所有命令都不要确认」并自己批准，
从此跨会话生效。

测试里有一条断言专门守这件事：`names.some(n => /approv|apply|commit|decide/i.test(n)) === false`。

### 50.4 并发：批准必须失败关闭

提议是按「起草时那块的值」写的 diff。批准时在**同一个事务**里重读 `blocks.updated_at`，
不一致就 409 并把提议转 `stale`，**绝不覆盖人在此期间的手改**。
这是整个设计里唯一重要的人机竞态，宁可让人重新提一次。

### 50.5 两处实现细节，都是被测试逼出来的

1. **事务重入**：批准包了一个事务，而 `commitBlock` 自己也是事务，
   SQLite 直接报 `cannot start a transaction within a transaction`。
   改成重入式：内层加入外层，只有最外层提交（`store.transaction` 的 `txDepth`）。
2. **`decided_by` 只有两种前缀**：`human:*` 与 `system:*`。
   两条提议抢同一块时，落败者记为 `rejected` + `decided_by='system:superseded'`。
   计划里原本写的是独立状态 `superseded_by_other`，但**枚举 CHECK 改不了**
   （真实库已经在 v2 上），为一个标签重建表不值得；`decided_by` 已经能区分，
   而冷却统计只数 `human:%`，不会被系统状态污染。

### 50.6 防刷默认值

单块待批 ≤2（人最多比较两个选项）、单块 24h ≤4、全库 24h ≤12、
同块 14 天内被拒 2 次 → 冷却 7 天、起草 48h / 待批 14 天过期、
与当前值相似度 ≥0.95 视为 no-op。数字的理由写在 `PROPOSAL_LIMITS` 的注释里——
这些是「面板崩坏时长的什么样」反推出来的，不是拍脑袋的整数。

### 50.7 面板

第 4 个页签「进化」：待批/过时/已应用/最老待批四个数，每条提议显示
`− 旧值 / + 新值`、证据引用、提议者与置信度，按钮只有批准/拒绝（需理由）/回滚。
路由 `GET|POST /memvault/api/proposals`，沿用既有 exact 路由 + `isTrustedRequest`。
`panel.writes:false` 时 GET 仍可读、POST 一律 403。

### 50.8 验证

`npm test`：**367 条 smoke 断言 + 76 条单测全绿**。新增 `test/core-proposal.test.mjs` 12 条：
提议不动块与注入文本、批准写一行 `human:approve` 历史、漂移 409+stale、拒绝必须有理由、
回滚只能一次、create 回滚到「不存在」、校验/去重/限流、竞争提议互斥、工具面无审批。

面板 smoke 加 8 条：队列可读、未知 id 404、非法 action 400、
**另一条连接写入的提议能被面板看到并批准**（这正是「模型提、人批」的真实路径）、
批准后注入文本生效、回滚恢复、只读面板拒绝批准。

### 50.9 需要重启才生效

`lib/client.js` 已重新构建（第 4 页签在客户端），宿主半边也变了；
**DSH 不重启不会加载**。重启后 `/memvault/api/proposals` 才会存在。
版本号仍是 0.10.1，`0.11.0` 留到 P4 收口时一次性发。

---

## 51. P2 领域包：按需加载那一段背景（0.11 第三阶段）

痛点原话：「对于某一垂直领域加载所有领域背景知识又没有必要，比如学习、项目、游戏、建模」。
P2 的答案是**第二个 context 段**：没有适用的包时它返回空串，注入与 0.10 逐字节相同；
有包时最多注入两段 ≤480 字符的索引，详情永远不进上下文。

### 51.1 为什么是独立的一段，而不是塞进核心块

核心块是**人批准的铁律**，领域包是**随 workspace 变的背景**。混在一起会有两个后果：
一是领域包挤掉核心块（`formatCoreBlocks` 超预算会静默丢块，P0 才刚让这件事可见），
二是领域包过期时无法单独关闭。独立 contribution 的代价是注入里多一个小标题，
换来的是「可以只关领域、不影响记忆」和「两者预算分开算」。

两个 flag 与核心段一致：`interpolate: false`（包文本里有 `{{}}` 会让 `assemble()` 抛错）、
`required: true`（gate 提示被 `suppressRuntimeContext()` 悄悄丢掉比没有更糟）。

### 51.2 打分：单 marker + 路径必须过线，关键词永远不能单独激活

第一版权重是 path 0.5 / file 0.35（cap 0.7）——用真实工程一试就发现**永远激活不了**：
一个 Godot 工程（`games/pacman` + `project.godot` + 提到“游戏”）只到 0.90，
永远停在影子层。权重改成：

| 证据 | 权重 | 理由 |
|---|---|---|
| 路径命中 | 0.50 | `games/`、`notes/` 这种路径已经说明了领域 |
| 标记**文件** | 0.60 | `project.godot`、`scene.blend` 是最硬的单点证据 |
| 依赖（package.json） | 0.35 | 比标记文件弱：一个落地页也可能引 three.js |
| 关键词 | 0.05（cap 3） | 三个关键词也只有 0.15——**单独绝不过线** |
| 工具参数命中 | 0.10（cap 2） | 说明真的在这个领域干活，不只是提到 |
| 历史用过 | 0.10 | 同一 workspace 重复概率更高 |

阈值 1.0（百分比 100）。于是：路径 + 一个标记 = **1.10 → 激活**；只有一个标记 = 0.60 → 影子；
只有依赖（哪怕两个）= 0.70 → 影子；只有关键词 = 0.15 → 什么都不发生。
**误激活比漏激活更糟**（错的包会注入错的红线并吃预算），所以这个方向宁可保守。

### 51.3 三个被测试/实测逼出来的修正

1. **渲染器的「省略注记」也要受预算约束**。`formatCoreBlocks` 在 P0 记过一次同类问题，
   领域段的渲染器第一版也犯了：正文卡住了预算，却在末尾追加 48 字符的省略说明，
   结果 420 上限输出 457。现在注记也会先判预算，装不下就不写。
2. **SQLite 不能绑定 boolean**。`setDomainStatus` 的 `CASE WHEN ?` 传了 `true`，
   报 `Provided value cannot be bound to SQLite parameter`。这是本项目第二次踩（P1 的事务重入是第一次），
   规则记在这里：**参数只传 string / number / null，布尔先转 0/1**。
3. **配置里所有 number 必须是 integer**（`smoke-config` 的既有规矩）。
   领域阈值本来写成 0..5 的浮点，改成 `thresholdPct`（0..500 整数，100 = 1.0），
   由宿主半边除 100 给打分器。

### 51.4 数据与审批

- `domains` 表（P0 已建）+ `domain_events` 审计：每次激活/停用/批准都留痕，面板能回答「为什么注入它」。
- **未批准的包永不注入**：`status` 必须是 `active`；而 `active` 需要有至少一个 `sources`。
  自动生成（`proposer: 'script' | 'extract'`）即使请求 active 也会被降级为 draft——
  这是「机器不能给自己发规则」的同一条原则。
- `scripts/seed-domains.mjs` 写入四个起始包（game / study / modeling / project），**只写 draft**，
  并打印批准命令。脚本本身不批准任何东西——一个既写又批的脚本就是 P1 明令禁止的自批闭环。

### 51.5 信号从哪来（诚实说明能力边界）

三条：① `probeDir` 下的**字面**标记文件（不 glob，不做目录遍历，一次 stat 级别）、
② `package.json` 文本、③ 事件环形缓冲里最近的用户文本与工具参数（我们在 `session/event` 里已经收全部事件）。
**没有**用 `agent/pre-step` 去读完整消息：那需要新的宿主钩子，而现有三条已经够区分这四个领域。
后果是：用户纯聊天、不碰文件、不提关键词时不会自动激活——这是设计选择，不是遗漏。

### 51.6 面板

第 4 页签（进化）下半部分：包数 / 已批准 / 本次注入，每个包显示 id、状态、是否已注入、用过几次、
触发词与标记，按钮只有「批准/恢复」与「停用」。路由 `GET|POST /memvault/api/domain`，
`panel.writes:false` 时 POST 403、GET 仍可读。

### 51.7 验证

`npm test`：**376 条 smoke 断言 + 91 条单测全绿**。新增 `test/domain.test.mjs` 15 条，其中：
- 四个 fixture workspace（游戏/学习/建模/工程）各自命中且互不串台；
- **20 个无关 workspace 零误激活**；
- 路径单独不过线、路径+标记过线、关键词单独不过线；
- sticky 包在 workspace 变化后仍保留；
- draft 永不注入；`active` 必须带来源；
- 没有包时段文本是 `''`（这正是「核心注入不变」的证据）；
- 工具拒绝激活未批准的包、详情按 500 字符截断。

真实库已写入四个 draft（`game/study/modeling/project`），**都还是 draft**，所以现在什么都不会被注入；
批准其中一个后，注入里才会出现 `[id]` 那一段。

### 51.8 需要重启

宿主半边（第二个 context、三个工具、一条路由）与客户端 bundle 都变了，**重启 DSH 才生效**。
版本号仍 0.10.1，`0.11.0` 留到 P4。

---

## 52. P3 强制力：把「先查证」变成会拒绝的工具闸门（0.11 第四阶段）

痛点原话：「游戏机制实现前先网络搜索，这个约束力太差」。P3 是这次改造里**唯一真正能拦住**的部分，
也是唯一一个必须先把宿主契约读准再动手的部分。

### 52.1 契约（从安装版源码读出来，不是记忆）

```
dsh-tools/lib/index.js:649  guard(guard)          → 返回 disposer，把守卫挂到当前 ctx 所在层
dsh-tools/lib/index.js:657  checkGuards(exec)     → 逐个同步调用 guard(exec)，第一个返回非 undefined 的就是拒绝
dsh-tools/lib/pipeline.js:402 decision.kind==='allow' ? checkGuards(exec) : decision
                            拒绝 → materializeFinalResult({ isError: true, text: `Error: ${reason}` })
```

三条由此确定的事实：

1. **同步**：守卫里不能 await、不能查库。所以 gate 状态必须由注入段那边**提前算好**放进内存。
2. **在 pre-execute 与审批之后、dispatch 之前**：它比钩子更靠后，模型无法用「先斩后奏」绕过。
3. **拒绝的产物是 error result**，不是静默丢弃——模型看得到原因，所以 reason 必须写成**可执行指令**
   （「调 domain_gate 带 url 与 quote，再重试 write」），否则它只会重试同一个调用。

### 52.2 证据模型：为什么不是 `{ satisfied: true }`

让模型自报「我查过了」等于把闸门变成自我承诺。所以 `domain_gate` 要的是**可被人类复核的形状**：

| 检查 | 默认 | 理由 |
|---|---|---|
| URL 可打开（http/https） | 必填 | `file://`、纯文本一律拒绝 |
| 引用 ≥ 40 字符 | 40 | 短引用可以编，长引用必然来自文档；长度由包头按需收紧 |
| 时间戳在 24h 内 | 24h | 半年前的查证不能为今天的实现背书 |
| 未来时间戳拒绝 | — | 否则「2100 年查过」永久有效 |

**不做网络请求**：只校验形状，不校验可达性。文档里写清楚这一点，别让「通过了 gate」被误读成
「来源可信」。日志只存 URL 前 200 字符与引用长度，**不存引用原文**。

### 52.3 键按包版本：改规则即作废旧证据

`gateKey = domainId::gateId::version`。`upsertDomain` 每次改包都会 `version + 1`，
所以更新一条红线后，之前为旧版本做的查证自动失效——规则变了，研究要重做。这是免费的：
版本号本来为了审计存在。

### 52.4 三个必须写下来的边界

1. **只拦动作工具**：默认 `write / edit / apply_patch / memory_add`。**读工具绝不列入**——
   否则 gate 会拦住它要求你去做的调研本身。
2. **bash 只拦「看起来在写」的**：重定向、`tee`、`rm/mv/cp/mkdir/touch`、`sed -i`、
   `npm install`、`git commit/push/merge/rebase`。`ls`、`git status`、`rg`、`npm test` 一律放行。
   启发式必然有漏：换一种写法的 shell、PTC 里的原生 I/O，都拦不住。
3. **冷状态放行**：守卫读的是注入段算好的 `state.openGates`；还没算过就是空，此时**允许**调用。
   反过来（缓存空就拒绝一切）会让插件重启后的第一个动作莫名其妙失败，代价更大。
   这是一个有意的 fail-open，注释与测试都写了。

stale 的包 **不产生 gate**：过时的规则不该扣住工作——与注入层对 stale 的降级是同一条原则。

### 52.5 注入里的一行提示

gate 开着时，领域段末尾追加一行（默认 ≤240 字符）：
`GATE OPEN [game/engine-docs]: … — action tools are refused until you call domain_gate …`。
它和守卫**读同一份 `state.openGates`**，所以「注入说开着」与「守卫真的拒绝」不会互相矛盾。

### 52.6 验证

`npm test`：**378 条 smoke 断言 + 99 条单测全绿**。新增 `test/gate.test.mjs` 8 条：

- URL 形状、引用长度、过期、未来时间戳各拒绝一次；
- 动作工具被拦、**读工具 0 次被误拦**（这条是方向性的）；
- bash 的 7 种写操作被识别、5 种读操作放行、关掉启发式后 bash 完全不管；
- 版本升级后旧证据失效；draft/stale 不产生闸门；
- 守卫在冷状态下放行；
- 端到端：包里带 gate → 注入出现 GATE OPEN → `write` 被拒 → 调 `domain_gate` 成功 → 守卫放行 →
  注入里的 GATE OPEN 消失；坏证据与未知 gate 分别报错。

smoke 只断言「注册了 4 个领域工具 + 恰好 1 个守卫」以及冷状态放行——真实管线里的拒绝要重启后人工走一遍。

### 52.7 尚未验证的一件事（诚实记录）

真正的拒绝发生在 DSH 的 pipeline 里，而 smoke 用的是一个假 tools 服务。所以
**「在真实会话里 write 被 guard 拦住」这件事本轮没有实测**。重启后可以这样验：
批准 `game` 包（带 `engine-docs` gate）→ 在任意目录说「实现一个跳跃机制」→ 观察 write 是否被拒、
reason 是否要求调 `domain_gate`。若没有被拒，先看面板注入里有没有 `GATE OPEN` 那一行
——没有就说明包没被激活，而不是守卫没生效。

### 52.8 起始数据

`scripts/seed-domains.mjs` 给 `game`（engine-docs）与 `modeling`（export-check）两个包加了 gate，
并新增 `--force` 以便覆盖既有草稿。真实库里四个包已刷新为带 gate 的 draft，**仍全部是 draft**：
批准之前不会注入，也就不会拦任何东西。
---

## 53. P4 暗知识通道、retrievals 统计与晋升（0.11 第五阶段）

四件事一起收口：**六类暗知识独立采集** → **检索统计** → **晋升产出提议** → **面板健康度**。
这条链的意义是：知识不再只是「存下来」，而是能被用到、被计量、最后被人的一次批准固化进常驻块。

### 53.1 为什么必须另开一条通道

事实抽取的 prompt 问的是「关于这位用户有哪些长期事实」。拿它去读助手台词，
生产环境抽出来过「智能体运行在 DSH 上」「模型是 deepseek-v4-flash」——**那次回归记在 §46**。
六类暗知识要问的是完全不同的问题：为什么这样做、有什么隐性契约、踩过什么坑、哪里耦合、怎么定位的、有什么习惯。
所以它有自己的 prompt、自己的字符预算（默认 8000，与事实通道的 6000 独立）、自己的开关。

**复用**的部分只有 memories 表与检索链路：FTS、向量、RRF、supersede 一条都不用重写；
knowledge 只加一行侧表（类别、层级、去重键、置信度、计数）。

memory_type 没有新增枚举值：它是 v1 就有的三值 CHECK，为一个标签重建表不值得，
真正的轴是 knowledge.kind。这一点与 P1 拒绝新增 superseded_by_other 是同一条取舍。

### 53.2 同一洞见再来一次 = 更强的证据，不是第二条记录

dedupe_key = sha1(kind + 规范化文本)，在 (scope_level, domain) 内唯一。
重复出现时只做两件事：confidence = MAX(旧, 新)、追加一条 knowledge_evidence。
于是「两处独立证据」是**真的两处**，而不是同一次对话自己复述两遍——
晋升阈值里的 minSessions 就是靠这个才站得住。

### 53.3 晋升：只数会到人手里的东西

阈值（PROMOTION_LIMITS，每条都能被质疑）：

| 条件 | 默认 | 回答的问题 |
|---|---|---|
| confidence | ≥0.8 | 抽取模型自己有多确定 |
| evidence | ≥2 条 | 有没有独立佐证 |
| 独立会话 | ≥2 | 是否同一段对话自说自话 |
| used_count | ≥3 | 它有没有真的被检索用到过 |
| refuted_count | 0 | 有没有被反驳过 |

**只有 contract / persona 两类可晋升**：rationale / failure / solution / dependency 是长句、
场景化，最适合在被检索到时出现；塞进每轮注入等于让预算为「偶尔成立」的规则付费。

晋升的产物是**提议**（proposer='extract'，走 P1 的队列），不是写块——
如果一个抽取器能自己改常驻块，P1 的「人是否决权的唯一持有者」就成了摆设。
落点按类别固定为 learned-contract / learned-persona：已有块则追加一条 bullet（rewrite），
没有则 create；块内已包含同一句时直接记为已晋升，不重复提。

### 53.4 统计与飞轮的最后一条边

etrievals 表在 P0 就有了（每次 memory_search 一行：hit / answerable / 通道计数 / 是否注入命中）。
P4 把它变成可读的数字：7 天窗口的 total、hits、injected、answerable、refused、hitRate，
外加按 kind 的 total/active/proposed/used/refuted、证据数、可晋升数、已晋升数。

同时补上**飞轮缺的那条边**：memory_search 命中后对 knowledge 行 used_count + 1。
只有命中的结果会加；普通事实没有 knowledge 行，UPDATE 影响 0 行，代价是一次空写。
这是「被用到 → 才有资格晋升」的物理实现。

### 53.5 schema v3 与两个被测试抓到的错误

knowledge 需要两个新列（promoted_at、proposal_id），否则每次抽取都会把同一句重新提一次。
用 ALTER TABLE ADD COLUMN 而不是新表：它不重写行，在有数据的库上是安全的。
迁移按列存在性判断（PRAGMA table_info），因此在 v2 库上只加列、在全新库上什么都不做。

两个错误：

1. **scope_level 的 CHECK 把整条记录打成了 skip**。测试里手写的 item 用了 scope: 'user'，
   而枚举是 global|domain|project；插入直接抛 SQLite 约束错误，被 catch 成「跳过」。
   修法不是改测试，而是在 ememberKnowledge 里**先归一化**——调用方传错值应该降级，
   不该让一条脏数据变成一条看不见的失败。
2. **提议列名是 proposed_value**，测试按 alue 断言拿到 undefined。写测试时按记忆写列名
   是这类错误的来源；已按 DDL 核对。

### 53.6 验证


pm test：**381 条 smoke 断言 + 112 条单测全绿**。新增 	est/knowledge.test.mjs 13 条：
解析严格性（非数组报错、脏条目丢弃、置信度截断）、去重键、重复即证据、
低置信度落 proposed、规则抽取器只在有标记时开口、统计各率、检索命中只给 knowledge 行加计数、
晋升四道阈值、晋升只产生提议且不重复、已有块走 rewrite 追加、无目标作用域拒绝。

smoke 新增：/memvault/api/knowledge 可读、载荷含 retrievals 与晋升计数、POST 回 405（只读）。

**真实库已经迁移到 v3**：schema_version=3、knowledge 新列存在、6 个块 / 4 个领域包 / 0 条知识，
重开一次迁移步骤为空（幂等）。

### 53.7 需要重启

宿主半边（知识通道、晋升、统计路由）与客户端（健康度卡片）都变了，**重启 DSH 才生效**。
版本仍 0.10.1； .11.0 与 P5 面板重构一起收口。

---

## 54. P5 面板重构：把四个页签变成一块「知识编队」看板（0.11 收口）

参照 DSH 自带的「多 Agent 编队」页做的重构。目标不是换皮，而是让面板回答一个问题：
**现在注入里有什么、它在等谁、它从哪来**。原来四个页签各自成篇，这个问题要跳三次才拼得出来。

### 54.1 结构

```
总览（新的落地页，默认）
├─ 顶部四个数：注入字符 / 待批提议 / 开放闸门 / 暗知识
├─ 左：知识网络（四列固定布局，SVG）
│    核心块 → 注入   领域包 → 背景   暗知识 → 检索   提议 → 人批
│    实线 = 提议拟改该块；虚线 = 晋升 / 闸门；点节点看内容
└─ 右：流转（最近 24 条）
     捕获 / 提议 / 决定 / 领域批准 / 闸门通过 / 检索，按时间倒序
注入（原「概览」）/ 记忆 / 结构 / 进化 —— 保留
```

为什么**不是力导向图**：力导向看起来活，但两个布局相同的数据会摆成两张不同的图，
而这里的列本身就是管线含义（谁能进模型、谁在等人）。固定列布局跨刷新稳定，可读性优先。

### 54.2 时间线不编造：合并四张已有时间戳的表

新加只读路由 `GET /memvault/api/timeline`，从 `block_proposals`（创建/决定）、
`domain_events`、`knowledge`（创建）、`retrievals`（采样最近 8 条）合并后按时间倒序。
**不新增第五张事件表**：需要自己记账的时间线一定会和它声称描述的数据飘开。

检索只采样 8 条，否则一次繁忙的搜索会把其它事件全冲掉。

### 54.3 一个真崩溃（被新写的渲染测试抓到）

`buildMapModel` 里把**列的 key 当数组下标**用：`MAP_COLUMNS[col].x`，`col` 是 `'blocks'` 这种字符串
→ `undefined.x`，整个面板白屏。而它在构建、语法检查、host smoke 里**全都通过**——
因为没人真的渲染过它。

于是补了 `test/client-board.test.mjs`：用 vm 加载**构建产物** `lib/client.js`，
提供 `window.__ModuleLoader__` 与 React 桩，再写一个 60 行的递归渲染器真的把组件跑起来。
这条路能抓的就是这类「编译通过、渲不出来」的错误。为此 bundle 末尾导出了
`__internal: { BoardView, buildMapModel, FlowTimeline }`——为了可测性多几十字节，值。

### 54.4 验证

`npm test`：**383 条 smoke 断言 + 118 条单测全绿**（新增 6 条客户端渲染测试）：

- bundle 能被加载、`apply` 注册 2 个视图 + 2 个工具卡；
- 地图模型每项一个节点、列归属正确、坐标有限；
- 提议→块画实线、知识→已晋升块画虚线；
- 面板渲染出四个数字、SVG、rect，以及空状态文案；
- 时间线一事件一行、三个事件三个时间格；
- 读取失败时显示错误而不是空列表。

smoke 新增：`/memvault/api/timeline` 可读（真实库返回 5 条事件）且 POST 回 405。

### 54.5 仍未做视觉验收

渲染测试证明**结构**正确，不证明好看。宽度、配色、真机字体都要重启后在人眼里看一次。
如果三列 3fr/2fr 在窄面板下挤，把 `BoardView` 的 `gridTemplateColumns` 改成单列即可（一行改动）。

版本仍是 0.10.1。`0.11.0` 这次可以发了：P0–P5 全绿，只等重启验收。

---

## 55. 面板没变化？其实是看错了页签；顺带修掉知识通道的静默失败

### 55.1 先纠正事实：重构在「总览」，截图是「结构」

哲截图的是**结构页签**（USER/AGENT 维度、块进度条），那页本来就没动。新的落地页叫**总览**
（第一个页签）。运行时核实：`/memvault/api/timeline` 已在线并返回 8 条真实事件——宿主是新的；
客户端若看不到「总览」只可能是 bundle 没重载（Ctrl+R / 重启窗口）。

### 55.2 编造的领域包已删

之前 seed 的 4 个包（game/study/modeling/project）内容是我凭空写的，不是从会话蒸馏的，
已从真实库删除。**教训：领域包必须来自真实语料且带引用**，所以这次 `game-dev` 只写成 draft，
每条规则都带会话原话作来源（见 `docs/domains/game-dev.md`）。

### 55.3 「维度为什么这么多」：是历史数据，不是设计

库里真实存在的 agent_id：`claude-code-memory` 544 条、`ran_jie` 9 条、`dsh` 1 条、
`page` 1 条、空 1 条。结构页把「有值的维度」全列出来，于是看起来有 5 个 agent 维度。
处理：**11 条散落记忆合并到 `claude-code-memory`**（UPDATE，可回滚），空 agent 的 1 条也补上；
结构页改为**折叠未注入且记忆 <10 的作用域**，收进一条「其他 N 个」。真正注入的只有
`user/lenovo` 的 3 块，现在一眼能看出来。

### 55.4 知识通道第一次真跑，暴露两处静默失败

`knowledge` 表此前一直是 0 行。第一次 `flush` 两个窗口后仍然 0 行，`last` 为 null——
没有报错、没有诊断，正是最糟的失败形态。两个原因：

1. **`turns` 是数字，不是事件数组**。`extractTranscript({ turns })` 里 `turns` 是轮数，
   而知识通道拿它 `flatMap(turn.events)` → `TypeError`，被 `warnOnce` 吞掉。
   修法：调用点把真实事件数组传进去（`extractWindow` 里 `turns.flatMap(t => t.events)`），
   重启恢复/重放没有事件时**明确记一条 skip 诊断**，不再沉默。
2. **知识通道的诊断条目掩盖了事实通道的诊断**。同一窗口现在有两条诊断（事实 + 知识），
   smoke 断言原来取 `diagnostics.at(-1)`，拿到知识条目就判失败。改成按 kind 扫描。

顺带加了 `knowledgeEvents()` 守卫：非数组 → 返回空数组并记 skip，而不是抛。

### 55.5 一次窗口 = 两次 LLM 调用（成本要记账）

事实与知识是两个 prompt、两次调用。这是设计（问题不同、预算独立），但意味着抽取成本翻倍。
`PROMOTION`/采集阈值目前没为此调整；如果以后嫌贵，正确做法是**知识通道降频**（每 N 个窗口一次），
而不是把两类问题塞回一个 prompt——那正是 §46 那次回归的来路。

### 55.6 三份会话的产物

- 会话：`1f51fe9f`（13MB）、`7e752ad5`（18MB）、`ca2459f4`（2MB），全在 `D:\_Projects\paper`。
- 解压 + 过滤 harness 注入文本后，真人指令：51 / 152 / 7 条。
- 产物 ①：`docs/domains/game-dev.md` + 库内同名 **draft** 包（不会注入，等人批准）。
- 产物 ②：核心块提议 `learned-contract`（2 条跨项目规则），在提议队列里等人批准。

会话里反复出现的工作方式，已写进包的红线与验收：源码级参考、先讨论再动机制、一批一能力、
交付带证据、文档禁编造。

### 55.7 验证

**384 条 smoke + 119 条单测全绿**。新增：`knowledgeEvents` 守卫 4 条断言、知识诊断断言、
客户端折叠后 bundle 重建并通过渲染测试。

重启后仍需再 `flush` 一次，`knowledge` 表才会出现第一批真实条目（本次修的是代码，旧进程不会热更）。

---

## 56. `domain_draft`：让模型能写包，但不能让包生效

之前只有四个领域工具（activate/deactivate/detail/gate），**模型无法起草包**。P2 的设计写了
"自动路径只产 draft"，但一直没接线；这次补上。

### 56.1 三条硬约束

1. **只能写 draft**。工具传 `status: active` 也会被 `upsertDomain` 按 `proposer: 'extract'` 降级——
   与"机器不能给自己发规则"是同一条线。
2. **不能改已批准的包**（409）。否则模型可以在两次人工审查之间改掉注入内容；要改先让人 suspend。
3. **必须有来源**（`title` 或 `url`，空白不算）。四个编造的包刚被删掉，没有出处的草稿就是"穿着规则外衣的猜测"。

另外两道闸：草稿架最多 20 个包（满了回 429，要人先审），更新已有草稿不受限（上限管的是架子不是改动）。

### 56.2 拒绝是信息，不是崩溃

工具执行失败时抛错并带 `code`（400/409/429），错误文案直接告诉模型"下一步该让人做什么"。
一个只看到"forbidden"的模型会重试同一个调用；告诉它"让人先 suspend"，它才会换路。

### 56.3 验证

`npm test`：**384 smoke + 123 单测全绿**。新增 5 条：无来源拒绝、空白来源拒绝、强制降级为 draft、
不能改写已批准包（且原值未变）、架子满 429 但更新既有草稿仍放行、以及工具面断言
（`domain_draft` 已注册、不存在任何 `approv*` 工具、草稿无法自我激活）。

### 56.4 仍未做

模型不会**主动**知道"这里该起草一个包"——工具描述说明了用途，但注入里没有引导语。
如果希望它更积极，正确做法是在领域段末尾加一行"发现重复领域可用 domain_draft 起草"，
而不是把这段塞进核心块。

重启后生效。

---

## 57. 让模型知道它可以起草包：一行提示，放在领域段而不是核心块

domain_draft 有了，但没人告诉模型它存在。补一行提示，位置的选择比文案重要：

- **放核心块是错的**：核心块是"关于这个人的稳定事实"，而"你能起草包"是这个平面自己
  的能力；核心块每轮都注入且受 4000 预算限制，把工具用法塞进去是污染。
- **放领域段末尾**：只在领域段本身非空时出现，所以"没有领域包时注入逐字节不变"这条
  P2 验收性质仍然成立——提示不会凭空造出一个段。
- **架子满时不出**：这时邀请起草是撒谎。maxPacks 达到上限即隐藏。

配置 domain.draftHint: false 可整体关闭；工具本身不受影响。

验证：新增 1 条测试覆盖"有包时出现 / 空段不出现 / 可关闭 / 架子满隐藏"四种情形；
384 smoke + 124 单测全绿。重启后生效。

---

## 58. 用了三天，暗知识还是 0：两个把整條通道饿死的闸门

哲的反馈：「这都用了几天了，自进化和暗知识还是 0」。查运行时诊断，证据很干净：

```
knowledge skipped: no events            ← 重启恢复的窗口（recovered: true）没有事件
skipped: transcript below minTranscriptChars  ← 40/42 字符的窗口，事实通道提前 return
```

### 58.1 原因一：事实通道的门把知识通道一起关了

`extractTranscript` 开头有 `minTranscriptChars`（默认 40）的小窗口短路：用户文本不够长就整窗跳过。
而哲平时的输入是「继续」「下一步」「A」——两三个字。于是**每个窗口都在第一步 return**，
六类通道连渲染都没发生过。

但同一个窗口里，助手台词 + 工具调用往往几千字符，那才是暗知识（原因、失败、契约）唯一被写下来的地方。
修法：小窗口分支**也跑知识通道**，它用自己的门槛（`knowledge.minChars`，默认 200，作用于
「助手+工具」转写文本）。事实通道保持原逻辑——它读的是用户文本，短窗口确实不值得一次调用。

### 58.2 原因二：重启恢复的窗口没有事件，永久不可挖

`persistPending` 只存了事实通道的 `text`；恢复时 `events` 为空，知识通道只能 skip：
`no events`。于是**任何跨重启的窗口都对知识通道不可见**——而 DSH 一天重启几次很常见。

修法：入窗时就把知识通道要读的转写文本一起持久化（`knowledgeText`），恢复时直接用。
线上诊断里那条 5738 字符的 recovered 窗口，正是这种「内容足够但没事件」的典型。

### 58.3 顺带：门槛不该只有一个

新增 `shouldRunKnowledge()` 纯函数（可单测）：`enabled` → `no transcript` → `below N characters`。
它和事实通道的 `minTranscriptChars` 是**两个独立的判定**，因为两边的输入根本不同（用户文本 vs 助手+工具）。

### 58.4 验证

- 单测 +1 条：三天的真实形态（用户 2 字、助手 1200 字）在旧门下会被跳过，新门放行；门槛可配、`disabled` 优先。
- smoke 新增 terse 场景：推入「继续」+ 40 段助手推理 → flush → **`knowledge added=1`**（实测写进了库）。
- 全量：**386 条 smoke + 125 条单测全绿**。

### 58.5 还没验证的

真实 LLM 的六类 prompt 在**生产端点**上会不会返回条目，要重启后 flush 才知道。
另外「自进化（提议）」要等知识被检索到 3 次才进入晋升候选——这条链本来就慢，不能靠它判断通道是否活着；
判断标准应是「暗知识条目数 > 0」，而不是「提议数 > 0」。

---

## 59. 把晋升门槛从「检索 3 次」降到 1 次

promotion.minUsed 原本是 3。线上观察到的不是「知识不够」，而是**这个计数在量搜索习惯**：
模型很少调 memory_search，于是即使知识被捕获了也永远到不了阈值，提议数一直是 0。

改成 1 之后，真正的护栏一个没动：置信度 0.8、**两条证据**、**跨两个会话**、零反驳、以及人批准。
利用率从来只是「这条值得读」的提示，不是安全边界；安全边界是那四道 + 人的一次点击。

测试把默认值钉住（ssert.equal(PROMOTION_LIMITS.minUsed, 1)），防止以后有人悄悄调回去；
两份 README 同步。**386 smoke + 126 单测全绿**。这个只在下次抽取/晋升时生效，需重启。

---

## 60. 复现：知识通道一直在跑，只是每次都抛错，而错误被吞了

用生产 `.env`（`D:/Claude_code/memory/.env`）直接调一次六类 prompt，结果决定性：

```
status: 200   ms: 29611
answer chars: 4520
answer head: "We need answer user's request. Need extract tacit engineering knowledge…"
parsed items: 3   ← 新解析器从这段「思考式」文本里提出了 3 条
```

### 60.1 三个叠加的事实

1. **模型的答案不是纯 JSON**：它以推理过程开头，JSON 在中间/末尾。旧 `parseKnowledgeItems`
   先 `JSON.parse` 整段 → 必然失败 → 抛错。
2. **抛错被 `warnOnce` 吞掉**：`extractTranscript` 里两处 `try/catch` 只写日志，不写诊断，
   于是面板显示「0 条」而没有任何解释——和 §55/§58 是同一类失败。
3. **一次调用 29.6 秒**（连 4 行输入都这么慢）。真实窗口几千字符时很可能超过
   `extract.timeoutMs`（默认 60s），同样以抛错结束。

### 60.2 修法

- `parseKnowledgeItems` 变**宽容包装、严格条目**：先剥围栏，再取第一段 `[...]`，
  再接受 `{items:[…]}`；仍然拒绝无数组的答案，但错误信息带上答案开头 60 字符。
- 两处 `catch` 改为 `recordKnowledgeFailure()`：写入 `diagnostics`（`knowledge failed: …`）
  并设置 `lastKnowledge`。失败从"日志里的一行"变成"面板上的一条记录"。
- 通道**无条件调用**：`enabled: false` 也会记一条 `skipped: disabled`，不再出现"零且无解释"。

### 60.3 验证

单测新增「围栏 / 前缀叙述 / {items}」三种包装都能解析，且纯文本仍然报错；
smoke 与单测 **386 + 127 全绿**。

### 60.4 教训（写进这里，避免第四次）

「静默失败」在本项目已经出现三次：`turns` 类型错、`no events`、解析抛错。共同形态是
**catch 只写日志**。规则：**任何被 catch 的抽取失败都必须落到 diagnostics**，因为面板是
用户唯一能看见的地方。

### 60.5 待确认

重启后 flush 一次，看 `diagnostics` 里出现的是 `knowledge added=N` 还是
`knowledge failed: <原因>`。若出现 timeout，则下一步给知识通道独立的超时预算
（当前与事实通道共用 `MEMVAULT_EXTRACT_TIMEOUT_MS`）。

---

## 61. 真正的主因：调用参数形状错，每次都 HTTP 400

上一节我判断「模型不吐 JSON」，用真实端点打了一次，模型确实先输出推理。但把**完整抽取器**跑起来
才看到真正的原因：

```
$ node probe3 → EXTRACT THREW: chat HTTP 400   (0.1 秒)
```

`ChatClient.complete(messages, { temperature })` 的第一个参数**就是消息数组**，而
`LLMKnowledgeExtractor` 一直传的是 `complete({ messages: [...] })`。于是每次请求的 body 变成
`messages: { messages: [...] }`，端点回 400，错误被 `warnOnce` 吞掉。

**知识通道从上线起就没有成功调用过一次。** 这解释了为什么是「0 且无解释」，而不是「偶尔 0」。

### 61.1 为什么之前的测试没抓到

`test/knowledge.test.mjs` 用的是**假 client**，但假 client 的签名是 `extract(messages)`
里再自己拼，没有断言真实 client 的调用形状。而 smoke 里的知识断言用的是假的 pipeline，
抽取器由测试桩直接实现——**测试替身绕过了真实契约**。

新增回归测试（这两条会直接抓住它）：

1. `complete` 必须收到**数组本身**，第 0 条 role=system、第 1 条 role=user；
2. 「只输出推理」的答案会触发**修复重试**（第二次调用），最终仍能拿到条目。

### 61.2 顺带修的三件事（都是真实存在，只是不是主因）

| 改动 | 证据 |
|---|---|
| 解析器宽容包装 | 真实答案以 `We need answer user's request…` 开头，JSON 在中间 |
| 知识通道独立超时 180s | 实测 1.9k 字符窗口耗时 **87.8 秒**，共用 60s 必然超时 |
| 失败退回规则抽取 | LLM 半失败时，规则抽取仍能从显式契约里捞到条目，且**失败仍记录** |

### 61.3 端到端实测（真实端点）

```
seconds: 26.5
items: 3
 - contract   交付前必须运行 npm test 并贴出输出，测试失败则不交付。
 - contract   美术改动前必须先查源码级参考，不能自行创造几何形。
 - rationale  不要自己造几何形，是因为这个项目里几何占位曾经被明确否决过。
```

### 61.4 规则（第 4 条静默失败教训，扩写）

之前记的是「catch 必须写诊断」。这次补一条更根本的：**测试替身必须遵守真实接口契约**，
否则替身越方便，越会把「调用形状错」这种致命 bug 藏起来。凡是有外部 client 的模块，
至少一条测试要用假对象断言**形参形状**，而不只是返回值。

### 61.5 验证

**386 smoke + 129 单测全绿。** 重启后 flush 一次即可看到真实的 `knowledge added=N`。

---

## 62. 2026-12-06：全面审查与 0.12 加固（A+B）

### 62.1 为什么做

对 `0.11.2` 的源码、DSH `0.2.2-rc.5` 安装包、官方文档和网络资料做了一轮全面审查。结论不是“测试不够”，而是**测试全绿的同时仍有数据丢失、跨会话污染和权限边界问题**。完整证据见 [AUDIT-0.11.2.md](AUDIT-0.11.2.md)，执行方案见 [PLAN-0.12.md](PLAN-0.12.md)。

实时基线尤其明确：面板曾有 **40 个单轮 pending 窗口、22 个被上限淘汰**；subagent 会话正在挤占根会话窗口。

### 62.2 安全与数据完整性

- 面板自定义路由接入 `ctx.connection.requestRejection(req)`，复用 DSH 的 Host/Origin + 签名 Cookie 认证；旧宿主回退 loopback trust fence。
- JSON body 改按真实字节计数；超限不 destroy 请求，确保客户端收到 413；`reindex` 补同一边界。
- `panel.writes:false` 同时禁止 `flush` 与 `reindex`，不再产生隐藏写库/付费调用。
- 工具 `execute` 入口补显式参数校验，不再依赖被绕过的 `defineTool()` 包装。
- `addMemory` 的 memory+history 事务化；`supersede` 拒绝旧版本重复更新；同批同 target 决策链式 supersede，最终只有一个 current。
- 空 metadata 不再覆盖旧 `metadata/sourceRef/confidence`。
- knowledge 每项事务；非法 kind/scope 零孤儿；dedupe key 纳入 user/agent/run scope。
- embedding 失败改为 `persisted:true/embedded:false`，不再把已写入事实报告成整体失败。
- Chat/Embedding 响应校验数量、index、维度与字段形状；畸形 HTTP 200 不再静默变成“没有事实”。
- backfill 只嵌入 current 版本。

### 62.3 窗口 outbox、重试与恢复

- pending 改为稳定 `windowId = sessionId@seq`，旧版按 sessionId 存储的状态自动规范化。
- flush 前先持久化 `running`；成功按窗口身份清理，旧窗口完成不会删除同会话的新窗口。
- 瞬态失败按 `maxAttempts`（默认 3）与 `retryBaseMs`（默认 5s）指数退避；永久 4xx/协议错误不重试。
- 重试耗尽保留 `failed` 窗口，供面板查看与 replay。
- fact 或 knowledge 任一非空即持久化；短窗口 skip 诊断也落盘。
- subagent 默认不进抽取 outbox；实时 pending 不再被单轮子代理挤爆。
- 插件卸载停止新任务、清 timer、等待队列后关闭数据库。

### 62.4 领域隔离与 gate

- 领域 state/signals/cache 按 `AssembleContext.agent` 的 Session 分片；工具与 guard 从 `exec.agent` 解析对应状态。
- `domain.probeDir` 留空时使用当前 Session `cwd`；发布 patch 不再写死作者绝对路径。
- 最后一个 active pack 停用时清空旧 `openGates/reasons/passed`，避免永久写锁。
- gate 记录 `verifiedAt`，按 `maxAgeHours` 自动重开；domain 按 `ttl_days` 降级 stale。
- gate 事件存储 quote 长度、SHA-256 与有界原文，恢复可审计性。
- `pwsh` 写操作与 PTC `run_code` 纳入硬闸门；`domain_activate` 遵守 `maxDomains`。
- `domain_deactivate` 显式抑制当前 Session 的自动再激活。

### 62.5 检索与知识质量

- `memory_search` 默认使用配置 scope；跨 scope 必须显式 `all_scopes:true` 且宿主允许。
- 向量通道增加 `search.minVectorPct`（默认 20），过滤明显无关的纯向量候选；关键词命中不受影响。
- 真实 608 条记忆校准：无关查询最高余弦约 0.15–0.21，相关查询约 0.38–0.65。
- 自定义 embedding 端点的向量空间键加入 endpoint 指纹，避免同名模型跨服务混用。
- 可答性守卫检查前 5 个候选，不再因 top1 提主题但低排名含答案而误拒。
- `LLMDecider` 接入为可选开关，默认关闭，避免每窗第三次模型调用。

### 62.6 测试、UI 与发布

- 默认 smoke 使用临时 fixture，不再读取或打印真实核心块；工具显式使用 `coreDbPath`。
- 用户消息优先按 `source.kind === 'user'` 白名单；旧事件才回退前缀黑名单。
- 超长最新 transcript 行截断后 packing，不再让整个窗口返回空串。
- RuleExtractor 跳过疑问句，generic“我是”不再一律抽成职业。
- 客户端注册 `memvault` locale namespace，主要页签、按钮与工具卡片支持中英文切换。
- Board/Panel 轮询增加 in-flight 与 visibility guard；timeline 各来源在 SQL 内限量。
- `docs/overview.png`（3.18 MB）替换为 `overview.webp`（249 KB）；`docs/.npmignore` 排除非运行时截图。
- `npm pack --dry-run`：**4,489,857 → 622,812 bytes**，72 → 65 个文件。

### 62.7 验证

- `npm test`：**383 smoke + 175 单测全绿**。
- 新增回归覆盖：面板认证/413、窗口竞争、subagent 过滤、失败重试、链式 supersede、知识 scope 隔离、v3→v4 迁移、gate 过期/停用、pwsh/PTC、检索阈值、locale 切换。
- `git diff --check` 与所有改动文件 `node --check` 通过。
- 真实宿主重载与数据库迁移验收见 62.9；认证后的视觉检查仍受浏览器登录限制。

### 62.8 保留边界

- 仍是单机单库，不加密、不同步。
- gate 不是沙箱；PTC 选择整包拒绝，但任意新 shell 变体仍可能绕过。
- 配置 LLM/嵌入端点后，转写文本会离开本机；默认离线路径不联网。
- 未做 DSH 0.2.1 运行时回归；当前只验证 0.2.2-rc.5。
- review provenance 的 N+1 连接与完整 UI 文案本地化仍是后续优化项。

### 62.9 真实宿主验收（2026-12-06）

- 通过插件管理器重载 `include:memvault-core-context`，两次均 `application=applied`。
- 未认证 `GET /memvault/api/status` 从 200 变为 **401**，证明自定义路由已复用 DSH Connection 认证。
- 真实数据库只读检查：`schema_version=4`；重载后 pending 为空，旧单轮 subagent 窗口已被清理。
- agent 浏览器打开 GUI 时宿主要求认证，未绕过、未读取用户 Cookie；认证后的视觉与 locale 切换留给用户复核。

### 62.10 UX 专家复复核

- 修复 `ReviewCard` 未定义 `replayEnabled` 与重抽按钮永不可达；改用自身 `/review` 响应。
- 初始、状态读取失败、`panel.writes:false` 三种状态均 fail-closed；只读横幅不再误导。
- `flushAll` 明确标注影响所有 Session；`memory_add` 向量待补有独立警告。
- 语义色不再直接作普通文字：Badge/Banner/按钮/BoardStat/结果改用主标签色与 on-color token，语义色画点或边框。
- 开放闸门只统计当前 active 包；总览图为 `+N` 预留第五行；检索卡片可展开全部并查看 raw JSON。
- 顶部刷新通过 `refreshToken` 同步结构/浏览/进化/总览子视图；Board 读取错误回到读错误通道；并行 GET 非 2xx 不再静默。
- UX 复复核：**未发现新增 P0/P1**，bundle 同步，client-board 10/10。
- 仍保留的 P2：完整 UI 本地化、图形键盘操作、共享轮询退避、scope 筛选、review provenance N+1。

### 62.11 重启后记忆页签缺失：locale 注入保护

**现象**：重启后宿主与 `/memvault/api/status` 正常（未认证 401），但会话页签没有“记忆”。

**根因**：桌面 DevTools 控制台明确报错：

```text
dsh-memvault: Failed: cannot get property "locale" without inject
```

客户端 `apply()` 直接读取 `ctx.locale`，而插件只声明了 `inject: ['slots']`。Cordis 对未注入服务直接抛错，导致 locale 初始化中断，后续 `conversation.view` 注册没有执行。单测替身没有复现 Cordis 的 proxy 注入保护，因此此前全绿仍漏掉了真实宿主错误。

**修复**：

- 只通过 `ctx.get('locale')` 读取可选 locale，不再直接访问 `ctx.locale`。
- locale 注册失败时保留中文回退，绝不能阻止记忆页签注册。
- 回归测试使用 Proxy 在读取 `locale` 时抛出真实错误，确保以后不会退回直接访问。

**真实验收**：

- 重载后 UIAutomation 页签列表出现“记忆”。
- 面板真实渲染：注入 829 字符 / 4 块，暗知识 56，流程时间线正常。
- 清空控制台后切换“对话 → 记忆”重渲染，控制台无新增错误。
- 证据截图：[panel-0.12-board.png](screenshots/panel-0.12-board.png)。

---

## 63. 2026-12-06：0.12 P2 + C 运行时重构

### 63.1 迁移前备份与无损验证

- 真实库备份：`C:\Users\lenovo\.dsh\memvault\backups\pre-0.12-2026-12-06T02-53-50-242Z`。
- 基线：schema 4；memories/current 619；history 1167；embeddings 563；blocks 7；knowledge/evidence 56/56；domains 1。
- DB SHA-256：`98cfa918d4040f0eee6a31a03337f127f260ede963fe9bb7566e9b6f74ee1fdc`。
- state SHA-256：`030cf20baabf395dd5d03bd7fc91c34676684feb91c6104588086940b64bb204`。
- 将备份复制到 TEMP 后用新 `CoreStore` 打开：前后 counts、schema、核心块逐字集合 SHA-256 完全一致。

### 63.2 宿主运行时拆分

新增 `lib/runtime/`：

- `events.js`：Session 事件文本、subagent 判定、信号/窗口投影 fold。
- `projections.js`：可选 `memvault.signals` 与 `memvault.window` host-only SessionProjections。
- `state.js`：pending 规范化、稳定 window id、完整状态文档持久化。
- `domain-session.js`：按 Session 隔离的领域 registry 与面板摘要。
- `window-outbox.js`：queued/running/retry/failed 合并、精确清理与摘要。
- `panel-reader.js`：时间线只读聚合。

`lib/index.js` 只保留组装、生命周期与路由编排；JSON outbox 仍是 durable write-ahead log，投影只承担 live read model。领域 active/gate 是工具驱动状态，不是事件日志纯函数，因此保留 Session registry，不强行投影。

### 63.3 P2 后端

- review provenance 改为单连接批量读取，消除每项 3 次查询 + N 次连接。
- 批量结果与单条读取在缺失 memory、history、relations 上保持同一 shape。
- scope 筛选 UI 由客户端重构同步接入现有 user/agent/run 查询参数。

### 63.4 当前验证

- 宿主侧回归：**167/167 通过**。
- 新增 runtime/provenance 回归覆盖投影 fold、旧 state 幂等迁移、outbox 合并/清理、领域 Session 隔离、批量 provenance。
- 客户端 P2 已完成；真实宿主升级验收与发布见 63.5。

### 63.5 0.12 全量回归与真实宿主验收

- `npm test`：**383 smoke + 199 单测全绿**。
- 客户端：流转默认 10、类型过滤、日期分组、+20/上限 200、完整抽屉；共享 poller 可见性/in-flight/abort/1-2-4-8-15 退避；完整 zh/en + Intl；键盘按钮列表；user/agent/run 筛选。
- 真实宿主重载：`application=applied`；未认证 status 仍为 **401**；记忆页签正常。
- SessionProjections checkpoint 实际出现 `memvault.signals` 与 `memvault.window`，`ver=1`，窗口投影已记录 `completedTurns/lastSeq/lastAt`。
- 真实库升级：schema 保持 **4**；memories 619 → 622、knowledge 56 → 59，来自两个恢复窗口的正常抽取；blocks 保持 7。
- 核心块逻辑 SHA-256 与升级前完全一致。
- 备份对比：619 个 baseline memory 全部存在；1167 条 baseline history 全量保留；56 个 knowledge、563 个 embedding 均无缺失。
- `npm pack --dry-run`：**653,708 bytes / 83 files**。
- 桌面截图：[panel-0.12-board.png](screenshots/panel-0.12-board.png)。

### 63.6 npm 版本冲突与 0.12.1

- `npm publish --dry-run` 发现 registry 已存在 `dsh-memvault@0.12.0`，且 tarball 与最终树存在 17 个文件差异。
- npm 不允许覆盖已发布版本；哲确认改发 **0.12.1**，保留 0.12.0 不覆盖。
- 0.12.1 包含最终客户端小修、模块化 package smoke、发布文档与桌面验收截图。

---

## 64. 2026-12-14：适配 DSH 0.3.0-rc.2

### 64.1 阻塞原因

DSH 升级到 **0.3.0-rc.2** 后，profile 中的 `dsh-memvault` bundle 被标为 `enabled:false`，插件行从组合中消失。`engines.dsh` 仍只覆盖 0.2.x，宿主按不兼容版本整包跳过。

### 64.2 升级指南核对

阅读了安装版 `docs/upgrade-guide` 的相关条目：

- `v0.2.3-alpha.4/session-state-map`：Session state 迁到 `ctx.sessionData`，projection register 仍兼容，`handle.stateOf` 仍可用。
- `v0.2.3-alpha.4/session-projection-publication/stopped-units`：发布/停止语义变化，但插件只读 host-only handle，不依赖帧序。
- `v0.2.3-alpha.4/session-data-handles`：reader API 兼容，当前使用方式仍有效。
- `v0.2.3-alpha.2/session/parameter-name`：本插件不依赖旧方法名。
- `v0.2.3-alpha.2/tool-registry-roots`：`ctx.tools.register()` 与 `ctx.tools.guard()` 仍存在。
- `v0.2.3-alpha.2/web/ui-react-19`：客户端只使用 React 19 兼容 hooks，无 legacy API。
- `v0.2.3-alpha.1/node-24-22-3`：DSH 0.3 要求 Node 24.22.3+；桌面运行时确为 24.22.3。

### 64.3 修复与验证

- `engines.dsh` 更新为 `>=0.2.1-0 <0.3.0-0 || >=0.2.2-0 <0.3.0-0 || >=0.3.0-rc.2 <0.4.0-0`，peer 同步。
- package smoke 增加 0.3.0-rc.2 / 0.3.0 / 0.3.1 通过、未验证的 0.3.0-rc.1 与 0.4 prerelease 拒绝的 strict semver 矩阵。
- 用 DSH 自带 **Node 24.22.3** 重跑全量：**383 smoke + 199 单测全绿**。
- 重新启用 bundle：`set_bundle dsh-memvault enabled=true` → `application=applied`。
- 真实宿主验证：插件行 `include:memvault-core-context` active；未认证 `/memvault/api/status` 返回 **401**；记忆页签与总览面板正常；`memory_search` 正常返回；投影缓存仍含 `memvault.signals` / `memvault.window`。
- 发布版本提升到 **0.12.2**。
