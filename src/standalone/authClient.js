/**
 * 打印工具箱 · 前端登录/账号 API 客户端。
 *
 * - 全部请求同源 fetch，credentials: 'same-origin'（cookie 由浏览器 HttpOnly 管理，JS 读不到 token）。
 * - 不把密码/token 写入 localStorage；只缓存非敏感的用户 profile 供离线 PWA 短时进入（最多 12h）。
 * - 所有错误统一为 AuthApiError：{ status, code, retryAfter, network }。
 * - 所有发密码的接口（setup/login/change-password/新增账号/重置密码）都在这里先用
 *   deriveAuthSecret(password, username) 派生 43 字符 auth secret，再提交派生值；
 *   明文密码与派生 secret 不写日志、不写任何存储。
 */

import { deriveAuthSecret } from './passwordKdf.js';

export { deriveAuthSecret };

export const ALL_TOOLS = Object.freeze(['layout', 'payment']);

/** 非敏感 profile 缓存（仅用于离线 PWA 进入；在线 401 会清除并跳登录页）。 */
export const AUTH_PROFILE_STORAGE_KEY = 'print-toolbox:auth-profile:v1';
/** 离线允许进入的最长“距上次在线校验”时间。 */
export const OFFLINE_PROFILE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,32}$/;

const ERROR_TEXT = {
  zh: {
    network_error: '网络请求失败，请检查网络连接后重试',
    invalid_credentials: '用户名或密码错误',
    account_disabled: '账号已停用，请联系管理员',
    rate_limited: '尝试过于频繁，请稍后再试',
    setup_already_done: '已完成初始化，请直接登录',
    last_admin: '不能删除、停用或降级最后一个管理员，也不能移除自己的管理员权限',
    invalid_current_password: '当前密码不正确',
    user_not_found: '用户不存在，可能已被删除',
    cannot_demote_self: '不能降级当前登录的账号',
    cannot_disable_self: '不能停用当前登录的账号',
    cannot_delete_self: '不能删除当前登录的账号',
    username_taken: '用户名已被使用，请换一个',
    unauthenticated: '登录已失效，请重新登录',
    forbidden: '没有权限执行此操作',
    service_unavailable: '登录服务暂不可用，请稍后重试',
    invalid_response: '服务器返回异常，请稍后重试',
    validation_error: '输入有误，请检查后重试',
    kdf_unavailable: '当前浏览器环境不支持安全密码派生（WebCrypto 不可用），请使用 HTTPS 或现代浏览器后重试',
    kdf_failed: '密码安全派生失败，请重试或更换浏览器',
    kdf_username_missing: '缺少用户名，无法派生登录凭据',
    invalid_usage: '操作方式无效，请刷新页面后重试',
    unknown: '操作失败，请稍后重试',
  },
  en: {
    network_error: 'Network request failed. Check your connection and try again.',
    invalid_credentials: 'Invalid username or password',
    account_disabled: 'This account is disabled. Contact an administrator.',
    rate_limited: 'Too many attempts. Please try again later.',
    setup_already_done: 'Setup is already complete. Please sign in.',
    last_admin: 'The last administrator cannot be deleted, disabled or demoted, and you cannot remove your own admin role.',
    invalid_current_password: 'The current password is incorrect',
    user_not_found: 'That user no longer exists',
    cannot_demote_self: 'You cannot demote the account you are signed in with',
    cannot_disable_self: 'You cannot disable the account you are signed in with',
    cannot_delete_self: 'You cannot delete the account you are signed in with',
    username_taken: 'That username is already in use',
    unauthenticated: 'Your session has expired. Please sign in again.',
    forbidden: 'You do not have permission to do that.',
    service_unavailable: 'Sign-in service is temporarily unavailable. Please try again later.',
    invalid_response: 'The server returned an invalid response. Please try again later.',
    validation_error: 'Please check your input and try again.',
    kdf_unavailable: 'This browser cannot securely derive password credentials (WebCrypto unavailable). Use HTTPS or a modern browser and try again.',
    kdf_failed: 'Password security derivation failed. Please retry or use another browser.',
    kdf_username_missing: 'Missing username; cannot derive sign-in credentials.',
    invalid_usage: 'Invalid operation. Refresh the page and try again.',
    unknown: 'The operation failed. Please try again later.',
  },
};

export class AuthApiError extends Error {
  constructor(message, options = {}) {
    super(message || 'Auth request failed');
    this.name = 'AuthApiError';
    this.status = Number(options.status) || 0;
    this.code = typeof options.code === 'string' ? options.code : '';
    this.retryAfter = Number.isFinite(Number(options.retryAfter)) ? Math.max(0, Math.ceil(Number(options.retryAfter))) : 0;
    this.network = Boolean(options.network);
    if (options.cause) this.cause = options.cause;
  }
}

