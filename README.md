<p align="center"><img src="docs/overview.webp" alt="dsh-memvault 项目介绍" width="100%"></p>

# dsh-memvault

<p align="center">
  <strong>Long-term memory for DeepSeek Harness.</strong><br>
  blocks in the prompt · turns and tacit knowledge in one SQLite file · domain packs · one board
</p>

<p align="center">
  <strong>English</strong> | <a href="README.zh.md">中文</a>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.12.0-4a6cf7">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-30a46c">
  <img alt="runtime deps" src="https://img.shields.io/badge/runtime%20deps-zero-888">
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A524.9-339933">
  <img alt="stars" src="https://img.shields.io/github/stars/zhang66633/dsh-memvault?style=flat&color=e3b341">
</p>

---

MCP is pull-only, so "memory is already loaded" can never come from a server. This plugin does it inside DSH — and it owns the store too: one SQLite file, no Python, no second process.

| Half | What | How |
|---|---|---|
| **Inject** | core blocks + the domain packs that apply right now, every step | two `ctx.systemPrompt.context()` contributions |
| **Extract** | finished turns → one window → a fact pass **and** a tacit-knowledge pass | `session/event` → window → `add`/`supersede`/`none` |
| **Recall** | `memory_search` / `memory_add` | FTS5 trigram + vectors, RRF, answerability guard |
| **Evolve** | `memory_propose` / `memory_pending`; a human approves | proposals queue + panel |
| **Enforce** | a domain gate refuses action tools until evidence is recorded | `ctx.tools.guard()` |
| **Show** | board / inject / memories / structure / evolution | host routes + conversation tab / settings page |

## ✨ Features

| | |
|---|---|
| 🗄️ **One store** | prompt, extraction, tools and panel read `~/.dsh/memvault/memvault.db` |
| 🧠 **No tool call needed** | blocks ride the runtime context, TTL-cached |
| 🧬 **Propose, never apply** | the model can draft a core-block change; only a human approves it. There is deliberately no approval tool |
| 🗂️ **Domain packs** | background for one vertical, injected only while it applies (path + marker files) or when activated; detail is read on demand with `domain_detail` |
| ✍️ **The model may draft packs** | `domain_draft` writes `draft` only, needs a source, and can never rewrite an approved pack |
| ⛔ **Gates that actually refuse** | until `domain_gate` records a url + a ≥40-char quote, write/edit/apply_patch/memory_add are refused by the tool pipeline. Read tools are never blocked |
| 🕸️ **Six tacit classes** | rationale · contract · failure · dependency · solution · persona — own prompt, own budget; repeats become evidence, and promotion ends at a proposal |
| 📊 **A board** | four numbers, a knowledge map, and a bounded/filterable flow with date groups and a full timeline drawer |
| 🌐 **Bilingual & accessible** | complete zh/en copy, locale-aware dates, keyboard-operated knowledge/relation graphs |
| 🧭 **Scoped browse** | user/agent/run filters with a fixed current-scope badge |
| 🧬 **Session read models** | optional host-only `memvault.signals` / `memvault.window` projections; JSON outbox remains durable |
| 🃏 **Native tool cards** | `memory_search` / `memory_add` render their own conversation cards, including hidden-result expansion |
| 🪶 **Zero deps** | `node:sqlite` + hand-written client bundle |

## 🚀 Install

```powershell
dsh plugin --profile desktop add dsh-memvault
```

Self-owned install links a checkout in the profile's `package.json` (`dsh-memvault: link:…`) plus a junction under `node_modules` — see `docs/DEVLOG.md`. A new bundle needs a **DSH restart**; after editing the client run `npm run build`.

Requires DSH **0.2.1+**, verified against **0.2.2-rc.5** (`engines.dsh` names the 0.2.2 line explicitly, because a bare `>=0.2.1-0 <0.3.0-0` does not admit `0.2.2-rc.5` for strict semver readers; the `>=0.2.2-0` arm covers the whole 0.2.2 pre-release line). Node **24.9+** is required: that is the runtime floor of DSH 0.2.2, and this plugin uses Node 24's `DatabaseSync` busy-timeout option. The tool cards, the non-interpolated injection, `ctx.tools.guard()` and session-close extraction are 0.2.2 features; on 0.2.1 they degrade to the previous behaviour.

