// 认证 / 管理 API 的统一路由（Pages Functions catch-all）。
// 路径与字段名严格按前后端契约实现；所有错误统一为 { ok:false, error, message }。

import {
  assertSameOrigin,
  errorResponse,
  getClientIp,
  HttpError,
  jsonResponse,
  readJsonBody,
} from '../_lib/http.js';
import {
  auditStatement,
  changesOf,
  countEnabledAdmins,
  getReadyDb,
  isUniqueConstraintError,
  passwordRecordFromRow,
  rowToPublicUser,
  writeAudit,
} from '../_lib/db.js';
import {
  evaluateAdminDelete,
  evaluateAdminPatch,
  normalizeUsername,
  normalizeToolsForRole,
  parseToolsInput,
  resolveDisplayName,
  ROLE_ADMIN,
  ROLE_USER,
  TOOL_IDS,
  validateDisplayName,
  validateRole,
  validateUsername,
} from '../_lib/policy.js';
import {
  AUTH_SECRET_ERROR_MESSAGE,
  generateUserId,
  hashSecret,
  isValidAuthSecret,
  sha256Hex,
  verifyDummySecret,
  verifySecret,
} from '../_lib/crypto.js';
import {
  authenticateRequest,
  clearSessionCookie,
  getSessionToken,
  newSession,
  sessionCookie,
  sessionInsertStatement,
} from '../_lib/session.js';
import { evaluateRateLimit, LOGIN_WINDOW_MS } from '../_lib/ratelimit.js';

const USER_AGENT_LIMIT = 255;
const AUTH_STALE_ATTEMPT_CLEANUP_MS = 24 * 60 * 60 * 1000;

// Pages Functions catch-all 入口：分发到 route，并把 HttpError 转为统一错误响应。
export async function onRequest(context) {
  try {
    return await route(context);
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.status, error.code, error.message, {
        extra: error.extra,
        headers: error.headers,
      });
    }
    console.error('[auth] api unexpected error:', error && error.name, error && error.message);
    return errorResponse(500, 'server_error', '服务器内部错误');
  }
}

// 构造 404 错误。
function notFound() {
  return new HttpError(404, 'not_found', '接口不存在');
}

// 构造 405 错误并附 Allow 响应头。
function methodNotAllowed(allowed) {
  return new HttpError(405, 'method_not_allowed', '请求方法不支持', {
    headers: { Allow: allowed.join(', ') },
  });
}

// 构造 400 invalid_input 错误。
function invalidInput(message) {
  return new HttpError(400, 'invalid_input', message);
}

// 把路径按 / 切段并逐段 decodeURIComponent；非法编码抛 400。
function splitPath(pathname) {
  return pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        throw new HttpError(400, 'invalid_input', '请求路径不合法');
      }
    });
}

// 按 /api/auth/* 与 /api/admin/* 分发请求到对应处理方法。
async function route(context) {
  const { request } = context;
  const method = request.method.toUpperCase();
  const segments = splitPath(new URL(request.url).pathname);
  const [root, area, action] = segments;
  if (root !== 'api') throw notFound();

  if (area === 'auth') {
    if (segments.length !== 3) throw notFound();
    switch (action) {
      case 'status':
        if (method !== 'GET') throw methodNotAllowed(['GET']);
        return handleStatus(context);
      case 'setup':
        if (method !== 'POST') throw methodNotAllowed(['POST']);
        return handleSetup(context);
      case 'login':
        if (method !== 'POST') throw methodNotAllowed(['POST']);
        return handleLogin(context);
      case 'logout':
        if (method !== 'POST') throw methodNotAllowed(['POST']);
        return handleLogout(context);
      case 'me':
        if (method !== 'GET') throw methodNotAllowed(['GET']);
        return handleMe(context);
      case 'change-password':
        if (method !== 'POST') throw methodNotAllowed(['POST']);
        return handleChangePassword(context);
      default:
        throw notFound();
    }
  }

  if (area === 'admin') {
    if (action === 'users' && segments.length === 3) {
      if (method === 'GET') return handleAdminList(context);
      if (method === 'POST') return handleAdminCreate(context);
      throw methodNotAllowed(['GET', 'POST']);
    }
    if (action === 'users' && segments.length === 4) {
      const userId = segments[3];
      if (method === 'PATCH') return handleAdminUpdate(context, userId);
      if (method === 'DELETE') return handleAdminDelete(context, userId);
      throw methodNotAllowed(['PATCH', 'DELETE']);
    }
    throw notFound();
  }

  throw notFound();
}

