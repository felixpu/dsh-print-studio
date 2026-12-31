/**
 * dsh-print-studio 独立静态版入口（打印工具箱 / PWA）。
 *
 * 启动顺序：
 * 1. 先显示「正在验证登录…」占位，不渲染任何工具；
 * 2. GET /api/auth/me（同源 cookie）：
 *    - 200 → 设置账号隔离 scope、缓存非敏感 profile、渲染 Toolbox；之后才注册 SW / 安装入口；
 *    - 401 → 立即跳 /login.html?next=<当前站内路径>；清除离线 profile；
 *    - 仅网络异常时，允许使用 12h 内在线校验过的非敏感 profile 离线进入（不刷新校验时间）；
 *    - 5xx/404/403/无效响应等 → fail-closed 显示「登录服务暂不可用」+ 重试，不用缓存绕过。
 * 3. 保留原有 Service Worker 注册、beforeinstallprompt、账号菜单里的「安装到桌面」入口与 ?lang=en 处理。
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import Toolbox from './Toolbox.jsx';
import {
  AuthApiError,
  authErrorMessage,
  clearCachedAuthProfile,
  clearSessionScope,
  getAuthMe,
  loadOfflineAuthUser,
  normalizeUser,
  saveCachedAuthProfile,
  setSessionScope,
} from './authClient.js';

const LANG = resolveLang();

const BOOT_TEXT = {
  zh: {
    verifying: '正在验证登录…',
    offlineTitle: '无法验证登录',
    offlineDesc: '当前网络不可用，且本机没有可用的登录记录。请连接网络后重试。',
    unavailableTitle: '登录服务暂不可用',
    invalidSession: '无法确认登录状态，请重新登录或稍后重试。',
    retry: '重试',
    goLogin: '前往登录页',
  },
  en: {
    verifying: 'Verifying sign-in…',
    offlineTitle: 'Cannot verify sign-in',
    offlineDesc: 'You are offline and there is no usable sign-in record on this device. Reconnect and try again.',
    unavailableTitle: 'Sign-in service is unavailable',
    invalidSession: 'Could not confirm your sign-in state. Sign in again or try later.',
    retry: 'Retry',
    goLogin: 'Go to sign in',
  },
};
const BOOT = BOOT_TEXT[LANG] || BOOT_TEXT.zh;

const BOOT_CSS = `
.bps-boot {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  text-align: center;
}
.bps-boot-card {
  width: min(100%, 430px);
  padding: 28px 24px;
  border-radius: 18px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 24px 60px -36px color-mix(in srgb, var(--dsw-alias-label-primary) 45%, transparent);
}
.bps-boot-row { display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 14px; color: var(--dsw-alias-label-primary); }
.bps-boot-spinner {
  width: 18px; height: 18px; flex: none; border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 25%, transparent);
  border-top-color: var(--dsw-alias-brand-primary);
  animation: bps-boot-spin 0.8s linear infinite;
}
.bps-boot-title { margin: 0 0 6px; font-size: 16px; font-weight: 700; color: var(--dsw-alias-label-primary); }
.bps-boot-desc { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.bps-boot-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 9px; margin-top: 18px; }
.bps-boot-btn {
  appearance: none; -webkit-appearance: none; border-radius: 9px; cursor: pointer;
  min-height: 36px; padding: 0 16px; border: 1px solid transparent;
  background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base);
  font: inherit; font-size: 13px; font-weight: 600;
}
.bps-boot-btn:hover { filter: brightness(1.05); }
.bps-boot-link {
  display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px;
  border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-size: 13px; font-weight: 600; text-decoration: none;
}
.bps-boot-btn:focus-visible, .bps-boot-link:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@keyframes bps-boot-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .bps-boot-spinner { animation: none; }
}
`;

function resolveLang() {
  try {
    const raw = new URLSearchParams(window.location.search).get('lang');
    return raw && raw.toLowerCase() === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

function syncDocument() {
  document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
  document.title = LANG === 'en' ? 'Print Toolbox' : '打印工具箱';
}

syncDocument();

function BootScreen({ mode, message, detail, onRetry, loginHref }) {
  return (
    <div className="bps-boot" role={mode === 'error' ? 'alert' : 'status'} aria-live={mode === 'error' ? 'assertive' : 'polite'}>
      <style>{BOOT_CSS}</style>
      <div className="bps-boot-card">
        {mode === 'error' ? (
          <>
            <h1 className="bps-boot-title">{message}</h1>
            {detail && <p className="bps-boot-desc">{detail}</p>}
            <div className="bps-boot-actions">
              {loginHref && <a className="bps-boot-link" href={loginHref}>{BOOT.goLogin}</a>}
              {typeof onRetry === 'function' && (
                <button type="button" className="bps-boot-btn" onClick={onRetry}>{BOOT.retry}</button>
              )}
            </div>
          </>
        ) : (
          <div className="bps-boot-row">
            <span className="bps-boot-spinner" aria-hidden="true" />
            <span>{message || BOOT.verifying}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function currentAppPath() {
  try {
    const pathname = window.location.pathname || '/';
    if (/\/login\.html$/i.test(pathname)) return '/';
    return `${pathname}${window.location.search || ''}${window.location.hash || ''}`;
  } catch {
    return '/';
  }
}

function loginUrlFor() {
  return `/login.html?next=${encodeURIComponent(currentAppPath())}`;
}

function redirectToLogin() {
  const url = loginUrlFor();
  try {
    window.location.replace(url);
  } catch {
    window.location.href = url;
  }
}

/* ------------------------------ 认证启动 ------------------------------ */

