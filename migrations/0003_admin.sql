-- Admin-Funktionen: unbegrenzte Versuche pro Nutzer, Sperren, Verwarnungen und ein Protokoll.

ALTER TABLE users ADD COLUMN unlimited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN banned_until INTEGER;   -- Unix-Zeit in Sekunden, NULL = dauerhaft
ALTER TABLE users ADD COLUMN ban_reason TEXT;

CREATE TABLE IF NOT EXISTS warnings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL,
  by_user    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  seen_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_warnings_user ON warnings(user_id);

CREATE TABLE IF NOT EXISTS admin_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id   TEXT NOT NULL,
  target_id  TEXT,
  action     TEXT NOT NULL,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_log_target ON admin_log(target_id);
