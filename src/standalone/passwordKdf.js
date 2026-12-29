/**
 * 打印工具箱 · 客户端密码预派生（与服务端及登录页内联脚本统一口径）。
 *
 * 算法（必须与 public/login.html 内联实现、后端校验完全一致）：
 *   secret = base64url_nopad(
 *     PBKDF2-HMAC-SHA256(
 *       password = UTF-8(明文密码)                    // 不做 trim，不做任何其他变换
 *       salt     = UTF-8("print-toolbox:v1:" + username.trim().toLowerCase())
 *       iterations = 210000
 *       dkLen      = 32 bytes (256 bits)
 *     )
 *   )
 *
 * 输出：固定 43 个字符，字符集 [A-Za-z0-9_-]（无 "=" padding）。
 * 服务端只接收该派生 secret（字段名仍为 password / currentPassword / newPassword），
 * 不再对明文跑高迭代 PBKDF2；明文密码与派生 secret 都不会写入日志或任何存储。
 */

export const AUTH_KDF_ALGORITHM = 'PBKDF2-SHA256';
export const AUTH_KDF_ITERATIONS = 210000;
export const AUTH_KDF_HASH = 'SHA-256';
export const AUTH_KDF_KEY_LENGTH_BYTES = 32;
export const AUTH_KDF_KEY_LENGTH_BITS = 256;
export const AUTH_KDF_SALT_PREFIX = 'print-toolbox:v1:';
export const AUTH_SECRET_LENGTH = 43;
export const AUTH_SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** 用户名规范化：trim + 小写（用于盐字符串；密码本身不 trim）。 */
export function normalizeAuthUsername(username) {
  if (username === null || username === undefined) return '';
  return String(username).trim().toLowerCase();
}

/** 32 字节等任意字节数组 → base64url（无 padding），字符集 A-Z a-z 0-9 - _。 */
export function encodeBase64UrlNoPad(bytes) {
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let output = '';
  for (let index = 0; index < source.length; index += 3) {
    const first = source[index];
    const second = index + 1 < source.length ? source[index + 1] : 0;
    const third = index + 2 < source.length ? source[index + 2] : 0;
    output += AUTH_SECRET_ALPHABET[first >> 2];
    output += AUTH_SECRET_ALPHABET[((first & 0x03) << 4) | (second >> 4)];
    if (index + 1 < source.length) {
      output += AUTH_SECRET_ALPHABET[((second & 0x0f) << 2) | (third >> 6)];
    }
    if (index + 2 < source.length) {
      output += AUTH_SECRET_ALPHABET[third & 0x3f];
    }
  }
  return output;
}

function kdfError(code, message, cause) {
  const error = new Error(message);
  error.name = 'AuthKdfError';
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

function resolveCrypto() {
  let cryptoApi = null;
  try {
    cryptoApi = globalThis.crypto;
  } catch (cause) {
    throw kdfError('kdf_unavailable', '当前浏览器环境不支持安全密码派生（WebCrypto 不可用），请使用 HTTPS 或现代浏览器后重试。', cause);
  }
  if (
    !cryptoApi
    || !cryptoApi.subtle
    || typeof cryptoApi.subtle.importKey !== 'function'
    || typeof cryptoApi.subtle.deriveBits !== 'function'
  ) {
    throw kdfError('kdf_unavailable', '当前浏览器环境不支持安全密码派生（WebCrypto 不可用），请使用 HTTPS 或现代浏览器后重试。');
  }
  return cryptoApi;
}

/**
 * 派生登录/改密用 auth secret。
 * @param {string} password 明文密码（不 trim）
 * @param {string} username 用户名（内部 trim + 小写作盐）
 * @returns {Promise<string>} 43 字符 base64url（无 padding）
 */
export async function deriveAuthSecret(password, username) {
  const cryptoApi = resolveCrypto();
  if (typeof TextEncoder === 'undefined') {
    throw kdfError('kdf_unavailable', '当前浏览器环境不支持安全密码派生（缺少 TextEncoder），请使用 HTTPS 或现代浏览器后重试。');
  }
  try {
    const encoder = new TextEncoder();
    const normalizedUsername = normalizeAuthUsername(username);
    const passwordText = password === null || password === undefined ? '' : String(password);
    const key = await cryptoApi.subtle.importKey(
      'raw',
      encoder.encode(passwordText),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await cryptoApi.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: encoder.encode(`${AUTH_KDF_SALT_PREFIX}${normalizedUsername}`),
        iterations: AUTH_KDF_ITERATIONS,
        hash: AUTH_KDF_HASH,
      },
      key,
      AUTH_KDF_KEY_LENGTH_BITS,
    );
    const secret = encodeBase64UrlNoPad(new Uint8Array(bits));
    if (secret.length !== AUTH_SECRET_LENGTH) {
      throw kdfError('kdf_failed', '密码安全派生结果异常，请重试。');
    }
    return secret;
  } catch (cause) {
    if (cause && cause.name === 'AuthKdfError') throw cause;
    throw kdfError('kdf_failed', '密码安全派生失败，请重试或更换浏览器。', cause);
  }
}