import React, { useRef } from 'react';

import Dialog from './Dialog.jsx';

/**
 * 危险操作确认框：基于通用 Dialog（Escape / 遮罩 / 焦点循环）。
 * 默认聚焦「取消」，避免 Enter 误触发重置或删除。
 */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);
  return (
    <Dialog
      titleId="tbox-confirm-title"
      describedBy="tbox-confirm-message"
      onClose={onCancel}
      initialFocusRef={cancelRef}
      sizeClass="tbox-confirm-modal"
      role="alertdialog"
    >
      <h2 className="tbox-confirm-title" id="tbox-confirm-title">{title}</h2>
      <p className="tbox-confirm-message" id="tbox-confirm-message">{message}</p>
      <div className="tbox-confirm-actions">
        <button ref={cancelRef} type="button" className="bps-btn bps-btn-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className="bps-btn bps-btn-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
