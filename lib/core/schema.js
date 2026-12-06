/**
 * DDL for the in-plugin store.
 *
 * This is the schema from `docs/CORE-DESIGN.md`, and it deliberately differs
 * from the Python engine's: embeddings live in their own table (so a model
 * change never rewrites a memory row), updates are supersede operations with a
 * validity window instead of in-place overwrites, provenance is first class,
 * and keyword search is an FTS5 trigram index (verified to match Chinese
 * substrings on the DSH runtime: Node 24 / SQLite 3.53).
 *
 * `meta.schema_version` is written on creation so a future migration has a
 * version to read rather than a schema to guess.
 */

export const SCHEMA_VERSION = 4

export const DDL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 3000;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS memories (
  id            TEXT PRIMARY KEY,
  user_id       TEXT,
  agent_id      TEXT,
  run_id        TEXT,
  text          TEXT NOT NULL,
  memory_type   TEXT NOT NULL DEFAULT 'user'
                CHECK (memory_type IN ('user','agent','procedural')),
  metadata      TEXT NOT NULL DEFAULT '{}',
  origin        TEXT NOT NULL DEFAULT 'manual',
  source_ref    TEXT,
  confidence    REAL NOT NULL DEFAULT 1.0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  valid_from    TEXT NOT NULL,
  superseded_by TEXT REFERENCES memories(id) ON DELETE SET NULL,
  CHECK (user_id IS NOT NULL OR agent_id IS NOT NULL OR run_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS memories_scope_current
  ON memories(user_id, agent_id, run_id) WHERE superseded_by IS NULL;
CREATE INDEX IF NOT EXISTS memories_superseded ON memories(superseded_by);

CREATE TABLE IF NOT EXISTS memory_embeddings (
  memory_id  TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  model      TEXT NOT NULL,
  dim        INTEGER NOT NULL,
  vector     BLOB NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (memory_id, model)
) WITHOUT ROWID;

CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  text,
  content='memories',
  content_rowid='rowid',
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, text) VALUES (new.rowid, new.text);
END;
CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
END;
CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE OF text ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
  INSERT INTO memories_fts(rowid, text) VALUES (new.rowid, new.text);
END;

CREATE TABLE IF NOT EXISTS blocks (
  scope_type  TEXT NOT NULL CHECK (scope_type IN ('user','agent')),
  scope_id    TEXT NOT NULL,
  label       TEXT NOT NULL,
  value       TEXT NOT NULL,
  value_limit INTEGER NOT NULL DEFAULT 2000,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (scope_type, scope_id, label)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS relations (
  id         INTEGER PRIMARY KEY,
  source_id  TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  target_id  TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'related'
             CHECK (kind IN ('related','similar','contradicts','supersedes')),
  weight     REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (source_id, target_id, kind)
);

CREATE TABLE IF NOT EXISTS history (
  id        INTEGER PRIMARY KEY,
  -- No foreign key on purpose: the audit trail must outlive the memory it is
  -- about, or a delete erases its own record. The real export proved this:
  -- it carries history rows whose memory was deleted in the old store.
  memory_id TEXT NOT NULL,
  action    TEXT NOT NULL
            CHECK (action IN ('add','update','supersede','delete','import')),
  old_text  TEXT,
  new_text  TEXT,
  actor     TEXT NOT NULL DEFAULT 'system',
  at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS history_memory ON history(memory_id, at);

CREATE TABLE IF NOT EXISTS flags (
  memory_id  TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open'
             CHECK (status IN ('open','resolved','dismissed')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (memory_id, reason)
) WITHOUT ROWID;

-- ── v2: the evolution planes ────────────────────────────────────────────────
--
-- Everything below is additive. The v1 tables are untouched on purpose: their
-- CHECK constraints carry meaning (memory_type is exactly three values,
-- history.action exactly five) and SQLite cannot alter a CHECK, so a new enum
-- means a new table rather than a rebuilt one.
--
-- The blocks table keeps being the CURRENT value with no version column. Its
-- history lives in blocks_history, written by one function, because a block
-- change without a recorded before-image cannot be reviewed or rolled back.

CREATE TABLE IF NOT EXISTS block_proposals (
  id              TEXT PRIMARY KEY,
  scope_type      TEXT NOT NULL CHECK (scope_type IN ('user','agent')),
  scope_id        TEXT NOT NULL,
  label           TEXT NOT NULL,
  change_kind     TEXT NOT NULL CHECK (change_kind IN ('create','rewrite','delete','merge')),
  base_value      TEXT,
  base_updated_at TEXT,
  base_row        TEXT,
  proposed_value  TEXT NOT NULL DEFAULT '',
  merge_from      TEXT,
  evidence        TEXT NOT NULL DEFAULT '[]',
  confidence      REAL NOT NULL DEFAULT 0,
  proposer        TEXT NOT NULL CHECK (proposer IN ('extract','manual','panel')),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','stale','approved','applied',
                                    'rolled_back','rejected','expired')),
  dedupe_key      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  decided_by      TEXT,
  decided_at      TEXT,
  decision_note   TEXT,
  applied_at      TEXT,
  applied_value   TEXT,
  rolled_back_at  TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS proposals_active_dedupe
  ON block_proposals(dedupe_key) WHERE status IN ('pending','stale','approved');
CREATE INDEX IF NOT EXISTS proposals_queue ON block_proposals(status, expires_at);
CREATE INDEX IF NOT EXISTS proposals_target
  ON block_proposals(scope_type, scope_id, label, status);

CREATE TABLE IF NOT EXISTS blocks_history (
  id          INTEGER PRIMARY KEY,
  scope_type  TEXT NOT NULL,
  scope_id    TEXT NOT NULL,
  label       TEXT NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('set','update','delete','rollback','migrate')),
  row_before  TEXT,
  row_after   TEXT,
  proposal_id TEXT,
  actor       TEXT NOT NULL,
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS blocks_history_block
  ON blocks_history(scope_type, scope_id, label, id);

CREATE TABLE IF NOT EXISTS knowledge (
  memory_id     TEXT PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN
                  ('rationale','contract','failure','dependency','solution','persona')),
  scope_level   TEXT NOT NULL DEFAULT 'project'
                  CHECK (scope_level IN ('global','domain','project')),
  -- Empty string, not NULL: SQLite treats NULLs as distinct in a UNIQUE index,
  -- so a NULL here would let the same global entry be inserted forever.
  domain        TEXT NOT NULL DEFAULT '',
  dedupe_key    TEXT NOT NULL,
  confidence    REAL NOT NULL DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
  status        TEXT NOT NULL DEFAULT 'proposed'
                  CHECK (status IN ('proposed','active','stale','retired')),
  review_after  TEXT,
  expires_at    TEXT,
  used_count    INTEGER NOT NULL DEFAULT 0,
  refuted_count INTEGER NOT NULL DEFAULT 0,
  -- v3: set when a promotion proposal was created for this row (or when it was
  -- already present in the block). Without it the next extraction run would
  -- re-propose the same sentence forever.
  promoted_at   TEXT,
  proposal_id   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (scope_level, domain, dedupe_key)
);
CREATE INDEX IF NOT EXISTS knowledge_kind_status ON knowledge(kind, status);
CREATE INDEX IF NOT EXISTS knowledge_domain
  ON knowledge(domain, status) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS knowledge_review
  ON knowledge(review_after) WHERE status IN ('active','stale');

CREATE TABLE IF NOT EXISTS knowledge_evidence (
  id          INTEGER PRIMARY KEY,
  memory_id   TEXT NOT NULL REFERENCES knowledge(memory_id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN
                ('turn','tool_call','tool_result','diagnostic','panel_flag',
                 'retrieval_miss','manual')),
  session_id  TEXT NOT NULL DEFAULT '',
  seq         INTEGER,
  tool_name   TEXT NOT NULL DEFAULT '',
  excerpt     TEXT NOT NULL CHECK (length(excerpt) <= 280),
  weight      REAL NOT NULL DEFAULT 1.0,
  captured_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS knowledge_evidence_memory ON knowledge_evidence(memory_id);

-- The flywheel's missing input. Until v2, a search knew whether it answered and
-- then forgot: nothing recorded that a memory had been retrieved, so the question
-- of whether a piece of knowledge was ever used had no data behind it, and any
-- promotion threshold built on used_count would have been decorative.
CREATE TABLE IF NOT EXISTS retrievals (
  id          INTEGER PRIMARY KEY,
  at          TEXT NOT NULL,
  query       TEXT NOT NULL,
  top_id      TEXT,
  hit         INTEGER NOT NULL,
  answerable  INTEGER,
  channel_kw  INTEGER NOT NULL DEFAULT 0,
  channel_vec INTEGER NOT NULL DEFAULT 0,
  injected    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS retrievals_at ON retrievals(at DESC);
CREATE INDEX IF NOT EXISTS retrievals_top ON retrievals(top_id, at);

CREATE TABLE IF NOT EXISTS domains (
  domain_id   TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  status      TEXT NOT NULL DEFAULT 'draft'
              CHECK (status IN ('draft','active','stale','suspended','retired')),
  index_text  TEXT NOT NULL CHECK (length(index_text) <= 600),
  detail_text TEXT NOT NULL DEFAULT '',
  signals     TEXT NOT NULL DEFAULT '{}',
  gates       TEXT NOT NULL DEFAULT '[]',
  redlines    TEXT NOT NULL DEFAULT '[]',
  sources     TEXT NOT NULL DEFAULT '[]',
  ttl_days    INTEGER NOT NULL DEFAULT 90,
  use_count   INTEGER NOT NULL DEFAULT 0,
  ok_count    INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  checked_at   TEXT,
  approved_by  TEXT,
  approved_at  TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS domain_events (
  id        INTEGER PRIMARY KEY,
  domain_id TEXT NOT NULL,
  kind      TEXT NOT NULL,
  detail    TEXT NOT NULL DEFAULT '{}',
  at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS domain_events_by_domain ON domain_events(domain_id, at);
`
