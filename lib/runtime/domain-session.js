/** Per-Session domain runtime state, isolated by the exact Session identity. */
export function domainKey(agentOrSession) {
  const session = agentOrSession?.session ?? agentOrSession
  return session?.id !== undefined && session?.id !== null ? `session:${String(session.id)}` : agentOrSession
}

export function createDomainSessionRegistry({ createState, createSignalRing }) {
  const contexts = new Map()
  const contextFor = (agentOrSession) => {
    const key = domainKey(agentOrSession)
    let context = contexts.get(key)
    if (context === undefined) {
      context = {
        state: createState(),
        signals: createSignalRing(),
        cache: { text: '', at: 0, dir: '' },
        session: agentOrSession?.session ?? agentOrSession,
      }
      contexts.set(key, context)
    }
    return context
  }
  return {
    contextFor,
    stateFor: (exec) => contextFor(exec?.agent).state,
    invalidate(agentOrSession = null) {
      if (agentOrSession === null || agentOrSession === undefined) {
        for (const context of contexts.values()) context.cache.at = 0
        return
      }
      contextFor(agentOrSession).cache.at = 0
    },
    delete(agentOrSession) { contexts.delete(domainKey(agentOrSession)) },
    values() { return contexts.values() },
    summary() {
      const active = new Set()
      const shadow = new Set()
      const reasons = new Map()
      for (const context of contexts.values()) {
        for (const id of context.state.active) active.add(id)
        for (const entry of context.state.shadow) shadow.add(entry.domainId)
        for (const [id, value] of context.state.reasons) reasons.set(id, value)
      }
      return {
        active: [...active],
        shadow: [...shadow],
        reasons: [...reasons.entries()].map(([domainId, value]) => ({ domainId, reasons: value })),
      }
    },
  }
}
