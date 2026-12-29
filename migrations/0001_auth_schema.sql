-- 认证后端 D1 表结构（与 functions/_lib/db.js 的 SCHEMA_STATEMENTS 保持一致）。
-- 运行时首次请求也会幂等执行 CREATE TABLE IF NOT EXISTS；本文件供 `wrangler d1 migrations apply` 使用。
-- 时间戳均为 Unix 毫秒（INTEGER）。sessions.token_hash 为随机 token 的 SHA-256 十六进制摘要，不存原始 token。
-- 密码凭证（KDF v1）：password_hash = base64(SHA-256(saltBytes || UTF8(secret)))；password_salt = base64(16 字节随机盐)；
-- password_iterations = 0；password_algo = 'sha256-salted-v1'。secret 为前端 PBKDF2-SHA256(210000) 派生的 43 位 base64url，明文密码不落服务端。

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  password_algo TEXT NOT NULL DEFAULT 'sha256-salted-v1',
  role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
  tools TEXT NOT NULL DEFAULT '[]',
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_users_role_disabled ON users(role, disabled);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_username_created ON login_attempts(username, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_created ON login_attempts(ip, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_created ON login_attempts(created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  actor_username TEXT,
  target_id TEXT,
  target_username TEXT,
  action TEXT NOT NULL,
  ip TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log(action);
