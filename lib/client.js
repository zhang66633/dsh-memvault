window.__ModuleLoader__.load({ id: "dsh-memvault", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
// generated from src/client/* by scripts/build-client.mjs — do not edit
// source-sha256: b3b492bd29968ad5
// ── src/client/locale.js ───────────────────────────────────────────────────
/**
 * MemVault client locale state.
 *
 * This file is concatenated into the ModuleLoader factory by scripts/build-client.mjs.
 * It deliberately has no imports: the only runtime dependency is the host locale
 * service, reached through ctx.get('locale').
 */
var MV = {}

const LOCALE = {
  zh: {
    tabMemory: '记忆', tabBridge: 'MemVault 记忆桥', board: '总览', inject: '注入', memories: '记忆', structure: '结构', evolution: '进化', timeline: '时间线',
    refresh: '刷新', refreshing: '刷新中…', reading: '读取中…', flush: '抽取全部窗口', flushAllTitle: '立即抽取所有 Session 的待处理窗口', reindex: '回填', reindexTitle: '向量回填',
    edit: '编辑', delete: '删除', save: '保存', saving: '保存中…', cancel: '取消', approve: '批准', reject: '拒绝', rollback: '回滚', restore: '恢复', close: '关闭',
    memorySearch: '记忆检索', remember: '记住', searching: '检索中…', callFailed: '调用失败', noResult: '没有返回内容。', savedNoVector: '已保存，向量待补', expandAll: '展开全部', expandAllCount: '展开全部（{count}）', collapse: '收起', rawResult: '查看原始结果',
    copyId: '复制 id', copied: '已复制', details: '详情', noData: '暂无数据', notAvailable: '不可用', unknown: '未知', empty: '空', none: '无', loading: '读取中…', waitingArgs: '等待参数…', writing: '写入中…', noQuery: '（无查询）', emptyText: '（空）',
    typeUser: '用户', typeAgent: '智能体', typeProcedural: '程序性', charCount: '{count} 字符', charsWithLimit: '{count} / {limit} 字符', overLimit: '超出建议上限',
    unitMs: 'ms', unitSeconds: 's', unitMinutes: 'min', unitHours: 'h', unitBytes: 'B',
    reindexHint: '向量按模型存储；缺向量的记忆在检索里只剩关键词通道。回填会为每条缺失行调用一次嵌入模型。', checkGaps: '检查缺口',
    reindexConfirm: '回填会为每条缺失行调用一次嵌入模型（记忆原文会离开本机）。先点「检查缺口」看数量。继续？', readOnlyReindex: '面板只读，向量回填不可用。',
    reindexFailed: '失败：{error}', reindexApplied: '已回填 {count} 条（模型 {model}）', reindexMissing: '缺失 {count} 条（模型 {model}）',
    deleteBlockConfirm: '删除核心块 {scope}？\n\n这会把该块从库里删掉，下一步起不再注入。', writeBackHint: '写回 {scope}（upsert），改完下一次 assemble 立刻生效',
    addBlock: '+ 新增核心块', scopeId: 'scope id', label: 'label', blockPlaceholder: '块的内容（会进入运行时上下文）', addOrReplace: '新增 / 覆盖',
    historyCount: '历史（{count}）', noHistory: '没有审计记录。', oldValue: '旧：{value}', newValue: '新：{value}', relationsCount: '关系（{count}）', noRelations: '没有记录到矛盾或关联。',
    outgoing: '→ 指向', incoming: '← 来自', weight: '权重 {value}', missingOther: '对方已不存在', readMemoryError: '读取记忆失败：{error}', readStructureError: '读取记忆结构失败：{error}',
    reviewCount: '待复核（{count}{truncated}）', reviewHint: '标记只在本插件里；改库要经你确认——重抽走 MemVault 自己的判定，删改交给模型 + DSH 批准。',
    copyRequest: '复制修正请求（给模型）', pendingReview: '待复核', replayWindow: '重抽这个窗口', unflag: '取消标记',
    fromWindow: '来自窗口 @{seq}（{time}）', unknownTime: '时间未知', windowExpired: '来源窗口已滚出保留窗口', replayDisabled: '原文仍在，但抽取已关闭', readOnlyReplay: '原文仍在，但面板只读', replayable: '原文仍在，可重抽', replayExpired: '原文已滚出（只保留最近几个窗口）',
    audit: '审计 {actions}', extractorInherit: '抽取器：沿用当前配置', extractorRule: '抽取器：rule（离线、确定性）', extractorLlm: '抽取器：llm（走配置的网关）', queued: '已排队…', confirmReplay: '确认重抽', replayHint: '可以先把这段对话改对，再让管线重抽。', readReviewError: '读取复核队列失败：{error}',
    replayConfirm: '重抽会把这段对话重新交给 MemVault（走它自己的判定，可能新增一条、也可能更新已有的一条）。继续？',
    structureOverview: '结构总览', totalMemories: '记忆总数', typeDistribution: '类型分布', autoRetyped: '自动改型', coreBlocks: '核心块', relations: '关系',
    notInitialized: '这个库还没有任何表——要么还没写入过，要么 dbPath 指向了一个新文件。', graphTruncated: '图已截断：显示 {nodes} / {totalNodes} 个节点、{edges} / {totalEdges} 条边（按度数取前若干，避免线团）。',
    dimensionHint: '「维度」不是分区：同一行同时属于 user 与 agent，所以两栏的数字会重复计数——这就是隔离模型的真实形状。', dimensionTitle: '{dimension} 维度（{count}）', memoryCount: '{count} 条记忆', blockCount: '{count} 块', injected: '已注入', notInjected: '未注入',
    otherScopes: '其他 {count} 个未注入/零散作用域（记忆 {memories} · 块 {blocks}）', relationGraphTitle: '关系图（{nodes} 个节点 / {edges} 条边）', expandGraph: '展开关系图', graphHint: '节点=记忆，连线=关系，权重决定线宽与不透明度；节点大小随度数。',
    graphTruncatedEdges: '图中只画最重的 {edges} 条边（库中共 {total} 条），否则 120 个点会连成一个看不出关系的圆环。', selectedMemory: '选中的记忆', degreeCount: '{chars} 字符 · 度 {degree}', noRelationsShort: '没有关系边。', relationCount: '{count} 条关系',
    graphEmptyIsolated: '{count} 条记忆之间没有任何关系边——它们不属于任何矛盾簇，所以这里没有东西可画。', graphEmptyNoEdges: '还没有关系边。矛盾关系是在写入时由 MemVault 判定的，所以这块空着通常只说明“还没写入过互相冲突的事实”。',
    graphLegendHint: '悬停看名称与邻居 · 点击看详情 · 线宽 = 关系权重', graphNodeSummary: '{text}\n{type} · {chars} 字符 · 度 {degree}', graphNodeList: '关系图节点按钮列表', graphNodeButton: '{text}，{type}，度数 {degree}',
    browseTitle: '浏览已存的记忆（只读）', substringPlaceholder: '子串匹配（不是语义检索）', allTypes: '全部类型', pageSize: '每页 {count}', query: '查询', querying: '查询中…', onlyFlagged: '只看待复核（{count} 条已标记）', onlyRetyped: '只看自动改型（{count} 条）', scopeFilter: '作用域筛选', currentScope: '当前作用域', clearScopes: '清除作用域', allScopes: '全部作用域',
    retypedHint: '被自动改型的行（user → procedural）：判定是启发式，认为判错了就在这里标为待复核', noMatches: '没有匹配', rangeSummary: '{from}–{to} / {total} 条 · 子串匹配（语义召回请让模型调 memory_search）', producedOnly: '只看某次抽取产出的 {count} 条', clear: '清除', readMemoriesError: '读取记忆失败：{error}', noMatchingMemories: '没有匹配的记忆。', previousPage: '上一页', nextPage: '下一页',
    markReview: '标为待复核', reviewed: '已复核', flagHint: '只写本插件的状态文件；MemVault 完全不动', updated: '更新 {time}', fromWindowReplay: '来自窗口 @{seq}（重抽）', autoRetypeHint: '这条被自动改型：{from} → {to}（启发式判定，判错就标为待复核）',
    proposalUnavailable: '提议队列不可用：这次组合里存储没有打开（只读部署不会为了看队列去建库）。', readProposalsError: '读取提议与领域包失败：{error}', coreProposals: '核心块提议', pending: '待批', stale: '过时', applied: '已应用', oldestPending: '最老待批', approvalHint: '批准权只在人这里：模型只能提交提议。批准后在下一轮注入里生效。', decisionError: '决策失败：{error}', readOnlyProposals: '面板只读，不能批准（config panel.writes: false）。', noProposals: '没有提议。模型认为该改核心块时，会先在这里排队等你批准。',
    domainPacks: '领域包', packCount: '包数', approved: '已批准', injectedThisTime: '本次注入', domainInjectionHint: '只有 approved（active）的包会被注入，且要打分过线；详情永不注入，模型需要时用 domain_detail 读。', noDomains: '还没有领域包。用 `node scripts/seed-domains.mjs --apply` 写入四个起始草稿（只写 draft，不激活）。',
    darkKnowledge: '暗知识（六类）', darkKnowledgeShort: '暗知识', noKnowledge: '还没有捕获到暗知识；它来自抽取通道，不是手写的。', entries: '条目', evidence: '证据', eligible: '可晋升', promotions: '已晋升', retrievalDays: '{days}天检索', hitRate: '命中率', injectedHits: '注入命中', refused: '拒答', promotionHint: '晋升只产生提议，不会直接写块；只有 contract / persona 两类可以晋升。',
    deleteThisBlock: '删除该块', evidenceLabel: '证据：{value}', reason: '理由：{value}', writeCoreBlock: '写入核心块', readOnlyConfig: '面板只读（config panel.writes: false）', suspend: '停用', usedTimes: '用过 {count} 次', triggers: '触发词：{value}', markers: '标记：{value}', sources: '来源：{count}', approveAfter: '批准后才会被注入', readOnly: '面板只读',
    rejectReason: '拒绝理由（必填，会进冷却统计）', rollbackNote: '回滚说明（块在这次批准后被改过时必填）',
    statusRejected: '已拒绝', statusRolledBack: '已回滚', statusExpired: '已过期', statusActive: '活跃', statusDraft: '草稿', statusSuspended: '停用', statusRetired: '退役', confidence: '置信 {value}', ago: '{age}前',
    coreBlocksSummary: '{total} 个 · 其中 {injected} 个在注入范围内', relationsSummary: '{edges} 条边 · {isolated} 条记忆完全孤立', memoryBlockSummary: '记忆 {memories} · 块 {blocks}', highestRelations: '权重最高的关系', gateCount: '闸门 {count}', knowledgeActiveEvidence: '{active}/{total} 在用 · 证据 {used}', pendingCount: '{count} 待批',
    injection: '注入', pendingProposals: '待批提议', openGates: '开放闸门', noStaleBaseline: '没有过时基线', staleCount: '{count} 条已过时', noDomainsInjected: '没有领域包被注入', injecting: '注入中：{value}', evidenceCount: '{evidence} 条证据 · {eligible} 条可晋升',
    knowledgeNetwork: '知识网络', flowRecent: '流转（最近 {count} 条）', openMemories: '打开记忆', goEvolution: '去进化', solidDashedHint: '实线 = 提议拟改该块；虚线 = 晋升或闸门。点节点看内容。', injectionPreview: '注入内容（前 300 字）', gates: '闸门：{value}', totalActiveProposed: '共 {total} · 在用 {active} · 待定 {proposed}', usedRefuted: '被检索 {used} 次 · 被反驳 {refuted} 次。晋升只产生提议，需要你在「进化」页批准。', proposedBy: '{change} · 由 {proposer} 提议',
    emptyQueue: '空队列', noPendingProposals: '没有待批提议', waitingDecision: '等待人决定', baselineChanged: '基线已变', budgetOutside: '预算外', wouldRewrite: '拟改', promotion: '晋升', gate: '闸门', networkAria: '知识网络：核心块、领域包、暗知识与提议', networkNodeList: '知识网络节点按钮列表', networkNodeButton: '{label}，{sub}',
    mapBlocks: '核心块 → 注入', mapDomains: '领域包 → 背景', mapKnowledge: '暗知识 → 检索', mapProposals: '提议 → 人批',
    bridgeTitle: 'MemVault 记忆桥', offline: '面板离线', readFailedCached: '读取失败（沿用上次注入）', injectionDisabled: '注入已关闭', injectingState: '注入中', snapshot: '快照 {time}', skipCache: '跳过缓存，立刻重读核心块', writeFailed: '写入失败：{error}', readDbFailed: '读取 {path} 失败：{error} —— 继续注入上一次的好文本。', configProblems: '配置有问题（已按默认值继续）：{value}', unknownConfig: '配置里有未声明的键（已忽略）：{value}', statusReadFailedWritesDisabled: '状态读取失败，写操作已禁用。', statusError: '状态读取失败：{error}', readOnlyPanel: '面板当前为只读（config panel.writes: false）。', viewError: '操作失败：{error}', yes: '是', no: '否',
    storageInjection: '存储与注入', dbFile: '库文件', file: '文件', injectionScopes: '注入作用域', writeScope: '写入作用域', extractorOnly: '（仅由抽取器决定）', extraction: '抽取', disabledReadOnlyTools: '已关闭（只读，工具仍可用）', enabled: '开启', pathWindowSelfCheck: '路径、窗口与自检', stateFile: '状态文件', windowPolicy: '≥{turns} 轮起，静默 {idle} s 或满 {window} 轮', pendingExtraction: '待抽取', droppedWindows: '窗口丢弃', droppedCaps: '上限 {sessions} 个 / {minutes} 分钟', droppedOverCap: '超上限 {over} · 过期 {expired}（{caps}）', droppedNone: '无（{caps}）', transcriptBudget: '≤ {max} 字符，< {min} 跳过', sendAssistantTools: '送助手/工具', endReasons: '结束原因', watermarkSessions: '水位会话数', pathSourceEnv: '环境变量 MEMVAULT_DIR', pathSourceDiscovered: '自动发现（找到含 .env 的目录）', pathSourceNone: '未找到（只用库旁与进程环境的 .env）', pathSource: '路径来源：{value}', dbNotExists: '库文件还不存在：写入第一条记忆（或按一次「立即抽取」）就会创建。',
    coreBlocksCount: '核心块（{count}）', noBlocks: '没有块 —— 空贡献会被组装器丢弃，轨迹里也就不会出现这一条。用下面的表单建一个。', recentExtractions: '最近抽取（{count}）', noDiagnostics: '还没有记录。窗口安静下来（或满窗）后写一条（ok / skipped / failed）。', time: '时间', turns: '轮数', chars: '字符', result: '结果', viewProduced: '看这 {count} 条产出', notCreated: '不存在（写入第一条时创建）', fileSummary: '{size} · {age}前', injectionSummary: '{blocks} 块 · {rendered} / {max} 字符', pendingWindow: '{session} · {turns} 轮',
    flushConfirm: '立即抽取会把所有 Session 的待处理窗口交给 MemVault（每个窗口一次 LLM 调用）。继续？',
    flowAll: '全部', flowKnowledge: 'knowledge', flowRetrieval: 'retrieval', flowProposal: 'proposal', flowDomain: 'domain', flowEmpty: '还没有流转记录。捕获、提议、批准、领域激活都会出现在这里。', flowError: '时间线读取失败：{error}', loadMore: '加载更多', showingCount: '已显示 {shown} / {total} 条', eventCount: '{count} 条', eventCountOne: '{count} 条', fullTimeline: '完整时间线', timelineTitle: '完整时间线', timelineDrawerHint: '按时间倒序显示当前可用的全部流转记录。', unknownDate: '日期未知',
    kindKnowledge: '知识', kindRetrieval: '检索', kindProposal: '提议', kindDecision: '决定', kindDomain: '领域',
    toolResults: '{count} 条', toolResultOne: '{count} 条', toolNotAnswerable: '不可直接回答', toolNoMatches: '这个作用域里没有命中。',
  },
  en: {
    tabMemory: 'Memory', tabBridge: 'MemVault memory bridge', board: 'Board', inject: 'Injection', memories: 'Memories', structure: 'Structure', evolution: 'Evolution', timeline: 'Timeline',
    refresh: 'Refresh', refreshing: 'Refreshing…', reading: 'Reading…', flush: 'Flush all windows', flushAllTitle: 'Immediately extract pending windows from every Session', reindex: 'Backfill', reindexTitle: 'Vector backfill',
    edit: 'Edit', delete: 'Delete', save: 'Save', saving: 'Saving…', cancel: 'Cancel', approve: 'Approve', reject: 'Reject', rollback: 'Roll back', restore: 'Restore', close: 'Close',
    memorySearch: 'Memory search', remember: 'Remember', searching: 'Searching…', callFailed: 'Call failed', noResult: 'No result content.', savedNoVector: 'Saved; vector backfill pending', expandAll: 'Expand all', expandAllCount: 'Expand all ({count})', collapse: 'Collapse', rawResult: 'View raw result',
    copyId: 'Copy id', copied: 'Copied', details: 'Details', noData: 'No data', notAvailable: 'Unavailable', unknown: 'Unknown', empty: 'Empty', none: 'None', loading: 'Reading…', waitingArgs: 'Waiting for arguments…', writing: 'Writing…', noQuery: '(no query)', emptyText: '(empty)',
    typeUser: 'User', typeAgent: 'Agent', typeProcedural: 'Procedural', charCount: '{count} chars', charsWithLimit: '{count} / {limit} chars', overLimit: 'Above the suggested limit',
    unitMs: 'ms', unitSeconds: 's', unitMinutes: 'min', unitHours: 'h', unitBytes: 'B',
    reindexHint: 'Vectors are stored per model. Memories without vectors fall back to keyword-only retrieval. Backfilling calls the embedding model once per missing row.', checkGaps: 'Check gaps',
    reindexConfirm: 'Backfilling calls the embedding model once per missing row, and memory text leaves this machine. Check the gaps first to see the count. Continue?', readOnlyReindex: 'The panel is read-only; vector backfill is unavailable.',
    reindexFailed: 'Failed: {error}', reindexApplied: 'Backfilled {count} entries (model {model})', reindexMissing: 'Missing {count} entries (model {model})',
    deleteBlockConfirm: 'Delete core block {scope}?\n\nThis removes the block from the store and stops injecting it on the next turn.', writeBackHint: 'Write back {scope} (upsert); the next assemble picks it up immediately',
    addBlock: '+ Add core block', scopeId: 'scope id', label: 'label', blockPlaceholder: 'Block content (enters the runtime context)', addOrReplace: 'Add / replace',
    historyCount: 'History ({count})', noHistory: 'No audit records.', oldValue: 'Old: {value}', newValue: 'New: {value}', relationsCount: 'Relations ({count})', noRelations: 'No contradictions or relations recorded.',
    outgoing: '→ Points to', incoming: '← Comes from', weight: 'Weight {value}', missingOther: 'The other memory no longer exists', readMemoryError: 'Failed to read memory: {error}', readStructureError: 'Failed to read memory structure: {error}',
    reviewCount: 'Needs review ({count}{truncated})', reviewHint: 'Flags live only in this plugin. Store changes require your approval: replay uses MemVault’s own decision, while edits go through the model + DSH approval.',
    copyRequest: 'Copy correction request (for the model)', pendingReview: 'Needs review', replayWindow: 'Replay this window', unflag: 'Clear flag',
    fromWindow: 'From window @{seq} ({time})', unknownTime: 'time unknown', windowExpired: 'The source window has aged out of the retained windows', replayDisabled: 'The source still exists, but extraction is disabled', readOnlyReplay: 'The source still exists, but the panel is read-only', replayable: 'The source still exists and can be replayed', replayExpired: 'The source has aged out (only the most recent windows are retained)',
    audit: 'Audit {actions}', extractorInherit: 'Extractor: inherit current configuration', extractorRule: 'Extractor: rule (offline, deterministic)', extractorLlm: 'Extractor: llm (uses the configured gateway)', queued: 'Queued…', confirmReplay: 'Confirm replay', replayHint: 'You can correct this conversation first, then let the pipeline extract it again.', readReviewError: 'Failed to read the review queue: {error}',
    replayConfirm: 'Replay sends this conversation through MemVault again. Its own decision may add a memory or update an existing one. Continue?',
    structureOverview: 'Structure overview', totalMemories: 'Total memories', typeDistribution: 'Type distribution', autoRetyped: 'Auto-retyped', coreBlocks: 'Core blocks', relations: 'Relations',
    notInitialized: 'This store has no tables yet: either nothing has been written, or dbPath points at a new file.', graphTruncated: 'Graph truncated: showing {nodes} / {totalNodes} nodes and {edges} / {totalEdges} edges (highest degree first, to avoid a hairball).',
    dimensionHint: 'Dimensions are not partitions: the same row belongs to both user and agent, so both columns count it. That is the real shape of the isolation model.', dimensionTitle: '{dimension} dimension ({count})', memoryCount: '{count} memories', blockCount: '{count} blocks', injected: 'Injected', notInjected: 'Not injected',
    otherScopes: '{count} other non-injected or sparse scopes (memories {memories} · blocks {blocks})', relationGraphTitle: 'Relation graph ({nodes} nodes / {edges} edges)', expandGraph: 'Expand relation graph', graphHint: 'Nodes are memories; edges are relations. Weight controls edge width and opacity; node size follows degree.',
    graphTruncatedEdges: 'Only the heaviest {edges} edges are drawn ({total} in the store); otherwise 120 nodes turn into an unreadable ring.', selectedMemory: 'Selected memory', degreeCount: '{chars} chars · degree {degree}', noRelationsShort: 'No relation edges.', relationCount: '{count} relations',
    graphEmptyIsolated: '{count} memories have no relation edges. They do not belong to a contradiction cluster, so there is nothing to draw here.', graphEmptyNoEdges: 'No relation edges yet. MemVault decides contradictions at write time, so an empty graph usually only means no conflicting facts have been written yet.',
    graphLegendHint: 'Hover for names and neighbours · click for details · edge width = relation weight', graphNodeSummary: '{text}\n{type} · {chars} chars · degree {degree}', graphNodeList: 'Relation graph node button list', graphNodeButton: '{text}, {type}, degree {degree}',
    browseTitle: 'Browse stored memories (read-only)', substringPlaceholder: 'Substring match (not semantic search)', allTypes: 'All types', pageSize: '{count} per page', query: 'Search', querying: 'Searching…', onlyFlagged: 'Needs review only ({count} flagged)', onlyRetyped: 'Auto-retyped only ({count})', scopeFilter: 'Scope filters', currentScope: 'Current scope', clearScopes: 'Clear scopes', allScopes: 'All scopes',
    retypedHint: 'Rows auto-retyped from user to procedural. The judgement is heuristic; flag them for review if it was wrong.', noMatches: 'No matches', rangeSummary: '{from}–{to} / {total} · substring match (ask the model to call memory_search for semantic recall)', producedOnly: 'Only the {count} memories produced by this extraction', clear: 'Clear', readMemoriesError: 'Failed to read memories: {error}', noMatchingMemories: 'No matching memories.', previousPage: 'Previous', nextPage: 'Next',
    markReview: 'Flag for review', reviewed: 'Reviewed', flagHint: 'Writes only this plugin’s state file; MemVault is untouched', updated: 'Updated {time}', fromWindowReplay: 'From window @{seq} (replay)', autoRetypeHint: 'Automatically retyped: {from} → {to} (heuristic; flag for review if wrong)',
    proposalUnavailable: 'The proposal queue is unavailable: the store is not open in this composition (a read-only deployment will not create one just to show the queue).', readProposalsError: 'Failed to read proposals and domain packs: {error}', coreProposals: 'Core block proposals', pending: 'Pending', stale: 'Stale', applied: 'Applied', oldestPending: 'Oldest pending', approvalHint: 'Only a human can approve: the model can only propose. An approval takes effect in the next injection.', decisionError: 'Decision failed: {error}', readOnlyProposals: 'The panel is read-only; approvals are disabled (config panel.writes: false).', noProposals: 'No proposals. When the model believes a core block should change, it queues the proposal here for your approval.',
    domainPacks: 'Domain packs', packCount: 'Packs', approved: 'Approved', injectedThisTime: 'Injected this time', domainInjectionHint: 'Only approved (active) packs are injected, and only above the scoring threshold. Details are never injected; the model reads them with domain_detail when needed.', noDomains: 'No domain packs yet. Use `node scripts/seed-domains.mjs --apply` to write four starter drafts (draft only, not activated).',
    darkKnowledge: 'Tacit knowledge (six classes)', darkKnowledgeShort: 'Tacit knowledge', noKnowledge: 'No tacit knowledge has been captured yet. It comes from the extraction channel; it is not hand-written.', entries: 'Entries', evidence: 'Evidence', eligible: 'Eligible', promotions: 'Promoted', retrievalDays: '{days}-day retrievals', hitRate: 'Hit rate', injectedHits: 'Injected hits', refused: 'Refused', promotionHint: 'Promotion only creates proposals; it never writes a block directly. Only contract / persona can be promoted.',
    deleteThisBlock: 'Delete this block', evidenceLabel: 'Evidence: {value}', reason: 'Reason: {value}', writeCoreBlock: 'Write core block', readOnlyConfig: 'Panel is read-only (config panel.writes: false)', suspend: 'Suspend', usedTimes: 'Used {count} times', triggers: 'Triggers: {value}', markers: 'Markers: {value}', sources: 'Sources: {count}', approveAfter: 'Only injected after approval', readOnly: 'Panel is read-only',
    rejectReason: 'Rejection reason (required; used for cooldown statistics)', rollbackNote: 'Rollback note (required if the block changed after this approval)',
    statusRejected: 'Rejected', statusRolledBack: 'Rolled back', statusExpired: 'Expired', statusActive: 'Active', statusDraft: 'Draft', statusSuspended: 'Suspended', statusRetired: 'Retired', confidence: 'Confidence {value}', ago: '{age} ago',
    coreBlocksSummary: '{total} total · {injected} within the injection scope', relationsSummary: '{edges} edges · {isolated} fully isolated memories', memoryBlockSummary: '{memories} memories · {blocks} blocks', highestRelations: 'Highest-weight relations', gateCount: '{count} gates', knowledgeActiveEvidence: '{active}/{total} active · evidence {used}', pendingCount: '{count} pending',
    injection: 'Injection', pendingProposals: 'Pending proposals', openGates: 'Open gates', noStaleBaseline: 'No stale baselines', staleCount: '{count} stale', noDomainsInjected: 'No domain packs injected', injecting: 'Injecting: {value}', evidenceCount: '{evidence} evidence · {eligible} eligible for promotion',
    knowledgeNetwork: 'Knowledge network', flowRecent: 'Flow (latest {count})', openMemories: 'Open memories', goEvolution: 'Go to Evolution', solidDashedHint: 'Solid = a proposed block rewrite; dashed = promotion or gate. Pick a node to see its content.', injectionPreview: 'Injected content (first 300 chars)', gates: 'Gates: {value}', totalActiveProposed: '{total} total · {active} active · {proposed} proposed', usedRefuted: 'Retrieved {used} times · refuted {refuted} times. Promotion only creates proposals; approve them in Evolution.', proposedBy: '{change} · proposed by {proposer}',
    emptyQueue: 'Empty queue', noPendingProposals: 'No pending proposals', waitingDecision: 'Waiting for a human decision', baselineChanged: 'Baseline changed', budgetOutside: 'Outside budget', wouldRewrite: 'Would rewrite', promotion: 'Promotion', gate: 'Gate', networkAria: 'Knowledge network: core blocks, domain packs, tacit knowledge and proposals', networkNodeList: 'Knowledge network node button list', networkNodeButton: '{label}, {sub}',
    mapBlocks: 'Core blocks → injection', mapDomains: 'Domain packs → background', mapKnowledge: 'Tacit knowledge → retrieval', mapProposals: 'Proposals → human approval',
    bridgeTitle: 'MemVault memory bridge', offline: 'Panel offline', readFailedCached: 'Read failed (using the last good injection)', injectionDisabled: 'Injection disabled', injectingState: 'Injecting', snapshot: 'Snapshot {time}', skipCache: 'Bypass the cache and re-read core blocks now', writeFailed: 'Write failed: {error}', readDbFailed: 'Failed to read {path}: {error} — continuing to inject the last good text.', configProblems: 'Configuration problems (defaults kept): {value}', unknownConfig: 'Undeclared configuration keys (ignored): {value}', statusReadFailedWritesDisabled: 'Status read failed; writes are disabled.', statusError: 'Failed to read status: {error}', readOnlyPanel: 'The panel is currently read-only (config panel.writes: false).', viewError: 'Action failed: {error}', yes: 'Yes', no: 'No',
    storageInjection: 'Store and injection', dbFile: 'Store file', file: 'File', injectionScopes: 'Injection scopes', writeScope: 'Write scope', extractorOnly: '(determined by the extractor only)', extraction: 'Extraction', disabledReadOnlyTools: 'Disabled (read-only; tools still work)', enabled: 'Enabled', pathWindowSelfCheck: 'Paths, windows and self-check', stateFile: 'State file', windowPolicy: 'Starts at ≥{turns} turns, after {idle}s idle or {window} turns', pendingExtraction: 'Pending extraction', droppedWindows: 'Dropped windows', droppedCaps: 'Limit {sessions} sessions / {minutes} minutes', droppedOverCap: 'Over limit {over} · expired {expired} ({caps})', droppedNone: 'None ({caps})', transcriptBudget: '≤ {max} chars, skip below {min}', sendAssistantTools: 'Send assistant/tools', endReasons: 'End reasons', watermarkSessions: 'Watermark sessions', pathSourceEnv: 'MEMVAULT_DIR environment variable', pathSourceDiscovered: 'Auto-discovered (directory containing .env)', pathSourceNone: 'Not found (only .env beside the store and in the process environment)', pathSource: 'Path source: {value}', dbNotExists: 'The store file does not exist yet. Writing the first memory (or flushing once) creates it.',
    coreBlocksCount: 'Core blocks ({count})', noBlocks: 'No blocks. Empty contributions are discarded by the assembler, so they never appear in the transcript. Create one with the form below.', recentExtractions: 'Recent extractions ({count})', noDiagnostics: 'No records yet. A record appears after a window goes idle or fills up (ok / skipped / failed).', time: 'Time', turns: 'Turns', chars: 'Chars', result: 'Result', viewProduced: 'View these {count} produced memories', notCreated: 'Does not exist (created on the first write)', fileSummary: '{size} · {age} ago', injectionSummary: '{blocks} blocks · {rendered} / {max} chars', pendingWindow: '{session} · {turns} turns',
    flushConfirm: 'Flush now hands every Session’s pending window to MemVault (one LLM call per window). Continue?',
    flowAll: 'All', flowKnowledge: 'knowledge', flowRetrieval: 'retrieval', flowProposal: 'proposal', flowDomain: 'domain', flowEmpty: 'No flow records yet. Captures, proposals, approvals and domain activations appear here.', flowError: 'Failed to read the timeline: {error}', loadMore: 'Load more', showingCount: 'Showing {shown} / {total}', eventCount: '{count} events', eventCountOne: '{count} event', fullTimeline: 'Full timeline', timelineTitle: 'Full timeline', timelineDrawerHint: 'All currently available flow records, newest first.', unknownDate: 'Unknown date',
    kindKnowledge: 'Knowledge', kindRetrieval: 'Retrieval', kindProposal: 'Proposal', kindDecision: 'Decision', kindDomain: 'Domain',
    toolResults: '{count} results', toolResultOne: '{count} result', toolNotAnswerable: 'not directly answerable', toolNoMatches: 'No matches in this scope.',
  },
}

let activeLocale = 'zh'
let boundTranslate = null
const localeListeners = new Set()

function interpolate(template, params) {
  if (!params) return template
  return String(template).replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(params, name) ? String(params[name]) : match)
}

function setActiveLocale(id) {
  if (typeof id !== 'string' || id.trim() === '') return
  activeLocale = id
}

function getLocaleId() {
  return activeLocale
}

function t(key, params) {
  if (boundTranslate) {
    try { return boundTranslate(key, params) } catch { /* fall through to the bundled dictionaries */ }
  }
  return interpolate(LOCALE[activeLocale]?.[key] ?? LOCALE.en[key] ?? key, params)
}

function subscribeLocale(listener) {
  localeListeners.add(listener)
  return () => localeListeners.delete(listener)
}

function notifyLocaleListeners() {
  for (const listener of [...localeListeners]) {
    try { listener() } catch { /* one subscriber must not block the rest */ }
  }
}

function setLocaleForTest(id) {
  setActiveLocale(id)
  notifyLocaleListeners()
}

function setupLocale(ctx) {
  let service = null
  try { service = ctx.get?.('locale') ?? null } catch { /* locale is optional on older hosts */ }
  const sync = () => {
    try {
      const snapshot = service?.getLocale?.() ?? service?.getSnapshot?.()
      setActiveLocale(snapshot?.active)
    } catch { /* keep the last working locale */ }
  }
  if (service && typeof service.register === 'function') {
    try {
      const dispose = service.register('memvault', LOCALE)
      if (typeof ctx.effect === 'function' && typeof dispose === 'function') {
        try { ctx.effect(() => dispose, 'memvault: locale dictionaries') } catch { /* registration still helps this mount */ }
      }
    } catch { /* dictionary failure must not prevent tab registration */ }
  }
  if (service && typeof service.bind === 'function') {
    try {
      const candidate = service.bind('memvault')
      if (typeof candidate === 'function' && candidate('tabMemory') !== 'tabMemory') boundTranslate = candidate
    } catch { /* use the bundled dictionaries */ }
  }
  sync()
  let unsubscribe = null
  if (service && typeof service.subscribe === 'function') {
    try { unsubscribe = service.subscribe(() => { sync(); notifyLocaleListeners() }) } catch { /* locale stays optional */ }
  }
  return { service, unsubscribe }
}

function intlFormatter(kind, options) {
  try { return new Intl[kind](activeLocale, options) } catch { return new Intl[kind]('en', options) }
}

function formatDate(value, options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  if (value === null || value === undefined || value === '') return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return intlFormatter('DateTimeFormat', options).format(date)
}

function formatTime(value) {
  return formatDate(value, { hour: '2-digit', minute: '2-digit' })
}

function formatNumber(value, options) {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return intlFormatter('NumberFormat', options).format(number)
}

function formatPercent(value, options = {}) {
  return formatNumber(value, { style: 'percent', maximumFractionDigits: 0, ...options })
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${formatNumber(n)} ${t('unitBytes')}`
  if (n < 1024 * 1024) return `${formatNumber(n / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`
  return `${formatNumber(n / (1024 * 1024), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB`
}

function formatAge(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return t('unknown')
  const value = Math.max(0, Number(ms))
  if (value < 1000) return `${formatNumber(value)} ${t('unitMs')}`
  if (value < 60000) return `${formatNumber(Math.round(value / 1000))} ${t('unitSeconds')}`
  if (value < 3600000) return `${formatNumber(Math.round(value / 60000))} ${t('unitMinutes')}`
  return `${formatNumber(Math.round(value / 3600000))} ${t('unitHours')}`
}

Object.assign(MV, {
  LOCALE, setActiveLocale, getLocaleId, t, subscribeLocale, setLocaleForTest, setupLocale,
  formatDate, formatTime, formatNumber, formatPercent, formatBytes, formatAge,
})

// ── src/client/shared.js ───────────────────────────────────────────────────
/** Shared React, theme and small presentational helpers for the MemVault client. */
const { createElement: h, Fragment, useEffect, useMemo, useRef, useState } = require('react')

const NAME = 'dsh-memvault'
const STATUS_URL = '/memvault/api/status'
const REFRESH_URL = '/memvault/api/refresh'
const BLOCKS_URL = '/memvault/api/blocks'
const FLUSH_URL = '/memvault/api/flush'
const MEMORIES_URL = '/memvault/api/memories'
const MEMORY_URL = '/memvault/api/memory'
const FLAG_URL = '/memvault/api/flag'
const REINDEX_URL = '/memvault/api/reindex'
const REVIEW_URL = '/memvault/api/review'
const REPLAY_URL = '/memvault/api/replay'
const PROPOSALS_URL = '/memvault/api/proposals'
const DOMAIN_URL = '/memvault/api/domain'
const KNOWLEDGE_URL = '/memvault/api/knowledge'
const STRUCTURE_URL = '/memvault/api/structure'
const TIMELINE_URL = '/memvault/api/timeline'
const POLL_MS = 15000

const C = {
  bg: 'var(--dsw-alias-bg-base, #ffffff)',
  layer1: 'var(--dsw-alias-bg-layer-1, #f7f8fa)',
  layer2: 'var(--dsw-alias-bg-layer-2, #eef0f4)',
  border: 'var(--dsw-alias-border-l1, #e3e6ec)',
  border2: 'var(--dsw-alias-border-l2, #ccd2dc)',
  fg: 'var(--dsw-alias-label-primary, #1b1f27)',
  muted: 'var(--dsw-alias-label-secondary, #667085)',
  brand: 'var(--dsw-alias-brand-primary, #4d6bfe)',
  ok: 'var(--dsw-alias-state-success-primary, #12805c)',
  warn: 'var(--dsw-alias-state-warn-primary, #b25e09)',
  err: 'var(--dsw-alias-state-error-primary, #c62d2d)',
  idle: 'var(--dsw-alias-state-idle-primary, #98a2b3)',
}

const S = {
  root: { height: '100%', overflow: 'auto', background: C.bg, color: C.fg, fontSize: '13px', lineHeight: 1.55 },
  wrap: { maxWidth: '960px', margin: '0 auto', padding: '18px 22px 40px' },
  bar: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' },
  title: { fontSize: '15px', fontWeight: 600 },
  dot: (tone) => ({ width: '8px', height: '8px', borderRadius: '50%', background: tone, flex: '0 0 8px' }),
  hint: { color: C.muted, fontSize: '12px' },
  spacer: { flex: 1 },
  btn: (primary) => ({
    fontSize: '12px', padding: '4px 12px', borderRadius: '8px', cursor: 'pointer',
    border: `1px solid ${primary ? C.brand : C.border2}`,
    background: primary ? C.brand : 'transparent',
    color: primary ? 'var(--dsw-alias-label-on-color, #ffffff)' : C.fg,
  }),
  card: { border: `1px solid ${C.border}`, borderRadius: '10px', background: C.layer1, padding: '12px 14px', marginBottom: '14px' },
  cardTitle: { fontSize: '12px', fontWeight: 600, color: C.muted, letterSpacing: '.04em', textTransform: 'uppercase', marginBottom: '8px' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px 18px' },
  kv: { display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: 0 },
  k: { color: C.muted, fontSize: '12px', flex: '0 0 auto' },
  v: { fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)', fontSize: '12px', wordBreak: 'break-all' },
  block: { border: `1px solid ${C.border}`, borderRadius: '8px', background: C.bg, padding: '8px 10px', marginBottom: '8px' },
  blockHead: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap', marginBottom: '4px' },
  tag: { fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)', fontSize: '11px', color: C.brand },
  badge: (tone) => ({ fontSize: '11px', padding: '0 6px', borderRadius: '6px', background: C.layer2, color: C.fg, border: `1px solid ${tone}` }),
  body: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '12.5px' },
  diag: { display: 'grid', gridTemplateColumns: '150px 60px 70px 1fr', gap: '2px 10px', fontSize: '12px', fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)' },
  mono: { fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)', fontSize: '11.5px' },
  empty: { color: C.muted, fontSize: '12px' },
  banner: (tone) => ({
    border: `1px solid ${tone}`, borderRadius: '8px', padding: '8px 10px', marginBottom: '14px',
    color: C.fg, fontSize: '12px', background: C.layer1,
  }),
  editor: { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' },
  textarea: {
    width: '100%', boxSizing: 'border-box', minHeight: '72px', resize: 'vertical',
    fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)', fontSize: '12px',
    padding: '6px 8px', borderRadius: '6px', border: `1px solid ${C.border2}`,
    background: C.bg, color: C.fg,
  },
  input: {
    fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)', fontSize: '12px',
    padding: '4px 8px', borderRadius: '6px', border: `1px solid ${C.border2}`,
    background: C.bg, color: C.fg,
  },
  rowActions: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
  small: (tone, filled) => ({
    fontSize: '11.5px', padding: '3px 10px', borderRadius: '7px', cursor: 'pointer',
    border: `1px solid ${tone}`, background: filled ? tone : 'transparent',
    color: filled ? 'var(--dsw-alias-label-on-color, #ffffff)' : C.fg,
  }),
  link: { border: 'none', background: 'transparent', color: C.muted, cursor: 'pointer', padding: 0, fontSize: '12px' },
  toolCard: {
    border: `1px solid ${C.border}`, borderRadius: '10px', background: C.layer1,
    padding: '8px 12px', margin: '6px 0', fontSize: '12.5px', lineHeight: 1.5,
  },
  toolHead: { display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' },
  toolMeta: { color: C.muted, fontSize: '11.5px' },
  toolRow: { display: 'flex', gap: '8px', alignItems: 'baseline', marginTop: '4px', minWidth: 0 },
  toolText: { flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' },
  toolRaw: {
    margin: '4px 0 0', padding: '6px 8px', borderRadius: '6px', background: C.bg,
    border: `1px solid ${C.border}`, fontFamily: 'var(--ds-font-family-code, ui-monospace, SFMono-Regular, Consolas, monospace)',
    fontSize: '11.5px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '260px', overflow: 'auto',
  },
  nodeList: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '6px', marginTop: '8px' },
  filterRow: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' },
  timelineGroup: { marginTop: '10px' },
  timelineGroupHead: { display: 'flex', justifyContent: 'space-between', gap: '8px', color: C.muted, fontSize: '11px', marginBottom: '3px' },
  timelineRow: { display: 'grid', gridTemplateColumns: '52px 74px minmax(0, 1fr)', gap: '8px', alignItems: 'baseline', padding: '3px 0', borderBottom: `1px solid ${C.border}` },
  overlay: { position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15, 23, 42, 0.38)', display: 'flex', justifyContent: 'flex-end' },
  drawer: { width: 'min(560px, 100%)', height: '100%', overflow: 'auto', background: C.bg, color: C.fg, boxShadow: '-12px 0 32px rgba(15,23,42,.18)', padding: '18px 20px 32px', boxSizing: 'border-box' },
  drawerHead: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', position: 'sticky', top: 0, background: C.bg, paddingBottom: '10px', zIndex: 1 },
}

S.nodeButton = { ...S.small(C.muted), textAlign: 'left', whiteSpace: 'normal', lineHeight: 1.35, minHeight: '44px' }

const FOCUS_CSS = '.mv-focus:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px;border-radius:6px}'

const TYPE_LABEL_KEYS = { user: 'typeUser', agent: 'typeAgent', procedural: 'typeProcedural' }
function typeLabel(type) {
  return TYPE_LABEL_KEYS[type] ? t(TYPE_LABEL_KEYS[type]) : (type ?? '?')
}

function useLocaleRevision() {
  const [, setRevision] = useState(0)
  useEffect(() => MV.subscribeLocale(() => setRevision((revision) => revision + 1)), [])
}

function KV({ k, v, mono = true }) {
  const isEmpty = v === null || v === undefined || v === ''
  const isText = typeof v === 'string' || typeof v === 'number'
  return h('div', { style: S.kv },
    h('span', { style: S.k }, k),
    h('span', { style: mono ? S.v : undefined, title: typeof v === 'string' ? v : undefined },
      isEmpty ? '—' : (isText ? String(v) : v)),
  )
}

function Card({ title, children }) {
  return h('div', { style: S.card }, h('div', { style: S.cardTitle }, title), children)
}

function Details({ summary, children }) {
  const [open, setOpen] = useState(false)
  return h('div', { style: { marginTop: '10px' } },
    h('button', {
      type: 'button', className: 'mv-focus', style: S.link, 'aria-expanded': open,
      onClick: () => setOpen((value) => !value),
    }, `${open ? '▾' : '▸'} ${summary}`),
    open && h('div', { style: { marginTop: '10px' } }, children),
  )
}

function CopyId({ id }) {
  const [copied, setCopied] = useState(false)
  return h('button', {
    type: 'button', className: 'mv-focus', style: S.small(copied ? C.ok : C.muted), title: id,
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(id)
        setCopied(true)
        setTimeout(() => setCopied(false), 1200)
      } catch { /* clipboard refused; the title still shows the id */ }
    },
  }, copied ? t('copied') : t('copyId'))
}

const outcomeTone = (outcome) => (String(outcome ?? '').startsWith('ok') ? C.ok
  : String(outcome ?? '').startsWith('skipped') ? C.idle : C.err)

const truncate = (text, max) => {
  const value = String(text ?? '')
  return value.length > max ? `${value.slice(0, Math.max(1, max - 1))}…` : value
}

function httpError(res, json, label = '') {
  return `${label ? `${label} ` : ''}HTTP ${res.status}${json?.error ? ` · ${json.error}` : ''}`
}

async function fetchJson(url, options) {
  const res = await fetch(url, options)
  const json = await res.json().catch(() => null)
  if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json))
  return json
}

Object.assign(MV, {
  h, Fragment, useEffect, useMemo, useRef, useState, NAME,
  STATUS_URL, REFRESH_URL, BLOCKS_URL, FLUSH_URL, MEMORIES_URL, MEMORY_URL, FLAG_URL,
  REINDEX_URL, REVIEW_URL, REPLAY_URL, PROPOSALS_URL, DOMAIN_URL, KNOWLEDGE_URL,
  STRUCTURE_URL, TIMELINE_URL, POLL_MS, C, S, FOCUS_CSS, TYPE_LABEL_KEYS,
  typeLabel, useLocaleRevision, KV, Card, Details, CopyId, outcomeTone, truncate,
  httpError, fetchJson,
})

// ── src/client/poller.js ───────────────────────────────────────────────────
/**
 * One polling controller for every visible MemVault view.
 *
 * Resources are activated by mounted views, so switching tabs naturally stops
 * polling the hidden tab. A cycle has one AbortController; visibility changes,
 * tab changes and disposal abort it. Consecutive failed cycles back off
 * 1/2/4/8/15 seconds and any successful cycle resets the counter.
 */
const POLL_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000]
const EMPTY_POLL_STATE = Object.freeze({ data: null, error: null, loading: false, updatedAt: null })

function createPollController(options = {}) {
  const doc = options.document ?? (typeof document !== 'undefined' ? document : null)
  const fetchImpl = options.fetch ?? (typeof fetch === 'function' ? fetch : null)
  const setTimer = options.setTimeout ?? setTimeout
  const clearTimer = options.clearTimeout ?? clearTimeout
  const intervalMs = options.intervalMs ?? POLL_MS
  const backoffMs = options.backoffMs ?? POLL_BACKOFF_MS
  const active = new Map()
  const states = new Map()
  const listeners = new Set()
  let timer = null
  let inFlight = null
  let generation = 0
  let failures = 0
  let disposed = false
  let refreshQueued = false
  let refreshPromise = null

  const visible = () => !doc || doc.hidden !== true
  const stateOf = (key) => states.get(key) ?? EMPTY_POLL_STATE
  const notify = (key) => {
    for (const listener of [...listeners]) {
      try { listener(key, stateOf(key)) } catch { /* one broken view must not stop polling */ }
    }
  }
  const clearPollTimer = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
  }
  const schedule = (delay) => {
    clearPollTimer()
    if (disposed || !visible() || active.size === 0) return
    timer = setTimer(() => { timer = null; return poll() }, delay)
  }
  const abortInFlight = () => {
    if (!inFlight) return
    generation += 1
    try { inFlight.controller.abort() } catch { /* already aborted */ }
    inFlight = null
  }
  const setLoading = (keys, loading) => {
    for (const key of keys) {
      states.set(key, { ...stateOf(key), loading, error: loading ? null : stateOf(key).error })
      notify(key)
    }
  }

  async function poll() {
    if (disposed || !visible() || active.size === 0) return
    if (inFlight) return inFlight.promise
    const keys = [...active.keys()]
    const controller = new AbortController()
    const runGeneration = ++generation
    const record = { controller, keys, generation: runGeneration, promise: null }
    inFlight = record
    setLoading(keys, true)
    record.promise = (async () => {
      const results = await Promise.allSettled(keys.map((key) => {
        const loader = active.get(key)
        return loader ? Promise.resolve().then(() => loader({ signal: controller.signal, fetch: fetchImpl })) : Promise.resolve(null)
      }))
      if (disposed || runGeneration !== generation || controller.signal.aborted) return
      let failed = false
      results.forEach((result, index) => {
        const key = keys[index]
        if (result.status === 'fulfilled') {
          states.set(key, { data: result.value, error: null, loading: false, updatedAt: Date.now() })
        } else {
          failed = true
          const aborted = result.reason?.name === 'AbortError'
          states.set(key, {
            ...stateOf(key),
            error: aborted ? stateOf(key).error : String(result.reason?.message ?? result.reason),
            loading: false,
            updatedAt: Date.now(),
          })
        }
        notify(key)
      })
      failures = failed ? failures + 1 : 0
      inFlight = null
      schedule(failures > 0 ? backoffMs[Math.min(failures - 1, backoffMs.length - 1)] : intervalMs)
    })()
    return record.promise
  }

  function activate(key, loader, { autoRun = true } = {}) {
    if (disposed) return () => {}
    active.set(key, loader)
    if (autoRun) void poll()
    return () => deactivate(key)
  }

  function deactivate(key) {
    if (!active.has(key)) return
    active.delete(key)
    if (inFlight?.keys.includes(key)) {
      abortInFlight()
      setLoading([...active.keys()], false)
      schedule(0)
    } else if (active.size === 0) {
      clearPollTimer()
    }
  }

  function refresh() {
    if (disposed) return Promise.resolve()
    if (refreshQueued) return refreshPromise
    refreshQueued = true
    refreshPromise = Promise.resolve().then(() => {
      refreshQueued = false
      refreshPromise = null
      if (disposed) return
      clearPollTimer()
      abortInFlight()
      return poll()
    })
    return refreshPromise
  }

  function onVisibilityChange() {
    if (!visible()) {
      clearPollTimer()
      abortInFlight()
      setLoading([...active.keys()], false)
    } else {
      void poll()
    }
  }

  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisibilityChange)
  }

  return {
    activate,
    deactivate,
    refresh,
    poll,
    get: stateOf,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    activeKeys: () => [...active.keys()],
    dispose() {
      disposed = true
      clearPollTimer()
      abortInFlight()
      listeners.clear()
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('visibilitychange', onVisibilityChange)
      }
    },
  }
}

/**
 * Register a mounted view's resource with the shared controller. The loader is
 * kept in a ref so query changes never tear down the subscription; `deps`
 * explicitly requests an immediate refresh when the query changes.
 */
function usePollResource(controller, key, loader, deps = []) {
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const [, setRevision] = useState(0)
  useEffect(() => {
    if (!controller) return undefined
    const unsubscribeState = controller.subscribe(() => setRevision((revision) => revision + 1))
    const deactivate = controller.activate(key, (context) => loaderRef.current(context), { autoRun: false })
    return () => {
      deactivate()
      unsubscribeState()
    }
  }, [controller, key])
  useEffect(() => {
    if (controller) controller.refresh().catch(() => {})
  }, [controller, key, ...deps])
  return controller ? controller.get(key) : EMPTY_POLL_STATE
}

Object.assign(MV, { POLL_BACKOFF_MS, EMPTY_POLL_STATE, createPollController, usePollResource })

// ── src/client/timeline.js ─────────────────────────────────────────────────
/** Bounded sidebar flow, date grouping, type filters and the complete timeline drawer. */
const FLOW_PAGE_SIZE = 10
const FLOW_LOAD_STEP = 20
const FLOW_MAX_ITEMS = 200
const FLOW_FILTERS = ['all', 'knowledge', 'retrieval', 'proposal', 'domain']

function flowCategory(kind) {
  const value = String(kind ?? '')
  if (value === 'knowledge' || value.startsWith('knowledge:')) return 'knowledge'
  if (value === 'retrieval' || value.startsWith('retrieval:')) return 'retrieval'
  if (value === 'proposal' || value === 'decision' || value.startsWith('proposal:')) return 'proposal'
  if (value.startsWith('domain:')) return 'domain'
  return 'other'
}

function filterFlowEvents(events, filter = 'all') {
  const list = Array.isArray(events) ? events : []
  return list
    .filter((event) => filter === 'all' || flowCategory(event?.kind) === filter)
    .slice()
    .sort((a, b) => String(b?.at ?? '').localeCompare(String(a?.at ?? '')))
}

function groupFlowEvents(events) {
  const groups = []
  const byKey = new Map()
  for (const event of events) {
    const date = new Date(event?.at)
    const valid = !Number.isNaN(date.getTime())
    const key = valid
      ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
      : `unknown:${event?.at ?? ''}`
    let group = byKey.get(key)
    if (!group) {
      group = { key, at: event?.at, valid, items: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.items.push(event)
  }
  return groups
}

function flowKindLabel(kind) {
  const value = String(kind ?? '')
  if (value === 'knowledge' || value.startsWith('knowledge:')) return t('kindKnowledge')
  if (value === 'retrieval' || value.startsWith('retrieval:')) return t('kindRetrieval')
  if (value === 'proposal' || value.startsWith('proposal:')) return t('kindProposal')
  if (value === 'decision') return t('kindDecision')
  if (value.startsWith('domain:')) return t('kindDomain')
  return value || '—'
}

function flowTone(kind) {
  const category = flowCategory(kind)
  if (category === 'knowledge') return C.warn
  if (category === 'proposal') return C.brand
  if (category === 'domain') return C.ok
  if (category === 'retrieval') return C.muted
  return C.muted
}

function FlowTimeline({ events, error, initialLimit = FLOW_PAGE_SIZE, showFilters = true, onOpenTimeline, unlimited = false }) {
  const [filter, setFilter] = useState('all')
  const [limit, setLimit] = useState(initialLimit)
  useEffect(() => { setLimit(initialLimit) }, [filter, initialLimit])

  if (error) return h('div', { style: S.banner(C.warn), role: 'alert' }, t('flowError', { error }))
  const filtered = filterFlowEvents(events, filter)
  if (filtered.length === 0) {
    return h(Fragment, null,
      showFilters && h(FlowFilters, { filter, setFilter }),
      h('div', { style: S.empty }, t('flowEmpty')),
    )
  }

  const cap = unlimited ? filtered.length : Math.min(limit, FLOW_MAX_ITEMS)
  const shown = filtered.slice(0, cap)
  const groups = groupFlowEvents(shown)
  const canLoadMore = !unlimited && shown.length < Math.min(filtered.length, FLOW_MAX_ITEMS)
  return h(Fragment, null,
    showFilters && h(FlowFilters, { filter, setFilter }),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } },
      groups.map((group) => h('section', { key: group.key, style: S.timelineGroup, 'aria-label': group.valid ? formatDate(group.at) : t('unknownDate') },
        h('div', { style: S.timelineGroupHead },
          h('span', null, group.valid ? formatDate(group.at) : t('unknownDate')),
          h('span', null, t(group.items.length === 1 ? 'eventCountOne' : 'eventCount', { count: formatNumber(group.items.length) })),
        ),
        group.items.map((event, index) => h('div', {
          key: `${event.at}-${index}`,
          style: S.timelineRow,
        },
          h('time', { style: S.hint, dateTime: event.at }, formatTime(event.at)),
          h('span', { style: { ...S.badge(flowTone(event.kind)), fontSize: '10px' } }, flowKindLabel(event.kind)),
          h('span', { style: { minWidth: 0 } },
            h('span', { style: { fontWeight: 500 } }, truncate(event.label, 28)),
            event.detail ? h('span', { style: { ...S.hint, marginLeft: '6px' } }, truncate(event.detail, 48)) : null),
        )),
      )),
    ),
    h('div', { style: { ...S.rowActions, marginTop: '8px' } },
      h('span', { style: S.hint }, t('showingCount', { shown: formatNumber(shown.length), total: formatNumber(filtered.length) })),
      canLoadMore && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted),
        onClick: () => setLimit((value) => Math.min(FLOW_MAX_ITEMS, value + FLOW_LOAD_STEP)),
      }, t('loadMore')),
      onOpenTimeline && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: onOpenTimeline }, t('fullTimeline')),
    ),
  )
}

function FlowFilters({ filter, setFilter }) {
  return h('div', { style: S.filterRow, role: 'group', 'aria-label': t('timeline') },
    FLOW_FILTERS.map((value) => h('button', {
      key: value,
      type: 'button',
      className: 'mv-focus',
      style: S.small(filter === value ? C.brand : C.muted, filter === value),
      'aria-pressed': filter === value,
      onClick: () => setFilter(value),
    }, t(`flow${value[0].toUpperCase()}${value.slice(1)}`))),
  )
}

function TimelineDrawer({ open, events, error, onClose }) {
  const closeRef = useRef(null)
  const drawerRef = useRef(null)
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const previous = document.activeElement
    closeRef.current?.focus?.()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
      if (event.key !== 'Tab' || !drawerRef.current) return
      const focusable = [...drawerRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((element) => !element.disabled)
      if (focusable.length === 0) { event.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.focus) previous.focus()
    }
  }, [open])
  if (!open) return null
  return h('div', { style: S.overlay, onClick: onClose },
    h('aside', {
      ref: drawerRef,
      role: 'dialog', 'aria-modal': 'true', 'aria-label': t('timelineTitle'),
      style: S.drawer, onClick: (event) => event.stopPropagation(),
      onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation?.(); onClose?.() } },
    },
      h('div', { style: S.drawerHead },
        h('strong', null, t('timelineTitle')),
        h('span', { style: S.spacer }),
        h('button', { ref: closeRef, type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: onClose, 'aria-label': t('close') }, t('close')),
      ),
      h('div', { style: { ...S.hint, marginBottom: '10px' } }, t('timelineDrawerHint')),
      h(FlowTimeline, { events, error, unlimited: true, showFilters: true }),
    ),
  )
}

Object.assign(MV, {
  FLOW_PAGE_SIZE, FLOW_LOAD_STEP, FLOW_MAX_ITEMS, FLOW_FILTERS,
  flowCategory, filterFlowEvents, groupFlowEvents, flowKindLabel, flowTone,
  FlowTimeline, FlowFilters, TimelineDrawer,
})

// ── src/client/tool-cards.js ───────────────────────────────────────────────
/** Read-only, localized tool.call.toolview cards for memory_search and memory_add. */
function toolArg(block, key) {
  const reader = block?.args
  if (!reader || typeof reader.text !== 'function') return ''
  try {
    const value = reader.text(key)
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

function toolResult(block) {
  const parts = Array.isArray(block?.content) ? block.content : []
  const raw = parts
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
  if (raw.trim() === '') return { value: null, raw: '' }
  try {
    const parsed = JSON.parse(raw)
    return { value: parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null, raw }
  } catch {
    return { value: null, raw }
  }
}

function scopeLabel(block) {
  return [toolArg(block, 'user_id'), toolArg(block, 'agent_id'), toolArg(block, 'run_id')]
    .filter(Boolean)
    .join(' · ')
}

function ToolShell({ title, tone, meta, children }) {
  return h('div', { style: S.toolCard },
    h('div', { style: S.toolHead },
      h('span', { style: S.badge(tone) }, title),
      meta ? h('span', { style: S.toolMeta }, meta) : null),
    children)
}

function renderRaw(block, raw) {
  if (block?.isError) {
    return h('div', { style: { ...S.toolText, color: C.err } }, block.error?.reason ?? block.error?.code ?? t('callFailed'))
  }
  if (raw === '') return h('div', { style: S.hint }, t('noResult'))
  return h('pre', { style: S.toolRaw }, raw)
}

function MemorySearchCard({ phase, block }) {
  const [expanded, setExpanded] = useState(false)
  const query = toolArg(block, 'query')
  const scope = scopeLabel(block)

  if (phase !== 'result') {
    return h(ToolShell, { title: t('memorySearch'), tone: C.brand, meta: scope },
      h('div', { style: S.toolText }, query || t('noQuery')),
      h('div', { style: { ...S.hint, marginTop: '4px' } }, phase === 'preparing' ? t('waitingArgs') : t('searching')))
  }

  const { value, raw } = toolResult(block)
  if (block?.isError || value === null) {
    return h(ToolShell, { title: t('memorySearch'), tone: block?.isError ? C.err : C.warn, meta: scope },
      h('div', { style: S.toolText }, query || t('noQuery')),
      renderRaw(block, raw))
  }

  const results = Array.isArray(value.results) ? value.results.filter((row) => row && typeof row === 'object') : []
  const answerable = value.answerable !== false
  const shown = expanded ? results : results.slice(0, 5)
  const hidden = results.length - shown.length
  const note = typeof value.note === 'string' ? value.note : ''
  const meta = [scope, t(results.length === 1 ? 'toolResultOne' : 'toolResults', { count: formatNumber(results.length) }) + (answerable ? '' : ` · ${t('toolNotAnswerable')}`)].filter(Boolean).join(' · ')

  return h(ToolShell, { title: t('memorySearch'), tone: answerable ? C.brand : C.warn, meta },
    h('div', { style: S.toolText }, query || t('noQuery')),
    results.length === 0
      ? h('div', { style: { ...S.hint, marginTop: '4px' } }, note || t('toolNoMatches'))
      : shown.map((row, index) => h('div', { key: row.id ?? index, style: S.toolRow },
          h('span', { style: { ...S.mono, color: C.muted, flex: '0 0 auto' } }, String(row.id ?? '').slice(0, 10)),
          h('span', { style: S.toolText }, String(row.text ?? '')),
          typeof row.score === 'number' ? h('span', { style: { ...S.hint, flex: '0 0 auto' } }, formatNumber(row.score, { minimumFractionDigits: 3, maximumFractionDigits: 3 })) : null)),
    hidden > 0 ? h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: () => setExpanded((value) => !value) }, expanded ? t('collapse') : t('expandAllCount', { count: formatNumber(hidden) })) : null,
    h('details', { style: { ...S.hint, marginTop: '4px' } },
      h('summary', { style: { cursor: 'pointer' } }, t('rawResult')),
      h('pre', { style: S.toolRaw }, raw)),
    note && results.length > 0 ? h('div', { style: { ...S.hint, marginTop: '4px' } }, note) : null)
}

function MemoryAddCard({ phase, block }) {
  const text = toolArg(block, 'text')
  const type = toolArg(block, 'type') || 'user'
  const scope = scopeLabel(block)

  if (phase !== 'result') {
    return h(ToolShell, { title: t('remember'), tone: C.brand, meta: [typeLabel(type), scope].filter(Boolean).join(' · ') },
      h('div', { style: S.toolText }, text || t('emptyText')),
      h('div', { style: { ...S.hint, marginTop: '4px' } }, phase === 'preparing' ? t('waitingArgs') : t('writing')))
  }

  const { value, raw } = toolResult(block)
  if (block?.isError || value === null) {
    return h(ToolShell, { title: t('remember'), tone: block?.isError ? C.err : C.warn, meta: scope },
      h('div', { style: S.toolText }, text || t('emptyText')),
      renderRaw(block, raw))
  }

  return h(ToolShell, {
    title: t('remember'),
    tone: value.embedded === false ? C.warn : C.ok,
    meta: [typeLabel(type), scope, typeof value.id === 'string' ? value.id.slice(0, 12) : ''].filter(Boolean).join(' · '),
  },
    h('div', { style: S.toolText }, String(value.text ?? text ?? '')),
    value.embedded === false && h('div', { style: S.hint }, `${t('savedNoVector')}${value.embeddingError ? ` · ${value.embeddingError}` : ''}`))
}

const MEMORY_TOOL_VIEWS = {
  memory_search: MemorySearchCard,
  memory_add: MemoryAddCard,
}

Object.assign(MV, {
  toolArg, toolResult, scopeLabel, ToolShell, renderRaw,
  MemorySearchCard, MemoryAddCard, MEMORY_TOOL_VIEWS,
})

// ── src/client/board.js ────────────────────────────────────────────────────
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

// ── src/client/structure.js ────────────────────────────────────────────────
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

// ── src/client/memories.js ─────────────────────────────────────────────────
/** Memory provenance, review queue and stored-memory browser. */
const PAGE_SIZES = [10, 20, 50, 100]

function auditActionTone(action) {
  return String(action).toLowerCase() === 'delete' ? C.err : C.ok
}

function MemoryDetails({ id }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    fetch(`${MEMORY_URL}?id=${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
      .then(({ res, json }) => {
        if (!alive) return
        if (!res.ok || json?.ok !== true) setError(httpError(res, json))
        else { setError(null); setData(json) }
      })
      .catch((err) => { if (alive && err?.name !== 'AbortError') setError(String(err?.message ?? err)) })
    return () => { alive = false; controller.abort() }
  }, [id])

  return h('div', { style: { ...S.block, background: C.layer2, marginTop: '6px' } },
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readMemoryError', { error })),
    !error && !data && h('div', { style: S.empty }, t('loading')),
    !error && data && h(Fragment, null,
      h('div', { style: S.cardTitle }, t('historyCount', { count: formatNumber(data.history?.length ?? 0) })),
      (data.history?.length ?? 0) === 0
        ? h('div', { style: S.empty }, t('noHistory'))
        : data.history.map((entry, i) => h('div', { key: i, style: { marginBottom: '8px' } },
            h('div', { style: S.mono },
              h('span', { style: S.badge(auditActionTone(entry.action)) }, entry.action ?? '?'),
              ' ',
              entry.at ? formatDate(entry.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'),
            entry.old && h('div', { ...S.body, style: { ...S.body, color: C.muted } }, t('oldValue', { value: entry.old })),
            entry.new && h('div', { style: S.body }, t('newValue', { value: entry.new })),
          )),
      h('div', { style: S.cardTitle }, t('relationsCount', { count: formatNumber(data.relations?.length ?? 0) })),
      (data.relations?.length ?? 0) === 0
        ? h('div', { style: S.empty }, t('noRelations'))
        : data.relations.map((rel) => h('div', { key: `${rel.direction}-${rel.id}`, style: { ...S.block, background: C.bg } },
            h('div', { style: S.blockHead },
              h('span', { style: S.badge(C.idle) }, rel.direction === 'out' ? t('outgoing') : t('incoming')),
              h('span', { style: S.mono, title: rel.id }, `${String(rel.id).slice(0, 12)}…`),
              h('span', { style: S.badge(rel.alive ? C.idle : C.warn) }, rel.weight === null ? '—' : t('weight', { value: formatNumber(rel.weight, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) })),
              !rel.alive && h('span', { style: S.badge(C.warn) }, t('missingOther')),
            ),
            rel.text && h('div', { style: S.body }, rel.text),
          )),
    ),
  )
}

async function loadReview({ fetch: fetchImpl, signal }) {
  const res = await fetchImpl(REVIEW_URL, { signal })
  const json = await res.json().catch(() => null)
  if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, t('pendingReview')))
  return json
}

function ReviewCard({ refreshToken = 0, onChanged, onError, writable = false, controller = null, data: providedData, error: providedError }) {
  const state = usePollResource(controller, 'review', loadReview, [refreshToken])
  const data = providedData ?? state.data
  const error = providedError ?? state.error
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')
  const [extractor, setExtractor] = useState('inherit')
  const [busy, setBusy] = useState(false)

  useEffect(() => { onError?.(error ?? null) }, [error, onError])

  const copyRequest = async () => {
    try {
      await navigator.clipboard.writeText(data?.request ?? '')
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) { onError?.(String(err?.message ?? err)) }
  }

  const openReplay = (item) => {
    setEditing(item)
    setDraft(item.inputText ?? '')
    setExtractor('inherit')
  }

  const unflag = async (id) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(FLAG_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, flagged: false }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else {
        onError?.(null)
        controller?.refresh()
        onChanged?.()
      }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const runReplay = async () => {
    if (!writable || data?.replayEnabled !== true) return
    if (!window.confirm(t('replayConfirm'))) return
    setBusy(true)
    try {
      const res = await fetch(REPLAY_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: editing.window.inputKey, text: draft, extractor }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setEditing(null); controller?.refresh(); onChanged?.() }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const items = data?.items ?? []
  if (error) return h('div', { style: S.banner(C.err), role: 'alert' }, t('readReviewError', { error }))
  if (items.length === 0) return null

  return h(Card, { title: t('reviewCount', { count: formatNumber(data.total), truncated: data.truncated ? '+' : '' }) },
    h('div', { style: S.rowActions },
      h('span', { style: S.hint }, t('reviewHint')),
      h('span', { style: S.spacer }),
      h('button', { type: 'button', className: 'mv-focus', style: S.small(copied ? C.ok : C.brand), onClick: copyRequest },
        copied ? t('copied') : t('copyRequest')),
    ),
    items.map((item) => h('div', { key: item.id, style: { ...S.block, borderColor: C.warn, marginTop: '8px' } },
      h('div', { style: S.blockHead },
        h('span', { style: S.badge(C.warn) }, t('pendingReview')),
        h('span', { style: S.mono, title: item.id }, `${String(item.id).slice(0, 12)}…`),
        item.note && h('span', { style: S.badge(C.idle) }, item.note),
        h('span', { style: S.spacer }),
        item.replayable && data?.replayEnabled === true && writable && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), disabled: busy, onClick: () => openReplay(item) }, t('replayWindow')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy || !writable, onClick: () => unflag(item.id) }, t('unflag')),
        h(CopyId, { id: item.id }),
      ),
      h('div', { style: S.body }, item.memory),
      h('div', { style: { ...S.hint, marginTop: '4px' } },
        [
          item.window ? t('fromWindow', { seq: formatNumber(item.window.seq ?? '?'), time: item.window.at ? formatDate(item.window.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : t('unknownTime') }) : t('windowExpired'),
          item.replayable ? (data?.replayEnabled !== true ? t('replayDisabled') : !writable ? t('readOnlyReplay') : t('replayable')) : t('replayExpired'),
          item.history?.length ? t('audit', { actions: item.history.map((entry) => entry.action ?? '?').join('→') }) : null,
        ].filter(Boolean).join('  ·  ')),
      editing?.id === item.id && h('div', { style: S.editor },
        h('textarea', {
          style: { ...S.textarea, minHeight: '140px' }, value: draft, spellCheck: false,
          onChange: (e) => setDraft(e.target.value),
        }),
        h('div', { style: S.rowActions },
          h('select', { style: S.input, value: extractor, onChange: (e) => setExtractor(e.target.value) },
            h('option', { value: 'inherit' }, t('extractorInherit')),
            h('option', { value: 'rule' }, t('extractorRule')),
            h('option', { value: 'llm' }, t('extractorLlm'))),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.warn, true), disabled: busy, onClick: runReplay }, busy ? t('queued') : t('confirmReplay')),
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setEditing(null) }, t('cancel')),
          h('span', { style: S.hint }, t('replayHint')),
        ),
      ),
    )),
  )
}