// 受保护端点自校验：优先复用中间件已校验并存进 context.data 的会话，否则自行查库。
async function getAuth(context) {
  const cached = context.data && context.data.auth;
  if (cached && cached.user && cached.userRow) return cached;
  const db = await getReadyDb(context.env);
  const auth = await authenticateRequest(db, context.request);
  if (!auth) throw new HttpError(401, 'unauthenticated', '请先登录');
  return auth;
}

// 要求已登录且角色为管理员，否则抛 401/403。
async function requireAdminAuth(context) {
  const auth = await getAuth(context);
  if (auth.user.role !== ROLE_ADMIN) throw new HttpError(403, 'forbidden', '需要管理员权限');
  return auth;
}

// 读取并截断 User-Agent 到 USER_AGENT_LIMIT。
function userAgentOf(request) {
  return (request.headers.get('user-agent') || '').slice(0, USER_AGENT_LIMIT);
}

// ---------- /api/auth/* ----------

// GET /api/auth/status：返回 users 表是否为空（是否需要初始化）。
async function handleStatus(context) {
  const db = await getReadyDb(context.env);
  const row = await db.prepare('SELECT COUNT(*) AS count FROM users').first();
  return jsonResponse(200, { ok: true, setupRequired: Number(row?.count || 0) === 0 });
}

// POST /api/auth/setup：首次初始化创建管理员并自动登录；已有用户时 409。
async function handleSetup(context) {
  const { request, env } = context;
  assertSameOrigin(request);
  const body = await readJsonBody(request);
  const db = await getReadyDb(env);

  const usernameResult = validateUsername(body.username);
  if (!usernameResult.ok) throw invalidInput(usernameResult.message);
  const displayNameResult = resolveDisplayName(body.displayName, usernameResult.original);
  if (!displayNameResult.ok) throw invalidInput(displayNameResult.message);
  // 只接收前端派生的 43 位 secret；明文密码/其它长度一律 400，不进入哈希流程。
  if (!isValidAuthSecret(body.password)) throw invalidInput(AUTH_SECRET_ERROR_MESSAGE);

  const now = Date.now();
  const username = usernameResult.value;
  const hashed = await hashSecret(body.password);
  const userId = generateUserId();

  // 仅当 users 表为空时插入；并发 setup 只有一个能成功。
  const insertResult = await db
    .prepare(
      `INSERT INTO users
        (id, username, display_name, password_hash, password_salt, password_iterations, password_algo, role, tools, disabled, must_change_password, created_at, updated_at, last_login_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'admin', ?, 0, 0, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM users)`,
    )
    .bind(
      userId,
      username,
      displayNameResult.value,
      hashed.hash,
      hashed.salt,
      hashed.iterations,
      hashed.algo,
      JSON.stringify(TOOL_IDS),
      now,
      now,
      now,
    )
    .run();
  if (changesOf(insertResult) < 1) {
    throw new HttpError(409, 'setup_already_done', '系统已完成初始化，请直接登录');
  }

  const session = await newSession(userId, { now });
  await db.batch([
    sessionInsertStatement(db, session, { ip: getClientIp(request), userAgent: userAgentOf(request) }),
    auditStatement(db, {
      actorId: userId,
      actorUsername: username,
      targetId: userId,
      targetUsername: username,
      action: 'auth.setup',
      ip: getClientIp(request),
      createdAt: now,
      details: { role: ROLE_ADMIN, tools: TOOL_IDS.slice() },
    }),
  ]);

  const userRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  if (!userRow) throw new Error('user row missing after setup');
  return jsonResponse(
    201,
    { ok: true, user: rowToPublicUser(userRow), expiresAt: session.expiresAt },
    { headers: { 'Set-Cookie': sessionCookie(request, session.token) } },
  );
}

