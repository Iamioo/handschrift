-- Nutzer und Sitzungen für den Login.
-- free_used und bonus sind für den späteren Versuchszähler vorbereitet.

CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,                -- "google:<sub>", später "microsoft:<sub>", "apple:<sub>"
  provider   TEXT NOT NULL,
  email      TEXT,
  role       TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  free_used  INTEGER NOT NULL DEFAULT 0,
  bonus      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,                -- SHA-256 des Session-Tokens, nie das Token selbst
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL                 -- Unix-Zeit in Sekunden
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