## ⚙️ Configuration

| Field | Default |
|---|---|
| `scopes` | `[{user,lenovo},{agent,claude-code-memory}]` |
| `labels` / `maxChars` / `refreshMs` | `[]` / `4000` / `30000` |
| `extract.everyNTurns` / `idleMs` / `windowTurns` | `3` / `20000` / `8` |
| `extract.timeoutMs` / `minTranscriptChars` / `maxInputChars` | `60000` / `40` / `6000` |
| `extract.maxAttempts` / `retryBaseMs` | `3` / `5000` — bounded exponential retry for transient failures |
| `extract.decider.enabled` | `false` — optional third LLM call for ADD/UPDATE/DELETE decisions |
| `search.minVectorPct` / `allowAllScopes` | `20` / `false` — vector-only threshold and cross-scope opt-in |
| `extract.projectDir` / `env` | discovered `.env` directory / `{}` |
| `extract.knowledge.enabled` | `true` — the six-class channel |
| `extract.knowledge.includeAssistant` / `includeTools` | `true` / `true` (facts keep them off) |
| `extract.knowledge.maxInputChars` / `minChars` | `8000` / `200` (independent of the fact budget) |
| `extract.knowledge.timeoutMs` | `180000` — its own call budget; a 1.9k-character window measured 88s |
| `extract.knowledge.promotion.minUsed` / `minEvidence` | `1` / `2` |
| `domain.enabled` / `maxDomains` | `true` / `2` |
| `domain.indexChars` / `maxChars` / `refreshMs` | `480` / `1000` / `10000` |
| `domain.probeDir` | `''` — uses the current Session `cwd`; an explicit path overrides it |
| `domain.thresholdPct` | `100` (= score 1.0; path + one marker file scores 1.1) |
| `domain.gate.enabled` / `tools` / `minQuote` / `maxAgeHours` | `true` / write,edit,apply_patch,memory_add / `40` / `24` |
| `domain.draftHint` / `maxPacks` | `true` / `20` |
| `panel.writes` | `true` |

The store path is not configurable through this plugin (`~/.dsh/memvault/memvault.db`, or `DSH_MEMVAULT_CORE_DB`). `projectDir` is only where `.env` is read — nothing is spawned. The pipeline reads the usual `.env` keys (`OPENAI_*`, `MEMVAULT_EXTRACTOR=rule|llm`, `MEMVAULT_EMBEDDER=local|openai`, `MEMVAULT_ADJUDICATOR=off`).

A stale patch that still sets a removed key (`dbPath`, `extract.pythonPath`, `extract.user/agent/run`) is reported as an ignored key in the panel instead of silently doing nothing. The write scope is derived from `scopes` (first user → `user_id`, first agent → `agent_id`).

## 🗄️ Store & migration

`~/.dsh/memvault/memvault.db` (override `DSH_MEMVAULT_CORE_DB`). Schema **v4**: blocks + history, memories (FTS5 + vectors), relations, retrievals, block proposals, knowledge + evidence, domain packs + events.

A v1/v2/v3 store migrates itself on open. v3→v4 rewrites knowledge dedupe keys with the owning memory scope; the existing unique constraint is kept and no table is rebuilt. Future schema versions are refused instead of being opened by older code.

From the old Python store, once:

```bash
memvault export --from data/memvault.db --out export.json
node scripts/import-core.mjs export.json ~/.dsh/memvault/memvault.db --apply
node scripts/backfill-core.mjs ~/.dsh/memvault/memvault.db --project-dir <checkout> --apply
```

### Upgrading from 0.11.x

- Back up `~/.dsh/memvault/memvault.db` (including WAL) and `~/.dsh/storages/dsh-memvault-state.json` first.
- 0.12 keeps schema v4 and does not rebuild or rewrite memory tables. Existing blocks, memories, embeddings, knowledge, evidence and review flags remain in place.
- Legacy session-keyed pending windows normalize to `sessionId@seq` idempotently.
- SessionProjections are optional live read models; the JSON outbox remains the crash-recovery source of truth.
- Restart DSH after upgrading, then verify the Memory tab and `/memvault/api/status`.

