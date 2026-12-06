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
