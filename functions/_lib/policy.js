// 账号、角色、工具权限与管理员保护规则的纯函数。

export const TOOL_IDS = Object.freeze(['layout', 'payment']);
export const ROLE_ADMIN = 'admin';
export const ROLE_USER = 'user';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const DISPLAY_NAME_MAX_LENGTH = 40;

// 与前端 src/standalone/authClient.js 的 USERNAME_PATTERN（/^[A-Za-z0-9._-]{3,32}$/）对齐：忽略大小写后校验。
const USERNAME_PATTERN = /^[a-z0-9._-]+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const USERNAME_MESSAGE =
  '用户名需为 3–32 个字符，仅可包含字母、数字、点、下划线和连字符';
const PASSWORD_LENGTH_MESSAGE = '密码需为 10–128 个字符';
const PASSWORD_COMPOSITION_MESSAGE = '密码需同时包含字母和数字';
const PASSWORD_WEAK_MESSAGE = '密码过于常见，请使用更难猜测的密码';
const DISPLAY_NAME_MESSAGE = '显示名称需为 1–40 个字符';
const LAST_ADMIN_MESSAGE = '必须至少保留一个启用的管理员账号';

// 常见弱密码（小写比较）；另拦截常见基础词 + 数字/符号后缀的变体。
const COMMON_WEAK_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p@ssw0rd', 'p@ssword',
  '12345678', '123456789', '1234567890', '12345678910', '11111111', '00000000', '88888888', '66666666',
  'qwerty123', 'qwerty12345', 'abc12345', 'abc123456', 'abcd1234', 'a12345678', 'a123456789',
  'admin123', 'admin1234', 'admin12345', 'admin@123', 'admin888', 'letmein1', 'letmein123',
  'welcome1', 'welcome123', 'iloveyou1', 'iloveyou123', 'print123', 'print1234', 'print12345',
  'print123456', 'printer123', 'dsh12345', 'dshprint123', 'changeme123', 'test12345', 'test123456',
]);
const WEAK_BASE_PATTERN =
  /^(?:password|passw0rd|p@ssw0rd|admin|administrator|qwerty|qwertyuiop|abc123|abcd1234|welcome|letmein|iloveyou|monkey|dragon|football|baseball|master|sunshine|princess|login|test|test123|changeme|secret|print|printer|printtool|dshprint)[0-9!@#$%^&*._-]*$/i;

// 用户名归一化：去空白并转小写；非字符串返回空串。
export function normalizeUsername(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

// 校验用户名长度与字符集，返回 { ok, value?, message?, original? }。
export function validateUsername(raw) {
  if (typeof raw !== 'string') return { ok: false, message: USERNAME_MESSAGE };
  const trimmed = raw.trim();
  if (trimmed.length < USERNAME_MIN_LENGTH || trimmed.length > USERNAME_MAX_LENGTH) {
    return { ok: false, message: USERNAME_MESSAGE };
  }
  const normalized = trimmed.toLowerCase();
  if (!USERNAME_PATTERN.test(normalized)) return { ok: false, message: USERNAME_MESSAGE };
  return { ok: true, value: normalized, original: trimmed };
}

// 明文密码强度策略：仅供前端与测试参考；服务端 API 只接收 43 位客户端派生 secret，不调用本函数。
// 校验明文密码长度、字母数字组合与弱密码，返回 { ok, message? }。
export function validatePassword(password) {
  if (typeof password !== 'string') return { ok: false, message: PASSWORD_LENGTH_MESSAGE };
  const length = Array.from(password).length;
  if (length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: PASSWORD_LENGTH_MESSAGE };
  }
  if (!/\p{L}/u.test(password) || !/[0-9]/.test(password)) {
    return { ok: false, message: PASSWORD_COMPOSITION_MESSAGE };
  }
  const lower = password.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower) || WEAK_BASE_PATTERN.test(lower)) {
    return { ok: false, message: PASSWORD_WEAK_MESSAGE };
  }
  return { ok: true };
}

