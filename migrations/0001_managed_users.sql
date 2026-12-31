CREATE TABLE IF NOT EXISTS managed_users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  salt TEXT NOT NULL, password_hash TEXT NOT NULL, permissions TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS managed_sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES managed_users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS managed_sessions_user ON managed_sessions(user_id);
CREATE INDEX IF NOT EXISTS managed_sessions_expiry ON managed_sessions(expires);