function MemoryRow({ row, flagged, busy, onFlag, onError, window: producedBy, writable = false }) {
  const [open, setOpen] = useState(false)
  const meta = [
    row.user ? `user=${row.user}` : null,
    row.agent ? `agent=${row.agent}` : null,
    row.run ? `run=${row.run}` : null,
    producedBy ? t('fromWindowReplay', { seq: formatNumber(producedBy.seq ?? '?') }) : null,
    row.updatedAt ? t('updated', { time: formatDate(row.updatedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }) : null,
  ].filter(Boolean).join('  ·  ')
  return h('div', { style: { ...S.block, borderColor: flagged ? C.warn : undefined } },
    h('div', { style: S.blockHead },
      h('span', { style: S.badge(C.idle) }, typeLabel(row.type)),
      h('span', { style: S.mono, title: row.id }, `${String(row.id).slice(0, 12)}…`),
      h('span', { style: S.badge(C.idle) }, t('charCount', { count: formatNumber(row.chars) })),
      row.metadata?.retyped_from && h('span', {
        style: S.badge(C.idle),
        title: t('autoRetypeHint', { from: row.metadata.retyped_from, to: row.type }),
      }, t('autoRetyped')),
      flagged && h('span', { style: S.badge(C.warn) }, t('pendingReview')),
      h('span', { style: S.spacer }),
      h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => setOpen((v) => !v), 'aria-expanded': open }, open ? t('collapse') : t('details')),
      h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(flagged ? C.ok : C.warn, flagged),
        disabled: busy || !writable,
        title: t('flagHint'),
        onClick: () => onFlag(row.id, !flagged),
      }, flagged ? t('reviewed') : t('markReview')),
      h(CopyId, { id: row.id }),
    ),
    h('div', { style: S.body }, row.memory),
    h('div', { style: { ...S.hint, marginTop: '4px' } }, meta),
    row.metadata && h('div', { style: { ...S.mono, color: C.muted, marginTop: '4px' } }, JSON.stringify(row.metadata)),
    open && h(MemoryDetails, { id: row.id }),
  )
}

