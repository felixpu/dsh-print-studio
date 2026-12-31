// 会话：Cookie 仅存随机 token，D1 sessions 表仅存 token 的 SHA-256 十六进制摘要。

import { isHttpsRequest, parseCookies, serializeCookie } from './http.js';
import { generateSessionToken, sha256Hex } from './crypto.js';
import { rowToPublicUser } from './db.js';

export const SESSION_COOKIE_NAME = 'pt_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

// 从请求 Cookie 读取会话 token；缺失或格式非法返回 null。
export function getSessionToken(request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  if (typeof token !== 'string') return null;
  if (token.length < 20 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

// 生成新会话（随机 token 与其 SHA-256 摘要），不写库。
export async function newSession(userId, { now = Date.now(), ttlMs = SESSION_TTL_MS } = {}) {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  return { token, tokenHash, userId, createdAt: now, expiresAt: now + ttlMs };
}

// 构造 sessions 表插入语句；userAgent 截断到 255 字符。
export function sessionInsertStatement(db, session, { ip, userAgent } = {}) {
  const ua = typeof userAgent === 'string' ? userAgent.slice(0, 255) : null;
  return db
    .prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(session.tokenHash, session.userId, session.createdAt, session.expiresAt, ip ?? null, ua || null);
}

// 新建会话并写入 sessions 表，返回含 token 的会话对象。
export async function createSession(db, userId, options = {}) {
  const session = await newSession(userId, options);
  await sessionInsertStatement(db, session, options).run();
  return session;
}

// 构造会话 Cookie 的 Set-Cookie 值；HTTPS 请求带 Secure。
export function sessionCookie(request, token) {
  return serializeCookie(SESSION_COOKIE_NAME, token, {
    maxAge: SESSION_TTL_SECONDS,
    secure: isHttpsRequest(request),
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
  });
}

// 构造清空会话 Cookie 的 Set-Cookie 值（Max-Age=0）。
export function clearSessionCookie(request) {
  return serializeCookie(SESSION_COOKIE_NAME, '', {
    maxAge: 0,
    secure: isHttpsRequest(request),
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
  });
}

// 按 token 查会话：存在、未过期且用户未停用才有效；无效会话顺手删除，返回原始用户行（userRow）与对外用户（user）。
// @returns {Promise<{tokenHash: string, expiresAt: number, userRow: object, user: object} | null>}
export async function findSession(db, token) {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      'SELECT s.token_hash AS session_token_hash, s.expires_at AS session_expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    )
    .bind(tokenHash)
    .first();
  if (!row) return null;
  const expiresAt = Number(row.session_expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || Boolean(row.disabled)) {
    try {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    } catch (error) {
      console.error('[auth] failed to prune invalid session:', error?.message);
    }
    return null;
  }
  return { tokenHash, expiresAt, userRow: row, user: rowToPublicUser(row) };
}

// 从请求 Cookie 认证会话；成功返回 findSession 结果并附原始 token，否则 null。
export async function authenticateRequest(db, request) {
  const token = getSessionToken(request);
  if (!token) return null;
  const found = await findSession(db, token);
  if (!found) return null;
  return { ...found, token };
}
