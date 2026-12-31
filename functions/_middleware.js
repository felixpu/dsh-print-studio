// 全站门禁中间件：公开路径放行；其余路径必须持有有效会话。
// 未登录：/api/* 返回 401 JSON；页面导航 302 到 /login.html?next=...；静态资源 401（不返回登录 HTML）。
// 已登录时把 user / session / auth 写入 context.data 供下游复用；所有响应统一附加安全头。

import { applySecurityHeaders, errorResponse, HttpError, redirectResponse } from './_lib/http.js';
import { getReadyDb } from './_lib/db.js';
import { authenticateRequest } from './_lib/session.js';
import { isNavigationPath, isPublicPath, sanitizeNextPath } from './_lib/paths.js';

// 判断路径是否属于 /api 命名空间。
function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

// Pages Functions 中间件入口：先走门禁逻辑，再把 HttpError 转为统一错误响应并附加安全头。
export async function onRequest(context) {
  const { request } = context;
  let response;
  try {
    response = await handleRequest(context);
  } catch (error) {
    if (error instanceof HttpError) {
      response = errorResponse(error.status, error.code, error.message, {
        extra: error.extra,
        headers: error.headers,
      });
    } else {
      console.error('[auth] middleware unexpected error:', error && error.name, error && error.message);
      response = errorResponse(500, 'server_error', '服务器内部错误');
    }
  }
  const url = new URL(request.url);
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const noStore = isApiPath(url.pathname) || contentType.includes('text/html');
  return applySecurityHeaders(response, request, { noStore });
}

// 门禁主逻辑：缺库即 500，公开路径放行，其余要求有效会话；通过后写入 context.data。
async function handleRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // 数据库绑定缺失 / 初始化失败：统一 500 JSON，不暴露内部错误。
  const db = await getReadyDb(env);

  // /api/auth/* 由各端点自行校验（status/setup/login/logout 公开；me/change-password/admin 自校验）。
  // Pages 默认把 /login.html 308 到 clean URL /login，因此两者都公开放行，避免重定向循环。
  if (isPublicPath(pathname)) {
    return context.next();
  }

  const auth = await authenticateRequest(db, request);
  if (!auth) {
    if (isApiPath(pathname)) {
      return errorResponse(401, 'unauthenticated', '请先登录');
    }
    if ((method === 'GET' || method === 'HEAD') && isNavigationPath(pathname)) {
      const next = encodeURIComponent(sanitizeNextPath(pathname + url.search));
      return redirectResponse('/login.html?next=' + next, 302);
    }
    return errorResponse(401, 'unauthenticated', '请先登录');
  }

  context.data = context.data || {};
  context.data.user = auth.user;
  context.data.session = { tokenHash: auth.tokenHash, expiresAt: auth.expiresAt };
  context.data.auth = auth;
  return context.next();
}
