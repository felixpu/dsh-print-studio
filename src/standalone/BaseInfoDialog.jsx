import React, { useEffect, useRef, useState } from 'react';

import {
  removePayee,
  removePayer,
  setBaseDefaults,
  upsertPayee,
  upsertPayer,
} from './baseInfoStore.js';
import { PAYMENT_FIELDS } from './paymentTemplate.js';
import { getPaymentPresetOptions } from './paymentPresetStore.js';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function errorText(error, fallback) {
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

function formatText(template, vars) {
  let text = String(template || '');
  for (const key of Object.keys(vars || {})) {
    text = text.split(`{${key}}`).join(String(vars[key] === undefined || vars[key] === null ? '' : vars[key]));
  }
  return text;
}

function emptyEditor(kind) {
  return kind === 'payer'
    ? { kind: 'payer', id: null, name: '', taxNo: '', addressPhone: '' }
    : { kind: 'payee', id: null, name: '', bank: '', bankAccount: '' };
}

/**
 * 基础资料维护弹窗：
 * - 默认填写设置（默认付款/收款单位、部门、经办人）
 * - 付款单位 / 收款单位 列表：搜索、新增、编辑、删除、设为默认
 * - 所有写操作统一经 persist(nextInfo)：成功才更新父级 state；失败保留编辑内容并显示可读错误。
 */
export default function BaseInfoDialog({ text, baseInfo, persist, onClose, presetState = null, rememberPreset = null }) {
  const dialogRef = useRef(null);
  const backdropDownRef = useRef(false);
  const searchInputRef = useRef(null);
  const [search, setSearch] = useState('');
  const [defaultsDraft, setDefaultsDraft] = useState(() => ({
    payerId: baseInfo.defaults.payerId || '',
    payeeId: baseInfo.defaults.payeeId || '',
    department: baseInfo.defaults.department || '',
    handler: baseInfo.defaults.handler || '',
  }));
  const [defaultsFeedback, setDefaultsFeedback] = useState(null);
  const [infoFeedback, setInfoFeedback] = useState(null);
  const [editor, setEditor] = useState(null);
  const [editorError, setEditorError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    try {
      dialog.focus({ preventScroll: true });
    } catch {
      try {
        dialog.focus();
      } catch {
        /* ignore */
      }
    }
  }, []);

  // 成功反馈 3 秒后自动消失；错误反馈保留到下一次操作。
  useEffect(() => {
    if (!defaultsFeedback || defaultsFeedback.type !== 'success') return undefined;
    const timer = setTimeout(() => setDefaultsFeedback(null), 3000);
    return () => clearTimeout(timer);
  }, [defaultsFeedback]);

  useEffect(() => {
    if (!infoFeedback || infoFeedback.type !== 'success') return undefined;
    const timer = setTimeout(() => setInfoFeedback(null), 3000);
    return () => clearTimeout(timer);
  }, [infoFeedback]);

  // 列表里设为默认 / 删除默认项后，同步默认设置草稿。
  useEffect(() => {
    setDefaultsDraft({
      payerId: baseInfo.defaults.payerId || '',
      payeeId: baseInfo.defaults.payeeId || '',
      department: baseInfo.defaults.department || '',
      handler: baseInfo.defaults.handler || '',
    });
  }, [
    baseInfo.defaults.payerId,
    baseInfo.defaults.payeeId,
    baseInfo.defaults.department,
    baseInfo.defaults.handler,
  ]);

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusables = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR)).filter((element) => {
      if (element.hasAttribute('hidden')) return false;
      if (element.getAttribute('aria-hidden') === 'true') return false;
      return element.getClientRects().length > 0;
    });
    if (focusables.length === 0) {
      event.preventDefault();
      try {
        dialog.focus();
      } catch {
        /* ignore */
      }
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    const inside = dialog.contains(active);
    if (event.shiftKey) {
      if (!inside || active === first || active === dialog) {
        event.preventDefault();
        try {
          last.focus();
        } catch {
          /* ignore */
        }
      }
    } else if (!inside || active === last || active === dialog) {
      event.preventDefault();
      try {
        first.focus();
      } catch {
        /* ignore */
      }
    }
  }

  function showInfoFeedback(type, message) {
    setInfoFeedback({ type, message });
  }

  function handleSaveDefaults() {
    setDefaultsFeedback(null);
    if (typeof rememberPreset === 'function') {
      rememberPreset('department', defaultsDraft.department);
      rememberPreset('signHandler', defaultsDraft.handler);
    }
    const next = setBaseDefaults(baseInfo, {
      payerId: defaultsDraft.payerId || '',
      payeeId: defaultsDraft.payeeId || '',
      department: defaultsDraft.department || '',
      handler: defaultsDraft.handler || '',
    });
    const result = persist(next);
    if (!result.ok) {
      setDefaultsFeedback({ type: 'error', message: result.error || text.infoSaveFailedFallback });
      return;
    }
    setDefaultsFeedback({ type: 'success', message: text.infoDefaultsSaved });
  }

  function handleSetDefault(kind, id, name) {
    setInfoFeedback(null);
    const patch = kind === 'payer' ? { payerId: id } : { payeeId: id };
    const next = setBaseDefaults(baseInfo, patch);
    const result = persist(next);
    if (!result.ok) {
      showInfoFeedback('error', result.error || text.infoSaveFailedFallback);
      return;
    }
    showInfoFeedback('success', formatText(text.infoDefaultSet, { name }));
  }

  function handleDelete(kind, id, name) {
    setInfoFeedback(null);
    const next = kind === 'payer' ? removePayer(baseInfo, id) : removePayee(baseInfo, id);
    const result = persist(next);
    if (!result.ok) {
      showInfoFeedback('error', result.error || text.infoSaveFailedFallback);
      return;
    }
    if (editor && editor.kind === kind && editor.id === id) {
      setEditor(null);
      setEditorError('');
    }
    showInfoFeedback('success', formatText(text.infoDeleted, { name }));
  }

  function openNewEditor(kind) {
    setInfoFeedback(null);
    setEditorError('');
    setEditor(emptyEditor(kind));
  }

  function openEditEditor(kind, record) {
    setInfoFeedback(null);
    setEditorError('');
    if (kind === 'payer') {
      setEditor({
        kind: 'payer',
        id: record.id,
        name: record.name || '',
        taxNo: record.taxNo || '',
        addressPhone: record.addressPhone || '',
      });
    } else {
      setEditor({
        kind: 'payee',
        id: record.id,
        name: record.name || '',
        bank: record.bank || '',
        bankAccount: record.bankAccount || '',
      });
    }
  }

  function updateEditorField(field, value) {
    setEditor((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  function handleEditorSave() {
    if (!editor) return;
    setEditorError('');
    let next;
    try {
      if (editor.kind === 'payer') {
        const input = {
          name: editor.name,
          taxNo: editor.taxNo,
          addressPhone: editor.addressPhone,
        };
        if (editor.id) input.id = editor.id;
        next = upsertPayer(baseInfo, input);
      } else {
        const input = {
          name: editor.name,
          bank: editor.bank,
          bankAccount: editor.bankAccount,
        };
        if (editor.id) input.id = editor.id;
        next = upsertPayee(baseInfo, input);
      }
    } catch (error) {
      setEditorError(errorText(error, text.infoSaveFailedFallback));
      return;
    }
    const result = persist(next);
    if (!result.ok) {
      setEditorError(result.error || text.infoSaveFailedFallback);
      return;
    }
    setEditor(null);
    setEditorError('');
    showInfoFeedback('success', formatText(text.infoSavedEntity, { name: editor.name.trim() }));
  }

  function handleCancelEditor() {
    setEditor(null);
    setEditorError('');
  }

  const defaultDepartmentOptions = getPaymentPresetOptions('department', presetState);
  const defaultHandlerOptions = getPaymentPresetOptions('signHandler', presetState);

  const query = search.trim().toLowerCase();
  const matchesQuery = (values) => !query || values.some((value) => String(value || '').toLowerCase().includes(query));
  const payers = baseInfo.payers.filter((item) => matchesQuery([item.name, item.taxNo, item.addressPhone]));
  const payees = baseInfo.payees.filter((item) => matchesQuery([item.name, item.bank, item.bankAccount]));
  const hasSearch = query.length > 0;
  const editorOpen = Boolean(editor);

  function renderEditor(kind) {
    if (!editor || editor.kind !== kind) return null;
    const isPayer = kind === 'payer';
    const titleText = editor.id
      ? (isPayer ? text.infoEditPayerTitle : text.infoEditPayeeTitle)
      : (isPayer ? text.infoNewPayerTitle : text.infoNewPayeeTitle);
    return (
      <div className="tbox-entity-editor">
        <span className="tbox-entity-editor-title">{titleText}</span>
        <div className="tbox-field">
          <label className="tbox-label" htmlFor="tbox-entity-name">{text.infoFieldName}</label>
          <input
            id="tbox-entity-name"
            type="text"
            className="tbox-input"
            value={editor.name}
            maxLength={isPayer ? PAYMENT_FIELDS.payerName.maxLength : PAYMENT_FIELDS.payeeName.maxLength}
            onChange={(event) => updateEditorField('name', event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {isPayer ? (
          <>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor="tbox-entity-taxno">{text.infoFieldTaxNo}</label>
              <input
                id="tbox-entity-taxno"
                type="text"
                className="tbox-input tbox-input-nums"
                value={editor.taxNo}
                maxLength={PAYMENT_FIELDS.payerTaxNo.maxLength}
                onChange={(event) => updateEditorField('taxNo', event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor="tbox-entity-address">{text.infoFieldAddressPhone}</label>
              <textarea
                id="tbox-entity-address"
                className="tbox-textarea"
                rows={2}
                value={editor.addressPhone}
                maxLength={PAYMENT_FIELDS.payerAddressPhone.maxLength}
                onChange={(event) => updateEditorField('addressPhone', event.target.value)}
                spellCheck={false}
              />
            </div>
          </>
        ) : (
          <>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor="tbox-entity-bank">{text.infoFieldBank}</label>
              <input
                id="tbox-entity-bank"
                type="text"
                className="tbox-input"
                value={editor.bank}
                maxLength={PAYMENT_FIELDS.payeeBank.maxLength}
                onChange={(event) => updateEditorField('bank', event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div className="tbox-field">
              <label className="tbox-label" htmlFor="tbox-entity-account">{text.infoFieldBankAccount}</label>
              <input
                id="tbox-entity-account"
                type="text"
                className="tbox-input tbox-input-nums"
                value={editor.bankAccount}
                maxLength={PAYMENT_FIELDS.payeeBankAccount.maxLength}
                onChange={(event) => updateEditorField('bankAccount', event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </>
        )}
        {editorError && (
          <div className="tbox-inline-error" role="alert">{editorError}</div>
        )}
        <div className="tbox-entity-editor-actions">
          <button type="button" className="bps-btn bps-btn-ghost bps-btn-sm" onClick={handleCancelEditor}>
            {text.infoCancel}
          </button>
          <button type="button" className="bps-btn bps-btn-primary bps-btn-sm" onClick={handleEditorSave}>
            {text.infoSave}
          </button>
        </div>
      </div>
    );
  }

  function renderEntityList(kind) {
    const isPayer = kind === 'payer';
    const list = isPayer ? payers : payees;
    const defaultId = isPayer ? baseInfo.defaults.payerId : baseInfo.defaults.payeeId;
    const kindLabel = isPayer ? text.infoKindPayer : text.infoKindPayee;
    if (list.length === 0) {
      return (
        <div className="tbox-entity-empty">
          {hasSearch ? text.infoNoMatch : (isPayer ? text.infoNoPayer : text.infoNoPayee)}
        </div>
      );
    }
    return (
      <ul className="tbox-entity-list" aria-label={isPayer ? text.infoPayersTitle : text.infoPayeesTitle}>
        {list.map((item) => {
          const isDefault = defaultId === item.id;
          const metaParts = isPayer
            ? [item.taxNo, item.addressPhone]
            : [item.bank, item.bankAccount];
          const metaText = metaParts.filter((part) => typeof part === 'string' && part.trim()).join(' · ');
          return (
            <li key={item.id} className="tbox-entity-item">
              <div className="tbox-entity-head">
                <span className="tbox-entity-name" title={item.name}>{item.name}</span>
                {isDefault && <span className="tbox-entity-badge">{text.infoDefaultBadge}</span>}
              </div>
              {metaText && <div className="tbox-entity-meta" title={metaText}>{metaText}</div>}
              <div className="tbox-entity-actions">
                <button
                  type="button"
                  className="bps-btn bps-btn-ghost bps-btn-sm"
                  onClick={() => openEditEditor(kind, item)}
                  disabled={editorOpen}
                  aria-label={formatText(text.infoEditAria, { kind: kindLabel, name: item.name })}
                  title={formatText(text.infoEditAria, { kind: kindLabel, name: item.name })}
                >
                  {text.infoEdit}
                </button>
                <button
                  type="button"
                  className="bps-btn bps-btn-ghost bps-btn-sm"
                  onClick={() => handleSetDefault(kind, item.id, item.name)}
                  disabled={editorOpen || isDefault}
                  aria-label={formatText(text.infoDefaultAria, { kind: kindLabel, name: item.name })}
                  title={formatText(text.infoDefaultAria, { kind: kindLabel, name: item.name })}
                >
                  {text.infoSetDefault}
                </button>
                <button
                  type="button"
                  className="bps-btn bps-btn-ghost bps-btn-sm tbox-danger-btn"
                  onClick={() => handleDelete(kind, item.id, item.name)}
                  disabled={editorOpen}
                  aria-label={formatText(text.infoDeleteAria, { kind: kindLabel, name: item.name })}
                  title={formatText(text.infoDeleteAria, { kind: kindLabel, name: item.name })}
                >
                  {text.infoDelete}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div
      className="bps-modal-backdrop bps-modal-backdrop-info"
      onMouseDown={(event) => {
        backdropDownRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // 在 click 阶段关闭，确保卸载后的焦点能回到触发按钮。
        const startedOnBackdrop = backdropDownRef.current;
        backdropDownRef.current = false;
        if (startedOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="bps-modal bps-modal-info tbox-info-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tbox-info-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="bps-modal-head">
          <div className="bps-modal-heading">
            <h2 className="bps-modal-title" id="tbox-info-title">
              <span className="bps-modal-title-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M4 6.5h16M4 12h16M4 17.5h10" />
                  <circle cx="7" cy="6.5" r="1.5" fill="currentColor" stroke="none" />
                  <circle cx="16.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span>{text.infoModalTitle}</span>
            </h2>
            <p className="bps-modal-subtitle">{text.infoModalSubtitle}</p>
          </div>
          <button
            type="button"
            className="bps-modal-close"
            onClick={onClose}
            aria-label={text.infoClose}
            title={text.infoClose}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
            </svg>
          </button>
        </div>

        <div className="bps-modal-body">
          <div className="tbox-info-body">
            {infoFeedback && (
              <div
                className={`tbox-info-banner${infoFeedback.type === 'error' ? ' is-error' : ' is-success'}`}
                role={infoFeedback.type === 'error' ? 'alert' : 'status'}
                aria-live={infoFeedback.type === 'error' ? 'assertive' : 'polite'}
              >
                <span className="tbox-info-banner-icon">
                  {infoFeedback.type === 'error' ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.3 5.3 3.2 17.9A1.9 1.9 0 0 0 4.8 20.8h14.4a1.9 1.9 0 0 0 1.6-2.9L13.7 5.3a2 2 0 0 0-3.4 0z"/><path d="M12 10v4.2"/><circle cx="12" cy="17" r=".75" fill="currentColor" stroke="none"/></svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="m8.4 12.2 2.5 2.5 4.7-5.1"/></svg>
                  )}
                </span>
                <span>{infoFeedback.message}</span>
              </div>
            )}

            <section className="tbox-info-section" aria-labelledby="tbox-info-defaults-title">
              <div className="tbox-info-section-head">
                <h3 className="tbox-info-section-title" id="tbox-info-defaults-title">{text.infoDefaultsTitle}</h3>
                <span className="tbox-info-section-note">{text.infoDefaultsNote}</span>
              </div>
              <div className="tbox-info-defaults">
                <div className="tbox-field">
                  <label className="tbox-label" htmlFor="tbox-default-payer">{text.infoDefaultPayer}</label>
                  <select
                    id="tbox-default-payer"
                    className="tbox-select"
                    value={defaultsDraft.payerId}
                    onChange={(event) => {
                      setDefaultsFeedback(null);
                      setDefaultsDraft((prev) => ({ ...prev, payerId: event.target.value }));
                    }}
                  >
                    <option value="">{text.infoDefaultNone}</option>
                    {baseInfo.payers.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
                <div className="tbox-field">
                  <label className="tbox-label" htmlFor="tbox-default-payee">{text.infoDefaultPayee}</label>
                  <select
                    id="tbox-default-payee"
                    className="tbox-select"
                    value={defaultsDraft.payeeId}
                    onChange={(event) => {
                      setDefaultsFeedback(null);
                      setDefaultsDraft((prev) => ({ ...prev, payeeId: event.target.value }));
                    }}
                  >
                    <option value="">{text.infoDefaultNone}</option>
                    {baseInfo.payees.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </div>
                <div className="tbox-field">
                  <label className="tbox-label" htmlFor="tbox-default-department">{text.infoDefaultDepartment}</label>
                  <input
                    id="tbox-default-department"
                    type="text"
                    className="tbox-input"
                    value={defaultsDraft.department}
                    maxLength={PAYMENT_FIELDS.department.maxLength}
                    onChange={(event) => {
                      setDefaultsFeedback(null);
                      setDefaultsDraft((prev) => ({ ...prev, department: event.target.value }));
                    }}
                    onBlur={(event) => {
                      if (typeof rememberPreset === 'function') rememberPreset('department', event.target.value);
                    }}
                    list="tbox-default-department-presets"
                    title={text.presetInputTitle}
                    placeholder={text.placeholderDepartment}
                    autoComplete="off"
                  />
                  <datalist id="tbox-default-department-presets">
                    {defaultDepartmentOptions.map((option) => <option key={option} value={option} />)}
                  </datalist>
                </div>
                <div className="tbox-field">
                  <label className="tbox-label" htmlFor="tbox-default-handler">{text.infoDefaultHandler}</label>
                  <input
                    id="tbox-default-handler"
                    type="text"
                    className="tbox-input"
                    value={defaultsDraft.handler}
                    maxLength={PAYMENT_FIELDS.signHandler.maxLength}
                    onChange={(event) => {
                      setDefaultsFeedback(null);
                      setDefaultsDraft((prev) => ({ ...prev, handler: event.target.value }));
                    }}
                    onBlur={(event) => {
                      if (typeof rememberPreset === 'function') rememberPreset('signHandler', event.target.value);
                    }}
                    list="tbox-default-handler-presets"
                    title={text.presetInputTitle}
                    placeholder={text.placeholderHandler}
                    autoComplete="off"
                  />
                  <datalist id="tbox-default-handler-presets">
                    {defaultHandlerOptions.map((option) => <option key={option} value={option} />)}
                  </datalist>
                </div>
              </div>
              <div className="tbox-info-save-row">
                {defaultsFeedback && (
                  <span
                    className={`tbox-info-feedback${defaultsFeedback.type === 'error' ? ' is-error' : ''}`}
                    role={defaultsFeedback.type === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                  >
                    {defaultsFeedback.message}
                  </span>
                )}
                <button type="button" className="bps-btn bps-btn-primary bps-btn-sm" onClick={handleSaveDefaults}>
                  {text.infoDefaultsSave}
                </button>
              </div>
            </section>

            <section className="tbox-info-section" aria-labelledby="tbox-info-units-title">
              <div className="tbox-info-section-head">
                <h3 className="tbox-info-section-title" id="tbox-info-units-title">{text.infoUnitsTitle}</h3>
                <div className="tbox-info-search">
                  <span className="tbox-info-search-icon" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.3 4.3"/></svg>
                  </span>
                  <input
                    ref={searchInputRef}
                    type="search"
                    className="tbox-info-search-input"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={text.infoSearchPlaceholder}
                    aria-label={text.infoSearchPlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {search !== '' && (
                    <button
                      type="button"
                      className="tbox-info-clear"
                      onClick={() => {
                        setSearch('');
                        try {
                          searchInputRef.current && searchInputRef.current.focus();
                        } catch {
                          /* ignore */
                        }
                      }}
                      aria-label={text.infoSearchClear}
                      title={text.infoSearchClear}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/></svg>
                    </button>
                  )}
                </div>
              </div>

              <div className="tbox-info-lists">
                <div className="tbox-entity-section" aria-label={text.infoPayersTitle}>
                  <div className="tbox-info-section-head">
                    <h4 className="tbox-info-section-title">
                      {text.infoPayersTitle}
                      <span className="tbox-info-count">（{payers.length}）</span>
                    </h4>
                    <button
                      type="button"
                      className="bps-btn bps-btn-secondary bps-btn-sm"
                      onClick={() => openNewEditor('payer')}
                      disabled={editorOpen}
                    >
                      {text.infoAddPayer}
                    </button>
                  </div>
                  {renderEditor('payer')}
                  {renderEntityList('payer')}
                </div>

                <div className="tbox-entity-section" aria-label={text.infoPayeesTitle}>
                  <div className="tbox-info-section-head">
                    <h4 className="tbox-info-section-title">
                      {text.infoPayeesTitle}
                      <span className="tbox-info-count">（{payees.length}）</span>
                    </h4>
                    <button
                      type="button"
                      className="bps-btn bps-btn-secondary bps-btn-sm"
                      onClick={() => openNewEditor('payee')}
                      disabled={editorOpen}
                    >
                      {text.infoAddPayee}
                    </button>
                  </div>
                  {renderEditor('payee')}
                  {renderEntityList('payee')}
                </div>
              </div>
            </section>
          </div>
        </div>

        <div className="bps-modal-foot">
          <div className="tbox-info-foot">
            <span className="tbox-info-foot-note">{text.infoFooterNote}</span>
            <button type="button" className="bps-btn bps-btn-secondary" onClick={onClose}>
              {text.infoClose}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
