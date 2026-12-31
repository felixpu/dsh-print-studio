// 认证后端测试：
// - 默认 `npm test` 只跑纯 helper 单元测试（快速、无网络/无子进程）。
// - 设置 AUTH_BACKEND_INTEGRATION=1（或 `npm run test:auth:integration`）时额外拉起
//   `wrangler pages dev site` 本地 workerd + 临时本地 D1 跑完整 API 集成流程，结束后清理进程与临时目录。
// - 测试内密码均为一次性测试夹具，不是任何真实账号凭据；断言失败信息不输出 Cookie/密码。

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import {
  isNavigationPath,
  isPublicPath,
  sanitizeNextPath,
} from '../functions/_lib/paths.js';
import {
  evaluateAdminDelete,
  evaluateAdminPatch,
  normalizeToolsForRole,
  normalizeUsername,
  parseToolsInput,
  resolveDisplayName,
  TOOL_IDS,
  validateDisplayName,
  validatePassword,
  validateRole,
  validateUsername,
} from '../functions/_lib/policy.js';
import { evaluateRateLimit, LOGIN_WINDOW_MS } from '../functions/_lib/ratelimit.js';
import {
  AUTH_SECRET_LENGTH,
  AUTH_SECRET_ERROR_MESSAGE,
  SHA256_SALTED_ALGO,
  base64ToBytes,
  bytesToBase64,
  generateSessionToken,
  generateUserId,
  hashSecret,
  isValidAuthSecret,
  sha256Hex,
  timingSafeEqual,
  verifyDummySecret,
  verifySecret,
} from '../functions/_lib/crypto.js';
import {
  applySecurityHeaders,
  assertSameOrigin,
  errorResponse,
  getClientIp,
  HttpError,
  jsonResponse,
  parseCookies,
  readJsonBody,
  serializeCookie,
} from '../functions/_lib/http.js';
import {
  authenticateRequest,
  clearSessionCookie,
  findSession,
  getSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  sessionCookie,
} from '../functions/_lib/session.js';
import { rowToPublicUser, SCHEMA_STATEMENTS } from '../functions/_lib/db.js';
import { onRequest as middlewareOnRequest } from '../functions/_middleware.js';
import { onRequest as apiOnRequest } from '../functions/api/[[path]].js';

const STRONG_PASSWORD = 'Zebra7Harbor42!';

// —— 与前端契约一致的客户端预派生（测试用独立实现，服务端代码不包含 PBKDF2） ——
const CLIENT_KDF_ITERATIONS = 210000;
const CLIENT_KDF_SALT_PREFIX = 'print-toolbox:v1:';
// 由 Python hashlib.pbkdf2_hmac 独立算出的固定向量，防止测试 helper 与服务端一起写错。
const VECTOR_ALICE = 'xv472kHLPJE3AgK1J95rSq7A6Xft64Ukzq5L8EPhQ-o';
const VECTOR_BOB = 'R9UMW6Y_rkgsUPSIDCq-s4a-z59hdHOob8rEnJDfkFA';

async function deriveTestSecret(username, password) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = encoder.encode(CLIENT_KDF_SALT_PREFIX + String(username).trim().toLowerCase());
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: CLIENT_KDF_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return bytesToBase64(new Uint8Array(bits)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function makeRequest(url, options = {}) {
  return new Request(url, options);
}

/* ------------------------------ 路径与公开面 ------------------------------ */

test('isPublicPath 仅放行登录页、认证 API 与 PWA 公共资源', () => {
  for (const pathname of [
    '/login',
    '/login.html',
    '/manifest.webmanifest',
    '/favicon.ico',
    '/sw.js',
    '/icons/icon-192.png',
    '/api/auth/status',
    '/api/auth/setup',
    '/api/auth/login',
    '/api/auth/logout',
    '/api/auth/me',
    '/api/auth/change-password',
  ]) {
    assert.equal(isPublicPath(pathname), true, pathname);
  }
  for (const pathname of [
    '/',
    '/index.html',
    '/app.js',
    '/assets/app.js',
    '/api/admin/users',
    '/api/admin/users/u_1',
    '/api/auth',
    '/api/authx',
    '/icons',
    '/iconsX/a.png',
    '/private.txt',
  ]) {
    assert.equal(isPublicPath(pathname), false, pathname);
  }
});

test('isNavigationPath 区分页面导航与静态资源', () => {
  for (const pathname of ['/', '/index.html', '/toolbox', '/toolbox/', '/a/b.c/d', '/account/change']) {
    assert.equal(isNavigationPath(pathname), true, pathname);
  }
  for (const pathname of ['/assets/app.js', '/style.css', '/icon-192.png', '/x/y.min.js', '/login.html']) {
    assert.equal(isNavigationPath(pathname), false, pathname);
  }
});

test('sanitizeNextPath 只产出站内相对路径，阻断开放重定向变体', () => {
  assert.equal(sanitizeNextPath('/toolbox?x=1&y=2'), '/toolbox?x=1&y=2');
  assert.equal(sanitizeNextPath('/'), '/');
  assert.equal(sanitizeNextPath('//evil.example/x'), '/evil.example/x');
  assert.equal(sanitizeNextPath('///evil.example'), '/evil.example');
  assert.equal(sanitizeNextPath('/\\evil.example/x'), '/evil.example/x');
  assert.equal(sanitizeNextPath('toolbox'), '/toolbox');
  assert.equal(sanitizeNextPath('https://evil.example/x'), '/https://evil.example/x');
  assert.equal(sanitizeNextPath('/a\u0000b\n'), '/ab');
  assert.equal(sanitizeNextPath(''), '/');
  assert.equal(sanitizeNextPath(undefined), '/');
  assert.equal(sanitizeNextPath(null), '/');
  for (const raw of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)']) {
    const value = sanitizeNextPath(raw);
    assert.ok(value.startsWith('/'), `${raw} -> ${value}`);
    assert.ok(!value.startsWith('//'), `${raw} -> ${value}`);
    assert.ok(!value.includes('\\'), `${raw} -> ${value}`);
  }
});

/* ------------------------------ 输入策略 ------------------------------ */

test('validateUsername 规范化小写并校验长度与字符集', () => {
  assert.deepEqual(validateUsername('Alice_01'), { ok: true, value: 'alice_01', original: 'Alice_01' });
  assert.deepEqual(validateUsername('  Bob-2026 '), { ok: true, value: 'bob-2026', original: 'Bob-2026' });
  assert.equal(validateUsername('.hidden').value, '.hidden');
  for (const bad of ['ab', 'a'.repeat(33), 'bad user', 'bad/user', '中文名', 'user!', '', '   ', null, undefined, 42]) {
    const result = validateUsername(bad);
    assert.equal(result.ok, false, String(bad));
    assert.ok(result.message.length > 0);
  }
  assert.equal(normalizeUsername('  Alice_01 '), 'alice_01');
  assert.equal(normalizeUsername(123), '');
});

test('validatePassword（客户端/测试参考策略，不参与服务端输入校验）要求 10–128 位且含字母数字，并拦截弱密码', () => {
  for (const good of ['Abcdef1234', 'Zebra7Harbor42!', STRONG_PASSWORD, '中文密码Abc123', 'A1' + 'x'.repeat(126)]) {
    assert.equal(validatePassword(good).ok, true, good);
  }
  const badCases = [
    'short1A',
    'allletterspassword',
    '1234567890123',
    'A1' + 'x'.repeat(127),
    'Password123',
    'password123456',
    'admin@12345',
    'Admin2026!',
    'PrintTool2026!',
    '12345678',
    '',
    null,
    1234567890,
  ];
  for (const bad of badCases) {
    const result = validatePassword(bad);
    assert.equal(result.ok, false, String(bad));
    assert.ok(result.message.length > 0);
  }
  assert.match(validatePassword('short1A').message, /10–128/);
  assert.match(validatePassword('allletterspassword').message, /字母和数字/);
  assert.match(validatePassword('Password123').message, /常见/);
});

test('displayName 校验与可选回落', () => {
  assert.deepEqual(validateDisplayName('  张三  '), { ok: true, value: '张三' });
  assert.equal(validateDisplayName('a'.repeat(40)).ok, true);
  for (const bad of ['', '   ', 'a'.repeat(41), 'a\u0000b', 'a\nb', null, 123]) {
    assert.equal(validateDisplayName(bad).ok, false, String(bad));
  }
  assert.deepEqual(resolveDisplayName(undefined, 'Alice'), { ok: true, value: 'Alice' });
  assert.deepEqual(resolveDisplayName(null, 'Alice'), { ok: true, value: 'Alice' });
  assert.deepEqual(resolveDisplayName('   ', 'Alice'), { ok: true, value: 'Alice' });
  assert.deepEqual(resolveDisplayName('  李四  ', 'Alice'), { ok: true, value: '李四' });
  assert.equal(resolveDisplayName('a'.repeat(41), 'Alice').ok, false);
});

