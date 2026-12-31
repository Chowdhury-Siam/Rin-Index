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

CREATE TABLE IF NOT EXISTS rin_user_policy (user_id TEXT PRIMARY KEY REFERENCES managed_users(id) ON DELETE CASCADE, policy TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rin_activity (id TEXT PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS rin_activity_at ON rin_activity(at);
CREATE TABLE IF NOT EXISTS rin_trash (id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,parent TEXT NOT NULL,drive INTEGER NOT NULL,at INTEGER NOT NULL,actor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rin_preferences (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rin_shares (token TEXT PRIMARY KEY,file_id TEXT NOT NULL,name TEXT NOT NULL,expires INTEGER NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,limit_count INTEGER NOT NULL,count INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rin_upload_budget (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,day INTEGER NOT NULL,bytes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rin_upload_budget_member ON rin_upload_budget(user_id,day);
CREATE TABLE IF NOT EXISTS rin_folder_cover (folder_id TEXT PRIMARY KEY,image_id TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS rin_share_options (token TEXT PRIMARY KEY REFERENCES rin_shares(token) ON DELETE CASCADE, mode TEXT NOT NULL CHECK(mode IN ('file','folder','upload')), max_file_bytes INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS rin_share_sessions (hash TEXT PRIMARY KEY, token TEXT NOT NULL REFERENCES rin_shares(token) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rin_share_sessions_token ON rin_share_sessions(token);
CREATE INDEX IF NOT EXISTS rin_share_sessions_expiry ON rin_share_sessions(expires);
CREATE TABLE IF NOT EXISTS rin_storage_files (file_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, bytes INTEGER NOT NULL, drive INTEGER NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rin_storage_files_user ON rin_storage_files(user_id);
CREATE TABLE IF NOT EXISTS rin_storage_pending (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, bytes INTEGER NOT NULL, drive INTEGER NOT NULL, parent TEXT NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rin_storage_pending_user ON rin_storage_pending(user_id);
CREATE TABLE IF NOT EXISTS rin_storage_receipts (id TEXT PRIMARY KEY,file_id TEXT NOT NULL,expires INTEGER NOT NULL);
