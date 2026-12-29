import React, { useEffect, useRef, useState } from 'react';

import Dialog from './Dialog.jsx';
import {
  authErrorMessage,
  changeAccountPassword,
  checkPasswordStrength,
  normalizeUser,
} from './authClient.js';

/** 修改密码表单：用于「账号设置 → 我的账号」，也用于强制改密弹窗。 */
export function PasswordChangeForm({ text, lang = 'zh', user, onUserChange, idPrefix = 'tbox-pwd' }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function handleSubmit(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (busy) return;
    setFeedback(null);
    if (!currentPassword) {
      setFeedback({ type: 'error', text: text.pwdCurrentRequired });
      return;
    }
    if (!newPassword) {
      setFeedback({ type: 'error', text: text.pwdNewRequired });
      return;
    }
    if (!checkPasswordStrength(newPassword).ok) {
      setFeedback({ type: 'error', text: text.pwdRuleError });
      return;
    }
    if (!confirmPassword) {
      setFeedback({ type: 'error', text: text.pwdConfirmRequired });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: text.pwdMismatch });
      return;
    }
    setBusy(true);
    try {
      const data = await changeAccountPassword({
        username: user && user.username,
        currentPassword,
        newPassword,
      });
      if (!mountedRef.current) return;
      const updated = normalizeUser(data && data.user) || { ...user, mustChangePassword: false };
      if (user && user.id && !updated.id) updated.id = user.id;
      // 改密成功后后端应返回新 profile；前端也明确清除强制改密标记，避免旧字段导致弹窗无法关闭。
      updated.mustChangePassword = false;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: text.pwdChanged });
      if (typeof onUserChange === 'function') onUserChange(updated);
    } catch (error) {
      if (!mountedRef.current) return;
      // 已知 code（当前密码错误 / KDF 不可用等）按语言映射；未知 code 回退后端可读 message。
      setFeedback({ type: 'error', text: authErrorMessage(error, lang) });
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  const feedbackClass = feedback
    ? `tbox-form-feedback${feedback.type === 'error' ? ' is-error' : ' is-success'}`
    : '';

  return (
    <form className="tbox-password-form" onSubmit={handleSubmit} noValidate>
      <div className="tbox-field">
        <label className="tbox-label" htmlFor={`${idPrefix}-current`}>
          <span>{text.pwdCurrent}</span>
        </label>
        <input
          id={`${idPrefix}-current`}
          type="password"
          className="tbox-input"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          maxLength={128}
          disabled={busy}
          required
        />
      </div>
      <div className="tbox-field">
        <label className="tbox-label" htmlFor={`${idPrefix}-new`}>
          <span>{text.pwdNew}</span>
        </label>
        <input
          id={`${idPrefix}-new`}
          type="password"
          className="tbox-input"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          maxLength={128}
          aria-describedby={`${idPrefix}-rule`}
          disabled={busy}
          required
        />
        <span className="tbox-field-hint" id={`${idPrefix}-rule`}>{text.pwdRule}</span>
      </div>
      <div className="tbox-field">
        <label className="tbox-label" htmlFor={`${idPrefix}-confirm`}>
          <span>{text.pwdConfirm}</span>
        </label>
        <input
          id={`${idPrefix}-confirm`}
          type="password"
          className="tbox-input"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          maxLength={128}
          disabled={busy}
          required
        />
      </div>
      {feedback && (
        <div
          className={feedbackClass}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live={feedback.type === 'error' ? 'assertive' : 'polite'}
        >
          {feedback.text}
        </div>
      )}
      <div className="tbox-password-actions">
        <button type="submit" className="bps-btn bps-btn-primary" disabled={busy}>
          {busy ? text.pwdSaving : text.pwdSave}
        </button>
      </div>
    </form>
  );
}

/**
 * 强制改密弹窗（mustChangePassword=true）：
 * 不可通过 Escape / 遮罩 / 关闭按钮关闭，只能改密成功或退出登录。
 */
export default function ChangePasswordDialog({ text, lang = 'zh', user, onUserChange, onLogout }) {
  return (
    <Dialog
      titleId="tbox-force-pwd-title"
      describedBy="tbox-force-pwd-desc"
      closable={false}
      sizeClass="tbox-pwd-modal"
      backdropClass="bps-modal-backdrop-pwd"
    >
      <div className="bps-modal-head">
        <div className="bps-modal-heading">
          <h2 className="bps-modal-title" id="tbox-force-pwd-title">
            <span className="bps-modal-title-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
                <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
              </svg>
            </span>
            <span>{text.forceTitle}</span>
          </h2>
          <p className="bps-modal-subtitle" id="tbox-force-pwd-desc">{text.forceSubtitle}</p>
        </div>
      </div>
      <div className="bps-modal-body">
        <div className="tbox-account-body">
          <div className="tbox-account-userline">
            <span className="tbox-account-userline-label">{text.fieldUsername}</span>
            <strong>{user.username}</strong>
            {user.displayName && <span className="tbox-account-userline-name">{user.displayName}</span>}
          </div>
          <div className="tbox-account-note">{text.forceNotice}</div>
          <PasswordChangeForm
            text={text}
            lang={lang}
            user={user}
            onUserChange={onUserChange}
            idPrefix="tbox-force-pwd"
          />
        </div>
      </div>
      <div className="bps-modal-foot">
        <div className="tbox-account-foot">
          <span className="tbox-info-foot-note">{text.forceNotice}</span>
          <button type="button" className="bps-btn bps-btn-ghost" onClick={onLogout}>
            {text.logoutFull}
          </button>
        </div>
      </div>
    </Dialog>
  );
}