### Upgrading from 0.11.0

- **The knowledge channel works now.** It had never completed a call (wrong argument shape → HTTP 400, swallowed), so a store that showed zero entries is expected to start filling after a restart. Its first flush can take up to three minutes: the six-class pass has its own 180-second budget because a real window measured 88 seconds.
- **Proposals may appear sooner** — one retrieval now nominates a rule, though two evidence rows across two sessions are still required.

### Upgrading from 0.10.x

- **Restart DSH.** Both halves changed: the host registers two context contributions and five domain tools, and `lib/client.js` was rebuilt.
- **Your store migrates itself** to schema v3 on first open (two `ALTER TABLE ADD COLUMN`). Back it up first if you care about the file — the copy in `~/.dsh/memvault/` is the only one.
- **On DSH 0.2.1** there is no `ctx.tools.guard()`, so domain gates are advisory there: you get the injected notice, not the refusal. Everything else works. The plugin logs one warning instead of failing to load.
- **No config change is required.** If your patch still sets a removed key (`dbPath`, `extract.pythonPath`, `extract.user/agent/run`), the panel lists it as an ignored key.

## 🏗️ How it works

```mermaid
flowchart LR
  T[turn/end] --> W[window]
  W --> F[fact pass]
  W --> K[six-class pass]
  F --> S[(memories)]
  K --> KB[(knowledge + evidence)]
  S --> P[core blocks → prompt]
  KB --> R[retrieval: used_count]
  R --> PR[promotion → proposal]
  PR --> H{human approves}
  H --> B[(blocks)]
  B --> P
  D[domain packs] --> DS[score: path + markers]
  DS --> P2[domain segment]
  P2 --> G[gate open?]
  G -->|yes| GUARD[guard refuses action tools]
  GUARD --> GE[domain_gate records source]
  GE --> P2
```

## 🧪 Verification

`npm test` — **383 smoke assertions + 199 unit tests**. Live: `/memvault/api/status` shows the last outcomes; `/memvault/api/{proposals,domain,knowledge,timeline}` are read-only views; replay via `POST /memvault/api/replay`; recall via `memory_search`.

The panel is rendered in tests too: the built bundle is loaded through the same `window.__ModuleLoader__` path the host uses, so a layout crash fails `npm test` instead of showing a blank tab after a restart.

## 🧠 Decisions

- **One store** — no "tool saw it, panel didn't".
- **Supersede, never delete** — history keeps the audit.
- **The human is the only approver** — no approval tool exists, and promotion produces a proposal rather than a write. An extractor that could self-approve would make the veto decorative.
- **Memory must not be able to break a turn** — injection is a user-role runtime context with `interpolate:false`, so a `{{name}}` inside a memory cannot throw during assemble.
- **Domain packs never squeeze core blocks** — separate contribution and budget; no packs means an empty segment, byte-identical to 0.11 without the feature.
- **Gates block writes, never reads** — a gate must not block the research it is asking for; and it fails open on cold state, because refusing work over an empty cache is the worse failure.
- **A fixed-column map over a force layout** — the columns are the pipeline's meaning, and they read the same on every reload.

## ⚠️ Limits

- Single machine, single store: no sync, no encryption.
- Extraction quality depends on the extractor (rule is deterministic but narrow; LLM depends on the endpoint). The knowledge channel is a second model call per window; the optional LLM decider adds a third. Transient failures are retried with bounded backoff, then retained as failed windows for replay.
- A gate cannot stop a model that answers without calling a tool, or that writes through a path this plugin does not recognise as a write. `pwsh` writes and PTC `run_code` are refused while a gate is open, but this is still not a sandbox.
- Domain auto-activation uses the current Session `cwd` when `domain.probeDir` is empty; an explicit `probeDir` overrides it. Keywords and tool arguments alone can only reach the hint band, never activate.

## 📄 License

MIT
