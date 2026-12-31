// 路径分类与登录后跳转的纯函数（Node 测试可直接导入）。
// 公开路径判定、导航判定与 next 跳转路径收束。

const STATIC_PUBLIC_PATHS = new Set([
  '/login',
  '/login.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/sw.js',
]);

// 公开路径：登录页、认证 API、PWA 必需资源；其余路径一律需要有效会话。
// @param {string} pathname
// @returns {boolean}
export function isPublicPath(pathname) {
  if (typeof pathname !== 'string' || pathname.length === 0) return false;
  if (STATIC_PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/icons/')) return true;
  if (pathname.startsWith('/api/auth/')) return true;
  return false;
}

// 普通页面导航：根路径、index.html 或无扩展名的路径（/toolbox、/toolbox/、/a/b）。
// @param {string} pathname
// @returns {boolean}
export function isNavigationPath(pathname) {
  if (typeof pathname !== 'string' || pathname.length === 0) return false;
  if (pathname === '/' || pathname === '/index.html') return true;
  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
  return lastSegment === '' || !lastSegment.includes('.');
}

// 把任意字符串收束成站内相对路径，供 /login.html?next= 使用；规避 //evil.com 与反斜杠。
// @param {string} raw
// @returns {string} 以 / 开头的站内路径，非法输入回落到 '/'
export function sanitizeNextPath(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return '/';
  let value = raw.length > 2048 ? raw.slice(0, 2048) : raw;
  value = value.replace(/\\/g, '/').replace(/[\u0000-\u001f\u007f]/g, '');
  value = value.replace(/^\/+/, '/');
  if (!value.startsWith('/')) value = '/' + value;
  value = value.replace(/^\/+/, '/');
  return value.length === 0 ? '/' : value;
}
