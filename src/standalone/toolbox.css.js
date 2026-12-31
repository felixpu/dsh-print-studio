/**
 * 独立 PWA「打印工具箱」外壳 + 付款申请单工具样式。
 * 所有选择器使用 .tbox- 前缀；颜色只使用 public/index.html 提供的 --dsw-alias-* token。
 * 付款申请单打印稿/预览 iframe 内的样式在 src/standalone/paymentTemplate.js 中自带（白纸黑字）。
 */
export const TOOLBOX_CSS = `
/* ==========================================================================
   打印工具箱外壳
   ========================================================================== */

.tbox-root {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
}

.tbox-root *,
.tbox-root *::before,
.tbox-root *::after {
  box-sizing: border-box;
}

.tbox-root :where(button, a):focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.tbox-icon {
  display: block;
  flex: none;
}

/* ---------- 顶部品牌栏 + 工具切换 ---------- */

.tbox-topbar {
  position: sticky;
  top: 0;
  z-index: 500;
  background: var(--dsw-alias-bg-layer-1);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.tbox-topbar-inner {
  max-width: 1440px;
  margin: 0 auto;
  padding: 11px 24px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
  min-width: 0;
}

.tbox-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 0 1 auto;
}

.tbox-brand-mark {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-brand-primary);
  background: transparent;
  border: 1px solid var(--dsw-alias-border-l1);
}

.tbox-brand-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.tbox-brand-title {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.3;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}

.tbox-tabs {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 2px;
  padding: 2px;
  min-width: 0;
  max-width: 100%;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}

.tbox-tab {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 36px;
  padding: 4px 11px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tbox-tab:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
}

.tbox-tab.is-active {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-border-l1));
}

.tbox-tab-icon {
  display: inline-flex;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}

.tbox-tab.is-active .tbox-tab-icon {
  color: var(--dsw-alias-brand-primary);
}

.tbox-tab-text {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
}

.tbox-tab-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
}

.tbox-main {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.tbox-tool {
  flex: 1 1 auto;
  min-width: 0;
}

.tbox-tool[hidden] {
  display: none !important;
}

/* ==========================================================================
   付款申请单工具
   ========================================================================== */

.tbox-payment {
  position: relative;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 100%;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
}

.tbox-payment-page {
  flex: 1 1 auto;
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  padding: 20px 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: var(--dsw-alias-bg-base);
}

/* ---------- 付款页头 ---------- */

.tbox-pay-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 20px;
  min-width: 0;
}

.tbox-pay-heading {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
  flex: 1 1 320px;
}

.tbox-pay-logo {
  display: none !important;
}

.tbox-pay-title-wrap {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.tbox-pay-title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.01em;
  color: var(--dsw-alias-label-primary);
}

.tbox-pay-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
}

.tbox-pay-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
}

/* ---------- 横幅提示 ---------- */

.tbox-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--dsw-alias-label-primary);
  animation: tbox-rise 0.18s ease-out;
}

.tbox-banner-icon {
  flex: none;
  display: grid;
  place-items: center;
  margin-top: 1px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-banner-text {
  flex: 1 1 auto;
  min-width: 0;
  word-break: break-word;
}

.tbox-banner-success {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 5%, var(--dsw-alias-bg-layer-1));
}

.tbox-banner-success .tbox-banner-icon { color: var(--dsw-alias-state-success-primary); }

.tbox-banner-warn {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 5%, var(--dsw-alias-bg-layer-1));
}

.tbox-banner-warn .tbox-banner-icon { color: var(--dsw-alias-state-warn-primary); }

.tbox-banner-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, var(--dsw-alias-bg-layer-1));
}

.tbox-banner-error .tbox-banner-icon { color: var(--dsw-alias-state-error-primary); }

.tbox-banner-info {
  border-color: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 24%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 4%, var(--dsw-alias-bg-layer-1));
}

.tbox-banner-info .tbox-banner-icon { color: var(--dsw-alias-state-idle-primary); }

/* ---------- 两栏：填写 + 预览 ---------- */

.tbox-pay-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(420px, 1.2fr);
  align-items: start;
  gap: 16px;
  min-width: 0;
}

.tbox-card {
  min-width: 0;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: none;
}

.tbox-form-card {
  display: flex;
  flex-direction: column;
}

.tbox-form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 16px 20px 10px;
}

.tbox-form-head-main {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}

.tbox-form-context {
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.tbox-form-head-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.tbox-form-more-wrap {
  position: relative;
  min-width: 0;
}

.tbox-form-more-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 500;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 170px;
  max-width: calc(100vw - 24px);
  padding: 6px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 14px 32px -20px rgba(15, 23, 42, 0.4);
}

.tbox-form-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-primary);
}

.tbox-form-title-icon {
  display: none;
}

.tbox-form-note {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}

.tbox-form-body {
  padding: 0 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.tbox-form-tip {
  margin: 0;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}

.tbox-form-tip > svg {
  flex: none;
  margin-top: 2px;
}

.tbox-empty-callout {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.55;
}

.tbox-empty-callout-icon {
  flex: none;
  display: grid;
  place-items: center;
  margin-top: 1px;
  color: var(--dsw-alias-label-secondary);
}

/* ---------- 表单分组与控件 ---------- */

.tbox-group {
  padding-top: 18px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}

.tbox-group:first-of-type {
  padding-top: 0;
  border-top: none;
}

.tbox-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px 10px;
  margin-bottom: 10px;
  min-width: 0;
}

.tbox-group-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-primary);
}

.tbox-group-hint {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}

.tbox-group-aside {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 8px;
  min-width: 0;
}

.tbox-save-status {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-state-success-primary);
  max-width: 220px;
  text-align: right;
}

.tbox-save-status.is-error {
  color: var(--dsw-alias-state-error-primary);
}

.tbox-save-status.is-busy {
  color: var(--dsw-alias-label-secondary);
}

.tbox-field-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-width: 0;
}

.tbox-field-foot .bps-btn {
  min-height: 30px;
  padding: 0 8px;
  font-size: 12px;
}

.tbox-field-foot .tbox-save-status {
  max-width: none;
  margin: 0;
  text-align: left;
  font-size: 12px;
}

.tbox-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
  min-width: 0;
}

.tbox-form-grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.tbox-span-2 {
  grid-column: 1 / -1;
}

.tbox-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.tbox-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--dsw-alias-label-primary);
}

.tbox-label-note {
  font-size: 12px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
  opacity: 1;
  text-align: right;
  white-space: normal;
  overflow-wrap: anywhere;
}

.tbox-input,
.tbox-select,
.tbox-textarea {
  width: 100%;
  min-width: 0;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 1.45;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.tbox-input,
.tbox-select {
  height: 40px;
  padding: 0 12px;
}

.tbox-select {
  cursor: pointer;
  padding-right: 8px;
}

.tbox-textarea {
  min-height: 64px;
  padding: 10px 12px;
  line-height: 1.5;
  resize: vertical;
}

.tbox-textarea-reason {
  min-height: 88px;
}

.tbox-input::placeholder,
.tbox-textarea::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: 1;
}

.tbox-input:hover:not(:disabled),
.tbox-select:hover:not(:disabled),
.tbox-textarea:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-control-border, #64748b) 72%, var(--dsw-alias-label-primary));
}

.tbox-input:focus,
.tbox-select:focus,
.tbox-textarea:focus {
  border-color: var(--dsw-alias-brand-primary);
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
  box-shadow: none;
}

.tbox-input:disabled,
.tbox-select:disabled,
.tbox-textarea:disabled {
  opacity: 0.56;
  cursor: not-allowed;
}

.tbox-input-nums {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}

.tbox-counter {
  align-self: flex-end;
  font-size: 12px;
  line-height: 1.4;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

.tbox-select-empty {
  color: var(--dsw-alias-label-secondary);
}

/* ---------- 右侧预览 ---------- */

.tbox-preview-card {
  /* 放大预览后整卡高度可能超过视口：取消 sticky，避免纸张/提示/pager 底部被固定裁切。 */
  position: static;
  top: auto;
  align-self: start;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-radius: 8px;
  box-shadow: none;
}

.tbox-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-bottom: 10px;
}

.tbox-preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin: 0 0 10px;
  min-width: 0;
}

.tbox-preview-toolbar .tbox-per-page {
  gap: 6px;
}

.tbox-preview-toolbar .tbox-preview-pager {
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  justify-content: flex-end;
  gap: 6px;
  flex: 0 1 auto;
}

.tbox-preview-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-primary);
}

.tbox-preview-title-icon {
  display: none;
}

.tbox-preview-meta {
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 4px;
  padding: 3px 8px;
  white-space: nowrap;
}

.tbox-preview-stage {
  width: 100%;
  padding: 14px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}

.tbox-preview-wrap {
  position: relative;
  width: 100%;
  max-width: min(700px, max(300px, calc((100vh - 130px) * 0.70707)));
  margin: 0 auto;
  aspect-ratio: 210 / 297;
  overflow: hidden;
  border-radius: 2px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
}

@media (prefers-color-scheme: dark) {
  .tbox-preview-wrap {
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
  }
}

.tbox-preview-frame {
  position: absolute;
  left: 0;
  top: 0;
  display: block;
  border: 0;
  background: #ffffff;
  transform-origin: top left;
  pointer-events: none;
}

.tbox-preview-note {
  margin: 9px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
}

.tbox-preview-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}

/* ---------- 弹窗内：基础资料维护 ---------- */

.bps-modal.tbox-info-modal {
  width: min(100%, 820px);
}

.tbox-info-modal .bps-modal-title-icon {
  display: inline-flex;
  color: var(--dsw-alias-brand-primary);
}

.tbox-info-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.tbox-info-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
}

.tbox-info-banner.is-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}

.tbox-info-banner.is-success {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 5%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}

.tbox-info-banner-icon {
  flex: none;
  display: grid;
  place-items: center;
  margin-top: 1px;
}

.tbox-info-banner > span:last-child {
  flex: 1 1 auto;
  min-width: 0;
  word-break: break-word;
}

.tbox-info-section {
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  min-width: 0;
}

.tbox-info-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px 10px;
  margin-bottom: 9px;
  min-width: 0;
}

.tbox-info-section-head .tbox-info-search {
  flex: 1 1 220px;
  max-width: 320px;
}

.tbox-info-count {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.tbox-info-section-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-primary);
}

.tbox-info-section-note {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}

.tbox-info-defaults {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
  min-width: 0;
}

.tbox-info-save-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.tbox-info-feedback {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-state-success-primary);
  margin-right: auto;
  word-break: break-word;
}

.tbox-info-feedback.is-error {
  color: var(--dsw-alias-state-error-primary);
}

.tbox-info-search {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.tbox-info-search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  color: var(--dsw-alias-label-secondary);
  pointer-events: none;
}

.tbox-info-search-input {
  width: 100%;
  height: 36px;
  padding: 0 34px 0 32px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}

.tbox-info-search-input::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: 1;
}

.tbox-info-search-input:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-control-border, #64748b) 72%, var(--dsw-alias-label-primary));
}

.tbox-info-search-input:focus {
  border-color: var(--dsw-alias-brand-primary);
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
  box-shadow: none;
}

.tbox-info-clear {
  appearance: none;
  -webkit-appearance: none;
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.tbox-info-clear:hover {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}

.tbox-info-lists {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
  min-width: 0;
}

.tbox-entity-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.tbox-entity-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 230px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent) transparent;
}

.tbox-entity-list::-webkit-scrollbar,
.tbox-info-modal .bps-modal-body::-webkit-scrollbar {
  width: 6px;
}

.tbox-entity-list::-webkit-scrollbar-thumb {
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent);
}

.tbox-entity-empty {
  padding: 16px 10px;
  border-radius: 6px;
  border: 1px dashed var(--dsw-alias-border-l2);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
}

.tbox-entity-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px 11px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-entity-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  min-width: 0;
}

.tbox-entity-name {
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
}

.tbox-entity-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
  white-space: nowrap;
}

.tbox-entity-meta {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbox-entity-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.tbox-entity-actions .bps-btn {
  min-height: 32px;
  padding: 0 9px;
  font-size: 12.5px;
  gap: 5px;
}

.tbox-danger-btn:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.tbox-entity-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
  min-width: 0;
}

.tbox-entity-editor-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.tbox-entity-editor-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.tbox-inline-error {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-state-error-primary);
  word-break: break-word;
}

.tbox-inline-success {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-state-success-primary);
  word-break: break-word;
}

.tbox-info-foot {
  flex: 1 1 auto;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.tbox-info-foot-note {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

/* ==========================================================================
   账号区域 / 账号设置 / 管理员 / 强制改密 / 无工具权限
   ========================================================================== */

.tbox-account {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px 8px;
  min-width: 0;
  flex: 0 1 auto;
  max-width: 100%;
}

.tbox-account-menu-wrap {
  position: relative;
  min-width: 0;
  max-width: 100%;
}

.tbox-account-trigger {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  min-width: 0;
  max-width: 100%;
  padding: 3px 9px 3px 4px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tbox-account-trigger:hover {
  background: var(--dsw-alias-bg-base);
  border-color: color-mix(in srgb, var(--dsw-alias-control-border, #64748b) 72%, var(--dsw-alias-label-primary));
}

.tbox-account-trigger:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.tbox-account-trigger .tbox-user-name {
  max-width: 120px;
}

.tbox-account-chevron {
  display: inline-flex;
  flex: none;
  color: var(--dsw-alias-label-secondary);
}

.tbox-account-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 600;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 210px;
  max-width: calc(100vw - 24px);
  padding: 6px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 14px 32px -20px rgba(15, 23, 42, 0.4);
}

.tbox-account-menu-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 9px 9px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  font-size: 12.5px;
}

.tbox-account-menu-head strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-label-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbox-account-menu-username {
  overflow: hidden;
  font-size: 12px;
  line-height: 1.4;
  color: var(--dsw-alias-label-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbox-account-menu-head .tbox-role-badge {
  align-self: flex-start;
  display: inline-flex;
}

.tbox-menu-item {
  appearance: none;
  -webkit-appearance: none;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.tbox-menu-item svg {
  flex: none;
}

.tbox-menu-item:hover {
  background: var(--dsw-alias-bg-base);
}

.tbox-menu-item:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}

.tbox-menu-item-danger {
  color: var(--dsw-alias-state-error-primary);
}

.tbox-menu-item-danger:hover {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.tbox-account-menu-sep {
  height: 1px;
  margin: 5px 4px;
  background: var(--dsw-alias-border-l1);
}

.tbox-user-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 3px 8px 3px 4px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-user-avatar {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
}

.tbox-user-name {
  min-width: 0;
  max-width: 140px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbox-role-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
  white-space: nowrap;
}

.tbox-offline-chip {
  flex: none;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 78%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent);
  white-space: nowrap;
}

.tbox-account-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}

.tbox-account-btn {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tbox-account-btn:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  border-color: var(--dsw-alias-border-l2);
}

.tbox-account-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tbox-logout-btn:hover {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

/* ---------- 无工具权限空态 ---------- */

.tbox-empty-tools {
  flex: 1 1 auto;
  min-height: 52vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 20px;
  text-align: center;
}

.tbox-empty-tools-icon {
  width: 54px;
  height: 54px;
  margin-bottom: 4px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}

.tbox-empty-tools-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.tbox-empty-tools-desc {
  margin: 0;
  max-width: 420px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}

/* ---------- 账号 / 改密弹窗 ---------- */

.bps-modal.tbox-account-modal {
  width: min(100%, 760px);
}

.bps-modal.tbox-pwd-modal {
  width: min(100%, 500px);
}

.tbox-account-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.tbox-account-tabs {
  display: inline-flex;
  align-self: flex-start;
  flex-wrap: wrap;
  gap: 3px;
  padding: 3px;
  max-width: 100%;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}

.tbox-account-tab {
  appearance: none;
  -webkit-appearance: none;
  min-height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.tbox-account-tab:hover {
  color: var(--dsw-alias-label-primary);
}

.tbox-account-tab.is-active {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, var(--dsw-alias-border-l1));
}

.tbox-account-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-account-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.tbox-account-section-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-primary);
}

.tbox-account-info {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px 11px;
}

.tbox-account-info-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-account-info-row dt {
  margin: 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-account-info-row dd {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}

.tbox-account-note {
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.tbox-account-userline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
}

.tbox-account-userline-label {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-account-userline-name {
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
}

.tbox-account-foot {
  flex: 1 1 auto;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.tbox-password-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.tbox-password-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.tbox-field-hint {
  display: block;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.tbox-form-feedback {
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-word;
  border: 1px solid var(--dsw-alias-border-l1);
}

.tbox-form-feedback.is-error {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, var(--dsw-alias-border-l1));
}

.tbox-form-feedback.is-success {
  color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 78%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 5%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, var(--dsw-alias-border-l1));
}

/* ---------- 账号管理（管理员） ---------- */

.tbox-admin-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.tbox-admin-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 10px;
  min-width: 0;
}

.tbox-admin-toolbar .tbox-info-search {
  flex: 1 1 220px;
  min-width: 0;
}

.tbox-admin-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 16px 34px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
}

.tbox-admin-state-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.tbox-admin-refreshing {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 2px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-admin-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tbox-admin-user {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-admin-user-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  min-width: 0;
}

.tbox-admin-user-tools {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.tbox-admin-user-name {
  min-width: 0;
  max-width: 260px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tbox-admin-user-username {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.tbox-pill {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.tbox-pill.is-admin {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
}

.tbox-pill.is-enabled {
  color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 75%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 9%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent);
}

.tbox-pill.is-disabled {
  color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 78%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
}

.tbox-pill.is-tool {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 70%, var(--dsw-alias-bg-base));
  border-color: var(--dsw-alias-border-l1);
}

.tbox-pill.is-warn {
  color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 78%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent);
}

.tbox-admin-user-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.tbox-admin-user-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.tbox-admin-user-actions .bps-btn {
  min-height: 32px;
  padding: 0 9px;
  font-size: 12.5px;
  gap: 5px;
}

.tbox-admin-editor {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px dashed var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base);
}

.tbox-admin-editor-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;
}

.tbox-admin-editor-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.tbox-admin-editor-user {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-admin-editor-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

.tbox-admin-readonly {
  min-height: 32px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.tbox-checkbox-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
}

.tbox-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}

.tbox-checkbox input {
  width: 15px;
  height: 15px;
  accent-color: var(--dsw-alias-brand-primary);
}

.tbox-checkbox input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* ==========================================================================
   多份申请单：份列表 / 操作条 / 每页份数 / 预览翻页
   ========================================================================== */

.tbox-forms-panel {
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}

.tbox-forms-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 10px;
  min-width: 0;
}

.tbox-forms-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 260px;
  min-width: 0;
  padding: 2px 2px 3px;
  overflow-x: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent) transparent;
}

.tbox-forms-tabs::-webkit-scrollbar {
  height: 5px;
}

.tbox-forms-tabs::-webkit-scrollbar-thumb {
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent);
}

.tbox-form-chip {
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  min-height: 34px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tbox-form-chip:hover {
  color: var(--dsw-alias-label-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-control-border, #64748b) 72%, var(--dsw-alias-label-primary));
}

.tbox-form-chip.is-active {
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, var(--dsw-alias-border-l1));
}

.tbox-forms-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex: 0 1 auto;
  min-width: 0;
}

.tbox-forms-actions .bps-btn {
  min-height: 32px;
  padding: 0 9px;
  font-size: 12.5px;
  gap: 5px;
}

.tbox-form-delete-btn:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.tbox-forms-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  min-width: 0;
}

.tbox-forms-summary {
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

.tbox-per-page {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  flex: none;
  min-width: 0;
}

.tbox-per-page-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.tbox-per-page-options {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-layer-2);
}

.tbox-per-page-btn {
  appearance: none;
  -webkit-appearance: none;
  min-height: 30px;
  padding: 0 10px;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.tbox-per-page-btn:hover {
  color: var(--dsw-alias-label-primary);
}

.tbox-per-page-btn.is-active {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, var(--dsw-alias-border-l1));
}

.tbox-form-chip:focus-visible,
.tbox-per-page-btn:focus-visible,
.tbox-pager-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.tbox-preview-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.tbox-pager-btn {
  appearance: none;
  -webkit-appearance: none;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-control-border, #64748b);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.tbox-pager-btn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-control-border, #64748b) 72%, var(--dsw-alias-label-primary));
  background: var(--dsw-alias-bg-base);
}

.tbox-pager-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.tbox-pager-indicator {
  min-width: 90px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
}

.tbox-reason-preset-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.tbox-amount-uppercase {
  display: block;
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  word-break: break-word;
}

.bps-modal.tbox-confirm-modal {
  width: min(100%, 440px);
}

.tbox-confirm-title {
  margin: 0;
  padding: 18px 20px 8px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--dsw-alias-label-primary);
}

.tbox-confirm-message {
  margin: 0;
  padding: 0 20px 16px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}

.tbox-confirm-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 20px 18px;
}

.tbox-root .bps-btn-danger {
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
  box-shadow: none;
}

.tbox-root .bps-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 86%, var(--dsw-alias-label-primary));
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 86%, var(--dsw-alias-label-primary));
}

.tbox-mobile-view-switch {
  display: none;
}

/* ---------- 隐藏下载锚点 ---------- */

.tbox-visually-hidden {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

/* ==========================================================================
   响应式
   ========================================================================== */

@media (max-width: 1120px) {
  .tbox-preview-wrap {
    max-width: 620px;
  }
}

@media (max-width: 980px) {
  .tbox-payment-page {
    padding-bottom: 88px;
  }
  .tbox-pay-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .tbox-preview-card {
    position: static;
  }
  .tbox-preview-wrap {
    max-width: 620px;
  }
  .tbox-mobile-view-switch {
    display: inline-flex;
    position: fixed;
    left: 50%;
    bottom: max(12px, env(safe-area-inset-bottom));
    z-index: 40;
    transform: translateX(-50%);
    margin: 0;
    padding: 3px;
    gap: 3px;
    border: 1px solid var(--dsw-alias-control-border, #64748b);
    border-radius: 8px;
    background: var(--dsw-alias-bg-layer-1);
    box-shadow: 0 6px 18px -12px rgba(15, 23, 42, 0.4);
  }
  .tbox-mobile-view-btn {
    appearance: none;
    -webkit-appearance: none;
    min-height: 40px;
    padding: 0 18px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--dsw-alias-label-secondary);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }
  .tbox-mobile-view-btn.is-active {
    background: var(--dsw-alias-brand-primary);
    color: var(--dsw-alias-bg-base);
  }
  .tbox-mobile-view-btn:focus-visible {
    outline: 2px solid var(--dsw-alias-brand-primary);
    outline-offset: 2px;
  }
  .tbox-payment.is-mobile-preview .tbox-forms-panel,
  .tbox-payment.is-mobile-preview .tbox-form-card {
    display: none !important;
  }
  .tbox-payment.is-mobile-form .tbox-preview-card {
    display: none !important;
  }
}

@media (max-width: 760px) {
  .tbox-topbar-inner {
    padding: 9px 14px;
    gap: 8px 10px;
  }
  .tbox-account-trigger {
    min-height: 40px;
  }
  .tbox-account-trigger .tbox-user-name {
    max-width: 92px;
  }
  .tbox-menu-item {
    min-height: 44px;
  }
  .tbox-tabs {
    width: 100%;
    flex-wrap: nowrap;
  }
  .tbox-tab {
    flex: 1 1 0;
    min-height: 38px;
    padding: 4px 9px;
    gap: 6px;
  }
  .tbox-tab-text {
    flex: 1 1 auto;
  }
  .tbox-tab-title {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tbox-payment-page {
    padding: 15px 14px 88px;
    gap: 12px;
  }
  .tbox-pay-header {
    gap: 12px;
  }
  .tbox-pay-title {
    font-size: 22px;
    font-weight: 600;
  }
  .tbox-pay-subtitle {
    font-size: 13px;
  }
  .tbox-pay-actions {
    width: 100%;
    flex: 1 1 100%;
  }
  .tbox-pay-actions .bps-btn {
    flex: 1 1 auto;
    min-width: 104px;
    min-height: 44px;
    padding: 0 12px;
    font-size: 13px;
  }
  .tbox-form-head {
    padding: 14px 16px 10px;
  }
  .tbox-form-head-actions .bps-btn,
  .tbox-forms-actions .bps-btn,
  .tbox-field-foot .bps-btn {
    min-height: 40px;
  }
  .tbox-form-head-actions .bps-btn,
  .tbox-forms-actions .bps-btn {
    padding: 0 10px;
    font-size: 13px;
  }
  .tbox-field-foot .bps-btn {
    padding: 0 10px;
    font-size: 12.5px;
  }
  .tbox-form-body {
    padding: 0 16px 18px;
    gap: 16px;
  }
  .tbox-form-grid {
    gap: 12px 14px;
  }
  .tbox-group {
    padding-top: 16px;
  }
  .tbox-group-head {
    margin-bottom: 10px;
  }
  .tbox-label {
    font-size: 13px;
  }
  .tbox-label-note {
    font-size: 12px;
    white-space: normal;
  }
  .tbox-input,
  .tbox-select,
  .tbox-textarea {
    font-size: 16px;
  }
  .tbox-input,
  .tbox-select {
    min-height: 44px;
    height: 44px;
  }
  .tbox-textarea {
    min-height: 76px;
    padding: 10px 12px;
  }
  .tbox-textarea-reason {
    min-height: 96px;
  }
  .tbox-info-search-input {
    height: 40px;
    font-size: 16px;
  }
  .tbox-info-clear {
    right: 2px;
    width: 32px;
    height: 32px;
  }
  .tbox-preview-card {
    padding: 14px;
  }
  .tbox-preview-stage {
    padding: 10px;
  }
  .tbox-preview-toolbar {
    gap: 8px 10px;
  }
  .tbox-form-chip {
    min-height: 38px;
    font-size: 13px;
  }
  .tbox-per-page-btn {
    min-height: 36px;
    padding: 0 12px;
    font-size: 13px;
  }
  .tbox-pager-btn {
    width: 40px;
    height: 40px;
  }
  .tbox-mobile-view-btn {
    min-height: 44px;
  }
  .tbox-group-aside {
    justify-content: flex-start;
  }
  .tbox-save-status {
    text-align: left;
    max-width: none;
  }
  .tbox-info-lists {
    grid-template-columns: minmax(0, 1fr);
  }
  .tbox-info-modal .tbox-info-section-head {
    align-items: flex-start;
  }
  .tbox-info-section-head .tbox-info-search {
    flex: 1 1 100%;
    max-width: none;
    order: 3;
  }
  .tbox-info-modal .bps-modal-head,
  .tbox-account-modal .bps-modal-head,
  .tbox-pwd-modal .bps-modal-head {
    padding: 14px 14px 10px;
  }
  .tbox-info-modal .bps-modal-body,
  .tbox-account-modal .bps-modal-body,
  .tbox-pwd-modal .bps-modal-body {
    padding: 2px 14px 14px;
  }
  .tbox-info-modal .bps-modal-foot,
  .tbox-account-modal .bps-modal-foot,
  .tbox-pwd-modal .bps-modal-foot {
    padding: 10px 14px 14px;
  }
  .tbox-info-modal .bps-modal-close,
  .tbox-account-modal .bps-modal-close,
  .tbox-pwd-modal .bps-modal-close {
    width: 40px;
    height: 40px;
  }
  .tbox-info-modal .bps-btn,
  .tbox-account-modal .bps-btn,
  .tbox-pwd-modal .bps-btn {
    min-height: 40px;
    font-size: 13px;
  }
  .tbox-confirm-actions .bps-btn {
    min-height: 44px;
    font-size: 13px;
  }
  .tbox-entity-actions .bps-btn,
  .tbox-admin-user-actions .bps-btn {
    min-height: 36px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .tbox-account-tab {
    min-height: 38px;
  }
  .tbox-entity-list {
    max-height: 260px;
  }
}

@media (max-width: 560px) {
  .tbox-tab {
    min-height: 38px;
  }
  .tbox-form-grid,
  .tbox-form-grid-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tbox-form-grid-3 .tbox-field:last-child {
    grid-column: 1 / -1;
  }
  .tbox-info-defaults {
    grid-template-columns: minmax(0, 1fr);
  }
  .tbox-preview-stage {
    padding: 10px;
  }
}

@media (max-width: 420px) {
  .tbox-brand-mark {
    width: 30px;
    height: 30px;
    border-radius: 6px;
  }
  .tbox-brand-title {
    font-size: 15px;
  }
  .tbox-form-grid,
  .tbox-form-grid-3 {
    grid-template-columns: minmax(0, 1fr);
  }
  .tbox-form-grid-3 .tbox-field:last-child {
    grid-column: auto;
  }
  .tbox-pay-actions .bps-btn {
    min-width: 88px;
    font-size: 13px;
    padding-left: 12px;
    padding-right: 12px;
    gap: 5px;
  }
}


/* ---------- 账号区域 / 弹窗的额外响应式 ---------- */

@media (max-width: 960px) {
  .tbox-account {
    max-width: 100%;
  }
}

@media (max-width: 760px) {
  .tbox-brand { order: 1; }
  .tbox-account { order: 2; }
  .tbox-tabs { order: 3; flex: 1 1 100%; width: 100%; }
  .tbox-account-modal .bps-modal-head,
  .tbox-pwd-modal .bps-modal-head {
    padding: 14px 14px 10px;
  }
  .tbox-account-modal .bps-modal-body,
  .tbox-pwd-modal .bps-modal-body {
    padding: 2px 14px 14px;
  }
  .tbox-account-modal .bps-modal-foot,
  .tbox-pwd-modal .bps-modal-foot {
    padding: 10px 14px 14px;
  }
  .tbox-admin-user-actions .bps-btn {
    min-height: 36px;
    padding: 0 10px;
    font-size: 12.5px;
  }
}

@media (max-width: 560px) {
  .tbox-user-name { max-width: 96px; }
  .tbox-account-btn { padding: 0 8px; }
  .tbox-account-info { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 420px) {
  .tbox-account { flex: 0 1 auto; justify-content: flex-end; }
  .tbox-account-info { grid-template-columns: minmax(0, 1fr); }
  .tbox-role-badge { display: none; }
  .tbox-account-btn span { font-size: 12.5px; }
}

@media (max-width: 360px) {
  .tbox-account-trigger .tbox-user-name {
    display: none;
  }
}


/* ---------- 多份申请单响应式 ---------- */

@media (max-width: 760px) {
  .tbox-forms-panel {
    padding: 8px 12px;
  }
  .tbox-forms-tabs {
    flex: 1 1 100%;
    width: 100%;
  }
  .tbox-forms-actions {
    width: 100%;
    flex: 1 1 100%;
  }
  .tbox-forms-actions .bps-btn {
    flex: 1 1 auto;
    min-height: 40px;
    justify-content: center;
    padding: 0 10px;
  }
  .tbox-forms-meta-row {
    align-items: flex-start;
  }
  .tbox-preview-pager {
    margin: 0;
  }
  .tbox-form-more-menu {
    max-width: calc(100vw - 48px);
  }
}

@media (max-width: 420px) {
  .tbox-forms-meta-row {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .tbox-per-page {
    justify-content: space-between;
  }
  .tbox-forms-summary {
    font-size: 12px;
  }
}

/* ---------- 动效 ---------- */

@keyframes tbox-rise {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes tbox-spin {
  to { transform: rotate(360deg); }
}

.tbox-spinner {
  display: inline-block;
  width: 13px;
  height: 13px;
  flex: none;
  border-radius: 50%;
  border: 1.7px solid color-mix(in srgb, currentColor 24%, transparent);
  border-top-color: currentColor;
  animation: tbox-spin 0.75s linear infinite;
}

@media (prefers-reduced-motion: reduce) {
  .tbox-root *,
  .tbox-root *::before,
  .tbox-root *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
  .tbox-spinner {
    animation: none;
    border-top-color: currentColor;
  }
}
`;