test('角色与工具权限：admin 恒为全部工具，普通用户过滤非法/去重/固定顺序', () => {
  assert.deepEqual(validateRole('admin'), { ok: true, value: 'admin' });
  assert.deepEqual(validateRole('user'), { ok: true, value: 'user' });
  assert.equal(validateRole('root').ok, false);
  assert.equal(validateRole(null).ok, false);

  assert.deepEqual(normalizeToolsForRole('admin', []), ['layout', 'payment']);
  assert.deepEqual(normalizeToolsForRole('admin', ['layout']), ['layout', 'payment']);
  assert.deepEqual(normalizeToolsForRole('admin', 'not-array'), ['layout', 'payment']);
  assert.deepEqual(normalizeToolsForRole('user', ['payment', 'evil', 'payment']), ['payment']);
  assert.deepEqual(normalizeToolsForRole('user', ['payment', 'layout']), ['layout', 'payment']);
  assert.deepEqual(normalizeToolsForRole('user', ['bogus', 42, null]), []);
  assert.deepEqual(normalizeToolsForRole('user', 'layout'), []);
  assert.deepEqual(TOOL_IDS, ['layout', 'payment']);

  assert.deepEqual(parseToolsInput(undefined), { ok: true, value: undefined });
  assert.deepEqual(parseToolsInput(null), { ok: true, value: undefined });
  assert.deepEqual(parseToolsInput(['payment', 'unknown', 'payment']), { ok: true, value: ['payment'] });
  assert.equal(parseToolsInput('layout').ok, false);
  assert.equal(parseToolsInput({}).ok, false);
});

/* ------------------------------ 管理员保护 ------------------------------ */

const adminTarget = { id: 'u_admin', role: 'admin', disabled: false };
const userTarget = { id: 'u_user', role: 'user', disabled: false };
const disabledAdminTarget = { id: 'u_oldadmin', role: 'admin', disabled: true };

test('evaluateAdminPatch：最后一个启用 admin 不可降级/停用', () => {
  assert.deepEqual(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'user', nextDisabled: false, enabledAdminCount: 1 }),
    { ok: false, code: 'last_admin', message: '必须至少保留一个启用的管理员账号' },
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'admin', nextDisabled: true, enabledAdminCount: 1 }).code,
    'last_admin',
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_other', target: disabledAdminTarget, nextRole: 'user', nextDisabled: true, enabledAdminCount: 1 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'admin', nextDisabled: false, enabledAdminCount: 1 }).ok,
    true,
  );
});

test('evaluateAdminPatch：禁止降级/停用自己，但允许改显示名与密码', () => {
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'user', nextDisabled: false, enabledAdminCount: 2 }).code,
    'cannot_demote_self',
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'admin', nextDisabled: true, enabledAdminCount: 2 }).code,
    'cannot_disable_self',
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'admin', nextDisabled: false, enabledAdminCount: 2 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'user', nextDisabled: false, enabledAdminCount: 2 }).ok,
    false,
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: userTarget, nextRole: 'admin', nextDisabled: false, enabledAdminCount: 1 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: userTarget, nextRole: 'user', nextDisabled: true, enabledAdminCount: 1 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminPatch({ actorId: 'u_admin', target: adminTarget, nextRole: 'admin', nextDisabled: false, enabledAdminCount: 2 }).ok,
    true,
  );
});

