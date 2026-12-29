import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import {
  AUTH_KDF_ALGORITHM,
  AUTH_KDF_HASH,
  AUTH_KDF_ITERATIONS,
  AUTH_KDF_KEY_LENGTH_BITS,
  AUTH_KDF_KEY_LENGTH_BYTES,
  AUTH_KDF_SALT_PREFIX,
  AUTH_SECRET_ALPHABET,
  AUTH_SECRET_LENGTH,
  deriveAuthSecret,
  encodeBase64UrlNoPad,
  normalizeAuthUsername,
} from '../src/standalone/passwordKdf.js';
import {
  changeAccountPassword,
  createAdminUser,
  loginAccount,
  resetAdminUserPassword,
  setupAdmin,
  updateAdminUser,
} from '../src/standalone/authClient.js';

function referenceSecret(password, username) {
  const salt = `${AUTH_KDF_SALT_PREFIX}${String(username).trim().toLowerCase()}`;
  return pbkdf2Sync(password, salt, AUTH_KDF_ITERATIONS, AUTH_KDF_KEY_LENGTH_BYTES, 'sha256').toString('base64url');
}

function withGlobal(name, descriptor, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, descriptor);
  try {
    return fn();
  } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

test('KDF 常量与算法口径固定', () => {
  assert.equal(AUTH_KDF_ALGORITHM, 'PBKDF2-SHA256');
  assert.equal(AUTH_KDF_ITERATIONS, 210000);
  assert.equal(AUTH_KDF_HASH, 'SHA-256');
  assert.equal(AUTH_KDF_KEY_LENGTH_BYTES, 32);
  assert.equal(AUTH_KDF_KEY_LENGTH_BITS, 256);
  assert.equal(AUTH_KDF_SALT_PREFIX, 'print-toolbox:v1:');
  assert.equal(AUTH_SECRET_LENGTH, 43);
  assert.equal(AUTH_SECRET_ALPHABET, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_');
  assert.equal(normalizeAuthUsername('  Alice.User '), 'alice.user');
  assert.equal(normalizeAuthUsername(null), '');
});

test('base64url 无 padding 编码与 Node Buffer 一致', () => {
  const alphabet = /^[A-Za-z0-9_-]*$/;
  for (const length of [0, 1, 2, 3, 4, 31, 32, 43, 64]) {
    const bytes = new Uint8Array(length).map((_, index) => (index * 37 + 11) & 0xff);
    const expected = Buffer.from(bytes).toString('base64url');
    const actual = encodeBase64UrlNoPad(bytes);
    assert.equal(actual, expected, `length=${length}`);
    assert.equal(actual.includes('='), false);
    assert.ok(alphabet.test(actual));
  }
});

test('deriveAuthSecret：确定性、固定 43 字符、与独立 PBKDF2 参考一致', async () => {
  const password = 'CorrectHorseBattery99!测试';
  const secretA = await deriveAuthSecret(password, 'Alice');
  const secretB = await deriveAuthSecret(password, 'Alice');
  assert.equal(secretA, secretB);
  assert.equal(secretA.length, AUTH_SECRET_LENGTH);
  assert.match(secretA, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(secretA, referenceSecret(password, 'Alice'));
});

test('deriveAuthSecret：用户名 trim+lower 规范化；密码不 trim；不同输入不同 secret', async () => {
  const normalized = await deriveAuthSecret('Passw0rd!测试', '  Alice.User  ');
  const lower = await deriveAuthSecret('Passw0rd!测试', 'alice.user');
  const upper = await deriveAuthSecret('Passw0rd!测试', 'ALICE.USER');
  assert.equal(normalized, lower);
  assert.equal(lower, upper);
  assert.equal(lower, referenceSecret('Passw0rd!测试', '  Alice.User  '));

  const otherUser = await deriveAuthSecret('Passw0rd!测试', 'alice.user2');
  const otherPassword = await deriveAuthSecret('Passw0rd!测试 ', 'alice.user');
  const spacedPassword = await deriveAuthSecret(' Passw0rd!测试', 'alice.user');
  assert.notEqual(lower, otherUser);
  assert.notEqual(lower, otherPassword);
  assert.notEqual(lower, spacedPassword);
  assert.notEqual(otherPassword, spacedPassword);
});

test('deriveAuthSecret：crypto.subtle 不可用时抛出可读 Error（不降级/不绕过）', async () => {
  await withGlobal('crypto', { configurable: true, writable: true, value: undefined }, async () => {
    await assert.rejects(
      () => deriveAuthSecret('Passw0rd!', 'alice'),
      (error) => error && error.code === 'kdf_unavailable' && /WebCrypto/.test(error.message),
    );
  });
  await withGlobal('crypto', { configurable: true, writable: true, value: {} }, async () => {
    await assert.rejects(
      () => deriveAuthSecret('Passw0rd!', 'alice'),
      (error) => error && error.code === 'kdf_unavailable' && /WebCrypto/.test(error.message),
    );
  });
});

test('authClient：所有发密码接口都先派生 secret，请求体不含明文密码', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({
      url,
      method: init && init.method,
      credentials: init && init.credentials,
      cache: init && init.cache,
      body: init && init.body ? JSON.parse(init.body) : null,
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        user: { id: 'u1', username: 'Alice', role: 'user', tools: ['layout'] },
        expiresAt: Date.now() + 3600000,
        users: [],
      }),
    };
  };
  try {
    const currentPlain = 'CurrentPass123!';
    const newPlain = 'NewPass456!xyz';
    const setupPlain = 'SetupPass789!abc';
    const createPlain = 'CreatePass321!def';
    const resetPlain = 'ResetPass654!ghi';
    const loginPlain = 'LoginPass987!jkl';

    await setupAdmin({ username: 'Admin', displayName: '管理员', password: setupPlain });
    await loginAccount({ username: ' Alice ', password: loginPlain });
    await createAdminUser({ username: 'Bob.User', displayName: 'Bob', password: createPlain, role: 'user', tools: ['payment'] });
    await resetAdminUserPassword('user-1', 'Bob.User', resetPlain);
    await changeAccountPassword({ username: 'Alice', currentPassword: currentPlain, newPassword: newPlain });
    await updateAdminUser('user-1', { displayName: 'Bob', disabled: true });

    assert.equal(calls.length, 6);
    for (const call of calls) {
      assert.equal(call.credentials, 'same-origin');
      assert.equal(call.cache, 'no-store');
    }
    assert.equal(calls[0].url, '/api/auth/setup');
    assert.equal(calls[0].body.username, 'Admin');
    assert.equal(calls[0].body.displayName, '管理员');
    assert.equal(calls[0].body.password, referenceSecret(setupPlain, 'Admin'));

    assert.equal(calls[1].url, '/api/auth/login');
    assert.equal(calls[1].body.username, 'Alice');
    assert.equal(calls[1].body.password, referenceSecret(loginPlain, 'Alice'));

    assert.equal(calls[2].url, '/api/admin/users');
    assert.equal(calls[2].method, 'POST');
    assert.equal(calls[2].body.password, referenceSecret(createPlain, 'Bob.User'));
    assert.equal(calls[2].body.username, 'Bob.User');
    assert.deepEqual(calls[2].body.tools, ['payment']);

    assert.equal(calls[3].url, '/api/admin/users/user-1');
    assert.equal(calls[3].method, 'PATCH');
    assert.equal(calls[3].body.password, referenceSecret(resetPlain, 'Bob.User'));

    assert.equal(calls[4].url, '/api/auth/change-password');
    assert.equal(calls[4].body.currentPassword, referenceSecret(currentPlain, 'Alice'));
    assert.equal(calls[4].body.newPassword, referenceSecret(newPlain, 'Alice'));
    assert.notEqual(calls[4].body.currentPassword, calls[4].body.newPassword);

    assert.equal(calls[5].url, '/api/admin/users/user-1');
    assert.equal(calls[5].body.displayName, 'Bob');
    assert.equal(calls[5].body.disabled, true);
    assert.equal('password' in calls[5].body, false);

    const serialized = JSON.stringify(calls);
    for (const plain of [currentPlain, newPlain, setupPlain, createPlain, resetPlain, loginPlain]) {
      assert.equal(serialized.includes(plain), false, '请求体不能出现明文密码');
    }
    assert.ok(!serialized.includes('Passw0rd'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('authClient：updateAdminUser 拒绝直接携带明文密码，changePassword 缺用户名不提交', async () => {
  assert.throws(
    () => updateAdminUser('user-1', { password: 'Plain123456!' }),
    (error) => error && error.code === 'invalid_usage',
  );
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('should not fetch');
  };
  try {
    await assert.rejects(
      () => changeAccountPassword({ currentPassword: 'OldPass123!', newPassword: 'NewPass456!' }),
      (error) => error && error.code === 'kdf_username_missing',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(fetchCalled, false);
});

test('login.html 内联 KDF 与 passwordKdf.js 算法/输出完全一致，且不在请求体发送明文密码', async () => {
  const html = fs.readFileSync(new URL('../public/login.html', import.meta.url), 'utf8');
  assert.ok(html.includes("var KDF_ITERATIONS = 210000;"));
  assert.ok(html.includes("var KDF_SALT_PREFIX = 'print-toolbox:v1:';"));
  assert.ok(html.includes("hash: 'SHA-256'"));
  assert.ok(html.includes(".trim().toLowerCase()"));
  assert.ok(html.includes('cryptoApi.subtle.importKey'));
  assert.ok(html.includes('cryptoApi.subtle.deriveBits'));
  assert.ok(html.includes('secret.length !== 43'));
  assert.ok(html.includes('password: setupSecret'));
  assert.ok(html.includes('password: loginSecret'));
  assert.ok(!/password:\s*password\b/.test(html), '登录页请求体不能直接发送明文密码');
  assert.ok(html.includes('KDF_UNAVAILABLE'));

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const script = scriptMatch[1];
  const start = script.indexOf('      var KDF_ITERATIONS = 210000;');
  const isKdfStart = script.indexOf('      function isKdfError(err) {', start);
  assert.ok(start >= 0 && isKdfStart > start);
  const blockEnd = script.indexOf('\n\n', isKdfStart);
  const snippet = script.slice(start, blockEnd > 0 ? blockEnd : isKdfStart + 160);
  assert.ok(snippet.includes('function isKdfError(err)'));

  const context = vm.createContext({
    window: { crypto: globalThis.crypto },
    crypto: globalThis.crypto,
    TextEncoder,
    Uint8Array,
    Promise,
    Error,
    String,
    Boolean,
  });
  vm.runInContext(`${snippet}\nglobalThis.__inlineDerive = deriveAuthSecret;`, context);

  // 同一个密码/用户名在 Node 内联实现与模块实现输出必须逐字符一致
  for (const [password, username] of [
    ['Passw0rd!测试', '  Alice.User  '],
    ['another-long-password-123', 'admin'],
    ['密码密码密码123456', 'bob'],
  ]) {
    const inlineSecret = await context.__inlineDerive(password, username);
    const moduleSecret = await deriveAuthSecret(password, username);
    assert.equal(inlineSecret, moduleSecret);
    assert.equal(inlineSecret.length, 43);
    assert.equal(inlineSecret, referenceSecret(password, username));
  }

  // 内联实现遇到 crypto.subtle 不可用也抛 KDF_UNAVAILABLE，不降级
  const broken = vm.createContext({
    window: { crypto: {} },
    crypto: {},
    TextEncoder,
    Uint8Array,
    Promise,
    Error,
    String,
    Boolean,
  });
  vm.runInContext(`${snippet}\nglobalThis.__inlineDerive = deriveAuthSecret;`, broken);
  await assert.rejects(
    () => broken.__inlineDerive('Passw0rd!', 'alice'),
    (error) => error && error.message === 'KDF_UNAVAILABLE',
  );
});