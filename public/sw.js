/*
 * dsh-print-studio 独立静态版 Service Worker 模板。
 * 由 scripts/build-web.mjs 注入版本号后输出为 site/sw.js；请勿直接部署本模板。
 *
 * 缓存策略：
 * - 缓存名含站点版本号：发版时提升 package.json version，新 SW 安装即写入新缓存；
 * - install：以 no-cache 语义（cache: 'reload'）预缓存页面壳、JS、manifest 与图标；
 * - activate：清理所有旧版本缓存并立即接管页面（skipWaiting + clients.claim）；
 * - 导航请求：网络优先（在线总是拿最新 index.html），失败回退到预缓存 index.html；
 * - 其他同源 GET：缓存优先（命中直接返回，未命中请求网络并回填）；
 * - 只处理同源 http(s) GET；blob:（含 PDF.js worker Blob）、chrome-extension:、跨源请求不拦截、不缓存。
 */
const VERSION = '__VERSION__';
const CACHE_PREFIX = 'dsh-print-studio-static-';
const CACHE_NAME = `${CACHE_PREFIX}v${VERSION}`;

// 相对 URL 以 SW 所在目录（scope './'）为基准解析，站点可挂在任意子路径。
const INDEX_URL = './index.html';
const PRECACHE_URLS = [
  './',
  './index.html',
  './assets/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/favicon.ico',
];

const SW_PATH = new URL('./sw.js', self.location.href).pathname;
const API_PREFIX = new URL('./api/', self.location.href).pathname;
const SCOPE_PATH = new URL('./', self.location.href).pathname;
const INDEX_PATH = new URL('./index.html', self.location.href).pathname;

function isCacheable(response) {
  return !!response
    && response.ok
    && !response.redirected
    && (response.type === 'basic' || response.type === 'default');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' 绕过 HTTP 缓存，确保新版本缓存里拿到的是刚部署的 app.js。
      await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function handleNavigate(request) {
  const cache = await caches.open(CACHE_NAME);
  const requestedUrl = new URL(request.url);
  const wantsAppShell = requestedUrl.pathname === SCOPE_PATH || requestedUrl.pathname === INDEX_PATH;
  try {
    const response = await fetch(request);
    if (wantsAppShell && isCacheable(response)) {
      const copy = response.clone();
      cache.put(INDEX_URL, copy).catch(() => {});
    }
    return response;
  } catch (error) {
    // 离线（或网络失败）：回退到预缓存的页面壳；任何 ?lang= 等查询串都复用同一份 index.html。
    // 登录页导航不回退应用壳，避免未登录或会话过期时绕过认证。
    if (!wantsAppShell) throw error;
    const cached = (await cache.match(INDEX_URL)) || (await cache.match('./'));
    if (cached) return cached;
    throw error;
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      const copy = response.clone();
      cache.put(request, copy).catch(() => {});
    }
    return response;
  } catch (error) {
    // 离线时对带查询串的同路径资源（如版本探测）放宽匹配一次。
    const loose = await cache.match(request, { ignoreSearch: true });
    if (loose) return loose;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // 只接管同源 http(s)。blob:、chrome-extension:、data: 与跨源请求全部交给浏览器默认处理，
  // PDF.js worker 通过 Blob URL 创建，因此永远不会进入缓存。
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.pathname === SW_PATH) return; // SW 脚本自身永远走网络，避免缓存旧 worker
  if (url.pathname.startsWith(API_PREFIX)) return; // 认证/账号 API 永不缓存，始终以服务器响应为准

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }
  event.respondWith(handleAsset(request));
});
