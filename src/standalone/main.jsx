/**
 * dsh-print-studio 独立静态版入口（GitHub Pages / PWA）。
 *
 * 与 DSH 插件入口（src/client/index.js）的区别：
 * - 不依赖 window.__ModuleLoader__ / 宿主 slots / locale，直接把 App 挂到 #app；
 * - React / ReactDOM 由 scripts/build-web.mjs 内联进 bundle（普通浏览器脚本）；
 * - 翻译：默认中文 zh，`?lang=en` 切英文；App 缺 key 时会自行回落到内置中文；
 * - 额外提供静态壳自己的 PWA 能力：Service Worker 注册、安装到桌面按钮。
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import App from '../client/App.js';
import { zh, en } from '../client/i18n.js';

const LANG = resolveLang();
const DICT = LANG === 'en' ? en : zh;

/** 仅属于静态壳的文案（安装按钮），不污染 App 的 i18n 字典。 */
const SHELL_TEXT = {
  zh: {
    install: '安装到桌面',
    installAria: '安装到桌面（作为独立应用）',
    installTitle: '把批量打印安装到桌面，像应用一样打开',
  },
  en: {
    install: 'Install app',
    installAria: 'Install app on this device',
    installTitle: 'Install Batch print to open it like an app',
  },
};
const SHELL = SHELL_TEXT[LANG] || SHELL_TEXT.zh;

function resolveLang() {
  try {
    const raw = new URLSearchParams(window.location.search).get('lang');
    return raw && raw.toLowerCase() === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

/** App 约定：t(key) 返回当前语言文案；缺失时返回 undefined，由 App 回落到中文内置字典。 */
function translate(key) {
  return DICT[key];
}

function syncDocument() {
  document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
  const title = DICT['app.title'] || zh['app.title'];
  if (title) document.title = title;
}

syncDocument();

const container = document.getElementById('app');
if (!container) {
  console.warn('[dsh-print-studio] 未找到 #app 挂载点，无法启动应用。');
} else {
  createRoot(container).render(<App t={translate} />);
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

if (document.readyState === 'complete') registerServiceWorker();
else window.addEventListener('load', registerServiceWorker, { once: true });

/* --------------------------- PWA 安装提示按钮 --------------------------- */

let deferredInstallPrompt = null;
let installButton = null;

function hideInstallButton() {
  if (installButton) installButton.hidden = true;
}

function removeInstallButton() {
  if (installButton && installButton.parentNode) installButton.parentNode.removeChild(installButton);
  installButton = null;
}

function handleInstallClick() {
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  // 用户做出选择后先隐藏按钮；若被接受则移除，若取消则等待浏览器下次 beforeinstallprompt 再出现。
  hideInstallButton();
  if (!promptEvent) return;
  try {
    promptEvent.prompt();
    const choice = promptEvent.userChoice;
    if (choice && typeof choice.then === 'function') {
      choice
        .then((result) => {
          if (result && result.outcome === 'accepted') removeInstallButton();
        })
        .catch(() => {});
    }
  } catch (error) {
    console.warn('[dsh-print-studio] 安装提示调用失败：', error);
  }
}

function showInstallButton() {
  if (isStandaloneDisplay()) return;
  if (!installButton) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bps-install-btn';
    button.hidden = true;
    button.setAttribute('aria-label', SHELL.installAria);
    button.title = SHELL.installTitle;

    const icon = document.createElement('span');
    icon.className = 'bps-install-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11"/><path d="m7.5 10 4.5 4.5L16.5 10"/><path d="M4.5 16.5v2.2A1.8 1.8 0 0 0 6.3 20.5h11.4a1.8 1.8 0 0 0 1.8-1.8v-2.2"/></svg>';

    const label = document.createElement('span');
    label.textContent = SHELL.install;

    button.append(icon, label);
    button.addEventListener('click', handleInstallClick);
    document.body.appendChild(button);
    installButton = button;
  }
  installButton.hidden = false;
}

window.addEventListener('beforeinstallprompt', (event) => {
  // 拦截 Chrome / Edge 默认的地址栏安装横幅，改用页面右下角的小按钮。
  event.preventDefault();
  deferredInstallPrompt = event;
  if (!isStandaloneDisplay()) showInstallButton();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  removeInstallButton();
});