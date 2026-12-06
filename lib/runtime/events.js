/** Pure Session-event helpers shared by the runtime and projection folds. */
import { userTextBlocks } from '../extract.js'

export function eventText(event) {
  const data = event?.data ?? {}
  const content = data.content ?? data.message?.content ?? data.arguments ?? data.args ?? data.query ?? ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : (part?.text ?? part?.content ?? '')))
      .filter((part) => typeof part === 'string')
      .join(' ')
  }
  try { return JSON.stringify(content ?? '') } catch { return '' }
}

export const isSubagentHeader = (header) => header?.origin === 'subagent'

export function foldSignalState(state, event) {
  if (state.subagent || isSubagentHeader(event?.header)) return state
  if (event?.type === 'user/message') {
    const text = userTextBlocks(event).join(' ')
    if (!text) return state
    return { ...state, text: `${state.text}\n${text}`.slice(-2000) }
  }
  if (event?.type === 'tool/call') {
    const text = eventText(event)
    if (!text) return state
    return { ...state, tools: `${state.tools}\n${text}`.slice(-2000) }
  }
  return state
}

export function foldWindowState(state, event, endReasons) {
  if (state.subagent || isSubagentHeader(event?.header)) return state
  if (event?.type !== 'turn/end') return state
  const reason = event?.data?.reason?.kind ?? null
  if (!endReasons.has(reason)) return state
  return {
    ...state,
    completedTurns: state.completedTurns + 1,
    lastSeq: event.seq ?? null,
    lastAt: event.at ?? event.timestamp ?? event.time ?? null,
    lastReason: reason,
  }
}