function loadMemories({ fetch: fetchImpl, signal }, { query, ids, onlyFlagged, onlyRetyped, scopes }) {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.type) params.set('type', query.type)
  if (ids) params.set('ids', ids)
  if (onlyFlagged) params.set('flagged', '1')
  if (onlyRetyped) params.set('retyped', '1')
  if (scopes.user) params.set('user', scopes.user)
  if (scopes.agent) params.set('agent', scopes.agent)
  if (scopes.run) params.set('run', scopes.run)
  params.set('limit', String(query.limit))
  params.set('offset', String(query.offset))
  return fetchImpl(`${MEMORIES_URL}?${params}`, { signal })
    .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
    .then(({ res, json }) => {
      if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json, t('memories')))
      return json
    })
}

function MemoriesView({ onError, initialIds = '', writable = false, refreshToken = 0, controller = null }) {
  const [draft, setDraft] = useState('')
  const [ids, setIds] = useState(initialIds)
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const [onlyRetyped, setOnlyRetyped] = useState(false)
  const [scopes, setScopes] = useState({ user: '', agent: '', run: '' })
  const [busy, setBusy] = useState(false)
  const [reviewToken, setReviewToken] = useState(0)
  const [query, setQuery] = useState({ q: '', type: '', limit: 20, offset: 0 })
  const state = usePollResource(
    controller,
    'memories',
    (context) => loadMemories(context, { query, ids, onlyFlagged, onlyRetyped, scopes }),
    [query, ids, onlyFlagged, onlyRetyped, scopes, refreshToken],
  )
  const data = state.data
  const error = state.error
  const loading = state.loading

  useEffect(() => { onError?.(error ?? null) }, [error, onError])

  const flagRow = async (id, flagged) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(FLAG_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, flagged }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else {
        onError?.(null)
        setReviewToken((n) => n + 1)
        controller?.refresh()
      }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const submit = (event) => {
    event?.preventDefault?.()
    setQuery((current) => ({ ...current, q: draft, offset: 0 }))
  }
  const total = data?.total ?? 0
  const from = total === 0 ? 0 : (data?.offset ?? 0) + 1
  const to = Math.min(total, (data?.offset ?? 0) + (data?.rows?.length ?? 0))
  const flags = data?.flags ?? {}
  const scopeEntries = Object.entries(scopes).filter(([, value]) => value)
  const scopeText = scopeEntries.length > 0 ? scopeEntries.map(([key, value]) => `${key}=${value}`).join(' · ') : t('allScopes')
  const setScope = (key, value) => {
    setScopes((current) => ({ ...current, [key]: value }))
    setQuery((current) => ({ ...current, offset: 0 }))
  }

  return h(Fragment, null,
    h(ReviewCard, {
      refreshToken: `${reviewToken}:${query.offset}`,
      onError,
      writable,
      controller,
      onChanged: () => { setReviewToken((n) => n + 1); controller?.refresh() },
    }),
    h(Card, { title: t('browseTitle') },
      h('form', { style: { ...S.rowActions, marginBottom: '10px' }, onSubmit: submit },
        h('input', {
          style: { ...S.input, flex: 1, minWidth: '180px' },
          value: draft, placeholder: t('substringPlaceholder'), 'aria-label': t('substringPlaceholder'),
          onChange: (e) => setDraft(e.target.value),
        }),
        h('select', {
          style: S.input, value: query.type, 'aria-label': t('typeDistribution'),
          onChange: (e) => setQuery((c) => ({ ...c, type: e.target.value, offset: 0 })),
        },
          h('option', { value: '' }, t('allTypes')),
          ...Object.entries(TYPE_LABEL_KEYS).map(([value, key]) => h('option', { key: value, value }, t(key))),
        ),
        h('select', {
          style: S.input, value: String(query.limit), 'aria-label': t('pageSize', { count: formatNumber(query.limit) }),
          onChange: (e) => setQuery((c) => ({ ...c, limit: Number(e.target.value), offset: 0 })),
        }, ...PAGE_SIZES.map((size) => h('option', { key: size, value: String(size) }, t('pageSize', { count: formatNumber(size) })))),
        h('button', { type: 'submit', className: 'mv-focus', style: S.small(C.brand, true), disabled: loading }, loading ? t('querying') : t('query')),
      ),
      h('div', { style: { ...S.rowActions, marginBottom: '8px' }, role: 'group', 'aria-label': t('scopeFilter') },
        ...['user', 'agent', 'run'].map((key) => h('label', { key, style: { ...S.hint, display: 'flex', gap: '5px', alignItems: 'center' } },
          h('span', null, key),
          h('input', {
            style: { ...S.input, width: '120px' }, value: scopes[key], placeholder: t('scopeId'),
            'aria-label': `${key} ${t('scopeId')}`,
            onChange: (event) => setScope(key, event.target.value),
          }))),
        scopeEntries.length > 0 && h('button', {
          type: 'button', className: 'mv-focus', style: S.small(C.muted),
          onClick: () => { setScopes({ user: '', agent: '', run: '' }); setQuery((current) => ({ ...current, offset: 0 })) },
        }, t('clearScopes')),
      ),
      h('div', { style: { ...S.rowActions, marginBottom: '8px' } },
        h('span', { style: S.badge(C.brand), title: t('currentScope') }, `${t('currentScope')}: ${scopeText}`),
        h('label', { style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' } },
          h('input', {
            type: 'checkbox', checked: onlyFlagged,
            onChange: (e) => { setOnlyFlagged(e.target.checked); setQuery((c) => ({ ...c, offset: 0 })) },
          }),
          t('onlyFlagged', { count: formatNumber(data?.flaggedCount ?? 0) })),
        (data?.retypedCount ?? 0) > 0 && h('label', {
          style: { ...S.hint, display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' },
          title: t('retypedHint'),
        },
          h('input', {
            type: 'checkbox', checked: onlyRetyped,
            onChange: (e) => { setOnlyRetyped(e.target.checked); setQuery((c) => ({ ...c, offset: 0 })) },
          }),
          t('onlyRetyped', { count: formatNumber(data?.retypedCount ?? 0) })),
        h('span', { style: S.spacer }),
        h('span', { style: S.hint },
          total === 0 ? t('noMatches') : t('rangeSummary', { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total) })),
        ids && h('span', { style: S.badge(C.brand) },
          t('producedOnly', { count: formatNumber(ids.split(',').filter(Boolean).length) }),
          ' ',
          h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), onClick: () => { setIds(''); setQuery((c) => ({ ...c, offset: 0 })) } }, t('clear'))),
      ),
    ),
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readMemoriesError', { error })),
    !error && (data?.rows?.length ?? 0) === 0 && h('div', { style: S.empty }, t('noMatchingMemories')),
    !error && (data?.rows ?? []).map((row) => h(MemoryRow, {
      key: row.id, row, busy,
      flagged: Object.hasOwn(flags, row.id),
      window: data?.produced?.[row.id] ?? null,
      onFlag: flagRow,
      onError,
      writable,
    })),
    !error && total > (data?.limit ?? 0) && h('div', { style: { ...S.rowActions, marginTop: '10px' } },
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: (data?.offset ?? 0) === 0,
        onClick: () => setQuery((c) => ({ ...c, offset: Math.max(0, c.offset - c.limit) })),
      }, t('previousPage')),
      h('span', { style: S.hint }, `${formatNumber((data?.offset ?? 0) / (data?.limit ?? 1) + 1)} / ${formatNumber(Math.ceil(total / (data?.limit ?? 1)))}`),
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: to >= total,
        onClick: () => setQuery((c) => ({ ...c, offset: c.offset + c.limit })),
      }, t('nextPage')),
    ),
  )
}