test('evaluateAdminDelete：最后一个启用 admin 与删除自己', () => {
  assert.equal(
    evaluateAdminDelete({ actorId: 'u_admin', target: adminTarget, enabledAdminCount: 1 }).code,
    'last_admin',
  );
  assert.equal(
    evaluateAdminDelete({ actorId: 'u_admin', target: adminTarget, enabledAdminCount: 2 }).code,
    'cannot_delete_self',
  );
  assert.equal(
    evaluateAdminDelete({ actorId: 'u_admin', target: { id: 'u_admin2', role: 'admin', disabled: false }, enabledAdminCount: 2 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminDelete({ actorId: 'u_admin', target: disabledAdminTarget, enabledAdminCount: 1 }).ok,
    true,
  );
  assert.equal(
    evaluateAdminDelete({ actorId: 'u_admin', target: userTarget, enabledAdminCount: 1 }).ok,
    true,
  );
});

/* ------------------------------ 限流计算 ------------------------------ */

test('evaluateRateLimit：username 5 次 / IP 20 次阈值与 retryAfter 计算', () => {
  const now = 1_000_000_000;
  assert.deepEqual(
    evaluateRateLimit({ usernameCount: 4, usernameOldest: now - 1, ipCount: 19, ipOldest: now - 1, now }),
    { limited: false },
  );
  // username 维度：oldest 在 800s 前进入窗口 → 再过 100s 滑出。
  let result = evaluateRateLimit({
    usernameCount: 5,
    usernameOldest: now - (LOGIN_WINDOW_MS - 100_000),
    ipCount: 0,
    ipOldest: null,
    now,
  });
  assert.deepEqual(result, { limited: true, retryAfter: 100, scope: 'username' });

  // 两个维度同时命中取较晚解除者。
  result = evaluateRateLimit({
    usernameCount: 5,
    usernameOldest: now - (LOGIN_WINDOW_MS - 10_000),
    ipCount: 20,
    ipOldest: now - (LOGIN_WINDOW_MS - 400_000),
    now,
  });
  assert.deepEqual(result, { limited: true, retryAfter: 400, scope: 'username+ip' });

  // 只有 IP 命中。
  result = evaluateRateLimit({
    usernameCount: 1,
    usernameOldest: now - 1000,
    ipCount: 20,
    ipOldest: now - (LOGIN_WINDOW_MS - 5000),
    now,
  });
  assert.deepEqual(result, { limited: true, retryAfter: 5, scope: 'ip' });

  // 缺 oldest 时回退整个窗口；oldest 已过期时至少 1 秒。
  result = evaluateRateLimit({ usernameCount: 5, usernameOldest: null, ipCount: 0, ipOldest: null, now });
  assert.equal(result.retryAfter, LOGIN_WINDOW_MS / 1000);
  result = evaluateRateLimit({ usernameCount: 5, usernameOldest: now - LOGIN_WINDOW_MS - 1000, ipCount: 0, ipOldest: null, now });
  assert.equal(result.retryAfter, 1);
});

/* ------------------------------ 客户端 secret 与服务端快速哈希 ------------------------------ */

test('isValidAuthSecret：只接受 43 位 base64url（无填充），拒绝明文/长度不符/填充/非法字符', () => {
  assert.equal(AUTH_SECRET_LENGTH, 43);
  assert.equal(isValidAuthSecret('A'.repeat(43)), true);
  assert.equal(isValidAuthSecret('a'.repeat(42) + '_'), true);
  assert.equal(isValidAuthSecret('Z'.repeat(42) + '-'), true);
  for (const bad of [
    STRONG_PASSWORD,
    'password123',
    'a'.repeat(42),
    'a'.repeat(44),
    'A'.repeat(42) + '=',
    'A'.repeat(41) + '+A',
    'A'.repeat(41) + '/A',
    'A'.repeat(42) + ' ',
    '',
    null,
    undefined,
    123,
    {},
    ['A'.repeat(43)],
  ]) {
    assert.equal(isValidAuthSecret(bad), false, String(bad));
  }
});

test('deriveTestSecret 与前端派生算法一致：固定向量、用户名归一化、确定性', async () => {
  const secret = await deriveTestSecret('Alice', STRONG_PASSWORD);
  assert.equal(secret, VECTOR_ALICE);
  assert.equal(secret.length, 43);
  assert.match(secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(isValidAuthSecret(secret), true);
  assert.equal(await deriveTestSecret('  ALICE  ', STRONG_PASSWORD), secret, 'username trim+lower 后应一致');
  assert.equal(await deriveTestSecret('alice', STRONG_PASSWORD), secret);
  assert.notEqual(await deriveTestSecret('bob', STRONG_PASSWORD), secret, '不同用户名 salt 不同');
  assert.notEqual(await deriveTestSecret('alice', 'Wrong9Password!'), secret, '不同密码不同');
  assert.equal(await deriveTestSecret('bob', 'Harbor7Zebra42!'), VECTOR_BOB, '第二个独立固定向量');
});

test('hashSecret/verifySecret：sha256-salted-v1，存 base64(SHA-256(salt||secret))，随机 16B 盐', async () => {
  const secret = await deriveTestSecret('alice', STRONG_PASSWORD);
  const hashed = await hashSecret(secret);
  assert.equal(hashed.algo, SHA256_SALTED_ALGO);
  assert.equal(hashed.algo, 'sha256-salted-v1');
  assert.equal(hashed.iterations, 0);
  const saltBytes = base64ToBytes(hashed.salt);
  assert.equal(saltBytes.length, 16);
  assert.equal(base64ToBytes(hashed.hash).length, 32);
  assert.equal(saltBytes.some((byte) => byte !== 0), true, '盐必须随机');

  // 独立实现校验存储格式：base64(SHA-256(saltBytes || UTF8(secret)))。
  const expectedHash = createHash('sha256').update(saltBytes).update(secret, 'utf8').digest('base64');
  assert.equal(hashed.hash, expectedHash);
  assert.equal(hashed.salt, bytesToBase64(saltBytes));

  const again = await hashSecret(secret);
  assert.notEqual(again.salt, hashed.salt);
  assert.notEqual(again.hash, hashed.hash);
  assert.equal(await verifySecret(secret, hashed), true);
  assert.equal(await verifySecret(secret, again), true);

  const wrongSecret = await deriveTestSecret('alice', 'Wrong9Password!');
  assert.equal(await verifySecret(wrongSecret, hashed), false);

  // 篡改 / 非 SHA-256 算法行 / 非 0 迭代数 / 截断盐 / 明文 / 长度不符必须失败关闭。
  assert.equal(await verifySecret(secret, { ...hashed, algo: 'PBKDF2-SHA256' }), false, '旧 PBKDF2 算法行不得通过');
  assert.equal(await verifySecret(secret, { ...hashed, algo: 'sha256' }), false);
  assert.equal(await verifySecret(secret, { ...hashed, iterations: 25000 }), false);
  assert.equal(await verifySecret(secret, { ...hashed, iterations: '1' }), false);
  assert.equal(await verifySecret(secret, { ...hashed, hash: bytesToBase64(new Uint8Array(32)) }), false);
  assert.equal(await verifySecret(secret, { ...hashed, salt: bytesToBase64(new Uint8Array(8)) }), false);
  assert.equal(await verifySecret(STRONG_PASSWORD, hashed), false, '明文不能当作 secret 校验');
  assert.equal(await verifySecret(secret.slice(0, 42), hashed), false);
  assert.equal(await verifySecret(secret, null), false);

  await assert.rejects(hashSecret(STRONG_PASSWORD), /invalid auth secret/);
  await assert.rejects(hashSecret(secret.slice(0, 42)), /invalid auth secret/);
});

test('verifyDummySecret：未知用户做等价 SHA-256 虚拟计算且恒为 false；服务端源码无 PBKDF2 路径', async () => {
  const secret = await deriveTestSecret('nobody', STRONG_PASSWORD);
  assert.equal(await verifyDummySecret(secret), false);
  assert.equal(await verifyDummySecret(STRONG_PASSWORD), false, '非 43 位输入直接失败');

  const cryptoSource = await readFile(new URL('../functions/_lib/crypto.js', import.meta.url), 'utf8');
  const cryptoCode = cryptoSource.replace(/\/\/[^\n]*/g, '');
  assert.ok(!cryptoCode.includes('PBKDF2'), 'crypto.js 服务端代码不应保留 PBKDF2 派生路径');
  assert.ok(!/deriveBits|PBKDF2_ALGO|hashPassword|verifyPassword/.test(cryptoCode));
  assert.ok(cryptoCode.includes('sha256-salted-v1'));
  assert.ok(cryptoCode.includes('crypto.subtle.digest'));

  const routerSource = await readFile(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
  assert.ok(!/hashPassword|verifyPassword|verifyDummyPassword|resolveIterations|PBKDF2_ITERATIONS/.test(routerSource));
  assert.ok(!/validatePassword\(/.test(routerSource), 'API 不再调用明文密码策略函数');
});
test('timingSafeEqual / base64 / token / sha256 / userId', async () => {
  const a = new Uint8Array([1, 2, 3, 4]);
  assert.equal(timingSafeEqual(a, new Uint8Array([1, 2, 3, 4])), true);
  assert.equal(timingSafeEqual(a, new Uint8Array([1, 2, 3, 5])), false);
  assert.equal(timingSafeEqual(a, new Uint8Array([1, 2, 3])), false);
  assert.equal(timingSafeEqual('abcd', 'abcd'), false);

  const bytes = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) bytes[i] = i;
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
  assert.throws(() => base64ToBytes(''));

  const token = generateSessionToken();
  assert.equal(token.length, 43);
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(generateSessionToken(), token);
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.match(generateUserId(), /^u_[0-9a-f]{32}$/);
  assert.notEqual(generateUserId(), generateUserId());
});

/* ------------------------------ Cookie 与会话 ------------------------------ */

test('parseCookies 解析多个 Cookie、URL 编码、引号与重复项', () => {
  assert.deepEqual(parseCookies('pt_session=abc123; theme=dark; name=%E4%B8%AD%E6%96%87'), {
    pt_session: 'abc123',
    theme: 'dark',
    name: '中文',
  });
  assert.deepEqual(parseCookies('a="quoted"; b=x=y; c=%ZZ'), { a: 'quoted', b: 'x=y', c: '%ZZ' });
  assert.deepEqual(parseCookies('dup=first; dup=second'), { dup: 'first' });
  assert.deepEqual(parseCookies('bare; =nokey; ok=1'), { ok: '1' });
  assert.deepEqual(parseCookies(''), {});
  assert.deepEqual(parseCookies(null), {});
});

test('会话 Cookie 属性：HttpOnly/SameSite=Lax/Path=/ /Max-Age=43200，仅 HTTPS 加 Secure', () => {
  const httpRequest = makeRequest('http://127.0.0.1:8788/api/auth/login', { method: 'POST' });
  const httpsRequest = makeRequest('https://print.example.pages.dev/api/auth/login', { method: 'POST' });
  assert.equal(SESSION_COOKIE_NAME, 'pt_session');
  assert.equal(SESSION_TTL_SECONDS, 43200);

  const httpCookie = sessionCookie(httpRequest, 'token-value');
  assert.equal(httpCookie, 'pt_session=token-value; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200');
  const httpsCookie = sessionCookie(httpsRequest, 'token-value');
  assert.equal(httpsCookie, 'pt_session=token-value; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200; Secure');

  const clearedHttp = clearSessionCookie(httpRequest);
  assert.match(clearedHttp, /^pt_session=; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0$/);
  assert.match(clearSessionCookie(httpsRequest), /Max-Age=0; Secure$/);

  const generic = serializeCookie('x', 'y', { maxAge: 10, secure: true, httpOnly: false, sameSite: 'Strict', path: '/a' });
  assert.equal(generic, 'x=y; SameSite=Strict; Path=/a; Max-Age=10; Secure');

  // 转发头标记 https 时同样加 Secure，并带 HSTS。
  const forwarded = makeRequest('http://internal/api/auth/login', {
    method: 'POST',
    headers: { 'x-forwarded-proto': 'https' },
  });
  assert.match(sessionCookie(forwarded, 't'), /; Secure$/);
  assert.equal(applySecurityHeaders(jsonResponse(200, { ok: true }), forwarded).headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
});

test('getSessionToken 只接受合法 base64url 形态的 pt_session', () => {
  const token = generateSessionToken();
  assert.equal(getSessionToken(makeRequest('http://x/', { headers: { Cookie: `pt_session=${token}` } })), token);
  assert.equal(getSessionToken(makeRequest('http://x/', { headers: { Cookie: `other=${token}` } })), null);
  assert.equal(getSessionToken(makeRequest('http://x/')), null);
  for (const bad of ['short', 'x'.repeat(129), 'has space in it', 'bad/char+plus', '']) {
    const request = makeRequest('http://x/', { headers: { Cookie: `pt_session=${bad}` } });
    assert.equal(getSessionToken(request), null, bad);
  }
});

test('findSession/authenticateRequest：校验过期、停用与撤销，并记录哈希而非原始 token', async () => {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const baseRow = {
    id: 'u_1',
    username: 'alice',
    display_name: 'Alice',
    password_hash: 'h',
    password_salt: 's',
    password_iterations: 25000,
    password_algo: 'PBKDF2-SHA256',
    role: 'user',
    tools: '["layout"]',
    disabled: 0,
    must_change_password: 0,
    created_at: 100,
    updated_at: 200,
    last_login_at: null,
  };
  function fakeDb(sessionRow) {
    const calls = { selects: [], deletes: [] };
    return {
      calls,
      prepare(sql) {
        const stmt = {
          args: [],
          bind(...args) {
            stmt.args = args;
            return stmt;
          },
          async first() {
            calls.selects.push({ sql, args: stmt.args });
            return sessionRow;
          },
          async run() {
            if (sql.startsWith('DELETE')) calls.deletes.push(stmt.args);
            return { success: true, meta: { changes: 1 } };
          },
        };
        return stmt;
      },
    };
  }
  const freshRow = {
    session_token_hash: tokenHash,
    session_expires_at: Date.now() + 60_000,
    ...baseRow,
  };
  const activeDb = fakeDb(freshRow);
  const active = await findSession(activeDb, token);
  assert.ok(active);
  assert.equal(active.tokenHash, tokenHash);
  assert.equal(active.user.username, 'alice');
  assert.deepEqual(active.user.tools, ['layout']);
  assert.equal(activeDb.calls.selects[0].args[0], tokenHash, '查询应使用 SHA-256 摘要');
  assert.notEqual(activeDb.calls.selects[0].args[0], token);
  assert.equal(activeDb.calls.selects[0].sql.includes('s.token_hash = ?'), true);
  assert.equal(activeDb.calls.deletes.length, 0);

  const expiredDb = fakeDb({ ...freshRow, session_expires_at: Date.now() - 1 });
  assert.equal(await findSession(expiredDb, token), null, '过期会话必须拒绝');
  assert.equal(expiredDb.calls.deletes.length, 1, '过期会话应顺手清理');
  assert.deepEqual(expiredDb.calls.deletes[0], [tokenHash]);

  const disabledDb = fakeDb({ ...freshRow, disabled: 1 });
  assert.equal(await findSession(disabledDb, token), null, '停用用户的会话必须拒绝');
  assert.equal(disabledDb.calls.deletes.length, 1);

  const missingDb = fakeDb(null);
  assert.equal(await findSession(missingDb, generateSessionToken()), null);
  assert.equal(missingDb.calls.deletes.length, 0);

  const noTokenRequest = makeRequest('http://x/api/auth/me');
  assert.equal(await authenticateRequest(fakeDb(freshRow), noTokenRequest), null);
  const withCookie = makeRequest('http://x/api/auth/me', { headers: { Cookie: `pt_session=${token}` } });
  const auth = await authenticateRequest(fakeDb(freshRow), withCookie);
  assert.equal(auth.user.id, 'u_1');
  assert.equal(auth.token, token);
  assert.equal(auth.expiresAt, freshRow.session_expires_at);
});

test('migrations/0001_auth_schema.sql 与运行时 SCHEMA_STATEMENTS 保持一致', async () => {
  const sqlText = await readFile(new URL('../migrations/0001_auth_schema.sql', import.meta.url), 'utf8');
  const normalize = (sql) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim().replace(/;$/, '');
  const migrationStatements = sqlText
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map(normalize)
    .filter(Boolean);
  assert.deepEqual(migrationStatements, SCHEMA_STATEMENTS.map(normalize));
});

/* ------------------------------ 源校验与请求体 ------------------------------ */

test('assertSameOrigin 拒绝跨站 Origin 与跨站 fetch 元数据', () => {
  const url = 'http://127.0.0.1:8788/api/auth/login';
  assert.doesNotThrow(() => assertSameOrigin(makeRequest(url, { method: 'POST', headers: { Origin: 'http://127.0.0.1:8788' } })));
  assert.doesNotThrow(() => assertSameOrigin(makeRequest(url, { method: 'POST' })));
  assert.doesNotThrow(() => assertSameOrigin(makeRequest(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' } })));
  for (const origin of ['https://evil.example', 'http://127.0.0.1:8789', 'null', 'not a url']) {
    assert.throws(
      () => assertSameOrigin(makeRequest(url, { method: 'POST', headers: { Origin: origin } })),
      (error) => error instanceof HttpError && error.status === 403 && error.code === 'forbidden_origin',
      origin,
    );
  }
  assert.throws(
    () => assertSameOrigin(makeRequest(url, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } })),
    (error) => error instanceof HttpError && error.status === 403,
  );
});

test('readJsonBody：JSON 解析、非法 JSON、非对象、类型与 8KB 大小限制', async () => {
  const json = (body, headers = {}) =>
    makeRequest('http://x/api/auth/login', {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    });
  assert.deepEqual(await readJsonBody(json('{"username":"a","password":"b"}')), { username: 'a', password: 'b' });

  for (const raw of ['{bad', '', '[1,2]', 'null', '"str"', '123']) {
    await assert.rejects(readJsonBody(json(raw)), (error) => error instanceof HttpError && error.status === 400, raw);
  }

  await assert.rejects(
    readJsonBody(json('{"a":1}', { 'content-type': 'text/plain' })),
    (error) => error instanceof HttpError && error.status === 415 && error.code === 'unsupported_media_type',
  );

  const big = JSON.stringify({ a: 'x'.repeat(9 * 1024) });
  await assert.rejects(
    readJsonBody(json(big)),
    (error) => error instanceof HttpError && error.status === 413 && error.code === 'payload_too_large',
  );
  const bigChunked = makeRequest('http://x/api/auth/login', {
    method: 'POST',
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big));
        controller.close();
      },
    }),
    duplex: 'half',
    headers: { 'content-type': 'application/json' },
  });
  await assert.rejects(
    readJsonBody(bigChunked),
    (error) => error instanceof HttpError && error.status === 413 && error.code === 'payload_too_large',
  );
});

test('响应形状：错误体统一、no-store 与安全头、HTTPS 加 HSTS', async () => {
  const httpRequest = makeRequest('http://x/api/auth/me');
  const httpsRequest = makeRequest('https://x/api/auth/me');
  const error = errorResponse(429, 'rate_limited', '尝试次数过多，请稍后再试', {
    extra: { retryAfter: 120 },
    headers: { 'Retry-After': '120' },
  });
  assert.equal(error.status, 429);
  assert.equal(error.headers.get('retry-after'), '120');
  assert.equal(error.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(error.headers.get('cache-control'), 'no-store');
  for (const [name, value] of Object.entries({
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  })) {
    assert.equal(error.headers.get(name), value, name);
  }
  assert.deepEqual(JSON.parse(await error.text()), {
    ok: false,
    error: 'rate_limited',
    message: '尝试次数过多，请稍后再试',
    retryAfter: 120,
  });

  const ok = jsonResponse(200, { ok: true, value: 1 });
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(JSON.parse(await ok.text()), { ok: true, value: 1 });

  const finalized = applySecurityHeaders(jsonResponse(200, { ok: true }), httpsRequest, { noStore: true });
  assert.equal(finalized.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  assert.equal(finalized.headers.get('cache-control'), 'no-store');
  assert.equal(applySecurityHeaders(jsonResponse(200, { ok: true }), httpRequest).headers.get('strict-transport-security'), null);
});

test('getClientIp 优先 cf-connecting-ip，其次 x-forwarded-for 首项', () => {
  assert.equal(getClientIp(makeRequest('http://x/', { headers: { 'cf-connecting-ip': '203.0.113.9' } })), '203.0.113.9');
  assert.equal(getClientIp(makeRequest('http://x/', { headers: { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' } })), '198.51.100.7');
  assert.equal(getClientIp(makeRequest('http://x/')), '127.0.0.1');
  assert.equal(getClientIp(makeRequest('http://x/', { headers: { 'cf-connecting-ip': '  ', 'x-forwarded-for': '198.51.100.8' } })), '198.51.100.8');
});

test('rowToPublicUser 永不泄露密码字段，并规范化 admin 工具', () => {
  const user = rowToPublicUser({
    id: 'u_1',
    username: 'alice',
    display_name: 'Alice',
    password_hash: 'secret-hash',
    password_salt: 'secret-salt',
    password_iterations: 25000,
    password_algo: 'PBKDF2-SHA256',
    role: 'admin',
    tools: '["layout"]',
    disabled: 0,
    must_change_password: 1,
    created_at: 100,
    updated_at: 200,
    last_login_at: null,
  });
  assert.deepEqual(user, {
    id: 'u_1',
    username: 'alice',
    displayName: 'Alice',
    role: 'admin',
    tools: ['layout', 'payment'],
    disabled: false,
    mustChangePassword: true,
    createdAt: 100,
    updatedAt: 200,
    lastLoginAt: null,
  });
  assert.equal('password_hash' in user, false);
  assert.equal('password_salt' in user, false);
  assert.equal(rowToPublicUser(null), null);
});

test('D1 绑定缺失：中间件与 API 统一返回 500 server_unconfigured JSON，不泄露堆栈', async () => {
  const expected = { ok: false, error: 'server_unconfigured', message: '服务端尚未配置数据库' };

  const res = await middlewareOnRequest({
    request: makeRequest('http://x/api/auth/status'),
    env: {},
    next: async () => new Response('不应到达静态资源'),
  });
  assert.equal(res.status, 500);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), expected);

  const asset = await middlewareOnRequest({
    request: makeRequest('http://x/assets/app.js'),
    env: {},
    next: async () => new Response('不应到达静态资源'),
  });
  assert.equal(asset.status, 500);
  assert.deepEqual(await asset.json(), expected);

  const post = makeRequest('http://x/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Origin: 'http://x' },
    body: JSON.stringify({ username: 'alice', password: STRONG_PASSWORD }),
  });
  const apiRes = await apiOnRequest({ request: post, env: {}, data: {} });
  assert.equal(apiRes.status, 500);
  assert.deepEqual(await apiRes.json(), expected);
});

/* ------------------------------ 集成测试（可选） ------------------------------ */

const RUN_INTEGRATION = process.env.AUTH_BACKEND_INTEGRATION === '1';

function waitForExit(child, timeoutMs) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    child.once('exit', done);
    setTimeout(done, timeoutMs).unref?.();
  });
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const signalGroup = (signal) => {
    try {
      if (process.platform !== 'win32') process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      try {
        child.kill(signal);
      } catch {
        /* 已退出 */
      }
    }
  };
  signalGroup('SIGTERM');
  await waitForExit(child, 5000);
  if (child.exitCode === null && child.signalCode === null) {
    signalGroup('SIGKILL');
    await waitForExit(child, 2000);
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test('集成：wrangler pages dev + 本地 D1 全流程（AUTH_BACKEND_INTEGRATION=1 时运行）', { skip: !RUN_INTEGRATION, timeout: 240000 }, async () => {
  const root = path.resolve(import.meta.dirname, '..');
  const siteDir = path.join(root, 'site');
  const wranglerBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  const persistDir = await mkdtemp(path.join(root, '.tmp-auth-d1-it-'));
  const port = await getFreePort();
  const base = `http://127.0.0.1:${port}`;
  const logs = { text: '' };
  let child = null;

  const state = { cookie: null, token: null };
  async function request(pathname, options = {}) {
    const method = options.method || 'GET';
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.origin !== false && method !== 'GET' && !Object.prototype.hasOwnProperty.call(headers, 'Origin')) {
      headers.Origin = base;
    }
    if (options.cookie) headers.Cookie = options.cookie;
    let body;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    } else if (options.raw !== undefined) {
      if (options.contentType !== false) headers['Content-Type'] = 'application/json';
      body = options.raw;
    }
    const response = await fetch(base + pathname, { method, headers, body, redirect: 'manual' });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);
    return { status: response.status, headers: response.headers, text, json, setCookies };
  }
  function extractCookie(res) {
    const raw = res.setCookies.find((item) => item.startsWith('pt_session='));
    assert.ok(raw, '响应应带 pt_session Set-Cookie');
    return raw.split(';')[0];
  }
  function expectUserShape(user, label) {
    assert.ok(user && typeof user === 'object', label);
    assert.equal(typeof user.id, 'string', label);
    assert.equal(typeof user.username, 'string', label);
    assert.equal(typeof user.displayName, 'string', label);
    assert.ok(user.role === 'admin' || user.role === 'user', label);
    assert.ok(Array.isArray(user.tools), label);
    assert.equal(typeof user.disabled, 'boolean', label);
    assert.equal(typeof user.mustChangePassword, 'boolean', label);
    assert.equal(typeof user.createdAt, 'number', label);
    assert.equal(typeof user.updatedAt, 'number', label);
    assert.ok(user.lastLoginAt === null || typeof user.lastLoginAt === 'number', label);
    const forbidden = new Set(['password', 'password_hash', 'password_salt', 'password_iterations', 'password_algo', 'hash', 'salt']);
    for (const key of Object.keys(user)) {
      assert.ok(!forbidden.has(key), `${label} 不应返回字段 ${key}`);
    }
  }
  function expectStatus(res, status, label) {
    assert.equal(res.status, status, `${label}: 期望 ${status}，实际 ${res.status}，错误码 ${res.json?.error ?? 'n/a'}`);
  }

  // 全部密码夹具由客户端算法派生为 43 位 secret；服务端只接收 secret，明文/弱口令直传必须 400。
  const plain = {
    adminInitial: 'Zebra7Harbor42!',
    adminNew: 'Velvet8Compass64!',
    bobInitial: 'Harbor7Zebra42!',
    bobReset: 'Copper9Lantern58!',
    carolInitial: 'Meadow8Quartz31!',
    carolNew: 'Summit4Willow27!',
    dave: 'Canyon6Jasper93!',
    admin2: 'Orbit3Maple85!',
    tempUser: 'Timber5Quartz76!',
  };
  const secrets = {
    adminInitial: await deriveTestSecret('admin', plain.adminInitial),
    adminNew: await deriveTestSecret('admin', plain.adminNew),
    bobInitial: await deriveTestSecret('bob', plain.bobInitial),
    bobReset: await deriveTestSecret('bob', plain.bobReset),
    carolInitial: await deriveTestSecret('carol', plain.carolInitial),
    carolNew: await deriveTestSecret('carol', plain.carolNew),
    dave: await deriveTestSecret('dave', plain.dave),
    admin2: await deriveTestSecret('admin2', plain.admin2),
    tempUser: await deriveTestSecret('tempuser', plain.tempUser),
    wrong: await deriveTestSecret('nobody', 'Wrong9Password!'),
  };
  for (const [name, value] of Object.entries(secrets)) {
    assert.ok(isValidAuthSecret(value), `夹具 secret ${name} 应为 43 位 base64url`);
    assert.ok(!Object.values(plain).includes(value), 'secret 不应等于明文密码');
  }

  try {
    child = spawn(
      wranglerBin,
      ['pages', 'dev', 'site', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', persistDir],
      {
        cwd: root,
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      },
    );
    child.stdout.on('data', (chunk) => {
      logs.text += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      logs.text += chunk.toString();
    });

    const deadline = Date.now() + 90000;
    let ready = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) break;
      try {
        const probe = await fetch(base + '/api/auth/status');
        if (probe.status === 200) {
          await probe.text();
          ready = true;
          break;
        }
      } catch {
        // workerd 尚未就绪
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!ready) {
      const tail = logs.text.split('\n').slice(-25).join('\n');
      throw new Error(`wrangler pages dev 未就绪（exit=${child.exitCode}）:\n${tail}`);
    }

    /* 1. 公开状态、安全头、方法校验、setup 前置校验 */
    let res = await request('/api/auth/status');
    expectStatus(res, 200, '初始 status');
    assert.deepEqual(res.json, { ok: true, setupRequired: true });
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('strict-transport-security'), null, '本地 http 不应发 HSTS');

    res = await request('/api/auth/status', { method: 'POST', body: {} });
    expectStatus(res, 405, 'status 方法不允许');
    assert.equal(res.json.error, 'method_not_allowed');
    assert.equal(res.headers.get('allow'), 'GET');

    res = await request('/api/auth/login');
    expectStatus(res, 405, 'login GET 不允许');
    assert.equal(res.headers.get('allow'), 'POST');

    res = await request('/api/auth/setup', { method: 'POST', body: { username: 'admin', password: 'password123' } });
    expectStatus(res, 400, '弱明文密码 setup 被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);

    res = await request('/api/auth/setup', { method: 'POST', body: { username: 'admin', password: STRONG_PASSWORD } });
    expectStatus(res, 400, '强明文密码直传 setup 也被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);

    res = await request('/api/auth/setup', { method: 'POST', body: { username: 'admin', password: secrets.adminInitial.slice(0, 42) } });
    expectStatus(res, 400, '42 位凭证 setup 被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);

    res = await request('/api/auth/setup', {
      method: 'POST',
      body: { username: 'admin', password: secrets.adminInitial },
      headers: { Origin: 'https://evil.example' },
    });
    expectStatus(res, 403, '跨站 setup');
    assert.equal(res.json.error, 'forbidden_origin');

    res = await request('/api/auth/setup', { method: 'POST', raw: '{"username":"admin"}', contentType: false });
    expectStatus(res, 415, 'setup 非 JSON Content-Type');
    assert.equal(res.json.error, 'unsupported_media_type');

    res = await request('/api/auth/setup', { method: 'POST', raw: '{bad json' });
    expectStatus(res, 400, 'setup 非法 JSON');
    assert.equal(res.json.error, 'invalid_json');

    res = await request('/api/auth/setup', { method: 'POST', raw: '[]' });
    expectStatus(res, 400, 'setup 数组 body');
    assert.equal(res.json.error, 'invalid_input');

    res = await request('/api/auth/setup', {
      method: 'POST',
      raw: JSON.stringify({ username: 'admin', password: secrets.adminInitial, pad: 'x'.repeat(9000) }),
    });
    expectStatus(res, 413, 'setup 超长 body');
    assert.equal(res.json.error, 'payload_too_large');

    res = await request('/api/auth/status');
    assert.equal(res.json.setupRequired, true, '失败请求不应创建用户');

    /* 2. 首次 setup */
    res = await request('/api/auth/setup', {
      method: 'POST',
      body: { username: 'Admin', displayName: '管理员', password: secrets.adminInitial },
    });
    expectStatus(res, 201, '首次 setup');
    assert.equal(res.json.ok, true);
    const admin = res.json.user;
    expectUserShape(admin, 'setup user');
    assert.equal(admin.username, 'admin');
    assert.equal(admin.displayName, '管理员');
    assert.equal(admin.role, 'admin');
    assert.deepEqual(admin.tools, ['layout', 'payment']);
    assert.equal(admin.disabled, false);
    assert.equal(admin.mustChangePassword, false);
    assert.equal(admin.lastLoginAt, admin.createdAt);
    assert.ok(res.json.expiresAt > Date.now() + 43_100_000 && res.json.expiresAt <= Date.now() + 43_205_000, 'expiresAt 约 12h');
    assert.ok(res.setCookies.length >= 1, 'setup 应设置 Cookie');
    const rawSetCookie = res.setCookies.find((item) => item.startsWith('pt_session='));
    assert.match(rawSetCookie, /HttpOnly/);
    assert.match(rawSetCookie, /SameSite=Lax/);
    assert.match(rawSetCookie, /Path=\//);
    assert.match(rawSetCookie, /Max-Age=43200/);
    assert.ok(!/;\s*Secure/.test(rawSetCookie), '本地 http 不应带 Secure');
    const adminCookie = extractCookie(res);
    const adminToken = adminCookie.slice('pt_session='.length);
    assert.equal(adminToken.length, 43);

    res = await request('/api/auth/status');
    assert.equal(res.json.setupRequired, false);
    res = await request('/api/auth/setup', { method: 'POST', body: { username: 'other', password: secrets.adminInitial } });
    expectStatus(res, 409, '重复 setup');
    assert.equal(res.json.error, 'setup_already_done');

    res = await request('/api/auth/login', { method: 'POST', body: { username: 'admin', password: STRONG_PASSWORD } });
    expectStatus(res, 400, '明文密码登录直传被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);

    res = await request('/api/auth/login', { method: 'POST', body: { username: 'admin', password: secrets.adminInitial.slice(0, 42) } });
    expectStatus(res, 400, '42 位凭证登录被拒');
    assert.equal(res.json.error, 'invalid_input');

    /* 3. 会话：me / 伪造 Cookie / 未登录门禁 */
    res = await request('/api/auth/me', { cookie: adminCookie });
    expectStatus(res, 200, 'admin me');
    assert.equal(res.json.user.id, admin.id);
    assert.equal(res.json.expiresAt > Date.now() + 43_000_000, true);

    res = await request('/api/auth/me');
    expectStatus(res, 401, '未登录 me');
    assert.equal(res.json.error, 'unauthenticated');

    res = await request('/api/auth/me', { cookie: `pt_session=${generateSessionToken()}` });
    expectStatus(res, 401, '伪造 token me');
    assert.equal(res.json.error, 'unauthenticated');

    res = await request('/');
    expectStatus(res, 302, '未登录访问 /');
    assert.equal(res.headers.get('location'), '/login.html?next=%2F');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');

    res = await request('/toolbox?x=1&y=2');
    expectStatus(res, 302, '未登录访问工具箱页面');
    assert.equal(res.headers.get('location'), '/login.html?next=%2Ftoolbox%3Fx%3D1%26y%3D2');

    res = await request('/index.html');
    expectStatus(res, 302, '未登录访问 /index.html');
    assert.equal(res.headers.get('location'), '/login.html?next=%2Findex.html');

    res = await request('/login');
    assert.ok(![302, 401].includes(res.status), '未登录访问 /login 应公开放行（Pages clean URL）');

    res = await request('/login?next=%2Ftoolbox');
    assert.ok(![302, 401].includes(res.status), '未登录访问 /login?next 应公开放行');

    res = await request('/assets/app.js');
    expectStatus(res, 401, '未登录访问 /assets/app.js');
    assert.match(res.headers.get('content-type'), /application\/json/);
    assert.equal(res.json.error, 'unauthenticated');
    assert.ok(!res.text.includes('<!doctype') && !res.text.includes('<html'), '静态资源 401 不应返回登录 HTML');
    assert.equal(res.headers.get('cache-control'), 'no-store');

    res = await request('/api/admin/users');
    expectStatus(res, 401, '未登录访问 admin API');
    assert.equal(res.json.error, 'unauthenticated');

    res = await request('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword: secrets.wrong, newPassword: secrets.adminInitial },
    });
    expectStatus(res, 401, '未登录改密');
    assert.equal(res.json.error, 'unauthenticated');

    res = await request('/manifest.webmanifest');
    expectStatus(res, 200, '公开 manifest.webmanifest');
    res = await request('/sw.js');
    expectStatus(res, 200, '公开 sw.js');
    res = await request('/icons/icon-192.png');
    expectStatus(res, 200, '公开 /icons/*');
    res = await request('/icons/favicon.ico');
    expectStatus(res, 200, '公开 /icons/favicon.ico');
    res = await request('/favicon.ico');
    assert.ok(![302, 401].includes(res.status), 'favicon.ico 公开（存在则 200，不存在则 404）');
    res = await request('/login.html');
    assert.ok(![302, 401].includes(res.status), 'login.html 公开（存在则 200，未构建则 404）');

    res = await request('/', { cookie: adminCookie });
    expectStatus(res, 200, '已登录访问 /');
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.match(res.text, /<html/i);

    res = await request('/assets/app.js', { cookie: adminCookie });
    expectStatus(res, 200, '已登录访问 /assets/app.js');
    assert.match(res.headers.get('content-type'), /javascript/);
    assert.notEqual(res.headers.get('cache-control'), 'no-store', '静态资源应保留 Pages 缓存策略');
    assert.ok(res.text.length > 10_000, 'app.js 应非空');

    res = await request('/api/admin/users', { cookie: adminCookie });
    expectStatus(res, 200, 'admin 初始列表');
    assert.equal(res.json.users.length, 1);

    res = await request('/api/admin/users', { method: 'PUT', cookie: adminCookie, raw: '{}' });
    expectStatus(res, 405, 'admin/users PUT');
    assert.equal(res.headers.get('allow'), 'GET, POST');
    res = await request('/api/admin/users/u_missing', { method: 'PUT', cookie: adminCookie, raw: '{}' });
    expectStatus(res, 405, 'admin/users/:id PUT');
    assert.equal(res.headers.get('allow'), 'PATCH, DELETE');
    res = await request('/api/admin/nope', { cookie: adminCookie });
    expectStatus(res, 404, '未知 admin 路由');
    assert.equal(res.json.error, 'not_found');
    res = await request('/api/auth/nope');
    expectStatus(res, 404, '未知认证路由');
    assert.equal(res.json.error, 'not_found');

    /* 4. 管理员维护账号 */
    const createUser = (payload, expected = 201) =>
      request('/api/admin/users', { method: 'POST', cookie: adminCookie, body: payload }).then((r) => {
        expectStatus(r, expected, `创建用户 ${payload.username}`);
        return r;
      });

    let created = await createUser({
      username: 'Bob',
      displayName: '小王',
      password: secrets.bobInitial,
      role: 'user',
      tools: ['payment', 'bogus', 'payment'],
    });
    const bob = created.json.user;
    expectUserShape(bob, 'bob');
    assert.equal(bob.username, 'bob');
    assert.equal(bob.displayName, '小王');
    assert.equal(bob.role, 'user');
    assert.deepEqual(bob.tools, ['payment']);
    assert.equal(bob.mustChangePassword, true);
    assert.equal(bob.disabled, false);
    assert.equal(bob.lastLoginAt, null);

    created = await createUser({
      username: 'carol',
      displayName: 'Carol',
      password: secrets.carolInitial,
      role: 'user',
      tools: ['layout', 'payment', 'layout'],
    });
    const carol = created.json.user;
    assert.equal(carol.displayName, 'Carol');
    assert.deepEqual(carol.tools, ['layout', 'payment']);
    assert.equal(carol.mustChangePassword, true);

    created = await createUser({ username: 'Dave', password: secrets.dave, role: 'user', tools: ['layout'] });
    const dave = created.json.user;
    assert.equal(dave.displayName, 'Dave', '未传 displayName 时回落到用户名原始写法');
    assert.deepEqual(dave.tools, ['layout']);

    created = await createUser({
      username: 'admin2',
      displayName: '第二管理员',
      password: secrets.admin2,
      role: 'admin',
      tools: [],
    });
    const admin2 = created.json.user;
    assert.equal(admin2.role, 'admin');
    assert.deepEqual(admin2.tools, ['layout', 'payment'], 'admin 工具恒为全部');
    assert.equal(admin2.mustChangePassword, true);

    res = await createUser({ username: 'BOB', displayName: '重复', password: secrets.bobInitial, role: 'user', tools: [] }, 409);
    assert.equal(res.json.error, 'username_taken');
    assert.equal(res.json.ok, false);

    for (const [payload, why] of [
      [{ username: 'ab', password: secrets.dave, role: 'user', tools: [] }, '用户名过短'],
      [{ username: 'bad name', password: secrets.dave, role: 'user', tools: [] }, '用户名非法字符'],
      [{ username: 'weakpw', password: 'admin12345', role: 'user', tools: [] }, '明文密码直传'],
      [{ username: 'strongplain', password: STRONG_PASSWORD, role: 'user', tools: [] }, '强明文密码直传'],
      [{ username: 'shortsecret', password: secrets.dave.slice(0, 42), role: 'user', tools: [] }, '42 位凭证'],
      [{ username: 'badrole', password: secrets.dave, role: 'root', tools: [] }, '非法角色'],
      [{ username: 'badtools', password: secrets.dave, role: 'user', tools: 'layout' }, 'tools 非数组'],
    ]) {
      res = await createUser(payload, 400);
      assert.equal(res.json.error, 'invalid_input', why);
    }

    res = await request('/api/admin/users', { cookie: adminCookie });
    expectStatus(res, 200, 'admin 列表（5 人）');
    assert.equal(res.json.users.length, 5);
    const listedNames = res.json.users.map((u) => u.username);
    assert.equal(listedNames[0], 'admin');
    assert.deepEqual(new Set(listedNames), new Set(['admin', 'bob', 'carol', 'dave', 'admin2']));
    for (const listed of res.json.users) {
      expectUserShape(listed, `列表用户 ${listed.username}`);
      if (listed.role === 'admin') assert.deepEqual(listed.tools, ['layout', 'payment']);
    }

    /* 5. 普通用户登录与越权拒绝 */
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'dave', password: secrets.wrong } });
    expectStatus(res, 401, 'dave 错误密码');
    assert.deepEqual(res.json, { ok: false, error: 'invalid_credentials', message: '用户名或密码错误' });

    res = await request('/api/auth/login', { method: 'POST', body: { username: 'DAVE', password: secrets.dave } });
    expectStatus(res, 200, 'dave 大小写不敏感登录');
    assert.equal(res.json.user.username, 'dave');
    assert.equal(res.json.user.mustChangePassword, true);
    assert.deepEqual(res.json.user.tools, ['layout']);
    assert.equal(typeof res.json.user.lastLoginAt, 'number');
    const daveCookie = extractCookie(res);

    res = await request('/api/auth/me', { cookie: daveCookie });
    expectStatus(res, 200, 'dave me');
    assert.equal(res.json.user.username, 'dave');

    res = await request('/api/admin/users', { cookie: daveCookie });
    expectStatus(res, 403, '普通用户访问 admin 列表');
    assert.equal(res.json.error, 'forbidden');
    res = await request('/api/admin/users', {
      method: 'POST',
      cookie: daveCookie,
      body: { username: 'hacker', password: secrets.dave, role: 'admin', tools: [] },
    });
    expectStatus(res, 403, '普通用户创建用户');
    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: daveCookie, body: { role: 'admin' } });
    expectStatus(res, 403, '普通用户 PATCH 用户');
    res = await request(`/api/admin/users/${bob.id}`, { method: 'DELETE', cookie: daveCookie });
    expectStatus(res, 403, '普通用户删除用户');
    res = await request('/', { cookie: daveCookie });
    expectStatus(res, 200, '普通用户访问首页');

    /* 6. 首次登录改密：保留当前会话、撤销其它会话、原密码失效 */
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'carol', password: secrets.carolInitial } });
    expectStatus(res, 200, 'carol 登录 #1');
    assert.equal(res.json.user.mustChangePassword, true);
    const carolCookie1 = extractCookie(res);
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'carol', password: secrets.carolInitial } });
    expectStatus(res, 200, 'carol 登录 #2');
    const carolCookie2 = extractCookie(res);

    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: 'Wrong9Password!', newPassword: secrets.carolNew },
    });
    expectStatus(res, 400, '改密当前密码明文直传被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);
    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: secrets.wrong, newPassword: secrets.carolNew },
    });
    expectStatus(res, 400, '改密当前密码错误');
    assert.equal(res.json.error, 'invalid_current_password');
    assert.equal(res.json.message, '当前密码不正确');
    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: secrets.carolInitial, newPassword: 'password123' },
    });
    expectStatus(res, 400, '改密新凭证明文直传被拒');
    assert.equal(res.json.error, 'invalid_input');
    assert.equal(res.json.message, AUTH_SECRET_ERROR_MESSAGE);
    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: secrets.carolInitial, newPassword: secrets.carolNew.slice(0, 42) },
    });
    expectStatus(res, 400, '改密新凭证 42 位被拒');
    assert.equal(res.json.error, 'invalid_input');
    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: secrets.carolInitial, newPassword: secrets.carolInitial },
    });
    expectStatus(res, 400, '改密新旧相同');
    assert.equal(res.json.error, 'invalid_input');
    assert.match(res.json.message, /不能与当前密码相同/);

    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: carolCookie1,
      body: { currentPassword: secrets.carolInitial, newPassword: secrets.carolNew },
    });
    expectStatus(res, 200, 'carol 改密成功');
    assert.equal(res.json.ok, true);
    assert.equal(res.json.user.mustChangePassword, false);
    assert.deepEqual(res.json.user.tools, ['layout', 'payment']);
    expectUserShape(res.json.user, '改密后 user');

    res = await request('/api/auth/me', { cookie: carolCookie1 });
    expectStatus(res, 200, '改密后当前会话保留');
    assert.equal(res.json.user.mustChangePassword, false);
    res = await request('/api/auth/me', { cookie: carolCookie2 });
    expectStatus(res, 401, '改密后其它会话被撤销');

    res = await request('/api/auth/login', { method: 'POST', body: { username: 'carol', password: secrets.carolInitial } });
    expectStatus(res, 401, 'carol 旧密码失效');
    assert.equal(res.json.error, 'invalid_credentials');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'carol', password: secrets.carolNew } });
    expectStatus(res, 200, 'carol 新密码登录');
    assert.equal(res.json.user.mustChangePassword, false);

    /* 7. 管理员改权限 / 停用 / 重置密码 */
    res = await request(`/api/admin/users/${bob.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { tools: ['layout'], displayName: 'Bobby' },
    });
    expectStatus(res, 200, 'bob 改权限与显示名');
    assert.equal(res.json.user.displayName, 'Bobby');
    assert.equal(res.json.user.role, 'user');
    assert.deepEqual(res.json.user.tools, ['layout']);
    assert.ok(res.json.user.updatedAt >= bob.updatedAt);

    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } });
    expectStatus(res, 200, 'bob 升为 admin');
    assert.equal(res.json.user.role, 'admin');
    assert.deepEqual(res.json.user.tools, ['layout', 'payment']);
    res = await request(`/api/admin/users/${bob.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { role: 'user', tools: ['payment'] },
    });
    expectStatus(res, 200, 'bob 降为普通用户');
    assert.equal(res.json.user.role, 'user');
    assert.deepEqual(res.json.user.tools, ['payment']);

    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: {} });
    expectStatus(res, 200, 'bob 空 PATCH 无操作');
    assert.equal(res.json.user.displayName, 'Bobby');

    for (const [body, why] of [
      [{ disabled: 'yes' }, 'disabled 非布尔'],
      [{ tools: 'layout' }, 'tools 非数组'],
      [{ role: 'root' }, '非法角色'],
      [{ password: 'password123' }, '重置密码明文直传'],
      [{ password: STRONG_PASSWORD }, '重置密码强明文直传'],
      [{ password: secrets.bobInitial.slice(0, 42) }, '重置密码 42 位凭证'],
      [{ password: secrets.bobInitial + 'A' }, '重置密码 44 位凭证'],
      [{ displayName: '' }, '空显示名'],
    ]) {
      res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body });
      expectStatus(res, 400, why);
      assert.equal(res.json.error, 'invalid_input', why);
    }
    res = await request('/api/admin/users/u_missing', { method: 'PATCH', cookie: adminCookie, body: { displayName: 'X' } });
    expectStatus(res, 404, 'PATCH 不存在用户');
    assert.equal(res.json.error, 'user_not_found');

    res = await request('/api/auth/login', { method: 'POST', body: { username: 'bob', password: secrets.bobInitial } });
    expectStatus(res, 200, 'bob 登录');
    assert.equal(res.json.user.mustChangePassword, true);
    const bobCookie1 = extractCookie(res);

    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: { disabled: true } });
    expectStatus(res, 200, '停用 bob');
    assert.equal(res.json.user.disabled, true);
    assert.deepEqual(res.json.user.tools, ['payment']);
    res = await request('/api/auth/me', { cookie: bobCookie1 });
    expectStatus(res, 401, '停用后 bob 会话失效');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'bob', password: secrets.bobInitial } });
    expectStatus(res, 403, '停用账号登录');
    assert.equal(res.json.error, 'account_disabled');
    res = await request('/api/admin/users', { cookie: bobCookie1 });
    expectStatus(res, 401, '停用后 bob 无法访问 admin API');

    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: { disabled: false } });
    expectStatus(res, 200, '重新启用 bob');
    assert.equal(res.json.user.disabled, false);
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'bob', password: secrets.bobInitial } });
    expectStatus(res, 200, 'bob 重新登录');
    const bobCookie2 = extractCookie(res);

    res = await request(`/api/admin/users/${bob.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { password: secrets.bobReset },
    });
    expectStatus(res, 200, '管理员重置 bob 密码');
    assert.equal(res.json.user.mustChangePassword, true);
    res = await request('/api/auth/me', { cookie: bobCookie2 });
    expectStatus(res, 401, '重置密码后 bob 会话失效');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'bob', password: secrets.bobInitial } });
    expectStatus(res, 401, '重置后旧密码失效');
    assert.equal(res.json.error, 'invalid_credentials');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'bob', password: secrets.bobReset } });
    expectStatus(res, 200, '重置后新密码登录');
    assert.equal(res.json.user.mustChangePassword, true);
    const bobCookie3 = extractCookie(res);

    /* 8. 自身保护与最后一个管理员保护 */
    res = await request(`/api/admin/users/${admin.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'user' } });
    expectStatus(res, 400, '自己降级（尚有另一管理员）');
    assert.equal(res.json.error, 'cannot_demote_self');
    res = await request(`/api/admin/users/${admin.id}`, { method: 'PATCH', cookie: adminCookie, body: { disabled: true } });
    expectStatus(res, 400, '停用自己');
    assert.equal(res.json.error, 'cannot_disable_self');
    res = await request(`/api/admin/users/${admin.id}`, { method: 'DELETE', cookie: adminCookie });
    expectStatus(res, 400, '删除自己');
    assert.equal(res.json.error, 'cannot_delete_self');
    res = await request(`/api/admin/users/${admin.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { displayName: '超级管理员' },
    });
    expectStatus(res, 200, '改自己显示名');
    assert.equal(res.json.user.displayName, '超级管理员');
    assert.equal(res.json.user.role, 'admin');
    res = await request('/api/auth/me', { cookie: adminCookie });
    expectStatus(res, 200, '改显示名后会话仍有效');

    res = await request(`/api/admin/users/${admin2.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'user' } });
    expectStatus(res, 200, '降级另一管理员');
    assert.equal(res.json.user.role, 'user');
    assert.deepEqual(res.json.user.tools, ['layout', 'payment'], '降级未传 tools 时沿用已有工具');

    res = await request(`/api/admin/users/${admin.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'user' } });
    expectStatus(res, 400, '最后管理员自我降级');
    assert.equal(res.json.error, 'last_admin');
    res = await request(`/api/admin/users/${admin.id}`, { method: 'PATCH', cookie: adminCookie, body: { disabled: true } });
    expectStatus(res, 400, '最后管理员自我停用');
    assert.equal(res.json.error, 'last_admin');
    res = await request(`/api/admin/users/${admin.id}`, { method: 'DELETE', cookie: adminCookie });
    expectStatus(res, 400, '最后管理员删除自己');
    assert.equal(res.json.error, 'last_admin');

    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } });
    expectStatus(res, 200, '提升 bob 为 admin');
    res = await request('/api/admin/users', { cookie: bobCookie3 });
    expectStatus(res, 200, 'bob 管理员会话可访问 admin API');
    res = await request(`/api/admin/users/${bob.id}`, { method: 'PATCH', cookie: adminCookie, body: { role: 'user' } });
    expectStatus(res, 200, '降级 bob 为普通用户');
    assert.equal(res.json.user.role, 'user');
    assert.deepEqual(res.json.user.tools, ['layout', 'payment']);
    res = await request('/api/admin/users', { cookie: bobCookie3 });
    expectStatus(res, 403, 'bob 降级后会话立即失去管理权限');

    /* 9. 删除用户及会话 */
    res = await request('/api/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      body: { username: 'tempuser', displayName: '临时', password: secrets.tempUser, role: 'user', tools: ['payment'] },
    });
    expectStatus(res, 201, '创建 tempuser');
    const tempUser = res.json.user;
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'tempuser', password: secrets.tempUser } });
    expectStatus(res, 200, 'tempuser 登录');
    const tempCookie = extractCookie(res);
    res = await request(`/api/admin/users/${tempUser.id}`, { method: 'DELETE', cookie: daveCookie });
    expectStatus(res, 403, '普通用户删除用户');
    res = await request(`/api/admin/users/${tempUser.id}`, { method: 'DELETE', cookie: adminCookie });
    expectStatus(res, 200, '删除 tempuser');
    assert.deepEqual(res.json, { ok: true });
    res = await request('/api/auth/me', { cookie: tempCookie });
    expectStatus(res, 401, '被删用户会话失效');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'tempuser', password: secrets.tempUser } });
    expectStatus(res, 401, '被删用户登录失败');
    assert.equal(res.json.error, 'invalid_credentials');
    res = await request(`/api/admin/users/${tempUser.id}`, { method: 'DELETE', cookie: adminCookie });
    expectStatus(res, 404, '再次删除');
    assert.equal(res.json.error, 'user_not_found');
    res = await request('/api/admin/users/u_missing', { method: 'DELETE', cookie: adminCookie });
    expectStatus(res, 404, '删除不存在用户');
    assert.equal(res.json.error, 'user_not_found');

    /* 10. 登录失败限流：username 维度 5 次 → 429；成功登录清除 username 记录 */
    for (let i = 0; i < 5; i += 1) {
      res = await request('/api/auth/login', { method: 'POST', body: { username: 'rl_probe', password: secrets.wrong } });
      expectStatus(res, 401, `rl_probe 失败 #${i + 1}`);
      assert.equal(res.json.error, 'invalid_credentials');
    }
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'rl_probe', password: secrets.wrong } });
    expectStatus(res, 429, 'rl_probe 第 6 次');
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error, 'rate_limited');
    assert.equal(res.json.message, '尝试次数过多，请稍后再试');
    assert.ok(Number.isInteger(res.json.retryAfter) && res.json.retryAfter >= 1 && res.json.retryAfter <= 900);
    assert.equal(res.headers.get('retry-after'), String(res.json.retryAfter));

    for (let i = 0; i < 4; i += 1) {
      res = await request('/api/auth/login', { method: 'POST', body: { username: 'dave', password: secrets.wrong } });
      expectStatus(res, 401, `dave 失败 #${i + 1}`);
    }
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'dave', password: secrets.dave } });
    expectStatus(res, 200, 'dave 正确密码登录应清除失败计数');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'dave', password: secrets.wrong } });
    expectStatus(res, 401, 'dave 清除后再次失败应重新计数');
    assert.equal(res.json.error, 'invalid_credentials');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'dave', password: secrets.dave } });
    expectStatus(res, 200, 'dave 再次成功并清除失败记录');

    /* 11. 登出：撤销当前会话、清 Cookie、幂等 */
    res = await request('/api/auth/logout', { method: 'POST', cookie: daveCookie });
    expectStatus(res, 200, 'dave 登出');
    assert.deepEqual(res.json, { ok: true });
    const cleared = res.setCookies.find((item) => item.startsWith('pt_session='));
    assert.match(cleared, /pt_session=;/);
    assert.match(cleared, /Max-Age=0/);
    res = await request('/api/auth/me', { cookie: daveCookie });
    expectStatus(res, 401, '登出后 me');
    res = await request('/api/auth/logout', { method: 'POST' });
    expectStatus(res, 200, '未登录登出仍 200');
    assert.deepEqual(res.json, { ok: true });

    /* 12. 管理员改自己密码：撤销全部会话（含当前），新密码重新登录并改回 */
    res = await request(`/api/admin/users/${admin.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { password: secrets.adminNew },
    });
    expectStatus(res, 200, '管理员重置自己密码');
    assert.equal(res.json.user.mustChangePassword, true);
    res = await request('/api/auth/me', { cookie: adminCookie });
    expectStatus(res, 401, '管理员改密后旧会话撤销');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'admin', password: secrets.adminInitial } });
    expectStatus(res, 401, '管理员旧密码失效');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'admin', password: secrets.adminNew } });
    expectStatus(res, 200, '管理员新密码登录');
    assert.equal(res.json.user.mustChangePassword, true);
    const adminCookie2 = extractCookie(res);
    res = await request('/api/auth/change-password', {
      method: 'POST',
      cookie: adminCookie2,
      body: { currentPassword: secrets.adminNew, newPassword: secrets.adminInitial },
    });
    expectStatus(res, 200, '管理员通过改密清除 mustChangePassword');
    assert.equal(res.json.user.mustChangePassword, false);
    res = await request('/api/admin/users', { cookie: adminCookie2 });
    expectStatus(res, 200, '改密后当前管理员会话保留');

    /* 13. IP 维度限流（放到最后，避免影响前面的正常登录） */
    let ipLimited = false;
    for (let i = 0; i < 40 && !ipLimited; i += 1) {
      res = await request('/api/auth/login', { method: 'POST', body: { username: `ip_probe_${i}`, password: secrets.wrong } });
      if (res.status === 429) {
        ipLimited = true;
        assert.equal(res.json.error, 'rate_limited');
        assert.equal(res.json.message, '尝试次数过多，请稍后再试');
        assert.ok(Number.isInteger(res.json.retryAfter) && res.json.retryAfter >= 1 && res.json.retryAfter <= 900);
        assert.equal(res.headers.get('retry-after'), String(res.json.retryAfter));
      } else {
        assert.equal(res.status, 401, `ip_probe_${i} 应为 401 或 429，实际 ${res.status}（${res.json?.error ?? 'n/a'}）`);
        assert.equal(res.json.error, 'invalid_credentials');
      }
    }
    assert.equal(ipLimited, true, '应在有限次失败后触发 IP 维度 429');
    res = await request('/api/auth/login', { method: 'POST', body: { username: 'admin', password: secrets.adminInitial } });
    expectStatus(res, 429, 'IP 限流后正确密码也应 429');
    assert.equal(res.json.error, 'rate_limited');
    assert.ok(Number.isInteger(res.json.retryAfter) && res.json.retryAfter >= 1 && res.json.retryAfter <= 900);
    res = await request('/api/auth/me', { cookie: adminCookie2 });
    expectStatus(res, 200, '限流只影响登录，不影响已有会话');
  } catch (error) {
    const tail = logs.text.split('\n').slice(-20).join('\n');
    if (error && typeof error.message === 'string') error.message += `\n--- wrangler 日志尾部 ---\n${tail}`;
    throw error;
  } finally {
    await stopChild(child);
    await rm(persistDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
