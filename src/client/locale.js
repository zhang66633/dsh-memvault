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