Object.assign(MV, { PAGE_SIZES, auditActionTone, MemoryDetails, loadReview, ReviewCard, MemoryRow, loadMemories, MemoriesView })

// ── src/client/proposals.js ────────────────────────────────────────────────
/** Human approval surfaces: core-block proposals and domain packs. */
const PROPOSAL_TONE = {
  pending: C.brand,
  stale: C.warn,
  approved: C.brand,
  applied: C.ok,
  rejected: C.err,
  rolled_back: C.warn,
  expired: C.idle,
}

const DOMAIN_STATUS_TONE = {
  active: C.ok,
  draft: C.idle,
  stale: C.warn,
  suspended: C.muted,
  retired: C.muted,
}

function proposalStatusLabel(status) {
  const keys = {
    pending: 'pending', stale: 'stale', approved: 'approved', applied: 'applied',
    rejected: 'statusRejected', rolled_back: 'statusRolledBack', expired: 'statusExpired',
  }
  return keys[status] ? t(keys[status]) : (status ?? '—')
}

function domainStatusLabel(status) {
  const keys = { active: 'statusActive', draft: 'statusDraft', stale: 'stale', suspended: 'statusSuspended', retired: 'statusRetired' }
  return keys[status] ? t(keys[status]) : (status ?? '—')
}

