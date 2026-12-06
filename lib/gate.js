/**
 * Domain gates: the one mechanism in this plugin that can actually stop a call.
 *
 * A gate is a precondition a pack declares for action tools — "look up the current
 * engine API before writing gameplay code" — and the model satisfies it by calling
 * `domain_gate` with a URL and a verbatim quote. The plugin then refuses the action
 * tools until that gate is satisfied.
 *
 * Why this is not just another prompt line: measured against the real failure the
 * user described ("先搜一下" in the prompt, then the model implements anyway), a
 * sentence competes with every other sentence. A guard runs in the tool pipeline
 * after policy and approval, its denial is fed back as an **error result**, and the
 * model cannot proceed by ignoring it — only by satisfying the gate.
 *
 * What it cannot do, stated here so nobody over-claims it: block a model that
 * answers without calling a tool, or that writes files through a path we do not
 * recognise as a write (a shell variant, a PTC script). The honest ceiling is
 * "tool-layer enforcement plus a visible gate state", which is what this file is.
 */

/** Tools refused while a gate is open. Configurable; these are the shipped default. */
export const DEFAULT_GATED_TOOLS = ['write', 'edit', 'apply_patch', 'memory_add']

/**
 * Shell writes we recognise. A guarded `bash` is only refused when the command
 * looks like a write; `ls`, `git status` and `rg` must keep working, or the gate
 * would block the very research it is asking for.
 *
 * Kept as regex sources so the reason string can name what matched.
 */
export const DEFAULT_BASH_WRITE_PATTERNS = [
  String.raw`>>?\s*\S`,            // redirection
  String.raw`\btee\b`,
  String.raw`\b(Set-Content|Add-Content|Out-File|Set-Item|New-Item|Remove-Item)\b`,
  String.raw`\b(rm|mv|cp|mkdir|touch)\s`,
  String.raw`\bsed\s+-i\b`,
  String.raw`\bnpm\s+(install|i|add)\b`,
  String.raw`\bgit\s+(commit|push|merge|rebase)\b`,
]

/** How long a piece of evidence counts as fresh. */
export const DEFAULT_MAX_AGE_HOURS = 24

/** Shortest acceptable quote: long enough that it had to come from a document. */
export const DEFAULT_MIN_QUOTE = 40

const clampInt = (value, min, max, fallback) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.round(number)))
}

/** Identity of one gate on one pack version; a new version voids old passes. */
export function gateKey(domainId, gateId, version) {
  return `${domainId}::${gateId}::${version ?? 0}`
}

