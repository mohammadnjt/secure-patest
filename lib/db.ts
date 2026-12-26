// SQLite storage on Node's built-in driver: no native module, no external service.
// Imports only node: builtins so CLI scripts and tests can load it directly.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','tester','viewer')),
  disabled      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_by  INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);

-- The consent gate: a scan may only target what an approved, in-window scope covers.
CREATE TABLE IF NOT EXISTS scopes (
  id           INTEGER PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES projects(id),
  kind         TEXT NOT NULL CHECK (kind IN ('host','wildcard','ip','cidr')),
  value        TEXT NOT NULL,
  allow_active INTEGER NOT NULL DEFAULT 0,
  valid_from   TEXT NOT NULL,
  valid_until  TEXT NOT NULL,
  consent_ref  TEXT NOT NULL,
  notes        TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','revoked')),
  requested_by INTEGER NOT NULL REFERENCES users(id),
  decided_by   INTEGER REFERENCES users(id),
  decided_at   TEXT,
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS scans (
  id           INTEGER PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES projects(id),
  scope_id     INTEGER NOT NULL REFERENCES scopes(id),
  target_url   TEXT NOT NULL,
  profile      TEXT NOT NULL CHECK (profile IN ('recon','baseline','active')),
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','cancelled')),
  log          TEXT NOT NULL DEFAULT '',
  error        TEXT,
  requested_by INTEGER NOT NULL REFERENCES users(id),
  started_at   TEXT,
  finished_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS results (
  id            INTEGER PRIMARY KEY,
  scan_id       INTEGER NOT NULL REFERENCES scans(id),
  scenario_code TEXT NOT NULL,
  title         TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('pass','finding','error','false_positive')),
  severity      TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','low','medium','high','critical')),
  confidence    TEXT NOT NULL DEFAULT 'firm' CHECK (confidence IN ('tentative','firm','certain')),
  source        TEXT NOT NULL,
  evidence      TEXT,
  request       TEXT,
  response      TEXT,
  triage_note   TEXT,
  triaged_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id),
  username   TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE INDEX IF NOT EXISTS idx_scopes_project ON scopes(project_id);
CREATE INDEX IF NOT EXISTS idx_scans_project ON scans(project_id);
CREATE INDEX IF NOT EXISTS idx_results_scan ON results(scan_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`;

type Global = typeof globalThis & { __secscanDb?: DatabaseSync };

export function dbPath(): string {
  const configured = process.env.SECSCAN_DB;
  if (configured === ':memory:') return configured;
  return path.resolve(/*turbopackIgnore: true*/ configured || path.join(process.cwd(), 'data', 'secscan.db'));
}

function open(): DatabaseSync {
  const file = dbPath();
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  // Scans run inside this process; any left "running" were cut off by a restart.
  db.prepare(
    `UPDATE scans SET status = 'failed', error = 'Interrupted by a server restart', finished_at = ${NOW}
     WHERE status IN ('queued','running')`,
  ).run();
  db.prepare(`DELETE FROM sessions WHERE expires_at < ${NOW}`).run();
  return db;
}

export function db(): DatabaseSync {
  const g = globalThis as Global;
  return (g.__secscanDb ??= open());
}

// node:sqlite returns null-prototype rows; copy them into plain objects so they
// can be passed to client components.
export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return db().prepare(sql).all(...params).map((r) => ({ ...r }) as T);
}

export function get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  const row = db().prepare(sql).get(...params);
  return row ? ({ ...row } as T) : undefined;
}

export function run(sql: string, ...params: SQLInputValue[]): number {
  return Number(db().prepare(sql).run(...params).lastInsertRowid);
}

export function transaction<T>(fn: () => T): T {
  const d = db();
  d.exec('BEGIN');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}