const container = document.getElementById('app');
let root = null;
let authAttempt = 0;

function renderBoot(props) {
  if (!root) return;
  root.render(<BootScreen {...props} />);
}

async function startAuth() {
  if (!root) return;
  authAttempt += 1;
  const attempt = authAttempt;
  renderBoot({ mode: 'verifying', message: BOOT.verifying });

  let data;
  try {
    data = await getAuthMe();
  } catch (error) {
    if (attempt !== authAttempt) return;
    if (error instanceof AuthApiError && (error.status === 401 || error.code === 'unauthenticated')) {
      // 在线 401 必须立即跳登录，不能用离线缓存继续。
      clearCachedAuthProfile();
      clearSessionScope();
      redirectToLogin();
      return;
    }
    if (error instanceof AuthApiError && error.network) {
      // 仅纯网络异常允许离线进入（未过期且 12h 内在线校验过）。
      const cachedUser = loadOfflineAuthUser();
      if (cachedUser) {
        setSessionScope(cachedUser);
        if (!root) return;
        root.render(<Toolbox lang={LANG} user={cachedUser} offline />);
        enablePwaFeatures();
        return;
      }
      renderBoot({
        mode: 'error',
        message: BOOT.offlineTitle,
        detail: BOOT.offlineDesc,
        onRetry: startAuth,
        loginHref: loginUrlFor(),
      });
      return;
    }
    // 403 / 404 / 5xx / 响应格式异常：不用缓存绕过，fail-closed。
    if (error instanceof AuthApiError && (error.status === 403 || error.code === 'account_disabled')) {
      clearCachedAuthProfile();
      clearSessionScope();
    }
    renderBoot({
      mode: 'error',
      message: BOOT.unavailableTitle,
      detail: authErrorMessage(error, LANG),
      onRetry: startAuth,
      loginHref: loginUrlFor(),
    });
    return;
  }
  if (attempt !== authAttempt) return;

  const user = normalizeUser(data && data.user);
  if (!user || user.disabled) {
    clearCachedAuthProfile();
    clearSessionScope();
    renderBoot({
      mode: 'error',
      message: BOOT.unavailableTitle,
      detail: BOOT.invalidSession,
      onRetry: startAuth,
      loginHref: loginUrlFor(),
    });
    return;
  }

  setSessionScope(user);
  saveCachedAuthProfile(user, data && data.expiresAt);
  if (!root) return;
  root.render(<Toolbox lang={LANG} user={user} offline={false} />);
  enablePwaFeatures();
}

if (!container) {
  console.warn('[dsh-print-studio] 未找到 #app 挂载点，无法启动应用。');
} else {
  root = createRoot(container);
  startAuth();
}

/* ------------------------------ 显示模式 ------------------------------ */

function isStandaloneDisplay() {
  try {
    return (
      (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true
    );
  } catch {
    return false;
  }
}

/* ---------------------------- Service Worker ---------------------------- */

function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // file:// 打开时无法注册 SW；应用本身仍可正常工作（IndexedDB/下载均可）。
  if (window.location.protocol === 'file:') return;
  try {
    // updateViaCache: 'none' 保证每次导航都会向服务器校验 sw.js；新 SW 激活后刷新一次页面即可拿到新资源。
    return navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .catch((error) => {
        console.warn('[dsh-print-studio] Service Worker 注册失败，应用仍可正常使用：', error);
      });
  } catch (error) {
    console.warn('[dsh-print-studio] Service Worker 注册失败，应用仍可正常使用：', error);
  }
}

/* --------------------------- PWA 安装入口 --------------------------- */

let authenticated = false;
let pwaEnabled = false;
let deferredInstallPrompt = null;

function notifyInstallAvailability() {
  if (!authenticated) return;
  try {
    window.dispatchEvent(new Event('tbox-install-available'));
  } catch {
    /* ignore */
  }
}

function handleInstallClick() {
  const promptEvent = deferredInstallPrompt;
  if (!promptEvent) return;
  deferredInstallPrompt = null;
  try {
    promptEvent.prompt();
    const choice = promptEvent.userChoice;
    if (choice && typeof choice.then === 'function') {
      choice
        .then(() => {
          deferredInstallPrompt = null;
          notifyInstallAvailability();
        })
        .catch(() => {
          deferredInstallPrompt = null;
          notifyInstallAvailability();
        });
    } else {
      notifyInstallAvailability();
    }
  } catch (error) {
    console.warn('[dsh-print-studio] 安装提示调用失败：', error);
    notifyInstallAvailability();
  }
}

// 只暴露给账号菜单判断/触发安装；不再由 main.jsx 创建任何悬浮按钮或 DOM。
window.__tboxCanInstall = () => Boolean(authenticated && deferredInstallPrompt && !isStandaloneDisplay());
window.__tboxInstall = handleInstallClick;

window.addEventListener('beforeinstallprompt', (event) => {
  // 拦截浏览器默认安装横幅；认证通过前不显示入口，认证后由账号菜单判断是否显示。
  event.preventDefault();
  deferredInstallPrompt = event;
  if (authenticated && !isStandaloneDisplay()) notifyInstallAvailability();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  notifyInstallAvailability();
});

/** 登录校验通过后才注册 SW 并通知账号菜单刷新安装入口。 */
function enablePwaFeatures() {
  authenticated = true;
  if (pwaEnabled) return;
  pwaEnabled = true;
  registerServiceWorker();
  if (deferredInstallPrompt && !isStandaloneDisplay()) notifyInstallAvailability();
}
