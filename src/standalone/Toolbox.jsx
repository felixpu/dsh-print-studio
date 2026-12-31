import React, { useEffect, useMemo, useRef, useState } from 'react';

import App from '../client/App.js';
import { CSS as APP_CSS } from '../client/styles.js';
import { zh as APP_ZH, en as APP_EN } from '../client/i18n.js';
import PaymentRequestTool from './PaymentRequestTool.jsx';
import AccountDialog, { ACCOUNT_TEXT } from './AccountDialog.jsx';
import ChangePasswordDialog from './ChangePasswordDialog.jsx';
import {
  allowedToolsForUser,
  clearCachedAuthProfile,
  clearServiceWorkerCaches,
  clearSessionScope,
  logoutAccount,
  normalizeUser,
} from './authClient.js';
import { TOOLBOX_CSS } from './toolbox.css.js';

const SHELL_TEXT = {
  zh: {
    brand: '打印工具箱',
    tagline: '本地处理 · 不上传文件',
    tabsAria: '工具切换',
    tabLayout: '自由排版打印',
    tabLayoutSub: 'PDF / 图片拼版',
    tabPayment: '付款申请单',
    tabPaymentSub: '模板填写与打印',
    layoutTitle: '自由排版打印',
    titles: {
      layout: '自由排版打印 · 打印工具箱',
      payment: '付款申请单 · 打印工具箱',
    },
    panelLayout: '自由排版打印工具',
    panelPayment: '付款申请单工具',
    accountMenuAria: '账号菜单',
    accountSettings: '账号设置',
    installApp: '安装到桌面',
    installAppTitle: '把打印工具箱安装到桌面，像应用一样打开',
  },
  en: {
    brand: 'Print Toolbox',
    tagline: 'Local only · Files never uploaded',
    tabsAria: 'Switch tool',
    tabLayout: 'Free layout print',
    tabLayoutSub: 'PDF / image imposition',
    tabPayment: 'Payment request',
    tabPaymentSub: 'Template form & print',
    layoutTitle: 'Free layout print',
    titles: {
      layout: 'Free layout print · Print Toolbox',
      payment: 'Payment request · Print Toolbox',
    },
    panelLayout: 'Free layout print tool',
    panelPayment: 'Payment request tool',
    accountMenuAria: 'Account menu',
    accountSettings: 'Account settings',
    installApp: 'Install app',
    installAppTitle: 'Install Print Toolbox to open it like an app',
  },
};

function resolveToolFromHash() {
  try {
    const raw = String(window.location.hash || '').replace(/^#\/?/, '').toLowerCase();
    if (raw === 'payment') return 'payment';
    if (raw === 'layout') return 'layout';
    return 'layout';
  } catch {
    return 'layout';
  }
}

function ToolboxIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3.5 9.5 5 5.5h14l1.5 4" />
      <path d="M4.5 9.5h15v9a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5z" />
      <path d="M9 9.5V7.2A1.2 1.2 0 0 1 10.2 6h3.6A1.2 1.2 0 0 1 15 7.2v2.3" />
      <path d="M9.5 14h5" />
    </svg>
  );
}

function LayoutToolIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M12 4v16M3.5 12h17" />
    </svg>
  );
}

function PaymentToolIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.5 3.5h8l3.5 3.5v13a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-16a.5.5 0 0 1 .5-.5z" />
      <path d="M14.5 3.5V7H18" />
      <path d="M9 11h6M9 14.5h6M9 18h3.5" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="8.2" r="3.3" />
      <path d="M5.2 19.5c1.3-3.4 3.8-5 6.8-5s5.5 1.6 6.8 5" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3.5 5 6v5.2c0 4.3 2.8 7.5 7 9.3 4.2-1.8 7-5 7-9.3V6z" />
      <path d="m9.2 12.2 2 2 3.6-4" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M10 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H10" />
      <path d="M15 8.5 18.5 12 15 15.5M9.5 12h9" />
    </svg>
  );
}

function InstallIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3.5v10.5" />
      <path d="m7.8 10 4.2 4.2 4.2-4.2" />
      <path d="M5 19.5h14" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m6 9.5 6 6 6-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      <circle cx="12" cy="15" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * 打印工具箱外壳（登录后）：
 * - 顶部 sticky 品牌栏 + 按权限显示的工具 tab + 账号区域；
 * - location.hash 路由：#layout / #payment，指向未授权工具时 replaceState 到第一个允许工具；
 * - 只渲染 user.tools 允许的工具组件（管理员自动拥有全部工具）；无任何工具权显示空态；
 * - mustChangePassword=true 时隐藏工具并弹出不可关闭的强制改密弹窗（只能改密成功或退出登录）。
 */
export default function Toolbox({ lang = 'zh', user: initialUser, offline = false }) {
  const langKey = lang === 'en' ? 'en' : 'zh';
  const shell = SHELL_TEXT[langKey];
  const accountText = ACCOUNT_TEXT[langKey] || ACCOUNT_TEXT.zh;
  const appDict = langKey === 'en' ? APP_EN : APP_ZH;
  const [user, setUser] = useState(() => normalizeUser(initialUser) || initialUser || null);
  const [hashTool, setHashTool] = useState(resolveToolFromHash);
  const [accountView, setAccountView] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [canInstall, setCanInstall] = useState(false);

  const topbarRef = useRef(null);
  const mainRef = useRef(null);
  const layoutTabRef = useRef(null);
  const paymentTabRef = useRef(null);
  const accountBtnRef = useRef(null);
  const accountMenuRef = useRef(null);
  const accountMenuInitialFocusRef = useRef('first');
  const lastAccountTriggerRef = useRef(null);
  const wasAccountOpenRef = useRef(false);
  const loggingOutRef = useRef(false);

  const isAdmin = Boolean(user && user.role === 'admin');
  const allowedTools = useMemo(() => allowedToolsForUser(user), [user]);
  const hasLayout = allowedTools.includes('layout');
  const hasPayment = allowedTools.includes('payment');
  const forceChange = Boolean(user && user.mustChangePassword);
  const activeTool = forceChange || allowedTools.length === 0
    ? null
    : (allowedTools.includes(hashTool) ? hashTool : allowedTools[0]);
  const appMounted = !forceChange && hasLayout;
  const displayName = user ? (user.displayName || user.username) : '';
  const avatarInitial = displayName ? Array.from(displayName.trim())[0]?.toUpperCase() || '?' : '?';

  useEffect(() => {
    const onHashChange = () => setHashTool(resolveToolFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 安装入口由 main.jsx 的 beforeinstallprompt / appinstalled 通知刷新；无 prompt 时菜单不渲染安装项。
  useEffect(() => {
    const sync = () => {
      try {
        setCanInstall(typeof window.__tboxCanInstall === 'function' && Boolean(window.__tboxCanInstall()));
      } catch {
        setCanInstall(false);
      }
    };
    sync();
    window.addEventListener('tbox-install-available', sync);
    return () => window.removeEventListener('tbox-install-available', sync);
  }, []);

  // 当 hash 指向当前账号未授权的工具时，自动切到第一个允许的工具（不刷新）。
  useEffect(() => {
    if (forceChange || allowedTools.length === 0) return;
    if (allowedTools.includes(hashTool)) return;
    const target = allowedTools[0];
    const newHash = target === 'payment' ? '#payment' : '#layout';
    setHashTool(target);
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${newHash}`);
    } catch {
      try {
        window.location.hash = newHash;
      } catch {
        /* ignore */
      }
    }
  }, [forceChange, allowedTools, hashTool]);

  useEffect(() => {
    if (forceChange) {
      setAccountView(null);
      setAccountMenuOpen(false);
    }
  }, [forceChange]);

  const prevForceChangeRef = useRef(forceChange);
  useEffect(() => {
    if (prevForceChangeRef.current && !forceChange) {
      const target = activeTool === 'payment' ? paymentTabRef.current : layoutTabRef.current;
      if (target && typeof target.focus === 'function') {
        try {
          target.focus();
        } catch {
          /* ignore */
        }
      }
    }
    prevForceChangeRef.current = forceChange;
  }, [forceChange, activeTool]);

  useEffect(() => {
    document.documentElement.lang = langKey === 'en' ? 'en' : 'zh-CN';
    const title = forceChange
      ? `${accountText.forceTitle} · ${shell.brand}`
      : (activeTool && shell.titles[activeTool]) || shell.brand;
    if (title) document.title = title;
  }, [activeTool, forceChange, langKey, shell, accountText]);

  useEffect(() => {
    const nodes = [topbarRef.current, mainRef.current];
    const open = Boolean(accountView) || forceChange;
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.inert = open;
      } catch {
        /* ignore */
      }
      if (open) node.setAttribute('aria-hidden', 'true');
      else node.removeAttribute('aria-hidden');
    }
    if (!open && wasAccountOpenRef.current) {
      wasAccountOpenRef.current = false;
      const trigger = lastAccountTriggerRef.current;
      lastAccountTriggerRef.current = null;
      if (trigger && typeof trigger.focus === 'function') {
        try {
          trigger.focus({ preventScroll: true });
        } catch {
          try {
            trigger.focus();
          } catch {
            /* ignore */
          }
        }
      }
    }
  }, [accountView, forceChange]);

  // 账号菜单：点击外部 / Escape 关闭并回焦账号触发按钮；Tab 离开时关闭。
  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    const handleDocumentMouseDown = (event) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setAccountMenuOpen(false);
        focusAccountTrigger();
      }
    };
    const handleDocumentKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setAccountMenuOpen(false);
      focusAccountTrigger();
    };
    document.addEventListener('mousedown', handleDocumentMouseDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [accountMenuOpen]);

  // 账号菜单打开后聚焦首个菜单项（ArrowUp 打开时聚焦最后一项）。
  useEffect(() => {
    if (!accountMenuOpen) return;
    const menu = accountMenuRef.current && accountMenuRef.current.querySelector('#tbox-account-menu');
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]')).filter((item) => !item.disabled);
    if (items.length === 0) return;
    const target = accountMenuInitialFocusRef.current === 'last' ? items[items.length - 1] : items[0];
    if (target && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch {
        try {
          target.focus();
        } catch {
          /* ignore */
        }
      }
    }
  }, [accountMenuOpen]);

  function handleUserChange(updated) {
    const next = normalizeUser(updated);
    if (!next) return;
    setUser((prev) => {
      if (prev && next.id !== prev.id) return prev;
      return next;
    });
  }

  function navigate(nextTool) {
    const target = nextTool === 'payment' ? 'payment' : 'layout';
    if (forceChange || !allowedTools.includes(target)) return;
    setHashTool(target);
    const hash = target === 'payment' ? '#payment' : '#layout';
    if (window.location.hash !== hash) {
      try {
        window.location.hash = hash;
      } catch {
        /* ignore */
      }
    }
  }

  function handleTabKeyDown(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    if (allowedTools.length === 0) return;
    event.preventDefault();
    const currentIndex = Math.max(0, allowedTools.indexOf(activeTool));
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = allowedTools.length - 1;
    else if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % allowedTools.length;
    else nextIndex = (currentIndex - 1 + allowedTools.length) % allowedTools.length;
    const nextTool = allowedTools[nextIndex];
    navigate(nextTool);
    const targetRef = nextTool === 'layout' ? layoutTabRef : paymentTabRef;
    if (targetRef.current && typeof targetRef.current.focus === 'function') {
      try {
        targetRef.current.focus();
      } catch {
        /* ignore */
      }
    }
  }

  function focusAccountTrigger() {
    const trigger = accountBtnRef.current;
    if (!trigger || typeof trigger.focus !== 'function') return;
    try {
      trigger.focus({ preventScroll: true });
    } catch {
      try {
        trigger.focus();
      } catch {
        /* ignore */
      }
    }
  }

  function toggleAccountMenu() {
    if (accountMenuOpen) {
      setAccountMenuOpen(false);
      return;
    }
    accountMenuInitialFocusRef.current = 'first';
    setAccountMenuOpen(true);
  }

  function handleAccountTriggerKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      accountMenuInitialFocusRef.current = event.key === 'ArrowUp' ? 'last' : 'first';
      setAccountMenuOpen(true);
      return;
    }
    if (event.key === 'Escape' && accountMenuOpen) {
      event.preventDefault();
      setAccountMenuOpen(false);
    }
  }

  function handleAccountMenuKeyDown(event) {
    if (event.key === 'Tab') {
      setAccountMenuOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const menu = accountMenuRef.current && accountMenuRef.current.querySelector('#tbox-account-menu');
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]')).filter((item) => !item.disabled);
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement);
    let next;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (current < 0) next = event.key === 'ArrowDown' ? 0 : items.length - 1;
    else if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    else next = (current - 1 + items.length) % items.length;
    const target = items[next];
    if (!target || typeof target.focus !== 'function') return;
    try {
      target.focus();
    } catch {
      /* ignore */
    }
  }

  function handleInstallClick() {
    setAccountMenuOpen(false);
    try {
      if (typeof window.__tboxInstall === 'function') window.__tboxInstall();
    } catch {
      /* ignore */
    }
  }

  function openAccount(view) {
    if (forceChange) return;
    if (view === 'admin' && !isAdmin) return;
    setAccountMenuOpen(false);
    lastAccountTriggerRef.current = accountBtnRef.current;
    wasAccountOpenRef.current = true;
    setAccountView(view === 'admin' ? 'admin' : 'account');
  }

  function closeAccount() {
    setAccountView(null);
  }

  async function handleLogout() {
    if (loggingOutRef.current) return;
    setAccountMenuOpen(false);
    loggingOutRef.current = true;
    try {
      await logoutAccount();
    } catch {
      /* 即使服务端退出接口失败也清理本地会话并跳登录页 */
    }
    clearSessionScope();
    clearCachedAuthProfile();
    try {
      await clearServiceWorkerCaches();
    } catch {
      /* ignore */
    }
    const logoutUrl = langKey === 'en' ? '/login.html?logout=1&lang=en' : '/login.html?logout=1';
    try {
      window.location.replace(logoutUrl);
    } catch {
      window.location.href = logoutUrl;
    }
  }

  function appTitleKey(key) {
    if (key === 'app.title') return shell.layoutTitle;
    return appDict[key];
  }

  const isLayout = activeTool === 'layout';
  const isPayment = activeTool === 'payment';

  return (
    <div className="tbox-root">
      <style>{TOOLBOX_CSS}</style>
      {!appMounted && <style>{APP_CSS}</style>}

      <header className="tbox-topbar" ref={topbarRef}>
        <div className="tbox-topbar-inner">
          <div className="tbox-brand">
            <span className="tbox-brand-mark" aria-hidden="true"><ToolboxIcon /></span>
            <div className="tbox-brand-text">
              <span className="tbox-brand-title">{shell.brand}</span>
            </div>
          </div>

          {!forceChange && allowedTools.length > 0 && (
            <nav className="tbox-tabs" role="tablist" aria-label={shell.tabsAria}>
              {hasLayout && (
                <button
                  id="tbox-tab-layout"
                  ref={layoutTabRef}
                  type="button"
                  role="tab"
                  aria-selected={isLayout}
                  aria-controls="tbox-panel-layout"
                  tabIndex={isLayout ? 0 : -1}
                  className={`tbox-tab${isLayout ? ' is-active' : ''}`}
                  onClick={() => navigate('layout')}
                  onKeyDown={handleTabKeyDown}
                >
                  <span className="tbox-tab-icon"><LayoutToolIcon /></span>
                  <span className="tbox-tab-text">
                    <span className="tbox-tab-title">{shell.tabLayout}</span>
                  </span>
                </button>
              )}
              {hasPayment && (
                <button
                  id="tbox-tab-payment"
                  ref={paymentTabRef}
                  type="button"
                  role="tab"
                  aria-selected={isPayment}
                  aria-controls="tbox-panel-payment"
                  tabIndex={isPayment ? 0 : -1}
                  className={`tbox-tab${isPayment ? ' is-active' : ''}`}
                  onClick={() => navigate('payment')}
                  onKeyDown={handleTabKeyDown}
                >
                  <span className="tbox-tab-icon"><PaymentToolIcon /></span>
                  <span className="tbox-tab-text">
                    <span className="tbox-tab-title">{shell.tabPayment}</span>
                  </span>
                </button>
              )}
            </nav>
          )}

          <div className="tbox-account">
            {offline && (
              <span className="tbox-offline-chip" title={accountText.offlineTitle}>{accountText.offlineBadge}</span>
            )}
            {!forceChange && (
              <div className="tbox-account-menu-wrap" ref={accountMenuRef}>
                <button
                  id="tbox-account-trigger"
                  ref={accountBtnRef}
                  type="button"
                  className="tbox-account-trigger"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-controls="tbox-account-menu"
                  aria-label={`${shell.accountMenuAria}: ${displayName}`}
                  onClick={toggleAccountMenu}
                  onKeyDown={handleAccountTriggerKeyDown}
                >
                  <span className="tbox-user-avatar" aria-hidden="true">{avatarInitial}</span>
                  <span className="tbox-user-name">{displayName}</span>
                  <span className="tbox-account-chevron" aria-hidden="true"><ChevronDownIcon /></span>
                </button>
                {accountMenuOpen && (
                  <div
                    id="tbox-account-menu"
                    className="tbox-account-menu"
                    role="menu"
                    aria-label={shell.accountMenuAria}
                    onKeyDown={handleAccountMenuKeyDown}
                  >
                    <div className="tbox-account-menu-head" role="presentation">
                      <strong>{displayName}</strong>
                      <span className="tbox-account-menu-username">@{user ? user.username : ''}</span>
                      {isAdmin && <span className="tbox-role-badge">{accountText.roleAdmin}</span>}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="tbox-menu-item"
                      onClick={() => openAccount('account')}
                    >
                      <UserIcon />
                      <span>{shell.accountSettings}</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        className="tbox-menu-item"
                        onClick={() => openAccount('admin')}
                      >
                        <ShieldIcon />
                        <span>{accountText.adminButton}</span>
                      </button>
                    )}
                    {canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        className="tbox-menu-item"
                        onClick={handleInstallClick}
                        title={shell.installAppTitle}
                      >
                        <InstallIcon />
                        <span>{shell.installApp}</span>
                      </button>
                    )}
                    <div className="tbox-account-menu-sep" role="separator"></div>
                    <button
                      type="button"
                      role="menuitem"
                      className="tbox-menu-item tbox-menu-item-danger"
                      onClick={handleLogout}
                    >
                      <LogoutIcon />
                      <span>{accountText.logoutFull}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="tbox-main" ref={mainRef}>
        {forceChange ? null : allowedTools.length === 0 ? (
          <div className="tbox-empty-tools" role="status">
            <span className="tbox-empty-tools-icon"><LockIcon /></span>
            <h1 className="tbox-empty-tools-title">{accountText.emptyToolsTitle}</h1>
            <p className="tbox-empty-tools-desc">{accountText.emptyToolsDesc}</p>
          </div>
        ) : (
          <>
            {hasLayout && (
              <div
                id="tbox-panel-layout"
                className="tbox-tool tbox-tool-layout"
                role="tabpanel"
                aria-labelledby="tbox-tab-layout"
                aria-label={shell.panelLayout}
                hidden={!isLayout}
              >
                <App t={appTitleKey} />
              </div>
            )}
            {hasPayment && (
              <div
                id="tbox-panel-payment"
                className="tbox-tool tbox-tool-payment"
                role="tabpanel"
                aria-labelledby="tbox-tab-payment"
                aria-label={shell.panelPayment}
                hidden={!isPayment}
              >
                <PaymentRequestTool lang={langKey} active={isPayment} />
              </div>
            )}
          </>
        )}
      </main>

      {accountView && !forceChange && (
        <AccountDialog
          text={accountText}
          lang={langKey}
          user={user}
          initialView={accountView}
          onClose={closeAccount}
          onUserChange={handleUserChange}
          onLogout={handleLogout}
        />
      )}

      {forceChange && (
        <ChangePasswordDialog
          text={accountText}
          lang={langKey}
          user={user}
          onUserChange={handleUserChange}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