// POST /api/auth/login：先限流校验，再校验凭证；成功后建会话并清除该用户名的失败记录。
async function handleLogin(context) {
  const { request, env } = context;
  assertSameOrigin(request);
  const body = await readJsonBody(request);
  const db = await getReadyDb(env);

  if (typeof body.username !== 'string' || typeof body.password !== 'string') {
    throw invalidInput('请输入用户名和密码');
  }
  const rawUsername = body.username.trim();
  if (
    rawUsername.length === 0 ||
    rawUsername.length > 64
  ) {
    throw invalidInput('用户名或密码格式不正确');
  }
  if (!isValidAuthSecret(body.password)) throw invalidInput(AUTH_SECRET_ERROR_MESSAGE);
  const username = normalizeUsername(rawUsername);
  const ip = getClientIp(request);
  const now = Date.now();
  const windowStart = now - LOGIN_WINDOW_MS;

  // 先查限流，避免被爆破时反复查库/哈希。
  const userStats = await db
    .prepare(
      'SELECT COUNT(*) AS count, MIN(created_at) AS oldest FROM login_attempts WHERE username = ? AND created_at > ?',
    )
    .bind(username, windowStart)
    .first();
  const ipStats = await db
    .prepare(
      'SELECT COUNT(*) AS count, MIN(created_at) AS oldest FROM login_attempts WHERE ip = ? AND created_at > ?',
    )
    .bind(ip, windowStart)
    .first();
  const rate = evaluateRateLimit({
    usernameCount: userStats?.count || 0,
    usernameOldest: userStats?.oldest,
    ipCount: ipStats?.count || 0,
    ipOldest: ipStats?.oldest,
    now,
  });
  if (rate.limited) {
    try {
      await writeAudit(db, {
        actorUsername: username,
        targetUsername: username,
        action: 'auth.login_blocked',
        ip,
        createdAt: now,
        details: { scope: rate.scope, retryAfter: rate.retryAfter },
      });
    } catch (error) {
      console.error('[auth] audit write failed:', error?.message);
    }
    throw new HttpError(429, 'rate_limited', '尝试次数过多，请稍后再试', {
      extra: { retryAfter: rate.retryAfter },
      headers: { 'Retry-After': String(rate.retryAfter) },
    });
  }

  const userRow = await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
  let passwordOk = false;
  if (userRow) {
    passwordOk = await verifySecret(body.password, passwordRecordFromRow(userRow));
  } else {
    // 未知用户名也做一次等价 SHA-256(salt || secret) + 恒时比较，减轻时序枚举；结果恒为 false。
    await verifyDummySecret(body.password);
  }

  if (!userRow || !passwordOk) {
    await db.batch([
      db
        .prepare('INSERT INTO login_attempts (username, ip, created_at) VALUES (?, ?, ?)')
        .bind(username, ip, now),
      auditStatement(db, {
        targetId: userRow ? userRow.id : null,
        targetUsername: username,
        action: 'auth.login_failed',
        ip,
        createdAt: now,
        details: { reason: userRow ? 'bad_password' : 'unknown_user' },
      }),
    ]);
    throw new HttpError(401, 'invalid_credentials', '用户名或密码错误');
  }

  if (Boolean(userRow.disabled)) {
    await writeAudit(db, {
      actorId: userRow.id,
      actorUsername: userRow.username,
      targetId: userRow.id,
      targetUsername: userRow.username,
      action: 'auth.login_disabled',
      ip,
      createdAt: now,
      details: {},
    });
    throw new HttpError(403, 'account_disabled', '账号已被停用，请联系管理员');
  }

  const session = await newSession(userRow.id, { now });
  const results = await db.batch([
    sessionInsertStatement(db, session, { ip, userAgent: userAgentOf(request) }),
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, userRow.id),
    // 成功登录清除该 username 的全部失败记录（所有 IP），但保留 IP 维度记录防跨账号爆破。
    db.prepare('DELETE FROM login_attempts WHERE username = ?').bind(username),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM login_attempts WHERE created_at <= ?').bind(now - AUTH_STALE_ATTEMPT_CLEANUP_MS),
    auditStatement(db, {
      actorId: userRow.id,
      actorUsername: userRow.username,
      targetId: userRow.id,
      targetUsername: userRow.username,
      action: 'auth.login',
      ip,
      createdAt: now,
      details: {},
    }),
  ]);
  if (changesOf(results[0]) < 1) throw new Error('session insert failed');

  const user = rowToPublicUser({ ...userRow, last_login_at: now });
  return jsonResponse(
    200,
    { ok: true, user, expiresAt: session.expiresAt },
    { headers: { 'Set-Cookie': sessionCookie(request, session.token) } },
  );
}