// 校验显示名称（1–40 字符、不含控制字符），返回 { ok, value?, message? }。
export function validateDisplayName(raw) {
  if (typeof raw !== 'string') return { ok: false, message: DISPLAY_NAME_MESSAGE };
  const trimmed = raw.trim();
  const length = Array.from(trimmed).length;
  if (length < 1 || length > DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, message: DISPLAY_NAME_MESSAGE };
  }
  if (CONTROL_CHARS.test(trimmed)) return { ok: false, message: '显示名称包含非法字符' };
  return { ok: true, value: trimmed };
}

// displayName 可选：未提供、null 或空串时回落到 fallback（用户名原始写法）。
// @param {unknown} raw
// @param {string} fallback
// @returns {{ ok: boolean, value?: string, message?: string }}
export function resolveDisplayName(raw, fallback) {
  if (raw === undefined || raw === null) return validateDisplayName(fallback);
  if (typeof raw === 'string' && raw.trim() === '') return validateDisplayName(fallback);
  return validateDisplayName(raw);
}

// 校验角色为 user 或 admin，返回 { ok, value?, message? }。
export function validateRole(raw) {
  if (raw === ROLE_ADMIN || raw === ROLE_USER) return { ok: true, value: raw };
  return { ok: false, message: '角色必须为 user 或 admin' };
}

// 请求中的 tools：缺省/null 视为未提供；非数组返回 ok:false；未知工具 id 静默过滤并去重。
// @param {unknown} raw
// @returns {{ ok: boolean, value?: string[] | undefined, message?: string }}
export function parseToolsInput(raw) {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (!Array.isArray(raw)) return { ok: false, message: '工具权限格式不正确，应为字符串数组' };
  const wanted = new Set(raw.filter((item) => typeof item === 'string'));
  return { ok: true, value: TOOL_IDS.filter((id) => wanted.has(id)) };
}

// 规范化工具权限：管理员恒为全部工具；普通用户只保留合法工具 id。
export function normalizeToolsForRole(role, tools) {
  if (role === ROLE_ADMIN) return TOOL_IDS.slice();
  if (!Array.isArray(tools)) return [];
  const wanted = new Set(tools.filter((item) => typeof item === 'string'));
  return TOOL_IDS.filter((id) => wanted.has(id));
}

// 判断此次变更是否会让最后一个启用管理员消失。
export function isLastEnabledAdminRemoval(target, nextRole, nextDisabled, enabledAdminCount) {
  const wasEnabledAdmin = target.role === ROLE_ADMIN && !target.disabled;
  const staysEnabledAdmin = nextRole === ROLE_ADMIN && !nextDisabled;
  return wasEnabledAdmin && !staysEnabledAdmin && Number(enabledAdminCount) <= 1;
}

// PATCH /api/admin/users/:id 的前置保护：先判最后管理员，再判自身的降级/停用。
// 通过返回 { ok:true }，否则返回 { ok:false, code, message }。
export function evaluateAdminPatch({ actorId, target, nextRole, nextDisabled, enabledAdminCount }) {
  if (isLastEnabledAdminRemoval(target, nextRole, nextDisabled, enabledAdminCount)) {
    return { ok: false, code: 'last_admin', message: LAST_ADMIN_MESSAGE };
  }
  if (actorId === target.id) {
    if (target.role !== nextRole) {
      return { ok: false, code: 'cannot_demote_self', message: '不能降级当前登录的账号' };
    }
    if (nextDisabled && !target.disabled) {
      return { ok: false, code: 'cannot_disable_self', message: '不能停用当前登录的账号' };
    }
  }
  return { ok: true };
}

// DELETE /api/admin/users/:id 的前置保护：禁止删除最后一个启用管理员与当前登录账号。
// 通过返回 { ok:true }，否则返回 { ok:false, code, message }。
export function evaluateAdminDelete({ actorId, target, enabledAdminCount }) {
  if (target.role === ROLE_ADMIN && !target.disabled && Number(enabledAdminCount) <= 1) {
    return { ok: false, code: 'last_admin', message: LAST_ADMIN_MESSAGE };
  }
  if (actorId === target.id) {
    return { ok: false, code: 'cannot_delete_self', message: '不能删除当前登录的账号' };
  }
  return { ok: true };
}
