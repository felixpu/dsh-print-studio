// 会话：Cookie 仅存随机 token，D1 sessions 表仅存 token 的 SHA-256 十六进制摘要。

import { isHttpsRequest, parseCookies, serializeCookie } from './http.js';
import { generateSessionToken, sha256Hex } from './crypto.js';
import { rowToPublicUser } from './db.js';

export const SESSION_COOKIE_NAME = 'pt_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export function getSessionToken(request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  if (typeof token !== 'string') return null;
  if (token.length < 20 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

export async function newSession(userId, { now = Date.now(), ttlMs = SESSION_TTL_MS } = {}) {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  return { token, tokenHash, userId, createdAt: now, expiresAt: now + ttlMs };
}

export function sessionInsertStatement(db, session, { ip, userAgent } = {}) {
  const ua = typeof userAgent === 'string' ? userAgent.slice(0, 255) : null;
  return db
    .prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(session.tokenHash, session.userId, session.createdAt, session.expiresAt, ip ?? null, ua || null);
}

export async function createSession(db, userId, options = {}) {
  const session = await newSession(userId, options);
  await sessionInsertStatement(db, session, options).run();
  return session;
}

export function sessionCookie(request, token) {
  return serializeCookie(SESSION_COOKIE_NAME, token, {
    maxAge: SESSION_TTL_SECONDS,
    secure: isHttpsRequest(request),
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
  });
}

export function clearSessionCookie(request) {
  return serializeCookie(SESSION_COOKIE_NAME, '', {
    maxAge: 0,
    secure: isHttpsRequest(request),
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
  });
}

// 校验 token：存在、未过期、用户未停用；过期/停用的会话顺手清理。返回原始用户行供后续查询。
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

export async function authenticateRequest(db, request) {
  const token = getSessionToken(request);
  if (!token) return null;
  const found = await findSession(db, token);
  if (!found) return null;
  return { ...found, token };
}