// POST /api/auth/logout：删除当前会话并清 Cookie；同批清理过期会话，幂等。
async function handleLogout(context) {
  const { request, env } = context;
  assertSameOrigin(request);
  const db = await getReadyDb(env);
  const clearHeaders = { 'Set-Cookie': clearSessionCookie(request) };
  const token = getSessionToken(request);
  if (!token) return jsonResponse(200, { ok: true }, { headers: clearHeaders });

  const tokenHash = await sha256Hex(token);
  const sessionRow = await db
    .prepare(
      'SELECT s.user_id AS user_id, u.username AS username FROM sessions s LEFT JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    )
    .bind(tokenHash)
    .first();
  if (sessionRow) {
    const now = Date.now();
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash),
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
      auditStatement(db, {
        actorId: sessionRow.user_id,
        actorUsername: sessionRow.username ?? null,
        targetId: sessionRow.user_id,
        targetUsername: sessionRow.username ?? null,
        action: 'auth.logout',
        ip: getClientIp(request),
        createdAt: now,
        details: {},
      }),
    ]);
  }
  return jsonResponse(200, { ok: true }, { headers: clearHeaders });
}

// GET /api/auth/me：返回当前登录用户与会话过期时间。
async function handleMe(context) {
  const auth = await getAuth(context);
  return jsonResponse(200, { ok: true, user: auth.user, expiresAt: auth.expiresAt });
}

// POST /api/auth/change-password：校验当前密码后更新，保留当前会话、撤销该用户其它会话。
async function handleChangePassword(context) {
  const { request, env } = context;
  assertSameOrigin(request);
  const auth = await getAuth(context);
  const body = await readJsonBody(request);

  if (typeof body.currentPassword !== 'string' || body.currentPassword.length === 0) {
    throw invalidInput('请输入当前密码');
  }
  if (typeof body.newPassword !== 'string' || body.newPassword.length === 0) {
    throw invalidInput('请输入新密码');
  }
  if (!isValidAuthSecret(body.currentPassword) || !isValidAuthSecret(body.newPassword)) {
    throw invalidInput(AUTH_SECRET_ERROR_MESSAGE);
  }

  const db = await getReadyDb(env);
  const currentOk = await verifySecret(body.currentPassword, passwordRecordFromRow(auth.userRow));
  if (!currentOk) throw new HttpError(400, 'invalid_current_password', '当前密码不正确');

  if (body.newPassword === body.currentPassword) throw invalidInput('新密码不能与当前密码相同');

  const now = Date.now();
  const hashed = await hashSecret(body.newPassword);
  const results = await db.batch([
    db
      .prepare(
        'UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, password_algo = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      )
      .bind(hashed.hash, hashed.salt, hashed.iterations, hashed.algo, now, auth.user.id),
    // 保留当前会话，撤销该用户其它会话。
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(auth.user.id, auth.tokenHash),
    auditStatement(db, {
      actorId: auth.user.id,
      actorUsername: auth.user.username,
      targetId: auth.user.id,
      targetUsername: auth.user.username,
      action: 'auth.password_changed',
      ip: getClientIp(request),
      createdAt: now,
      details: {},
    }),
  ]);
  if (changesOf(results[0]) < 1) throw new Error('password update failed');

  const updatedRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.id).first();
  return jsonResponse(200, { ok: true, user: rowToPublicUser(updatedRow) });
}

// ---------- /api/admin/* ----------

// GET /api/admin/users：按创建时间升序列出全部用户的对外形状。
async function handleAdminList(context) {
  await requireAdminAuth(context);
  const db = await getReadyDb(context.env);
  const { results } = await db.prepare('SELECT * FROM users ORDER BY created_at ASC, id ASC').all();
  return jsonResponse(200, { ok: true, users: (results || []).map(rowToPublicUser) });
}