function ProposalRow({ item, writable, busy, onDecide }) {
  const tone = PROPOSAL_TONE[item.status] ?? C.muted
  const open = item.status === 'pending' || item.status === 'stale'
  const evidence = Array.isArray(item.evidence) ? item.evidence : []
  return h('div', { style: { ...S.card, marginBottom: '8px' } },
    h('div', { style: S.toolHead },
      h('span', { style: S.v }, `${item.scopeType}/${item.scopeId}/${item.label}`),
      h('span', { style: S.small(tone) }, proposalStatusLabel(item.status)),
      h('span', { style: S.toolMeta }, `${item.changeKind} · ${item.proposer} · ${t('confidence', { value: formatPercent(item.confidence ?? 0) })}`),
      h('span', { style: S.toolMeta }, t('ago', { age: formatAge(Date.now() - Date.parse(item.createdAt)) })),
    ),
    item.changeKind === 'delete'
      ? h('div', { style: S.toolText }, t('deleteThisBlock'))
      : h('div', null,
        item.baseValue !== null && item.baseValue !== undefined && h('div', { style: S.toolRaw }, `− ${item.baseValue}`),
        h('div', { style: S.toolRaw }, `+ ${item.proposedValue}`),
      ),
    evidence.length > 0 && h('div', { style: S.toolMeta },
      t('evidenceLabel', { value: evidence.map((e) => e.quote ?? '').filter(Boolean).slice(0, 3).join(' / ') })),
    item.decisionNote && h('div', { style: S.toolMeta }, t('reason', { value: item.decisionNote })),
    h('div', { style: { ...S.rowActions, marginTop: '6px' } },
      open && h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(writable ? C.ok : C.muted),
        disabled: !writable || busy,
        title: writable ? t('writeCoreBlock') : t('readOnlyConfig'),
        onClick: () => onDecide(item.id, 'approve'),
      }, t('approve')),
      open && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.err),
        disabled: !writable || busy,
        onClick: () => onDecide(item.id, 'reject'),
      }, t('reject')),
      item.status === 'applied' && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.warn),
        disabled: !writable || busy,
        onClick: () => onDecide(item.id, 'rollback'),
      }, t('rollback')),
    ),
  )
}

