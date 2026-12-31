import React, { useCallback, useEffect, useRef, useState } from 'react';

import Dialog from './Dialog.jsx';
import { PasswordChangeForm } from './ChangePasswordDialog.jsx';
import {
  ALL_TOOLS,
  authErrorMessage,
  checkPasswordStrength,
  createAdminUser,
  deleteAdminUser,
  isValidUsername,
  listAdminUsers,
  normalizeUser,
  resetAdminUserPassword,
  updateAdminUser,
} from './authClient.js';

/** 账号 / 账号管理 / 密码相关文案（Toolbox 与两个弹窗共用）。 */
export const ACCOUNT_TEXT = {
  zh: {
    accountButton: '账号',
    adminButton: '账号管理',
    logout: '退出',
    logoutFull: '退出登录',
    roleAdmin: '管理员',
    roleUser: '普通用户',
    offlineBadge: '离线模式',
    offlineTitle: '离线使用上次登录信息；联网后刷新会重新校验登录。',
    emptyToolsTitle: '账号尚未分配工具权限',
    emptyToolsDesc: '请联系管理员为你的账号分配「自由排版打印」或「付款申请单」权限。',
    toolLayout: '自由排版打印',
    toolPayment: '付款申请单',
    toolsLabel: '允许工具',
    allTools: '全部工具',
    noTools: '未分配工具',

    accountDialogTitle: '账号设置',
    accountDialogSubtitle: '登录账号与密码；业务数据仍只保存在本机浏览器。',
    tabAccount: '我的账号',
    tabAdmin: '账号管理',
    close: '关闭',
    fieldUsername: '用户名',
    fieldDisplayName: '显示名',
    fieldRole: '角色',
    displayNameEmpty: '未设置',
    profileInfoTitle: '账号信息',
    pwdSectionTitle: '修改密码',
    pwdSectionHint: '修改密码后当前登录保持有效。',
    pwdCurrent: '当前密码',
    pwdNew: '新密码',
    pwdConfirm: '确认新密码',
    pwdRule: '至少 10 位，需同时包含字母和数字',
    pwdCurrentRequired: '请输入当前密码',
    pwdNewRequired: '请输入新密码',
    pwdConfirmRequired: '请再次输入新密码',
    pwdMismatch: '两次输入的新密码不一致',
    pwdRuleError: '新密码至少 10 位，且需同时包含字母和数字',
    pwdSave: '保存新密码',
    pwdSaving: '正在保存…',
    pwdChanged: '密码已更新',
    forceTitle: '修改初始密码',
    forceSubtitle: '首次登录或密码已被管理员重置，请先设置新密码后再使用工具。',
    forceNotice: '保存新密码后才能进入打印工具箱；也可以退出登录。',

    adminLoading: '正在加载用户…',
    adminLoadFailed: '加载用户失败：{reason}',
    adminRetry: '重试',
    adminSearchPlaceholder: '搜索用户名或显示名…',
    adminSearchAria: '搜索账号',
    adminSearchClear: '清空搜索',
    adminAdd: '新增账号',
    adminEmpty: '暂无账号',
    adminNoMatch: '没有匹配的账号',
    adminNeverLoggedIn: '从未登录',
    adminLastLogin: '最后登录：{time}',
    adminEnabled: '已启用',
    adminDisabled: '已停用',
    adminEnable: '启用',
    adminDisable: '停用',
    adminEdit: '编辑',
    adminResetPwd: '重置密码',
    adminDelete: '删除',
    adminConfirmDelete: '确认删除',
    adminCancel: '取消',
    adminSave: '保存',
    adminSaving: '保存中…',
    adminNewTitle: '新增账号',
    adminEditTitle: '编辑账号',
    adminResetTitle: '重置密码',
    adminNewPassword: '新密码',
    adminInitialPassword: '初始密码',
    adminPasswordRule: '至少 10 位，需同时包含字母和数字',
    adminToolsAdminNote: '管理员自动拥有全部工具',
    adminUsernameHint: '3–32 位，仅字母、数字、点、下划线或连字符',
    adminUsernameInvalid: '用户名需为 3–32 位字母、数字、点、下划线或连字符',
    adminPasswordInvalid: '密码至少 10 位，且需同时包含字母和数字',
    adminCreated: '已创建账号「{username}」',
    adminUpdated: '已更新账号「{username}」',
    adminDeleted: '已删除账号「{username}」',
    adminEnabledMsg: '已启用账号「{username}」',
    adminDisabledMsg: '已停用账号「{username}」',
    adminPasswordResetMsg: '已重置「{username}」的密码；对方下次登录需修改密码',
    adminResetHint: '保存后该用户下次登录必须修改密码，其它会话会被撤销。',
    adminSelfDeleteTip: '不能删除当前登录账号',
    adminSelfDisableTip: '不能停用当前登录账号',
    adminSelfResetTip: '请在「我的账号」中修改自己的密码',
    adminMustChangeHint: '下次登录需修改密码',
    adminEditAria: '编辑账号「{username}」',
    adminEnableAria: '启用账号「{username}」',
    adminDisableAria: '停用账号「{username}」',
    adminResetAria: '重置「{username}」的密码',
    adminDeleteAria: '删除账号「{username}」',
  },
  en: {
    accountButton: 'Account',
    adminButton: 'Users',
    logout: 'Sign out',
    logoutFull: 'Sign out',
    roleAdmin: 'Administrator',
    roleUser: 'User',
    offlineBadge: 'Offline',
    offlineTitle: 'Using the last verified sign-in while offline; refresh when online to re-verify.',
    emptyToolsTitle: 'No tools assigned to this account',
    emptyToolsDesc: 'Ask an administrator to assign “Free layout print” or “Payment request” to your account.',
    toolLayout: 'Free layout print',
    toolPayment: 'Payment request',
    toolsLabel: 'Allowed tools',
    allTools: 'All tools',
    noTools: 'No tools',

    accountDialogTitle: 'Account settings',
    accountDialogSubtitle: 'Sign-in account and password; business data still stays only in this browser.',
    tabAccount: 'My account',
    tabAdmin: 'User management',
    close: 'Close',
    fieldUsername: 'Username',
    fieldDisplayName: 'Display name',
    fieldRole: 'Role',
    displayNameEmpty: 'Not set',
    profileInfoTitle: 'Account info',
    pwdSectionTitle: 'Change password',
    pwdSectionHint: 'Your current session stays signed in after changing the password.',
    pwdCurrent: 'Current password',
    pwdNew: 'New password',
    pwdConfirm: 'Confirm new password',
    pwdRule: 'At least 10 characters, including letters and digits',
    pwdCurrentRequired: 'Enter your current password',
    pwdNewRequired: 'Enter a new password',
    pwdConfirmRequired: 'Enter the new password again',
    pwdMismatch: 'The new passwords do not match',
    pwdRuleError: 'The new password must be at least 10 characters and include letters and digits',
    pwdSave: 'Update password',
    pwdSaving: 'Saving…',
    pwdChanged: 'Password updated',
    forceTitle: 'Change your initial password',
    forceSubtitle: 'You signed in for the first time or an administrator reset your password. Set a new password before using the tools.',
    forceNotice: 'You can enter Print Toolbox after saving a new password, or sign out.',

    adminLoading: 'Loading users…',
    adminLoadFailed: 'Failed to load users: {reason}',
    adminRetry: 'Retry',
    adminSearchPlaceholder: 'Search username or display name…',
    adminSearchAria: 'Search accounts',
    adminSearchClear: 'Clear search',
    adminAdd: 'Add account',
    adminEmpty: 'No accounts yet',
    adminNoMatch: 'No matching accounts',
    adminNeverLoggedIn: 'Never signed in',
    adminLastLogin: 'Last login: {time}',
    adminEnabled: 'Enabled',
    adminDisabled: 'Disabled',
    adminEnable: 'Enable',
    adminDisable: 'Disable',
    adminEdit: 'Edit',
    adminResetPwd: 'Reset password',
    adminDelete: 'Delete',
    adminConfirmDelete: 'Confirm delete',
    adminCancel: 'Cancel',
    adminSave: 'Save',
    adminSaving: 'Saving…',
    adminNewTitle: 'New account',
    adminEditTitle: 'Edit account',
    adminResetTitle: 'Reset password',
    adminNewPassword: 'New password',
    adminInitialPassword: 'Initial password',
    adminPasswordRule: 'At least 10 characters, including letters and digits',
    adminToolsAdminNote: 'Administrators automatically have all tools',
    adminUsernameHint: '3–32 characters: letters, digits, dot, underscore or hyphen',
    adminUsernameInvalid: 'Username must be 3–32 letters, digits, dots, underscores or hyphens',
    adminPasswordInvalid: 'Password must be at least 10 characters and include letters and digits',
    adminCreated: 'Created account “{username}”',
    adminUpdated: 'Updated account “{username}”',
    adminDeleted: 'Deleted account “{username}”',
    adminEnabledMsg: 'Enabled account “{username}”',
    adminDisabledMsg: 'Disabled account “{username}”',
    adminPasswordResetMsg: 'Reset the password for “{username}”; they must change it on next sign-in',
    adminResetHint: 'After saving, this user must change their password on next sign-in and their other sessions will be revoked.',
    adminSelfDeleteTip: 'You cannot delete the account you are signed in with',
    adminSelfDisableTip: 'You cannot disable the account you are signed in with',
    adminSelfResetTip: 'Change your own password under “My account”',
    adminMustChangeHint: 'Must change password on next sign-in',
    adminEditAria: 'Edit account “{username}”',
    adminEnableAria: 'Enable account “{username}”',
    adminDisableAria: 'Disable account “{username}”',
    adminResetAria: 'Reset the password for “{username}”',
    adminDeleteAria: 'Delete account “{username}”',
  },
};