// POST /api/admin/users：创建用户（缺省角色 user）；用户名重复返回 409。
async function handleAdminCreate(context) {
  const { request, env } = context;
  assertSameOrigin(request);
  const auth = await requireAdminAuth(context);
  const body = await readJsonBody(request);
  const db = await getReadyDb(env);

  const usernameResult = validateUsername(body.username);
  if (!usernameResult.ok) throw invalidInput(usernameResult.message);
  const displayNameResult = resolveDisplayName(body.displayName, usernameResult.original);
  if (!displayNameResult.ok) throw invalidInput(displayNameResult.message);
  if (!isValidAuthSecret(body.password)) throw invalidInput(AUTH_SECRET_ERROR_MESSAGE);
  const roleResult = validateRole(body.role === undefined ? ROLE_USER : body.role);
  if (!roleResult.ok) throw invalidInput(roleResult.message);
  const toolsResult = parseToolsInput(body.tools);
  if (!toolsResult.ok) throw invalidInput(toolsResult.message);

  const role = roleResult.value;
  const tools = normalizeToolsForRole(role, toolsResult.value ?? []);
  const now = Date.now();
  const ip = getClientIp(request);
  const hashed = await hashSecret(body.password);
  const userId = generateUserId();
  const username = usernameResult.value;

  try {
    const results = await db.batch([
      db
        .prepare(
          `INSERT INTO users
            (id, username, display_name, password_hash, password_salt, password_iterations, password_algo, role, tools, disabled, must_change_password, created_at, updated_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, NULL)`,
        )
        .bind(
          userId,
          username,
          displayNameResult.value,
          hashed.hash,
          hashed.salt,
          hashed.iterations,
          hashed.algo,
          role,
          JSON.stringify(tools),
          now,
          now,
        ),
      auditStatement(db, {
        actorId: auth.user.id,
        actorUsername: auth.user.username,
        targetId: userId,
        targetUsername: username,
        action: 'admin.user_created',
        ip,
        createdAt: now,
        details: { role, tools },
      }),
    ]);
    if (changesOf(results[0]) < 1) throw new Error('user insert failed');
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new HttpError(409, 'username_taken', '用户名已存在');
    }
    throw error;
  }

  const userRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  return jsonResponse(201, { ok: true, user: rowToPublicUser(userRow) });
}