/** Is this URL something a human could go and check? */
export function isCheckableUrl(value) {
  const text = String(value ?? '').trim()
  if (text.length < 12) return false
  try {
    const url = new URL(text)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Does this call count as an action for gate purposes?
 *
 * `write`/`edit`/`apply_patch` are obvious. `bash` is conditional: a shell command
 * that only reads is research, not the thing the gate is protecting.
 */
export function isActionTool(name, args, {
  tools = DEFAULT_GATED_TOOLS,
  bashWritePatterns = DEFAULT_BASH_WRITE_PATTERNS,
  blockBashWrites = true,
} = {}) {
  const tool = String(name ?? '')
  if (tools.includes(tool)) return true
  if (!blockBashWrites) return false
  if (tool === 'run_code') return true
  if (tool !== 'bash' && tool !== 'pwsh') return false
  const command = typeof args === 'string'
    ? args
    : String(args?.command ?? args?.cmd ?? args?.script ?? '')
  if (!command) return false
  return bashWritePatterns.some((pattern) => {
    try {
      return new RegExp(pattern, 'i').test(command)
    } catch {
      return false
    }
  })
}

/**
 * Validate one piece of gate evidence.
 *
 * Server-side shape checks only: no network request is made, so "the URL resolves"
 * is not claimed. What is checked is the part a model can fail honestly — a scheme,
 * a quote long enough to have come from a page, and a timestamp that is not stale.
 *
 * @returns `{ ok, reason }`.
 */
export function evaluateEvidence(gate = {}, evidence = {}, {
  now = Date.now(),
  maxAgeHours = DEFAULT_MAX_AGE_HOURS,
  minQuote = DEFAULT_MIN_QUOTE,
} = {}) {
  const spec = gate.evidence ?? {}
  const requireUrl = spec.requireUrl !== false
  const requiredQuote = clampInt(spec.minQuote ?? minQuote, 0, 4000, minQuote)
  const maxAge = clampInt(spec.maxAgeHours ?? maxAgeHours, 1, 24 * 365, maxAgeHours)

  const url = String(evidence.url ?? '').trim()
  const quote = String(evidence.quote ?? '').trim()
  if (requireUrl && !isCheckableUrl(url)) {
    return { ok: false, reason: 'evidence needs an http(s) url that a human could open' }
  }
  if (quote.length < requiredQuote) {
    return { ok: false, reason: `the quote is ${quote.length} characters; at least ${requiredQuote} are required so it had to come from a document` }
  }
  const verifiedAt = Number.isFinite(Number(evidence.verifiedAt)) ? Number(evidence.verifiedAt) : now
  if (now - verifiedAt > maxAge * 3600_000) {
    return { ok: false, reason: `that verification is older than ${maxAge}h; re-check the source` }
  }
  if (verifiedAt - now > 3600_000) {
    return { ok: false, reason: 'the verification timestamp is in the future' }
  }
  return { ok: true, reason: null }
}

/**
 * Every gate that is still open on a set of active packs.
 *
 * Only `active` packs reach this function (the caller filters), and `stale` packs
 * are skipped on purpose: an out-of-date rule must not be able to hold work
 * hostage. That downgrade is the same one the domain segment makes.
 *
 * @returns `Array<{ domainId, domainName, version, gateId, text, blocks }>`.
 */
export function openGates(domains, passed, { logger = null } = {}) {
  const open = []
  for (const domain of domains ?? []) {
    if (!domain || domain.status !== 'active') continue
    for (const gate of domain.gates ?? []) {
      const gateId = String(gate?.id ?? '').trim()
      if (!gateId) continue
      if (passed && passed.has(gateKey(domain.domainId, gateId, domain.version))) continue
      open.push({
        domainId: domain.domainId,
        domainName: domain.name ?? domain.domainId,
        version: domain.version ?? 0,
        gateId,
        text: String(gate.text ?? gateId),
        blocks: Array.isArray(gate.blocks) && gate.blocks.length > 0 ? gate.blocks : null,
      })
    }
  }
  if (logger) logger.debug?.(`dsh-memvault: ${open.length} domain gate(s) open`)
  return open
}

/**
 * The guard itself: synchronous, no I/O, no await — the pipeline calls it inline.
 *
 * State comes from the domain host, refreshed when the segment is computed. If the
 * state is cold (nothing computed yet) this allows the call: refusing work because
 * a cache is empty would be a worse failure than a missed gate, and the next step
 * computes the segment anyway.
 *
 * @returns `undefined` to allow, or a reason string that is rendered as an error
 *   result. The reason is an instruction, not a prohibition: a blocked model that
 *   does not know what to do next will simply retry.
 */
export function gateGuard(exec, { state, config = {}, now = Date.now() } = {}) {
  if (!state) return undefined
  const gates = Array.isArray(state.openGates) ? state.openGates : []
  if (gates.length === 0) return undefined

  const tool = String(exec?.name ?? '')
  const gatesForTool = tool === 'run_code' && config.blockBashWrites !== false
    ? gates
    : gates.filter((gate) => !gate.blocks || gate.blocks.includes(tool))
  if (gatesForTool.length === 0) return undefined
  if (!isActionTool(tool, exec?.arguments, config)) return undefined

  const blocker = gatesForTool[0]
  const extra = gatesForTool.length > 1 ? ` (${gatesForTool.length - 1} more gate(s) also open)` : ''
  return `domain gate not satisfied for [${blocker.domainId}]: ${blocker.text}.`
    + ` Call domain_gate with domain_id="${blocker.domainId}", gate_id="${blocker.gateId}",`
    + ` url="<the document you read>" and quote="<at least 40 characters copied from it>", then retry ${tool}.${extra}`
}

/** The one-line notice appended to the domain segment while a gate is open. */
export function renderGateNotice(gates, { maxChars = 240 } = {}) {
  if (!gates || gates.length === 0) return ''
  const first = gates[0]
  const text = `GATE OPEN [${first.domainId}/${first.gateId}]: ${first.text} — action tools are refused until you call domain_gate with a url and a quote.`
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text
}