/** 把后端/网络错误转成当前语言的用户可读文案（已知 code 优先本地化，否则用后端 message）。 */
export function authErrorMessage(error, lang = 'zh') {
  const text = ERROR_TEXT[lang === 'en' ? 'en' : 'zh'];
  if (error && error.network) return text.network_error;
  const code = error && typeof error.code === 'string' ? error.code : '';
  if (code && typeof text[code] === 'string') return text[code];
  const status = error && Number(error.status);
  if (status === 429) return text.rate_limited;
  if (status === 401) return text.unauthenticated;
  if (status === 403) return text.forbidden;
  if (status === 404 || status >= 500) return text.service_unavailable;
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  return text.unknown;
}

export function isValidUsername(value) {
  return typeof value === 'string' && USERNAME_PATTERN.test(value.trim());
}

export function checkPasswordStrength(password) {
  const value = typeof password === 'string' ? password : '';
  const length = value.length >= 10;
  const letter = /[A-Za-z]/.test(value);
  const digit = /\d/.test(value);
  return { length, letter, digit, ok: length && letter && digit };
}

/** 规范化为前端使用的 User 对象；缺少 id/username 时返回 null。 */
export function normalizeUser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawId = raw.id;
  const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  if (!id || !username) return null;
  const tools = Array.isArray(raw.tools)
    ? raw.tools.filter((tool) => ALL_TOOLS.includes(tool))
    : [];
  return {
    id,
    username,
    displayName: typeof raw.displayName === 'string' ? raw.displayName.trim() : '',
    role: raw.role === 'admin' ? 'admin' : 'user',
    tools: Array.from(new Set(tools)),
    disabled: raw.disabled === true,
    mustChangePassword: raw.mustChangePassword === true,
    createdAt: raw.createdAt !== undefined && raw.createdAt !== null ? raw.createdAt : null,
    updatedAt: raw.updatedAt !== undefined && raw.updatedAt !== null ? raw.updatedAt : null,
    lastLoginAt: raw.lastLoginAt !== undefined && raw.lastLoginAt !== null ? raw.lastLoginAt : null,
  };
}

/** 当前账号可用的工具 id（管理员自动拥有全部工具）。 */
export function allowedToolsForUser(user) {
  if (!user || user.disabled) return [];
  if (user.role === 'admin') return ALL_TOOLS.slice();
  const tools = Array.isArray(user.tools) ? user.tools : [];
  return ALL_TOOLS.filter((tool) => tools.includes(tool));
}

/* ------------------------------ 会话 scope / 非敏感 profile 缓存 ------------------------------ */

function readScopeValue() {
  try {
    const raw = globalThis.__PRINT_TOOLBOX_SCOPE__;
    if (typeof raw === 'string') return raw.trim();
    if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
    return '';
  } catch {
    return '';
  }
}

function safeScope(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 80);
}

/** 设置本地数据隔离 scope（主入口登录校验通过后调用；业务存储模块动态读取该全局量）。 */
export function setSessionScope(userOrId) {
  const id = userOrId && typeof userOrId === 'object' ? userOrId.id : userOrId;
  const scope = id === null || id === undefined ? '' : String(id).trim();
  if (scope) {
    try {
      globalThis.__PRINT_TOOLBOX_SCOPE__ = scope;
    } catch {
      /* ignore */
    }
    return scope;
  }
  clearSessionScope();
  return '';
}

export function clearSessionScope() {
  try {
    delete globalThis.__PRINT_TOOLBOX_SCOPE__;
  } catch {
    try {
      globalThis.__PRINT_TOOLBOX_SCOPE__ = '';
    } catch {
      /* ignore */
    }
  }
}

export function getSessionScope() {
  return safeScope(readScopeValue());
}

function localStorageOrNull() {
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') return null;
    return storage;
  } catch {
    return null;
  }
}

