// HTTP 响应、JSON 请求体读取、Cookie、Origin 与安全头的公共工具。

export const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';
export const MAX_JSON_BODY_BYTES = 8 * 1024;

const BASE_SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});
const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

// 带 HTTP 状态码、机器可读错误码与可选响应头/附加字段的业务错误。
export class HttpError extends Error {
  constructor(status, code, message, options = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.extra = options.extra || null;
    this.headers = options.headers || null;
  }
}

// 判断请求是否为 HTTPS：先看 URL 协议，再看 x-forwarded-proto 首项。
export function isHttpsRequest(request) {
  try {
    if (new URL(request.url).protocol === 'https:') return true;
  } catch {
    // 忽略无法解析的 URL，继续看转发头
  }
  const forwarded = request.headers.get('x-forwarded-proto');
  return typeof forwarded === 'string' && forwarded.split(',')[0].trim().toLowerCase() === 'https';
}

// 返回附加基础安全头的新 Response；HTTPS 请求额外加 HSTS，noStore 为真时加 no-store。
export function applySecurityHeaders(response, request, { noStore = false } = {}) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) headers.set(name, value);
  if (isHttpsRequest(request)) headers.set('Strict-Transport-Security', HSTS_VALUE);
  if (noStore) headers.set('Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// 构造 JSON 响应：强制 application/json 与 no-store，并附基础安全头。
export function jsonResponse(status, payload, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Content-Type', JSON_CONTENT_TYPE);
  headers.set('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) headers.set(name, value);
  return new Response(JSON.stringify(payload), { status, headers });
}

// 构造统一错误响应 { ok:false, error, message }；options.extra 合并进顶层，options.headers 透传。
export function errorResponse(status, error, message, options = {}) {
  const payload = { ok: false, error, message };
  if (options.extra && typeof options.extra === 'object') Object.assign(payload, options.extra);
  return jsonResponse(status, payload, { headers: options.headers });
}

// 构造空响应体的重定向响应，默认 no-store。
export function redirectResponse(location, status = 302, headers = {}) {
  return new Response(null, {
    status,
    headers: { Location: location, 'Cache-Control': 'no-store', ...headers },
  });
}

async function readBodyBytes(request, maxBytes) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // 取消失败不影响 413 响应
        }
        throw new HttpError(413, 'payload_too_large', '请求体过大');
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 已释放
    }
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

// 状态写操作的来源校验：origin 头存在时必须同源；无 origin 时拒绝跨站 fetch 元数据。
// 校验失败抛 HttpError 403 forbidden_origin。
export function assertSameOrigin(request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin !== null) {
    let originUrl;
    try {
      originUrl = new URL(origin);
    } catch {
      throw new HttpError(403, 'forbidden_origin', '请求来源校验失败');
    }
    if (origin === 'null' || originUrl.origin !== url.origin) {
      throw new HttpError(403, 'forbidden_origin', '请求来源校验失败');
    }
    return;
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    throw new HttpError(403, 'forbidden_origin', '请求来源校验失败');
  }
}

// 读取 JSON 对象请求体：要求 application/json，限制大小；非法输入分别抛 HttpError 415/413/400。
export async function readJsonBody(request, { maxBytes = MAX_JSON_BODY_BYTES } = {}) {
  const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new HttpError(415, 'unsupported_media_type', '请求体必须为 application/json');
  }
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HttpError(413, 'payload_too_large', '请求体过大');
  }
  const bytes = await readBodyBytes(request, maxBytes);
  if (bytes.byteLength === 0) throw new HttpError(400, 'invalid_json', '请求体不是合法的 JSON');
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, 'invalid_json', '请求体不是合法的 JSON');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', '请求体不是合法的 JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'invalid_input', '请求体必须为 JSON 对象');
  }
  return parsed;
}

// 解析 Cookie 请求头为对象；同名 cookie 取首个，非法编码值按原样保留。
export function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string' || header.length === 0) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name || Object.prototype.hasOwnProperty.call(out, name)) continue;
    let value = part.slice(index + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

// 序列化 Set-Cookie 值；默认 HttpOnly、SameSite=Lax、Path=/，secure 按传入值。
export function serializeCookie(name, value, options = {}) {
  const { maxAge, secure = false, httpOnly = true, sameSite = 'Lax', path = '/' } = options;
  const parts = [`${name}=${value}`];
  if (httpOnly) parts.push('HttpOnly');
  parts.push(`SameSite=${sameSite}`);
  parts.push(`Path=${path}`);
  if (typeof maxAge === 'number' && Number.isFinite(maxAge)) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

// 取客户端 IP：优先 cf-connecting-ip，其次 x-forwarded-for 首项，均无则 127.0.0.1；截断到 64 字符。
export function getClientIp(request) {
  const cf = request.headers.get('cf-connecting-ip');
  if (typeof cf === 'string' && cf.trim()) return cf.trim().slice(0, 64);
  const forwarded = request.headers.get('x-forwarded-for');
  if (typeof forwarded === 'string' && forwarded.split(',')[0].trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return '127.0.0.1';
}