// PATCH /api/admin/users/:id：按字段更新用户；重置密码或停用时撤销该用户全部会话。
async function handleAdminUpdate(context, userId) {
  const { request, env } = context;
  assertSameOrigin(request);
  const auth = await requireAdminAuth(context);
  const body = await readJsonBody(request);
  const db = await getReadyDb(env);

  const targetRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  if (!targetRow) throw new HttpError(404, 'user_not_found', '用户不存在');
  const target = rowToPublicUser(targetRow);
  const hasField = (key) => Object.prototype.hasOwnProperty.call(body, key);

  const patch = {
    displayName: undefined,
    role: undefined,
    password: undefined,
    toolsProvided: false,
    tools: undefined,
    disabled: undefined,
  };
  if (hasField('displayName')) {
    const result = validateDisplayName(body.displayName);
    if (!result.ok) throw invalidInput(result.message);
    patch.displayName = result.value;
  }
  if (hasField('role')) {
    const result = validateRole(body.role);
    if (!result.ok) throw invalidInput(result.message);
    patch.role = result.value;
  }
  if (hasField('password')) {
    if (!isValidAuthSecret(body.password)) throw invalidInput(AUTH_SECRET_ERROR_MESSAGE);
    patch.password = body.password;
  }
  if (hasField('tools')) {
    const result = parseToolsInput(body.tools);
    if (!result.ok) throw invalidInput(result.message);
    patch.toolsProvided = true;
    patch.tools = result.value ?? [];
  }
  if (hasField('disabled')) {
    if (typeof body.disabled !== 'boolean') throw invalidInput('disabled 必须为布尔值');
    patch.disabled = body.disabled;
  }

  const changedFields = [];
  if (patch.displayName !== undefined) changedFields.push('displayName');
  if (patch.role !== undefined) changedFields.push('role');
  if (patch.password !== undefined) changedFields.push('password');
  if (patch.toolsProvided) changedFields.push('tools');
  if (patch.disabled !== undefined) changedFields.push('disabled');
  if (changedFields.length === 0) return jsonResponse(200, { ok: true, user: target });

  const nextRole = patch.role ?? target.role;
  const nextDisabled = patch.disabled ?? target.disabled;
  const enabledAdminCount = await countEnabledAdmins(db);
  const verdict = evaluateAdminPatch({
    actorId: auth.user.id,
    target,
    nextRole,
    nextDisabled,
    enabledAdminCount,
  });
  if (!verdict.ok) throw new HttpError(400, verdict.code, verdict.message);

  // 管理员工具恒为全部工具；普通用户只保留合法工具。降级管理员且未显式传 tools 时沿用其已有工具。
  const baseTools = patch.toolsProvided ? patch.tools : target.tools;
  const nextTools = normalizeToolsForRole(nextRole, baseTools);

  const now = Date.now();
  const sets = [];
  const binds = [];
  if (patch.displayName !== undefined) {
    sets.push('display_name = ?');
    binds.push(patch.displayName);
  }
  if (patch.role !== undefined) {
    sets.push('role = ?');
    binds.push(nextRole);
  }
  sets.push('tools = ?');
  binds.push(JSON.stringify(nextTools));
  if (patch.disabled !== undefined) {
    sets.push('disabled = ?');
    binds.push(nextDisabled ? 1 : 0);
  }
  let passwordChanged = false;
  if (patch.password !== undefined) {
    const hashed = await hashSecret(patch.password);
    sets.push('password_hash = ?', 'password_salt = ?', 'password_iterations = ?', 'password_algo = ?');
    sets.push('must_change_password = 1');
    binds.push(hashed.hash, hashed.salt, hashed.iterations, hashed.algo);
    passwordChanged = true;
  }
  sets.push('updated_at = ?');
  binds.push(now);

  const statements = [db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, userId)];
  // 重置密码或停用账号时撤销该用户全部会话（含管理员改自己密码的场景，改后需重新登录）。
  if (passwordChanged || nextDisabled) {
    statements.push(db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
  }
  statements.push(
    auditStatement(db, {
      actorId: auth.user.id,
      actorUsername: auth.user.username,
      targetId: userId,
      targetUsername: target.username,
      action: passwordChanged ? 'admin.user_password_reset' : 'admin.user_updated',
      ip: getClientIp(request),
      createdAt: now,
      details: {
        fields: changedFields,
        role: nextRole,
        disabled: nextDisabled,
        tools: nextTools,
        passwordReset: passwordChanged,
      },
    }),
  );
  const results = await db.batch(statements);
  if (changesOf(results[0]) < 1) throw new HttpError(404, 'user_not_found', '用户不存在');

  const updatedRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  return jsonResponse(200, { ok: true, user: rowToPublicUser(updatedRow) });
}

// DELETE /api/admin/users/:id：删除用户及其会话，并受自身/最后管理员保护约束。
async function handleAdminDelete(context, userId) {
  const { request, env } = context;
  assertSameOrigin(request);
  const auth = await requireAdminAuth(context);
  const db = await getReadyDb(env);

  const targetRow = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  if (!targetRow) throw new HttpError(404, 'user_not_found', '用户不存在');
  const target = rowToPublicUser(targetRow);
  const enabledAdminCount = await countEnabledAdmins(db);
  const verdict = evaluateAdminDelete({ actorId: auth.user.id, target, enabledAdminCount });
  if (!verdict.ok) throw new HttpError(400, verdict.code, verdict.message);

  const now = Date.now();
  const results = await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
    auditStatement(db, {
      actorId: auth.user.id,
      actorUsername: auth.user.username,
      targetId: userId,
      targetUsername: target.username,
      action: 'admin.user_deleted',
      ip: getClientIp(request),
      createdAt: now,
      details: { role: target.role, disabled: target.disabled, tools: target.tools },
    }),
  ]);
  if (changesOf(results[1]) < 1) throw new HttpError(404, 'user_not_found', '用户不存在');
  return jsonResponse(200, { ok: true });
}