function formatText(template, vars) {
  let text = String(template || '');
  for (const key of Object.keys(vars || {})) {
    text = text.split(`{${key}}`).join(String(vars[key] === undefined || vars[key] === null ? '' : vars[key]));
  }
  return text;
}

function formatDateTime(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function emptyAdminEditor() {
  return {
    mode: 'new',
    username: '',
    displayName: '',
    role: 'user',
    password: '',
    tools: [],
  };
}

function closeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
    </svg>
  );
}

/**
 * 账号弹窗：我的账号（信息 + 修改密码）与账号管理（仅管理员）。
 * 所有管理员写操作调用后端 admin API，并同步本地 users / 当前登录 user。
 */
export default function AccountDialog({
  text,
  lang = 'zh',
  user,
  initialView = 'account',
  onClose,
  onUserChange,
  onLogout,
}) {
  const isAdmin = Boolean(user && user.role === 'admin');
  const [view, setView] = useState(initialView === 'admin' && isAdmin ? 'admin' : 'account');
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState(null);
  const [editorError, setEditorError] = useState('');
  const [adminFeedback, setAdminFeedback] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [rowBusyId, setRowBusyId] = useState(null);

  const mountedRef = useRef(true);
  const usersReqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 管理员/账号成功反馈 3 秒后自动消失；错误反馈保留到下一次操作。
  useEffect(() => {
    if (!adminFeedback || adminFeedback.type !== 'success') return undefined;
    const timer = setTimeout(() => setAdminFeedback(null), 3000);
    return () => clearTimeout(timer);
  }, [adminFeedback]);

  useEffect(() => {
    if (!isAdmin && view === 'admin') setView('account');
  }, [isAdmin, view]);

  const loadUsers = useCallback(async () => {
    if (typeof listAdminUsers !== 'function') return;
    usersReqRef.current += 1;
    const reqId = usersReqRef.current;
    setUsersLoading(true);
    setUsersError('');
    try {
      const data = await listAdminUsers();
      if (!mountedRef.current || reqId !== usersReqRef.current) return;
      const list = Array.isArray(data && data.users)
        ? data.users.map((item) => normalizeUser(item)).filter(Boolean)
        : [];
      setUsers(list);
      setUsersLoaded(true);
      setUsersLoading(false);
    } catch (error) {
      if (!mountedRef.current || reqId !== usersReqRef.current) return;
      setUsersLoading(false);
      setUsersError(authErrorMessage(error, lang));
    }
  }, [lang]);

  useEffect(() => {
    if (view === 'admin' && isAdmin) loadUsers();
  }, [view, isAdmin, loadUsers]);

  function clearAdminFeedback() {
    setAdminFeedback(null);
  }

  function openNewEditor() {
    clearAdminFeedback();
    setEditorError('');
    setConfirmDeleteId(null);
    setEditor(emptyAdminEditor());
  }

  function openEditEditor(target) {
    clearAdminFeedback();
    setEditorError('');
    setConfirmDeleteId(null);
    const tools = Array.isArray(target.tools) ? target.tools.filter((tool) => ALL_TOOLS.includes(tool)) : [];
    setEditor({
      mode: 'edit',
      id: target.id,
      username: target.username,
      displayName: target.displayName || '',
      role: target.role === 'admin' ? 'admin' : 'user',
      tools,
    });
  }

  function openResetEditor(target) {
    clearAdminFeedback();
    setEditorError('');
    setConfirmDeleteId(null);
    setEditor({
      mode: 'reset',
      id: target.id,
      username: target.username,
      password: '',
      confirm: '',
    });
  }

  function updateEditor(patch) {
    setEditor((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function toggleEditorTool(tool, checked) {
    setEditor((prev) => {
      if (!prev) return prev;
      const current = Array.isArray(prev.tools) ? prev.tools : [];
      const next = checked ? Array.from(new Set([...current, tool])) : current.filter((item) => item !== tool);
      return { ...prev, tools: ALL_TOOLS.filter((item) => next.includes(item)) };
    });
  }

  function cancelEditor() {
    setEditor(null);
    setEditorError('');
  }

  async function handleEditorSubmit(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (!editor || saving) return;
    setEditorError('');
    clearAdminFeedback();

    if (editor.mode === 'new') {
      const username = editor.username.trim();
      if (!isValidUsername(username)) {
        setEditorError(text.adminUsernameInvalid);
        return;
      }
      if (!checkPasswordStrength(editor.password).ok) {
        setEditorError(text.adminPasswordInvalid);
        return;
      }
    } else if (editor.mode === 'reset') {
      if (!checkPasswordStrength(editor.password).ok) {
        setEditorError(text.adminPasswordInvalid);
        return;
      }
      if (!editor.confirm) {
        setEditorError(text.pwdConfirmRequired);
        return;
      }
      if (editor.password !== editor.confirm) {
        setEditorError(text.pwdMismatch);
        return;
      }
    }

    setSaving(true);
    try {
      if (editor.mode === 'new') {
        const role = editor.role === 'admin' ? 'admin' : 'user';
        const tools = role === 'admin' ? ALL_TOOLS.slice() : ALL_TOOLS.filter((tool) => editor.tools.includes(tool));
        const data = await createAdminUser({
          username: editor.username.trim(),
          displayName: editor.displayName || '',
          password: editor.password,
          role,
          tools,
        });
        if (!mountedRef.current) return;
        const created = normalizeUser(data && data.user);
        if (created) {
          setUsers((prev) => {
            if (prev.some((item) => item.id === created.id)) {
              return prev.map((item) => (item.id === created.id ? created : item));
            }
            return [...prev, created];
          });
        } else {
          loadUsers();
        }
        setEditor(null);
        setAdminFeedback({
          type: 'success',
          text: formatText(text.adminCreated, { username: editor.username.trim() }),
        });
      } else if (editor.mode === 'edit') {
        const role = editor.role === 'admin' ? 'admin' : 'user';
        const tools = role === 'admin' ? ALL_TOOLS.slice() : ALL_TOOLS.filter((tool) => editor.tools.includes(tool));
        const editPatch = { role, tools };
        const trimmedDisplayName = String(editor.displayName || '').trim();
        if (trimmedDisplayName) editPatch.displayName = trimmedDisplayName;
        const data = await updateAdminUser(editor.id, editPatch);
        if (!mountedRef.current) return;
        const updated = normalizeUser(data && data.user);
        if (updated) {
          setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          if (user && updated.id === user.id && typeof onUserChange === 'function') onUserChange(updated);
        } else {
          loadUsers();
        }
        setEditor(null);
        setAdminFeedback({
          type: 'success',
          text: formatText(text.adminUpdated, { username: editor.username || (updated && updated.username) || '' }),
        });
      } else {
        const data = await resetAdminUserPassword(editor.id, editor.username, editor.password);
        if (!mountedRef.current) return;
        const updated = normalizeUser(data && data.user);
        if (updated) {
          setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        } else {
          loadUsers();
        }
        setEditor(null);
        setAdminFeedback({
          type: 'success',
          text: formatText(text.adminPasswordResetMsg, { username: editor.username || (updated && updated.username) || '' }),
        });
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setEditorError(authErrorMessage(error, lang));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  async function handleToggleDisabled(target) {
    if (!target || target.id === user.id || rowBusyId || saving) return;
    clearAdminFeedback();
    setConfirmDeleteId(null);
    setRowBusyId(target.id);
    try {
      const nextDisabled = !target.disabled;
      const data = await updateAdminUser(target.id, { disabled: nextDisabled });
      if (!mountedRef.current) return;
      const updated = normalizeUser(data && data.user);
      if (updated) {
        setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setAdminFeedback({
          type: 'success',
          text: formatText(updated.disabled ? text.adminDisabledMsg : text.adminEnabledMsg, { username: updated.username }),
        });
      } else {
        loadUsers();
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setAdminFeedback({ type: 'error', text: authErrorMessage(error, lang) });
    } finally {
      if (mountedRef.current) setRowBusyId(null);
    }
  }

  async function handleDelete(target) {
    if (!target || target.id === user.id || rowBusyId || saving) return;
    if (confirmDeleteId !== target.id) {
      clearAdminFeedback();
      setConfirmDeleteId(target.id);
      return;
    }
    setConfirmDeleteId(null);
    clearAdminFeedback();
    setRowBusyId(target.id);
    try {
      await deleteAdminUser(target.id);
      if (!mountedRef.current) return;
      setUsers((prev) => prev.filter((item) => item.id !== target.id));
      if (editor && editor.id === target.id) {
        setEditor(null);
        setEditorError('');
      }
      setAdminFeedback({
        type: 'success',
        text: formatText(text.adminDeleted, { username: target.username }),
      });
    } catch (error) {
      if (!mountedRef.current) return;
      setAdminFeedback({ type: 'error', text: authErrorMessage(error, lang) });
    } finally {
      if (mountedRef.current) setRowBusyId(null);
    }
  }

  const query = search.trim().toLowerCase();
  const filteredUsers = users.filter((item) => {
    if (!query) return true;
    return `${item.username || ''} ${item.displayName || ''}`.toLowerCase().includes(query);
  });
  const editorOpen = Boolean(editor);

  function toolLabelsFor(target) {
    if (target.role === 'admin') return [text.allTools];
    const tools = Array.isArray(target.tools) ? target.tools.filter((tool) => ALL_TOOLS.includes(tool)) : [];
    if (tools.length === 0) return [text.noTools];
    return tools.map((tool) => (tool === 'layout' ? text.toolLayout : text.toolPayment));
  }

  function renderEditor() {
    if (!editor) return null;
    const isNew = editor.mode === 'new';
    const isReset = editor.mode === 'reset';
    const title = isNew ? text.adminNewTitle : isReset ? text.adminResetTitle : text.adminEditTitle;
    const submitLabel = saving ? text.adminSaving : text.adminSave;
    const editorId = 'tbox-admin-editor';
    return (
      <form className="tbox-admin-editor" onSubmit={handleEditorSubmit} noValidate>
        <div className="tbox-admin-editor-head">
          <strong className="tbox-admin-editor-title">{title}</strong>
          {!isNew && <span className="tbox-admin-editor-user">@{editor.username}</span>}
        </div>
        {isReset && <div className="tbox-account-note">{text.adminResetHint}</div>}

        {isReset ? (
          <>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor={`${editorId}-password`}>
                <span>{text.adminNewPassword}</span>
              </label>
              <input
                id={`${editorId}-password`}
                type="password"
                className="tbox-input"
                value={editor.password}
                onChange={(event) => updateEditor({ password: event.target.value })}
                autoComplete="new-password"
                maxLength={128}
                aria-describedby={`${editorId}-pwd-rule`}
                disabled={saving}
              />
              <span className="tbox-field-hint" id={`${editorId}-pwd-rule`}>{text.adminPasswordRule}</span>
            </div>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor={`${editorId}-confirm`}>
                <span>{text.pwdConfirm}</span>
              </label>
              <input
                id={`${editorId}-confirm`}
                type="password"
                className="tbox-input"
                value={editor.confirm}
                onChange={(event) => updateEditor({ confirm: event.target.value })}
                autoComplete="new-password"
                maxLength={128}
                disabled={saving}
              />
            </div>
          </>
        ) : (
          <>
            {isNew ? (
              <div className="tbox-field">
                <label className="tbox-label" htmlFor={`${editorId}-username`}>
                  <span>{text.fieldUsername}</span>
                </label>
                <input
                  id={`${editorId}-username`}
                  type="text"
                  className="tbox-input"
                  value={editor.username}
                  onChange={(event) => updateEditor({ username: event.target.value })}
                  maxLength={32}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={`${editorId}-username-hint`}
                  disabled={saving}
                />
                <span className="tbox-field-hint" id={`${editorId}-username-hint`}>{text.adminUsernameHint}</span>
              </div>
            ) : (
              <div className="tbox-field">
                <span className="tbox-label">{text.fieldUsername}</span>
                <div className="tbox-admin-readonly">@{editor.username}</div>
              </div>
            )}

            <div className="tbox-field">
              <label className="tbox-label" htmlFor={`${editorId}-displayname`}>
                <span>{text.fieldDisplayName}</span>
              </label>
              <input
                id={`${editorId}-displayname`}
                type="text"
                className="tbox-input"
                value={editor.displayName}
                onChange={(event) => updateEditor({ displayName: event.target.value })}
                maxLength={40}
                autoComplete="off"
                disabled={saving}
              />
            </div>

            <div className="tbox-field">
              <label className="tbox-label" htmlFor={`${editorId}-role`}>
                <span>{text.fieldRole}</span>
              </label>
              <select
                id={`${editorId}-role`}
                className="tbox-select"
                value={editor.role}
                onChange={(event) => updateEditor({ role: event.target.value === 'admin' ? 'admin' : 'user' })}
                disabled={saving}
              >
                <option value="user">{text.roleUser}</option>
                <option value="admin">{text.roleAdmin}</option>
              </select>
            </div>

            <div className="tbox-field" role="group" aria-labelledby={`${editorId}-tools-label`}>
              <span className="tbox-label" id={`${editorId}-tools-label`}>{text.toolsLabel}</span>
              <div className="tbox-checkbox-list">
                {ALL_TOOLS.map((tool) => {
                  const checked = editor.role === 'admin' || editor.tools.includes(tool);
                  return (
                    <label key={tool} className="tbox-checkbox">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving || editor.role === 'admin'}
                        onChange={(event) => toggleEditorTool(tool, event.target.checked)}
                      />
                      <span>{tool === 'layout' ? text.toolLayout : text.toolPayment}</span>
                    </label>
                  );
                })}
              </div>
              {editor.role === 'admin' && (
                <span className="tbox-field-hint">{text.adminToolsAdminNote}</span>
              )}
            </div>

            {isNew && (
              <div className="tbox-field">
                <label className="tbox-label" htmlFor={`${editorId}-password`}>
                  <span>{text.adminInitialPassword}</span>
                </label>
                <input
                  id={`${editorId}-password`}
                  type="password"
                  className="tbox-input"
                  value={editor.password}
                  onChange={(event) => updateEditor({ password: event.target.value })}
                  autoComplete="new-password"
                  maxLength={128}
                  aria-describedby={`${editorId}-pwd-rule`}
                  disabled={saving}
                />
                <span className="tbox-field-hint" id={`${editorId}-pwd-rule`}>{text.adminPasswordRule}</span>
              </div>
            )}
          </>
        )}

        {editorError && (
          <div className="tbox-form-feedback is-error" role="alert" aria-live="assertive">{editorError}</div>
        )}

        <div className="tbox-admin-editor-actions">
          <button type="button" className="bps-btn bps-btn-ghost bps-btn-sm" onClick={cancelEditor} disabled={saving}>
            {text.adminCancel}
          </button>
          <button type="submit" className="bps-btn bps-btn-primary bps-btn-sm" disabled={saving}>
            {submitLabel}
          </button>
        </div>
      </form>
    );
  }

  function renderAdmin() {
    return (
      <div className="tbox-admin-body">
        {adminFeedback && (
          <div
            className={`tbox-info-banner${adminFeedback.type === 'error' ? ' is-error' : ' is-success'}`}
            role={adminFeedback.type === 'error' ? 'alert' : 'status'}
            aria-live={adminFeedback.type === 'error' ? 'assertive' : 'polite'}
          >
            <span>{adminFeedback.text}</span>
          </div>
        )}

        <div className="tbox-admin-toolbar">
          <div className="tbox-info-search">
            <span className="tbox-info-search-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.3 4.3"/></svg>
            </span>
            <input
              type="search"
              className="tbox-info-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={text.adminSearchPlaceholder}
              aria-label={text.adminSearchAria}
              autoComplete="off"
              spellCheck={false}
            />
            {search !== '' && (
              <button
                type="button"
                className="tbox-info-clear"
                onClick={() => setSearch('')}
                aria-label={text.adminSearchClear}
                title={text.adminSearchClear}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/></svg>
              </button>
            )}
          </div>
          <button
            type="button"
            className={`bps-btn ${editorOpen ? 'bps-btn-secondary' : 'bps-btn-primary'} bps-btn-sm`}
            onClick={openNewEditor}
            disabled={editorOpen || saving}
          >
            {text.adminAdd}
          </button>
        </div>

        {renderEditor()}

        {usersLoading && !usersLoaded ? (
          <div className="tbox-admin-state" role="status" aria-live="polite">
            <span className="tbox-spinner" aria-hidden="true" />
            <span>{text.adminLoading}</span>
          </div>
        ) : usersError && !usersLoaded ? (
          <div className="tbox-admin-state" role="alert">
            <span className="tbox-admin-state-title">
              {formatText(text.adminLoadFailed, { reason: usersError || authErrorMessage(null, lang) })}
            </span>
            <button type="button" className="bps-btn bps-btn-secondary bps-btn-sm" onClick={() => loadUsers()}>
              {text.adminRetry}
            </button>
          </div>
        ) : (
          <>
            {usersError && (
              <div className="tbox-info-banner is-error" role="alert">
                <span>{formatText(text.adminLoadFailed, { reason: usersError })}</span>
                <button type="button" className="bps-btn bps-btn-ghost bps-btn-sm" onClick={() => loadUsers()}>
                  {text.adminRetry}
                </button>
              </div>
            )}
            {usersLoading && usersLoaded && (
              <div className="tbox-admin-refreshing" role="status" aria-live="polite">
                <span className="tbox-spinner" aria-hidden="true" />
                <span>{text.adminLoading}</span>
              </div>
            )}
            {users.length === 0 ? (
              <div className="tbox-admin-state">
                <span className="tbox-admin-state-title">{text.adminEmpty}</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="tbox-admin-state">
                <span className="tbox-admin-state-title">{text.adminNoMatch}</span>
              </div>
            ) : (
              <ul className="tbox-admin-list" aria-label={text.tabAdmin}>
                {filteredUsers.map((item) => {
                  const isSelf = item.id === user.id;
                  const rowBusy = rowBusyId === item.id || saving;
                  const disabledAll = saving || editorOpen || rowBusyId != null;
                  const editLabel = formatText(text.adminEditAria, { username: item.username });
                  const toggleLabel = formatText(item.disabled ? text.adminEnableAria : text.adminDisableAria, { username: item.username });
                  const resetLabel = formatText(text.adminResetAria, { username: item.username });
                  const deleteLabel = formatText(text.adminDeleteAria, { username: item.username });
                  const lastLogin = item.lastLoginAt ? formatDateTime(item.lastLoginAt) : '';
                  const confirming = confirmDeleteId === item.id;
                  return (
                    <li key={item.id} className="tbox-admin-user">
                      <div className="tbox-admin-user-head">
                        <span className="tbox-admin-user-name" title={item.displayName || item.username}>
                          {item.displayName || item.username}
                        </span>
                        <span className="tbox-admin-user-username">@{item.username}</span>
                        <span className={`tbox-pill${item.role === 'admin' ? ' is-admin' : ''}`}>
                          {item.role === 'admin' ? text.roleAdmin : text.roleUser}
                        </span>
                        <span className={`tbox-pill${item.disabled ? ' is-disabled' : ' is-enabled'}`}>
                          {item.disabled ? text.adminDisabled : text.adminEnabled}
                        </span>
                        {item.mustChangePassword && (
                          <span className="tbox-pill is-warn">{text.adminMustChangeHint}</span>
                        )}
                        <span className="tbox-admin-user-tools" aria-label={text.toolsLabel}>
                          {toolLabelsFor(item).map((label) => (
                            <span key={label} className="tbox-pill is-tool">{label}</span>
                          ))}
                        </span>
                      </div>
                      <div className="tbox-admin-user-meta">
                        <span className="tbox-admin-user-login">
                          {lastLogin ? formatText(text.adminLastLogin, { time: lastLogin }) : text.adminNeverLoggedIn}
                        </span>
                      </div>
                      <div className="tbox-admin-user-actions">
                        <button
                          type="button"
                          className="bps-btn bps-btn-ghost bps-btn-sm"
                          onClick={() => openEditEditor(item)}
                          disabled={disabledAll}
                          aria-label={editLabel}
                          title={editLabel}
                        >
                          {text.adminEdit}
                        </button>
                        <button
                          type="button"
                          className="bps-btn bps-btn-ghost bps-btn-sm"
                          onClick={() => handleToggleDisabled(item)}
                          disabled={disabledAll || isSelf}
                          aria-label={toggleLabel}
                          title={isSelf ? text.adminSelfDisableTip : toggleLabel}
                        >
                          {item.disabled ? text.adminEnable : text.adminDisable}
                        </button>
                        <button
                          type="button"
                          className="bps-btn bps-btn-ghost bps-btn-sm"
                          onClick={() => openResetEditor(item)}
                          disabled={disabledAll || isSelf}
                          aria-label={resetLabel}
                          title={isSelf ? text.adminSelfResetTip : resetLabel}
                        >
                          {text.adminResetPwd}
                        </button>
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              className="bps-btn bps-btn-ghost bps-btn-sm tbox-danger-btn"
                              onClick={() => handleDelete(item)}
                              disabled={rowBusy}
                              aria-label={text.adminConfirmDelete}
                              title={text.adminConfirmDelete}
                            >
                              {text.adminConfirmDelete}
                            </button>
                            <button
                              type="button"
                              className="bps-btn bps-btn-ghost bps-btn-sm"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={rowBusy}
                            >
                              {text.adminCancel}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="bps-btn bps-btn-ghost bps-btn-sm tbox-danger-btn"
                            onClick={() => handleDelete(item)}
                            disabled={disabledAll || isSelf}
                            aria-label={deleteLabel}
                            title={isSelf ? text.adminSelfDeleteTip : deleteLabel}
                          >
                            {text.adminDelete}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <Dialog
      titleId="tbox-account-dialog-title"
      onClose={onClose}
      sizeClass="tbox-account-modal"
      backdropClass="bps-modal-backdrop-account"
    >
      <div className="bps-modal-head">
        <div className="bps-modal-heading">
          <h2 className="bps-modal-title" id="tbox-account-dialog-title">
            <span className="bps-modal-title-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <circle cx="12" cy="8.2" r="3.4" />
                <path d="M5 19.6c1.3-3.5 4-5.2 7-5.2s5.7 1.7 7 5.2" />
              </svg>
            </span>
            <span>{text.accountDialogTitle}</span>
          </h2>
          <p className="bps-modal-subtitle">{text.accountDialogSubtitle}</p>
        </div>
        <button type="button" className="bps-modal-close" onClick={onClose} aria-label={text.close} title={text.close}>
          {closeIcon()}
        </button>
      </div>

      <div className="bps-modal-body">
        <div className="tbox-account-body">
          {isAdmin && (
            <div className="tbox-account-tabs" role="group" aria-label={text.accountDialogTitle}>
              <button
                type="button"
                className={`tbox-account-tab${view === 'account' ? ' is-active' : ''}`}
                aria-pressed={view === 'account'}
                onClick={() => setView('account')}
              >
                {text.tabAccount}
              </button>
              <button
                type="button"
                className={`tbox-account-tab${view === 'admin' ? ' is-active' : ''}`}
                aria-pressed={view === 'admin'}
                onClick={() => setView('admin')}
              >
                {text.tabAdmin}
              </button>
            </div>
          )}

          {view === 'account' || !isAdmin ? (
            <>
              <section className="tbox-account-section" aria-labelledby="tbox-account-info-title">
                <div className="tbox-account-section-head">
                  <h3 className="tbox-account-section-title" id="tbox-account-info-title">{text.profileInfoTitle}</h3>
                </div>
                <dl className="tbox-account-info">
                  <div className="tbox-account-info-row">
                    <dt>{text.fieldUsername}</dt>
                    <dd>{user.username}</dd>
                  </div>
                  <div className="tbox-account-info-row">
                    <dt>{text.fieldDisplayName}</dt>
                    <dd>{user.displayName || text.displayNameEmpty}</dd>
                  </div>
                  <div className="tbox-account-info-row">
                    <dt>{text.fieldRole}</dt>
                    <dd>{user.role === 'admin' ? text.roleAdmin : text.roleUser}</dd>
                  </div>
                </dl>
              </section>

              <section className="tbox-account-section" aria-labelledby="tbox-account-pwd-title">
                <div className="tbox-account-section-head">
                  <h3 className="tbox-account-section-title" id="tbox-account-pwd-title">{text.pwdSectionTitle}</h3>
                  <span className="tbox-info-section-note">{text.pwdSectionHint}</span>
                </div>
                <PasswordChangeForm
                  text={text}
                  lang={lang}
                  user={user}
                  onUserChange={onUserChange}
                  idPrefix="tbox-account-pwd"
                />
              </section>
            </>
          ) : (
            renderAdmin()
          )}
        </div>
      </div>

      <div className="bps-modal-foot">
        <div className="tbox-account-foot">
          <span className="tbox-info-foot-note">
            {user.displayName || user.username} · {user.username}
          </span>
          <button type="button" className="bps-btn bps-btn-secondary" onClick={onClose}>
            {text.close}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