function DomainRow({ pack, injected, writable, busy, onStatus }) {
  const tone = DOMAIN_STATUS_TONE[pack.status] ?? C.muted
  const approve = pack.status === 'draft' || pack.status === 'stale' || pack.status === 'suspended'
  return h('div', { style: { ...S.card, marginBottom: '8px' } },
    h('div', { style: S.toolHead },
      h('span', { style: S.v }, pack.domainId),
      h('span', { style: S.toolMeta }, pack.name),
      h('span', { style: S.small(tone) }, domainStatusLabel(pack.status)),
      injected && h('span', { style: S.small(C.brand) }, t('injected')),
      pack.useCount > 0 && h('span', { style: S.toolMeta }, t('usedTimes', { count: formatNumber(pack.useCount) })),
    ),
    h('div', { style: S.toolRaw }, pack.indexText),
    h('div', { style: S.toolMeta },
      t('triggers', { value: (pack.signals?.keywords ?? []).slice(0, 6).join('、') || '—' })
      + `　${t('markers', { value: (pack.signals?.fileMarkers ?? []).slice(0, 4).join('、') || '—' })}`
      + `　${t('sources', { count: formatNumber((pack.sources ?? []).length) })}`),
    h('div', { style: { ...S.rowActions, marginTop: '6px' } },
      approve && h('button', {
        type: 'button', className: 'mv-focus',
        style: S.small(writable ? C.ok : C.muted),
        disabled: !writable || busy,
        title: writable ? t('approveAfter') : t('readOnly'),
        onClick: () => onStatus(pack.domainId, 'active'),
      }, pack.status === 'draft' ? t('approve') : t('restore')),
      pack.status === 'active' && h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.muted),
        disabled: !writable || busy,
        onClick: () => onStatus(pack.domainId, 'suspended'),
      }, t('suspend')),
    ),
  )
}

