// D1 表结构（幂等初始化）与用户行映射。SQL 与 migrations/0001_auth_schema.sql 保持一致。

import { HttpError } from './http.js';
import { normalizeToolsForRole, ROLE_ADMIN, ROLE_USER } from './policy.js';

export const SCHEMA_STATEMENTS = Object.freeze([
  `CREATE TABLE IF NOT EXISTS users (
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
  )`,
  'CREATE INDEX IF NOT EXISTS idx_users_role_disabled ON users(role, disabled)',
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    ip TEXT,
    user_agent TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)',
  `CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    ip TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_login_attempts_username_created ON login_attempts(username, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_created ON login_attempts(ip, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_login_attempts_created ON login_attempts(created_at)',
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT,
    actor_username TEXT,
    target_id TEXT,
    target_username TEXT,
    action TEXT NOT NULL,
    ip TEXT,
    details TEXT,
    created_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log(action)',
]);

// 每个 isolate 只执行一次幂等建表（env.DB 绑定对象可能按请求重建，不能按对象身份缓存）。
// 失败则清掉缓存 promise，下次请求重试。
let schemaReadyPromise = null;

export function ensureSchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = db
      .batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)))
      .catch((error) => {
        schemaReadyPromise = null;
        throw error;
      });
  }
  return schemaReadyPromise;
}

export function requireDb(env) {
  if (!env || !env.DB) throw new HttpError(500, 'server_unconfigured', '服务端尚未配置数据库');
  return env.DB;
}

export async function getReadyDb(env) {
  const db = requireDb(env);
  await ensureSchema(db);
  return db;
}

export function parseToolsColumn(raw, role) {
  let parsed = [];
  try {
    parsed = JSON.parse(typeof raw === 'string' && raw.length > 0 ? raw : '[]');
  } catch {
    parsed = [];
  }
  return normalizeToolsForRole(role, parsed);
}

// 对外 User 形状：绝不包含 password_hash / password_salt / password_iterations。
export function rowToPublicUser(row) {
  if (!row) return null;
  const role = row.role === ROLE_ADMIN ? ROLE_ADMIN : ROLE_USER;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role,
    tools: parseToolsColumn(row.tools, role),
    disabled: Boolean(row.disabled),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    lastLoginAt: row.last_login_at === null || row.last_login_at === undefined ? null : Number(row.last_login_at),
  };
}

export function passwordRecordFromRow(row) {
  return {
    hash: row.password_hash,
    salt: row.password_salt,
    iterations: Number(row.password_iterations),
    algo: row.password_algo,
  };
}

export function auditStatement(db, entry) {
  return db
    .prepare(
      'INSERT INTO audit_log (actor_id, actor_username, target_id, target_username, action, ip, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      entry.actorId ?? null,
      entry.actorUsername ?? null,
      entry.targetId ?? null,
      entry.targetUsername ?? null,
      entry.action,
      entry.ip ?? null,
      entry.details === undefined ? null : JSON.stringify(entry.details),
      entry.createdAt ?? Date.now(),
    );
}

export async function writeAudit(db, entry) {
  await auditStatement(db, entry).run();
}

export async function countEnabledAdmins(db) {
  const row = await db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0").first();
  return Number(row?.count || 0);
}

// D1 的 run()/batch() 结果里变更行数在不同版本字段名略有差异，这里兼容读取。
export function changesOf(result) {
  const meta = result?.meta || {};
  return Number(meta.changes ?? meta.rows_written ?? meta.changed_db ?? 0);
}

export function isUniqueConstraintError(error) {
  const text = String(error?.message || error?.cause?.message || '');
  return /UNIQUE constraint failed/i.test(text);
}