/** 写入非敏感 profile 提示（不含密码/token）；返回是否写入成功。 */
export function saveCachedAuthProfile(user, expiresAt) {
  const normalized = normalizeUser(user);
  if (!normalized) return false;
  const storage = localStorageOrNull();
  if (!storage) return false;
  const payload = {
    version: 1,
    user: normalized,
    expiresAt: typeof expiresAt === 'number' || typeof expiresAt === 'string' ? expiresAt : '',
    verifiedAt: Date.now(),
  };
  try {
    storage.setItem(AUTH_PROFILE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearCachedAuthProfile() {
  try {
    const storage = localStorageOrNull();
    if (storage && typeof storage.removeItem === 'function') storage.removeItem(AUTH_PROFILE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function readCachedAuthProfile() {
  try {
    const storage = localStorageOrNull();
    if (!storage) return null;
    const raw = storage.getItem(AUTH_PROFILE_STORAGE_KEY);
    if (typeof raw !== 'string' || !raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const user = normalizeUser(data.user);
    if (!user) return null;
    return {
      user,
      expiresAt: typeof data.expiresAt === 'string' || typeof data.expiresAt === 'number' ? data.expiresAt : '',
      verifiedAt: Number.isFinite(Number(data.verifiedAt)) ? Number(data.verifiedAt) : 0,
    };
  } catch {
    return null;
  }
}

/**
 * 离线兜底：仅当存在未过期、距上次在线校验不超过 12h 的非敏感 profile 时返回 user。
 * 不刷新 verifiedAt（避免离线无限续期）；过期/损坏时清除缓存。
 */
export function loadOfflineAuthUser(now = Date.now()) {
  const cached = readCachedAuthProfile();
  if (!cached) return null;
  const { user, expiresAt, verifiedAt } = cached;
  if (!user.id || user.disabled) {
    clearCachedAuthProfile();
    return null;
  }
  if (!Number.isFinite(verifiedAt) || verifiedAt <= 0) {
    clearCachedAuthProfile();
    return null;
  }
  if (now - verifiedAt > OFFLINE_PROFILE_MAX_AGE_MS || verifiedAt > now + 5 * 60 * 1000) {
    clearCachedAuthProfile();
    return null;
  }
  if (expiresAt !== '' && expiresAt !== null && expiresAt !== undefined) {
    let expiresMs = NaN;
    if (typeof expiresAt === 'number') {
      expiresMs = expiresAt;
    } else {
      const expiresText = String(expiresAt).trim();
      const numeric = Number(expiresText);
      expiresMs = Number.isFinite(numeric) && expiresText !== '' ? numeric : Date.parse(expiresText);
    }
    if (Number.isFinite(expiresMs) && expiresMs <= now) {
      clearCachedAuthProfile();
      return null;
    }
  }
  return user;
}

/** 清除站点 Service Worker 缓存并注销 SW（不清 IndexedDB/localStorage 业务数据）。 */
export async function clearServiceWorkerCaches() {
  try {
    if (globalThis.caches && typeof globalThis.caches.keys === 'function') {
      const keys = await globalThis.caches.keys();
      await Promise.all(keys.map((key) => globalThis.caches.delete(key).catch(() => false)));
    }
  } catch {
    /* ignore */
  }
  try {
    if (
      typeof navigator !== 'undefined'
      && navigator.serviceWorker
      && typeof navigator.serviceWorker.getRegistrations === 'function'
    ) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => (
        registration && typeof registration.unregister === 'function'
          ? registration.unregister().catch(() => false)
          : Promise.resolve(false)
      )));
    }
  } catch {
    /* ignore */
  }
}

/* ------------------------------ JSON fetch ------------------------------ */

function fallbackMessageForStatus(status) {
  if (status === 401) return ERROR_TEXT.zh.unauthenticated;
  if (status === 403) return ERROR_TEXT.zh.forbidden;
  if (status === 404 || status >= 500) return ERROR_TEXT.zh.service_unavailable;
  return ERROR_TEXT.zh.unknown;
}

async function requestJson(path, options = {}) {
  const method = options.method || 'GET';
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  const init = { method, credentials: 'same-origin', headers, cache: 'no-store' };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch (cause) {
    throw new AuthApiError(ERROR_TEXT.zh.network_error, { network: true, status: 0, code: 'network_error', cause });
  }
  let data = null;
  let parseFailed = false;
  try {
    data = await response.json();
  } catch {
    parseFailed = true;
  }
  if (!response.ok) {
    const code = data && typeof data.error === 'string' ? data.error : '';
    const message = data && typeof data.message === 'string' && data.message.trim() ? data.message.trim() : '';
    const retryAfter = data && Number.isFinite(Number(data.retryAfter)) ? Number(data.retryAfter) : 0;
    throw new AuthApiError(message || fallbackMessageForStatus(response.status), {
      status: response.status,
      code,
      retryAfter,
    });
  }
  if (parseFailed || !data || typeof data !== 'object') {
    throw new AuthApiError(ERROR_TEXT.zh.invalid_response, { status: response.status, code: 'invalid_response' });
  }
  if (data.ok === false) {
    throw new AuthApiError(
      typeof data.message === 'string' && data.message.trim() ? data.message.trim() : ERROR_TEXT.zh.unknown,
      {
        status: response.status,
        code: typeof data.error === 'string' ? data.error : '',
        retryAfter: Number.isFinite(Number(data.retryAfter)) ? Number(data.retryAfter) : 0,
      },
    );
  }
  return data;
}

/* ------------------------------ Auth API ------------------------------ */

export function getAuthStatus() {
  return requestJson('/api/auth/status');
}

export async function setupAdmin({ username, displayName, password } = {}) {
  const cleanUsername = String(username || '').trim();
  const secret = await deriveAuthSecret(String(password || ''), cleanUsername);
  const payload = { username: cleanUsername, password: secret };
  if (displayName !== undefined && displayName !== null && String(displayName).trim()) {
    payload.displayName = String(displayName).trim();
  }
  return requestJson('/api/auth/setup', { method: 'POST', body: payload });
}

export async function loginAccount({ username, password } = {}) {
  const cleanUsername = String(username || '').trim();
  const secret = await deriveAuthSecret(String(password || ''), cleanUsername);
  return requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: cleanUsername, password: secret },
  });
}

export function logoutAccount() {
  return requestJson('/api/auth/logout', { method: 'POST' });
}

export function getAuthMe() {
  return requestJson('/api/auth/me');
}

export async function changeAccountPassword({
  username,
  currentUsername,
  currentPassword,
  newPassword,
} = {}) {
  const saltUsername = username !== undefined && username !== null ? username : currentUsername;
  if (saltUsername === undefined || saltUsername === null || String(saltUsername).trim() === '') {
    throw new AuthApiError(ERROR_TEXT.zh.kdf_username_missing, { code: 'kdf_username_missing' });
  }
  const [currentSecret, newSecret] = await Promise.all([
    deriveAuthSecret(String(currentPassword || ''), saltUsername),
    deriveAuthSecret(String(newPassword || ''), saltUsername),
  ]);
  return requestJson('/api/auth/change-password', {
    method: 'POST',
    body: { currentPassword: currentSecret, newPassword: newSecret },
  });
}

/* ------------------------------ Admin API ------------------------------ */

export function listAdminUsers() {
  return requestJson('/api/admin/users');
}

export async function createAdminUser({ username, displayName, password, role, tools } = {}) {
  const cleanUsername = String(username || '').trim();
  const secret = await deriveAuthSecret(String(password || ''), cleanUsername);
  const payload = {
    username: cleanUsername,
    displayName: displayName === undefined || displayName === null ? '' : String(displayName).trim(),
    password: secret,
    role: role === 'admin' ? 'admin' : 'user',
    tools: Array.isArray(tools) ? tools.filter((tool) => ALL_TOOLS.includes(tool)) : [],
  };
  if (payload.role === 'admin') payload.tools = ALL_TOOLS.slice();
  return requestJson('/api/admin/users', { method: 'POST', body: payload });
}

export function updateAdminUser(id, patch = {}) {
  if (patch && patch.password !== undefined) {
    throw new AuthApiError(ERROR_TEXT.zh.invalid_usage, { code: 'invalid_usage' });
  }
  const payload = {};
  if (patch.displayName !== undefined) payload.displayName = String(patch.displayName || '').trim();
  if (patch.role !== undefined) payload.role = patch.role === 'admin' ? 'admin' : 'user';
  if (patch.tools !== undefined) payload.tools = Array.isArray(patch.tools) ? patch.tools.filter((tool) => ALL_TOOLS.includes(tool)) : [];
  if (patch.disabled !== undefined) payload.disabled = Boolean(patch.disabled);
  return requestJson(`/api/admin/users/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: payload });
}

/** 管理员重置指定用户密码：用目标用户名派生新 secret 后 PATCH password。 */
export async function resetAdminUserPassword(id, targetUsername, newPassword) {
  if (targetUsername === undefined || targetUsername === null || String(targetUsername).trim() === '') {
    throw new AuthApiError(ERROR_TEXT.zh.kdf_username_missing, { code: 'kdf_username_missing' });
  }
  const secret = await deriveAuthSecret(String(newPassword || ''), String(targetUsername));
  return requestJson(`/api/admin/users/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: { password: secret },
  });
}

export function deleteAdminUser(id) {
  return requestJson(`/api/admin/users/${encodeURIComponent(String(id))}`, { method: 'DELETE' });
}