function ProposalsView({ writable, onError, refreshToken = 0, controller = null }) {
  const state = usePollResource(controller, 'summary', loadBoardSummary, [refreshToken])
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const summary = state.data
  const items = summary?.proposals?.items ?? []
  const counts = summary?.proposals?.summary ?? null
  const domains = summary?.shelf?.domains ?? []
  const injectedDomains = summary?.shelf?.active ?? []
  const knowledge = summary?.knowledge ?? null
  const error = state.error

  useEffect(() => { onError?.(error ?? null) }, [error, onError])
  useEffect(() => { if (tick > 0) controller?.refresh() }, [tick, controller])

  const setDomainStatus = async (domainId, status) => {
    setBusy(true)
    try {
      const res = await fetch(DOMAIN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'status', domain_id: domainId, status }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setTick((n) => n + 1) }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  const decide = async (id, action) => {
    let note = ''
    if (action === 'reject') {
      const answer = window.prompt(t('rejectReason'), '')
      if (answer === null) return
      note = answer
    } else if (action === 'rollback') {
      const answer = window.prompt(t('rollbackNote'), '')
      if (answer === null) return
      note = answer
    }
    setBusy(true)
    try {
      const res = await fetch(PROPOSALS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, action, note, force: action === 'rollback' && note !== '' }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) onError?.(httpError(res, json))
      else { onError?.(null); setTick((n) => n + 1) }
    } catch (err) {
      onError?.(String(err?.message ?? err))
    } finally {
      setBusy(false)
    }
  }

  if (summary?.proposals?.unavailable) {
    return h('div', { style: S.card }, t('proposalUnavailable'))
  }
  return h('div', null,
    h(Card, { title: t('coreProposals') },
      h('div', { style: S.grid },
        h(KV, { k: t('pending'), v: formatNumber(counts?.pending ?? 0) }),
        h(KV, { k: t('stale'), v: formatNumber(counts?.stale ?? 0) }),
        h(KV, { k: t('applied'), v: formatNumber(counts?.applied ?? 0) }),
        h(KV, { k: t('oldestPending'), v: counts?.oldestAgeMs == null ? '—' : t('ago', { age: formatAge(counts.oldestAgeMs) }) }),
      ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('approvalHint')),
    ),
    error && h('div', { style: S.banner(C.err), role: 'alert' }, t('readProposalsError', { error })),
    !writable && h('div', { style: S.banner(C.idle) }, t('readOnlyProposals')),
    items.length === 0
      ? h('div', { style: S.card }, t('noProposals'))
      : items.map((item) => h(ProposalRow, { key: item.id, item, writable, busy, onDecide: decide })),
    h(Card, { title: t('domainPacks') },
      h('div', { style: S.grid },
        h(KV, { k: t('packCount'), v: formatNumber(domains.length) }),
        h(KV, { k: t('approved'), v: formatNumber(domains.filter((d) => d.status === 'active').length) }),
        h(KV, { k: t('injectedThisTime'), v: injectedDomains.length === 0 ? t('none') : injectedDomains.join(', ') }),
      ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('domainInjectionHint')),
    ),
    domains.length === 0
      ? h('div', { style: S.card }, t('noDomains'))
      : domains.map((pack) => h(DomainRow, {
          key: pack.domainId,
          pack,
          injected: injectedDomains.includes(pack.domainId),
          writable,
          busy,
          onStatus: setDomainStatus,
        })),
    h(Card, { title: t('darkKnowledge') },
      knowledge === null || knowledge.unavailable === true
        ? h('div', { style: S.toolMeta }, t('noKnowledge'))
        : h('div', null,
          h('div', { style: S.grid },
            h(KV, { k: t('entries'), v: formatNumber((knowledge.kinds ?? []).reduce((sum, row) => sum + row.total, 0)) }),
            h(KV, { k: t('evidence'), v: formatNumber(knowledge.evidence ?? 0) }),
            h(KV, { k: t('eligible'), v: formatNumber(knowledge.eligible ?? 0) }),
            h(KV, { k: t('promotions'), v: formatNumber(knowledge.promotions ?? 0) }),
          ),
          h('div', { style: S.grid, marginTop: '6px' },
            h(KV, { k: t('retrievalDays', { days: formatNumber(knowledge.retrievals?.days ?? 7) }), v: formatNumber(knowledge.retrievals?.total ?? 0) }),
            h(KV, { k: t('hitRate'), v: knowledge.retrievals?.hitRate === null || knowledge.retrievals?.hitRate === undefined ? '—' : formatPercent(knowledge.retrievals.hitRate) }),
            h(KV, { k: t('injectedHits'), v: formatNumber(knowledge.retrievals?.injected ?? 0) }),
            h(KV, { k: t('refused'), v: formatNumber(knowledge.retrievals?.refused ?? 0) }),
          ),
          (knowledge.kinds ?? []).length > 0 && h('div', { style: S.toolMeta, marginTop: '6px' },
            knowledge.kinds.map((row) => `${row.kind} ${formatNumber(row.active)}/${formatNumber(row.total)}`).join('　')),
        ),
      h('div', { style: S.toolMeta, marginTop: '6px' }, t('promotionHint')),
    ),
  )
}

Object.assign(MV, {
  PROPOSAL_TONE, DOMAIN_STATUS_TONE, proposalStatusLabel, domainStatusLabel,
  ProposalRow, DomainRow, ProposalsView,
})

// ── src/client/panel.js ────────────────────────────────────────────────────
/** Main panel shell, injection/blocks view and write actions. */
function VectorCard({ url, writable }) {
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState('')
  const call = async (apply) => {
    if (!writable) return
    setBusy(true)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(apply ? { apply: true } : {}),
      })
      const json = await res.json().catch(() => null)
      const report = json?.report
      if (!res.ok || !report) {
        setLine(t('reindexFailed', { error: json?.error ?? `HTTP ${formatNumber(res.status)}` }))
        return
      }
      setLine(apply
        ? t('reindexApplied', { count: formatNumber(report.embedded ?? 0), model: report.model })
        : t('reindexMissing', { count: formatNumber(report.missing ?? 0), model: report.model }))
    } catch (err) {
      setLine(t('reindexFailed', { error: String(err?.message ?? err) }))
    } finally {
      setBusy(false)
    }
  }
  return h(Card, { title: t('reindexTitle') },
    h('div', { style: S.hint }, t('reindexHint')),
    h('div', { style: { ...S.rowActions, marginTop: '8px' } },
      h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), disabled: busy || !writable, onClick: () => call(false) }, t('checkGaps')),
      h('button', {
        type: 'button', className: 'mv-focus', style: S.small(C.warn), disabled: busy || !writable,
        onClick: () => {
          if (!window.confirm(t('reindexConfirm'))) return
          call(true)
        },
      }, t('reindex')),
    ),
    !writable && h('div', { style: { ...S.hint, marginTop: '6px' } }, t('readOnlyReindex')),
    line && h('div', { style: { ...S.hint, marginTop: '6px' } }, line),
  )
}

function BlockRow({ block, writable, busy, onWrite }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(block.value)
  const over = block.limit ? block.chars > block.limit : false

  const save = async () => {
    const done = await onWrite({
      action: 'set', type: block.scopeType, id: block.scopeId, label: block.label, value: text,
    })
    if (done) setEditing(false)
  }
  const remove = async () => {
    if (!window.confirm(t('deleteBlockConfirm', { scope: `${block.scope}/${block.label}` }))) return
    await onWrite({ action: 'delete', type: block.scopeType, id: block.scopeId, label: block.label })
  }

  return h('div', { style: S.block },
    h('div', { style: S.blockHead },
      h('span', { style: S.tag }, `[${block.scope}/${block.label}]`),
      h('span', { style: S.badge(over ? C.warn : C.idle) },
        block.limit ? t('charsWithLimit', { count: formatNumber(block.chars), limit: formatNumber(block.limit) }) : t('charCount', { count: formatNumber(block.chars) })),
      over && h('span', { style: S.badge(C.warn) }, t('overLimit')),
      writable && !editing && h('span', { style: S.spacer }),
      writable && !editing && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => { setText(block.value); setEditing(true) } }, t('edit')),
      writable && !editing && h('button', { type: 'button', className: 'mv-focus', style: S.small(C.err), disabled: busy, onClick: remove }, t('delete')),
    ),
    editing
      ? h('div', { style: S.editor },
          h('textarea', {
            style: S.textarea, value: text, spellCheck: false, 'aria-label': t('label'),
            onChange: (e) => setText(e.target.value),
          }),
          h('div', { style: S.rowActions },
            h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand, true), disabled: busy, onClick: save }, busy ? t('saving') : t('save')),
            h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setEditing(false) }, t('cancel')),
            h('span', { style: S.hint }, t('writeBackHint', { scope: `${block.scope}/${block.label}` })),
          ),
        )
      : h('div', { style: S.body }, block.value),
  )
}

function AddBlock({ writable, busy, onWrite, defaults }) {
  const [open, setOpen] = useState(false)
  const [scopeType, setScopeType] = useState(defaults.scopeType)
  const [scopeId, setScopeId] = useState(defaults.scopeId)
  const [label, setLabel] = useState('')
  const [text, setText] = useState('')

  if (!writable) return null
  if (!open) return h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand), onClick: () => setOpen(true) }, t('addBlock'))
  const submit = async () => {
    const done = await onWrite({ action: 'set', type: scopeType, id: scopeId, label, value: text })
    if (done) { setLabel(''); setText(''); setOpen(false) }
  }
  return h('div', { style: { ...S.block, borderStyle: 'dashed' } },
    h('div', { style: S.rowActions },
      h('select', { style: S.input, value: scopeType, 'aria-label': t('writeScope'), onChange: (e) => setScopeType(e.target.value) },
        h('option', { value: 'user' }, 'user'),
        h('option', { value: 'agent' }, 'agent'),
      ),
      h('input', { style: { ...S.input, width: '160px' }, value: scopeId, placeholder: t('scopeId'), 'aria-label': t('scopeId'), onChange: (e) => setScopeId(e.target.value) }),
      h('input', { style: { ...S.input, width: '140px' }, value: label, placeholder: t('label'), 'aria-label': t('label'), onChange: (e) => setLabel(e.target.value) }),
    ),
    h('div', { style: S.editor },
      h('textarea', { style: S.textarea, value: text, spellCheck: false, placeholder: t('blockPlaceholder'), 'aria-label': t('blockPlaceholder'), onChange: (e) => setText(e.target.value) }),
      h('div', { style: S.rowActions },
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.brand, true), disabled: busy, onClick: submit }, busy ? t('writing') : t('addOrReplace')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.muted), disabled: busy, onClick: () => setOpen(false) }, t('cancel')),
      ),
    ),
  )
}

function loadStatus({ fetch: fetchImpl, signal }, force = false) {
  return fetchImpl(force ? REFRESH_URL : STATUS_URL, { method: force ? 'POST' : 'GET', signal })
    .then(async (res) => ({ res, json: await res.json().catch(() => null) }))
    .then(({ res, json }) => {
      if (!res.ok || json?.ok !== true) throw new Error(httpError(res, json))
      return json
    })
}

