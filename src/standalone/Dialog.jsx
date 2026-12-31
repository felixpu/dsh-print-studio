import React, { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 打印工具箱通用模态外壳（沿用 App CSS 的 .bps-modal 样式）。
 * - role 默认 dialog（可传 alertdialog）/ aria-modal / aria-labelledby；
 * - 打开聚焦 initialFocusRef 或对话框本身；
 * - Tab / Shift+Tab 焦点循环；
 * - closable=false 时屏蔽 Escape 与遮罩关闭（强制改密用）。
 * 关闭后的焦点恢复由父组件在移除 inert 后处理。
 */
export default function Dialog({
  titleId,
  describedBy,
  onClose,
  closable = true,
  initialFocusRef,
  sizeClass = '',
  backdropClass = '',
  role = 'dialog',
  children,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const target = initialFocusRef && initialFocusRef.current ? initialFocusRef.current : dialog;
    try {
      target.focus({ preventScroll: true });
    } catch {
      try {
        target.focus();
      } catch {
        /* ignore */
      }
    }
  }, [initialFocusRef]);

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      if (!closable) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (typeof onClose === 'function') onClose();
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

  return (
    <div
      className={`bps-modal-backdrop ${backdropClass}`.trim()}
      onMouseDown={(event) => {
        if (closable && event.target === event.currentTarget && typeof onClose === 'function') onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`bps-modal ${sizeClass}`.trim()}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>
  );
}
