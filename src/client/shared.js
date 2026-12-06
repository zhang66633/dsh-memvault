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
