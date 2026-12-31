// 基于 Web Crypto 的密码凭证哈希与令牌工具，Node（>=20）与 workerd 通用。
// 只使用平台标准 crypto.getRandomValues / crypto.subtle，不自行实现密码学算法。
//
// 客户端预派生（KDF）：
//   前端：secret = base64url_nopad(PBKDF2-SHA256(UTF8(password), UTF8("print-toolbox:v1:" + username.trim().toLowerCase()), 210000, 32B))
//   服务端：只接收并校验 43 位 [A-Za-z0-9_-] secret，存 base64(SHA-256(saltBytes || UTF8(secret)))，salt 16B 随机。
//   服务端不执行 PBKDF2，只接受派生 secret；不兼容 PBKDF2 历史哈希格式。

export const AUTH_SECRET_LENGTH = 43;
export const AUTH_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const AUTH_SECRET_ERROR_MESSAGE = '密码凭证格式不正确，请刷新页面后重试';
export const AUTH_SECRET_KEY_BYTES = 32;
export const PASSWORD_SALT_BYTES = 16;
export const SHA256_SALTED_ALGO = 'sha256-salted-v1';
export const SESSION_TOKEN_BYTES = 32;

const textEncoder = new TextEncoder();

// 判断值是否为 43 位 [A-Za-z0-9_-] 的客户端派生 secret。
export function isValidAuthSecret(value) {
  return typeof value === 'string' && AUTH_SECRET_PATTERN.test(value);
}

export function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(input) {
  if (typeof input !== 'string' || input.length === 0) throw new Error('invalid base64');
  const binary = atob(input);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// 恒时比较两个等长字节数组（长度不同或非 Uint8Array 直接返回 false）。
export function timingSafeEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sha256Bytes(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

// 服务端快速哈希：SHA-256(saltBytes || UTF8(secret))，每次生成 16B 随机盐。
// @param {string} secret 43 位合法 auth secret；不合法抛 TypeError。
// @returns {Promise<{hash: string, salt: string, iterations: number, algo: string}>}
export async function hashSecret(secret) {
  if (!isValidAuthSecret(secret)) throw new TypeError('invalid auth secret');
  const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
  const secretBytes = textEncoder.encode(secret);
  const material = new Uint8Array(salt.length + secretBytes.length);
  material.set(salt, 0);
  material.set(secretBytes, salt.length);
  const digest = await sha256Bytes(material);
  return {
    hash: bytesToBase64(digest),
    salt: bytesToBase64(salt),
    iterations: 0,
    algo: SHA256_SALTED_ALGO,
  };
}

// 以恒时比较校验 secret；算法/迭代数/盐长/哈希长/secret 格式任一不符都返回 false（失败关闭）。
// @param {string} secret 43 位 auth secret
// @param {{hash: string, salt: string, iterations: number, algo: string} | null} record
// @returns {Promise<boolean>}
export async function verifySecret(secret, record) {
  try {
    if (!isValidAuthSecret(secret) || !record) return false;
    if (record.algo !== SHA256_SALTED_ALGO) return false;
    if (Number(record.iterations) !== 0) return false;
    if (typeof record.hash !== 'string' || typeof record.salt !== 'string') return false;
    const salt = base64ToBytes(record.salt);
    const expected = base64ToBytes(record.hash);
    if (salt.length !== PASSWORD_SALT_BYTES || expected.length !== AUTH_SECRET_KEY_BYTES) return false;
    const secretBytes = textEncoder.encode(secret);
    const material = new Uint8Array(salt.length + secretBytes.length);
    material.set(salt, 0);
    material.set(secretBytes, salt.length);
    const actual = await sha256Bytes(material);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

const DUMMY_RECORD = Object.freeze({
  hash: bytesToBase64(new Uint8Array(AUTH_SECRET_KEY_BYTES)),
  salt: bytesToBase64(new Uint8Array(PASSWORD_SALT_BYTES)),
  iterations: 0,
  algo: SHA256_SALTED_ALGO,
});

// 未知用户名时执行一次等价的 SHA-256(salt || secret) + 恒时比较，减轻账号枚举的时序差异；结果恒为 false。
// @param {string} secret
export async function verifyDummySecret(secret) {
  await verifySecret(secret, DUMMY_RECORD);
  return false;
}

// 生成 base64url 无 padding 的随机会话 token，默认 32 字节（43 字符）。
export function generateSessionToken(byteLength = SESSION_TOKEN_BYTES) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

// 计算字符串或字节数组的 SHA-256，返回小写十六进制。
export async function sha256Hex(value) {
  const data = typeof value === 'string' ? textEncoder.encode(value) : value;
  const bytes = await sha256Bytes(data);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

// 生成带 u_ 前缀的 16 字节随机用户 id。
export function generateUserId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, '0');
  return 'u_' + hex;
}