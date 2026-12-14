# Changelog

## 0.12.2 — 2026-12-14

- Support DSH **0.3.0-rc.2** by extending `engines.dsh` and the DSH peer range to `>=0.3.0-rc.2 <0.4.0-0` while retaining the 0.2.x arms.
- Re-verified the plugin bundle, panel, memory tools, SessionProjections and authenticated API on the running DSH 0.3 desktop host.
- Full regression passes under the DSH 0.3 bundled Node **24.22.3**: 383 smoke assertions + 199 unit tests.

## 0.12.1 — 2026-12-06

- Final client fixes after the initial 0.12.0 publish: runtime-context terminology, host code-font token, case-insensitive audit delete tone, and module-aware package smoke.
- Final documentation, desktop screenshot and acceptance evidence.
- npm 0.12.0 was already published before the final tree; 0.12.1 carries the reviewed release artifact.

## 0.12.0 — 2026-12-06

### Security

- Panel routes reuse DSH Connection authentication; unauthenticated requests return 401/403.
- JSON bodies are bounded by UTF-8 byte size and return 413 without destroying the request.
- `panel.writes:false` disables block writes, flush, reindex, flagging and replay.

### Data integrity

- Stable `sessionId@seq` window ids prevent old completions from clearing newer windows.
- Durable queued/running/retry/failed outbox with bounded exponential retry and restart recovery.
- Memory/history, batch decisions and knowledge/evidence writes are transactional.
- Supersede is compare-and-set; empty metadata no longer erases provenance.
- Schema v4 knowledge dedupe keys include user/agent/run scope; pre-meta databases migrate fully.

### Sessions and domains

- Subagent sessions no longer consume root-session extraction windows.
- Domain state, signals and caches are isolated per Session.
- Gate expiry, TTL downgrade, last-pack suspension cleanup, `pwsh` writes and PTC `run_code` are enforced.
- Optional host-only `memvault.signals` and `memvault.window` SessionProjections provide live read models; the JSON outbox remains the durable recovery layer.

### Retrieval

- `memory_search` defaults to the configured scope; cross-scope search requires explicit permission.
- Vector-only candidates below `search.minVectorPct` are filtered.
- Custom embedding endpoints use distinct vector-space keys.
- Answerability checks inspect multiple candidates.

### Panel and client

- Right-side flow defaults to a bounded recent list with filters, date groups, load-more and a full timeline view.
- Shared polling uses visibility, in-flight and abort guards with exponential backoff.
- Complete Chinese/English UI copy and locale-aware dates.
- Keyboard-accessible knowledge and relation graphs.
- Browse filters for user/agent/run scope.
- Batch provenance reads remove the review queue N+1.
- Read-only state fails closed; replay, vector backfill and hidden search results have explicit feedback.

### Packaging

- Zero runtime dependencies retained.
- `docs/overview.png` (3.18 MB) replaced by `overview.webp` (249 KB); non-runtime screenshots excluded from npm.
- npm package reduced from 4,489,857 to 653,708 bytes.

### Verification

- `npm test`: 383 smoke assertions + 199 unit tests.
- Real desktop verification: unauthenticated status 401, schema v4, memory tab and panel render, clean console after locale inject fix.
- Pre-upgrade backup and logical-count/block-hash comparison performed before release; 0 baseline memories/history/knowledge/embeddings missing after upgrade.