function MemoryPanel() {
  const [controller, setController] = useState(null)
  const forceStatusRef = useRef(false)
  const [view, setView] = useState('board')
  const [memoryIds, setMemoryIds] = useState('')
  const [writeError, setWriteError] = useState(null)
  const [viewError, setViewError] = useState(null)
  const [writeBusy, setWriteBusy] = useState(false)
  const status = usePollResource(controller, 'status', (context) => loadStatus(context, forceStatusRef.current), [])
  const data = status.data
  const error = status.error
  const busy = writeBusy || status.loading
  const openMemories = (ids) => { setMemoryIds(ids); setView('memories') }

  useEffect(() => {
    const instance = createPollController()
    setController(instance)
    return () => instance.dispose()
  }, [])
  useEffect(() => { setViewError(null) }, [view])

  const load = async (force) => {
    if (!controller) return
    if (force) {
      forceStatusRef.current = true
      try { await controller.refresh() } finally { forceStatusRef.current = false }
    } else {
      await controller.refresh()
    }
  }

  const write = async (payload) => {
    setWriteBusy(true)
    try {
      const res = await fetch(BLOCKS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) {
        setWriteError(httpError(res, json))
        return false
      }
      setWriteError(null)
      await controller.refresh()
      return true
    } catch (err) {
      setWriteError(String(err?.message ?? err))
      return false
    } finally {
      setWriteBusy(false)
    }
  }

  const flushNow = async () => {
    if (!data?.writable) return
    if (!window.confirm(t('flushConfirm'))) return
    setWriteBusy(true)
    try {
      const res = await fetch(FLUSH_URL, { method: 'POST' })
      const json = await res.json().catch(() => null)
      if (!res.ok || json?.ok !== true) setWriteError(httpError(res, json))
      else {
        setWriteError(null)
        await new Promise((resolve) => setTimeout(resolve, 400))
        await controller.refresh()
      }
    } catch (err) {
      setWriteError(String(err?.message ?? err))
    } finally {
      setWriteBusy(false)
    }
  }

  const read = data?.read
  const extract = data?.extract
  const tone = error ? C.err : read?.error ? C.warn : C.ok
  const state = error ? t('offline') : data === null ? t('loading') : read?.error ? t('readFailedCached') : read?.enabled === false ? t('injectionDisabled') : t('injectingState')
  const scopes = (read?.scopes ?? []).map((s) => s.split('/'))
  const defaults = { scopeType: scopes[0]?.[0] ?? 'user', scopeId: scopes[0]?.[1] ?? '' }
  const writable = !error && data?.writable === true

  return h('div', { style: S.root },
    h('style', null, FOCUS_CSS),
    h('div', { style: S.wrap },
      h('div', { style: S.bar },
        h('span', { style: S.dot(tone) }),
        h('span', { style: S.title }, t('bridgeTitle')),
        h('span', { style: S.hint }, state),
        h('span', { style: S.spacer }),
        h('span', { style: S.hint }, data?.at ? t('snapshot', { time: formatTime(data.at) }) : ''),
        h('button', { type: 'button', className: 'mv-focus', style: S.btn(true), disabled: busy, onClick: () => load(true), title: t('skipCache') }, busy ? t('reading') : t('refresh')),
        h('button', { type: 'button', className: 'mv-focus', style: S.small(C.warn), disabled: busy || !writable || extract?.enabled === false, onClick: flushNow, title: t('flushAllTitle') }, t('flush')),
      ),
      error && h('div', { style: S.banner(C.err), role: 'alert' }, t('statusError', { error })),
      writeError && h('div', { style: S.banner(C.err), role: 'alert' }, t('writeFailed', { error: writeError })),
      viewError && h('div', { style: S.banner(C.err), role: 'alert' }, t('viewError', { error: viewError })),
      read?.error && h('div', { style: S.banner(C.warn), role: 'alert' }, t('readDbFailed', { path: read.dbPath, error: read.error })),
      (data?.configIssues?.problems?.length > 0) && h('div', { style: S.banner(C.warn) }, t('configProblems', { value: data.configIssues.problems.join('；') })),
      (data?.configIssues?.unknown?.length > 0) && h('div', { style: S.banner(C.warn) }, t('unknownConfig', { value: data.configIssues.unknown.join(', ') })),
      data && !writable && h('div', { style: S.banner(C.idle) }, error ? t('statusReadFailedWritesDisabled') : t('readOnlyPanel')),

      h('div', { style: { ...S.rowActions, marginBottom: '12px' }, role: 'tablist', 'aria-label': t('bridgeTitle') },
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'board', style: S.small(view === 'board' ? C.brand : C.muted, view === 'board'), onClick: () => setView('board') }, t('board')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'blocks', style: S.small(view === 'blocks' ? C.brand : C.muted, view === 'blocks'), onClick: () => setView('blocks') }, t('inject')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'memories', style: S.small(view === 'memories' ? C.brand : C.muted, view === 'memories'), onClick: () => setView('memories') }, t('memories')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'structure', style: S.small(view === 'structure' ? C.brand : C.muted, view === 'structure'), onClick: () => setView('structure') }, t('structure')),
        h('button', { type: 'button', className: 'mv-focus', role: 'tab', 'aria-selected': view === 'proposals', style: S.small(view === 'proposals' ? C.brand : C.muted, view === 'proposals'), onClick: () => setView('proposals') }, (data?.proposals?.pending ?? 0) > 0 ? `${t('evolution')} (${formatNumber(data.proposals.pending)})` : t('evolution')),
      ),

      view === 'board' ? h(BoardView, { data, writable, onError: setViewError, onOpen: setView, controller })
        : view === 'blocks' ? h(Fragment, null,
          h(Card, { title: t('storageInjection') },
            h('div', { style: S.grid },
              h(KV, { k: t('dbFile'), v: read?.dbPath }),
              h(KV, {
                k: t('file'),
                v: data?.db
                  ? (data.db.exists
                    ? t('fileSummary', { size: formatBytes(data.db.bytes), age: formatAge(Date.now() - Date.parse(data.db.modifiedAt)) })
                    : t('notCreated'))
                  : '—',
              }),
              h(KV, { k: t('injection'), v: read ? t('injectionSummary', { blocks: formatNumber(read.blockCount), rendered: formatNumber(read.renderedChars), max: formatNumber(read.maxChars) }) : '—' }),
              h(KV, { k: t('injectionScopes'), v: read?.scopes?.join('  ') }),
              h(KV, {
                k: t('writeScope'),
                v: (() => {
                  const w = data?.writeScope
                  if (!w) return '—'
                  const parts = [w.userId ? `user/${w.userId}` : '', w.agentId ? `agent/${w.agentId}` : '', w.runId ? `run/${w.runId}` : '']
                  return parts.filter(Boolean).join('  ') || t('extractorOnly')
                })(),
              }),
              h(KV, { k: t('extraction'), v: extract?.enabled === false ? t('disabledReadOnlyTools') : t('enabled') }),
            ),
            h(Details, { summary: t('pathWindowSelfCheck') },
              h('div', { style: S.grid },
                h(KV, { k: t('stateFile'), v: extract?.statePath }),
                h(KV, { k: t('windowPolicy'), v: extract?.window ? t('windowPolicy', { turns: formatNumber(extract.window.everyNTurns), idle: formatNumber(Math.round((extract.window.idleMs ?? 0) / 1000)), window: formatNumber(extract.window.windowTurns) }) : '—' }),
                h(KV, { k: t('pendingExtraction'), v: extract?.window?.pending?.length
                  ? extract.window.pending.map((p) => t('pendingWindow', { session: String(p.sessionId).slice(-8), turns: formatNumber(p.turns) })).join('   ')
                  : t('empty') }),
                h(KV, { k: t('droppedWindows'), v: (() => {
                  const d = extract?.window?.pendingDropped
                  if (!d) return t('unknown')
                  const caps = t('droppedCaps', { sessions: formatNumber(d.maxPendingSessions), minutes: formatNumber(Math.round(d.maxPendingAgeMs / 60000)) })
                  return (d.overCap || d.expired)
                    ? t('droppedOverCap', { over: formatNumber(d.overCap), expired: formatNumber(d.expired), caps })
                    : t('droppedNone', { caps })
                })() }),
                h(KV, { k: t('transcriptBudget'), v: extract ? t('transcriptBudget', { max: formatNumber(extract.maxInputChars), min: formatNumber(extract.minTranscriptChars) }) : '—' }),
                h(KV, { k: t('sendAssistantTools'), v: `${extract?.includeAssistant ? t('yes') : t('no')} / ${extract?.includeTools ? t('yes') : t('no')}` }),
                h(KV, { k: t('endReasons'), v: extract?.endReasons?.join(' / ') }),
                h(KV, { k: t('watermarkSessions'), v: formatNumber(extract?.sessions) }),
              ),
              (data?.paths?.length > 0) && h('div', { style: { marginTop: '10px' } },
                h('div', { style: { ...S.hint, marginBottom: '4px' } },
                  t('pathSource', { value: data?.discovery?.source === 'env' ? t('pathSourceEnv') : data?.discovery?.source === 'discovered' ? t('pathSourceDiscovered') : t('pathSourceNone') })),
                data.paths.map((item) => h('div', {
                  key: item.key,
                  style: { display: 'flex', gap: '8px', alignItems: 'baseline', marginTop: '3px' },
                  title: item.target || undefined,
                },
                  h('span', { style: S.badge(item.ok ? C.ok : C.err) }, item.ok ? '✓' : '✗'),
                  h('span', { style: { ...S.hint, minWidth: '110px' } }, item.label),
                  h('span', { style: { ...S.hint, color: item.ok ? undefined : C.err } }, item.detail),
                )),
              ),
              (data?.db && data.db.exists === false) && h('div', { style: { ...S.banner(C.warn), marginTop: '8px' } }, t('dbNotExists')),
            ),
          ),
          h(Card, { title: t('coreBlocksCount', { count: formatNumber(data?.blocks?.length ?? 0) }) },
            (data?.blocks?.length ?? 0) === 0
              ? h('div', { style: S.empty }, t('noBlocks'))
              : data.blocks.map((b, i) => h(BlockRow, { key: `${b.scope}/${b.label}/${i}`, block: b, writable, busy, onWrite: write })),
            h(AddBlock, { writable, busy, onWrite: write, defaults }),
          ),
          h(VectorCard, { url: REINDEX_URL, writable }),
          h(Card, { title: t('recentExtractions', { count: formatNumber(extract?.diagnostics?.length ?? 0) }) },
            (extract?.diagnostics?.length ?? 0) === 0
              ? h('div', { style: S.empty }, t('noDiagnostics'))
              : h('div', { style: S.diag },
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('time')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('turns')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('chars')),
                h('span', { style: { ...S.k, fontWeight: 600 } }, t('result')),
                extract.diagnostics.flatMap((d, i) => [
                  h('span', { key: `t${i}`, style: S.mono, title: d.seq === null || d.seq === undefined ? '' : `seq @${formatNumber(d.seq)}` }, formatDate(d.at, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
                  h('span', { key: `s${i}`, style: S.mono }, formatNumber(d.turns ?? '—')),
                  h('span', { key: `c${i}`, style: S.mono }, formatNumber(d.transcriptChars ?? '—')),
                  h('span', { key: `o${i}`, style: S.mono, title: d.outcome },
                    h('span', { style: { ...S.dot(outcomeTone(d.outcome)), display: 'inline-block', marginRight: '6px' } }),
                    `${d.recovered === true ? '↻ ' : ''}${d.extractor ? `[${d.extractor}] ` : ''}${d.outcome}`,
                    ...(d.produced?.length
                      ? [' ', h('button', {
                          key: 'p', type: 'button', className: 'mv-focus', style: S.small(C.brand),
                          onClick: () => openMemories(d.produced.map((p) => p.id).join(',')),
                        }, t('viewProduced', { count: formatNumber(d.produced.length) }))]
                      : [])),
                ]),
              ),
          ),
        ) : view === 'structure' ? h(StructureView, { onError: setViewError, controller })
          : view === 'proposals' ? h(ProposalsView, { writable, onError: setViewError, controller })
            : h(MemoriesView, { key: memoryIds, onError: setViewError, initialIds: memoryIds, writable, controller }),
    ),
  )
}

Object.assign(MV, { VectorCard, BlockRow, AddBlock, loadStatus, MemoryPanel })

// ── src/client/index.js ────────────────────────────────────────────────────
/**
 * dsh-memvault — browser half entry point.
 *
 * scripts/build-client.mjs concatenates src/client/locale.js → shared.js →
 * poller.js → timeline.js → tool-cards.js → board.js → structure.js →
 * memories.js → proposals.js → panel.js → this file, then wraps the result in
 * the DSH ModuleLoader envelope. Keep this file free of imports: React is the
 * only platform module and the host seeds it into the factory.
 */

function apply(ctx) {
  const locale = setupLocale(ctx)
  if (typeof locale?.unsubscribe === 'function' && typeof ctx.effect === 'function') {
    try { ctx.effect(() => locale.unsubscribe, 'memvault: locale subscription') } catch { /* locale stays optional */ }
  }
  const localized = (Component) => function LocalizedComponent(props) {
    useLocaleRevision()
    return h(Component, props)
  }

  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'memvault',
    order: 30,
    label: () => t('tabMemory'),
  }, localized(MemoryPanel)))

  ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
    name: 'settings.plugins.tab',
    id: 'memvault',
    order: 30,
    label: () => t('tabBridge'),
  }, localized(MemoryPanel)))

  for (const [key, component] of Object.entries(MEMORY_TOOL_VIEWS)) {
    ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
      name: 'tool.call.toolview',
      key,
    }, localized(component)))
  }
}

module.exports = {
  name: NAME,
  inject: ['slots'],
  apply,
  __internal: {
    LOCALE,
    setLocaleForTest,
    getLocaleId,
    formatDate,
    formatTime,
    formatNumber,
    createPollController,
    usePollResource,
    FlowTimeline,
    TimelineDrawer,
    FLOW_PAGE_SIZE,
    FLOW_LOAD_STEP,
    FLOW_MAX_ITEMS,
    filterFlowEvents,
    groupFlowEvents,
    BoardView,
    buildMapModel,
    KnowledgeMap,
    RelationGraph,
    layoutRelationGraph,
    StructureView,
    MemoryDetails,
    auditActionTone,
    ReviewCard,
    MemoriesView,
    loadMemories,
    ProposalsView,
    VectorCard,
    BlockRow,
    AddBlock,
    MemoryPanel,
    MemorySearchCard,
    MemoryAddCard,
  },
}

return module.exports; } });
//# sourceSHA256=b3b492bd29968ad5
