export const CSS = `
/* ==========================================================================
   批量打印工作区 — 所有选择器均以 .bps- 前缀限定作用域，不修改宿主样式。
   除预览纸张画布（打印稿）外，颜色全部来自 DSH 主题变量或基于变量的 color-mix。
   ========================================================================== */

.bps-root {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 100%;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  text-align: left;
}

.bps-root *,
.bps-root *::before,
.bps-root *::after {
  box-sizing: border-box;
}

.bps-root :where(button, input, a):focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}

.bps-icon {
  display: block;
  flex: none;
}

.bps-shell {
  container-type: inline-size;
  container-name: bps;
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  padding: 22px 24px 34px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background:
    radial-gradient(900px 420px at 100% -10%, color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent), transparent 68%),
    radial-gradient(700px 360px at -8% 0%, color-mix(in srgb, var(--dsw-alias-state-idle-primary) 7%, transparent), transparent 70%);
}

/* ---------- 顶部标题与操作 ---------- */

.bps-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px 20px;
  min-width: 0;
}

.bps-header-main {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
  flex: 1 1 320px;
}

.bps-logo {
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-brand-primary);
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, var(--dsw-alias-bg-layer-1)), color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsw-alias-border-l1));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-base) 68%, transparent);
}

.bps-title-wrap {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bps-title {
  margin: 0;
  font-size: 21px;
  font-weight: 680;
  letter-spacing: 0.01em;
  line-height: 1.25;
  color: var(--dsw-alias-label-primary);
}

.bps-subtitle {
  margin: 0;
  max-width: 560px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
}

.bps-header-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 2px;
}

.bps-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 560;
  color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 72%, var(--dsw-alias-label-primary));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent);
  white-space: nowrap;
}

.bps-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
}

.bps-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, opacity 0.16s ease, transform 0.12s ease;
}

.bps-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.bps-btn:disabled {
  opacity: 0.46;
  cursor: not-allowed;
}

.bps-btn-primary {
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 10px 22px -14px color-mix(in srgb, var(--dsw-alias-brand-primary) 85%, transparent);
}

.bps-btn-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-label-primary));
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 86%, var(--dsw-alias-label-primary));
}

.bps-btn-secondary {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l1);
}

.bps-btn-secondary:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.bps-btn-ghost {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 62%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-border-l1) 85%, transparent);
}

.bps-btn-ghost:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-1);
  border-color: var(--dsw-alias-border-l2);
}

.bps-btn-sm {
  min-height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 12px;
  gap: 5px;
}

.bps-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  flex: none;
  border-radius: 50%;
  border: 1.7px solid color-mix(in srgb, currentColor 24%, transparent);
  border-top-color: currentColor;
  animation: bps-spin 0.75s linear infinite;
}

.bps-spinner-sm {
  width: 12px;
  height: 12px;
  border-width: 1.5px;
}

/* ---------- 状态 / 进度条 ---------- */

.bps-statusbar {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 14px;
  border-radius: 13px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  animation: bps-rise 0.18s ease-out;
}

.bps-statusbar-busy {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1));
}

.bps-statusbar-success {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, var(--dsw-alias-bg-layer-1));
}

.bps-statusbar-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.bps-status-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}

.bps-status-icon {
  display: grid;
  place-items: center;
  flex: none;
  min-height: 18px;
  color: var(--dsw-alias-brand-primary);
}

.bps-statusbar-success .bps-status-icon {
  color: var(--dsw-alias-state-success-primary);
}

.bps-statusbar-error .bps-status-icon {
  color: var(--dsw-alias-state-error-primary);
}

.bps-status-text {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bps-status-primary {
  font-size: 12.5px;
  font-weight: 560;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.bps-status-hint {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  word-break: break-word;
}

.bps-status-percent {
  flex: none;
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-brand-primary);
}

.bps-progress-track {
  position: relative;
  height: 5px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-border-l1));
}

.bps-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, transparent), var(--dsw-alias-brand-primary));
  transition: width 0.18s ease;
}

.bps-progress-fill-indeterminate {
  width: 38%;
  animation: bps-indeterminate 1.25s ease-in-out infinite;
}

/* ---------- 三栏工作区 ---------- */

.bps-grid {
  display: grid;
  grid-template-columns: minmax(252px, 286px) minmax(272px, 344px) minmax(0, 1fr);
  grid-template-areas: "settings queue preview";
  align-items: start;
  gap: 16px;
  min-width: 0;
}

.bps-panel {
  min-width: 0;
  border-radius: 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow:
    0 1px 0 color-mix(in srgb, var(--dsw-alias-border-l1) 60%, transparent),
    0 20px 44px -36px color-mix(in srgb, var(--dsw-alias-border-l2) 95%, transparent);
}

.bps-settings { grid-area: settings; }
.bps-queue { grid-area: queue; display: flex; flex-direction: column; }
.bps-preview { grid-area: preview; }

.bps-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 10px;
  padding: 14px 16px 11px;
}

.bps-panel-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
  font-weight: 680;
  letter-spacing: 0.03em;
  color: var(--dsw-alias-label-primary);
}

.bps-panel-icon {
  color: var(--dsw-alias-brand-primary);
}

.bps-count-pill {
  display: inline-flex;
  align-items: center;
  min-height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 55%, var(--dsw-alias-bg-layer-2));
  border: 1px solid var(--dsw-alias-border-l1);
  white-space: nowrap;
}

/* ---------- 左侧：版式设置 ---------- */

.bps-settings-body {
  padding: 2px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bps-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.bps-field + .bps-field {
  margin-top: 0;
}

.bps-field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0;
  font-size: 11.5px;
  font-weight: 620;
  letter-spacing: 0.03em;
  color: var(--dsw-alias-label-secondary);
}

.bps-field-label-note {
  font-weight: 500;
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
  opacity: 0.85;
  letter-spacing: 0;
}

.bps-seg {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 62%, var(--dsw-alias-bg-layer-2));
  border: 1px solid var(--dsw-alias-border-l1);
}

.bps-seg-btn {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 0;
  min-height: 30px;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.bps-seg-btn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent);
}

.bps-seg-btn[aria-pressed="true"] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-border-l1));
}

.bps-seg-btn[aria-pressed="true"] .bps-seg-icon {
  color: var(--dsw-alias-brand-primary);
}

.bps-seg-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bps-seg-icon {
  display: inline-flex;
  flex: none;
}

.bps-presets {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.bps-preset-btn {
  appearance: none;
  -webkit-appearance: none;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 7px 8px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 34%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}

.bps-preset-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, var(--dsw-alias-bg-layer-1));
}

.bps-preset-btn[aria-pressed="true"] {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, transparent);
}

.bps-preset-btn[aria-pressed="true"] .bps-glyph {
  color: var(--dsw-alias-brand-primary);
}

.bps-preset-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bps-glyph {
  display: grid;
  gap: 1.5px;
  flex: none;
  width: 21px;
  height: 21px;
  padding: 2.5px;
  border-radius: 4px;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, currentColor 15%, transparent);
}

.bps-glyph-cell {
  display: block;
  min-width: 0;
  min-height: 0;
  border-radius: 1px;
  background: currentColor;
  opacity: 0.82;
}

.bps-preset-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bps-preset-name {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bps-preset-dims {
  font-size: 10px;
  line-height: 1.25;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.bps-steppers {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 2px;
}

.bps-stepper {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.bps-stepper-label {
  font-size: 10.5px;
  font-weight: 560;
  color: var(--dsw-alias-label-secondary);
  letter-spacing: 0.02em;
}

.bps-stepper-box {
  display: flex;
  align-items: stretch;
  min-height: 30px;
  border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  overflow: hidden;
}

.bps-step-btn {
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  width: 28px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.bps-step-btn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent);
}

.bps-step-btn:disabled {
  opacity: 0.32;
  cursor: not-allowed;
}

.bps-step-value {
  flex: 1 1 auto;
  width: 0;
  min-width: 0;
  height: 30px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-align: center;
  appearance: textfield;
  -moz-appearance: textfield;
}

.bps-step-value::-webkit-outer-spin-button,
.bps-step-value::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.bps-step-value:focus-visible {
  outline-offset: -2px;
  outline: 2px solid var(--dsw-alias-brand-primary);
  border-radius: 6px;
}

.bps-divider {
  height: 1px;
  margin: 0;
  border: none;
  background: color-mix(in srgb, var(--dsw-alias-border-l1) 78%, transparent);
}

.bps-range-row {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.bps-range {
  flex: 1 1 auto;
  min-width: 0;
  height: 22px;
  margin: 0;
  padding: 0;
  accent-color: var(--dsw-alias-brand-primary);
  background: transparent;
  cursor: pointer;
}

.bps-range:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bps-number-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.bps-number {
  width: 48px;
  height: 30px;
  padding: 0 3px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-align: center;
  appearance: textfield;
  -moz-appearance: textfield;
}

.bps-number::-webkit-outer-spin-button,
.bps-number::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.bps-number:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bps-unit {
  font-size: 10.5px;
  font-weight: 560;
  color: var(--dsw-alias-label-secondary);
  min-width: 16px;
}

.bps-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-base));
}

.bps-summary-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 6px;
  font-size: 12px;
  font-weight: 560;
  color: var(--dsw-alias-label-primary);
  line-height: 1.5;
}

.bps-summary-item {
  white-space: nowrap;
}

.bps-summary-item + .bps-summary-item::before {
  content: "·";
  margin-right: 6px;
  color: var(--dsw-alias-label-secondary);
  opacity: 0.7;
}

.bps-summary-hint {
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

/* ---------- 中间：待打队列 ---------- */

.bps-notices {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 12px 10px;
  max-height: 196px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.bps-notice {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 9px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 40%, var(--dsw-alias-bg-layer-1));
  font-size: 11.5px;
  line-height: 1.5;
  animation: bps-rise 0.16s ease-out;
}

.bps-notice-error {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.bps-notice-warn {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 34%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, var(--dsw-alias-bg-layer-1));
}

.bps-notice-icon {
  flex: none;
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary);
}

.bps-notice-error .bps-notice-icon {
  color: var(--dsw-alias-state-error-primary);
}

.bps-notice-warn .bps-notice-icon {
  color: var(--dsw-alias-state-warn-primary);
}

.bps-notice-text {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.bps-notice-close {
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  width: 20px;
  height: 20px;
  margin: -1px -2px 0 0;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.bps-notice-close:hover {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}

.bps-empty {
  appearance: none;
  -webkit-appearance: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: calc(100% - 24px);
  margin: 2px 12px 12px;
  padding: 28px 16px 26px;
  border-radius: 14px;
  border: 1.5px dashed color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, var(--dsw-alias-border-l2));
  background:
    radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent), transparent 72%),
    color-mix(in srgb, var(--dsw-alias-bg-base) 38%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.16s ease;
}

.bps-empty:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, var(--dsw-alias-border-l2));
  background-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, var(--dsw-alias-bg-layer-1));
}

.bps-empty:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.bps-empty-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-bottom: 2px;
  border-radius: 13px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
}

.bps-empty-title {
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.35;
}

.bps-empty-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.45;
}

.bps-empty-formats {
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.45;
  opacity: 0.9;
}

.bps-empty-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  min-height: 32px;
  padding: 0 13px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 620;
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
  box-shadow: 0 10px 20px -14px color-mix(in srgb, var(--dsw-alias-brand-primary) 85%, transparent);
}

.bps-queue-list {
  list-style: none;
  margin: 0;
  padding: 0 12px 8px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-height: 520px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent) transparent;
}

.bps-queue-list::-webkit-scrollbar,
.bps-notices::-webkit-scrollbar {
  width: 6px;
}

.bps-queue-list::-webkit-scrollbar-thumb,
.bps-notices::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent);
}

.bps-queue-list::-webkit-scrollbar-track,
.bps-notices::-webkit-scrollbar-track {
  background: transparent;
}

.bps-queue-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 7px 8px 9px;
  border-radius: 11px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 65%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 42%, var(--dsw-alias-bg-layer-1));
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.bps-queue-item:hover {
  border-color: var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 24%, var(--dsw-alias-bg-layer-1));
}

.bps-q-order {
  flex: none;
  width: 15px;
  text-align: center;
  font-size: 10px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
  opacity: 0.72;
}

.bps-q-kind {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, var(--dsw-alias-bg-layer-2));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent);
}

.bps-q-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bps-q-name {
  min-width: 0;
  font-size: 12.5px;
  font-weight: 580;
  line-height: 1.35;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bps-q-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 10.5px;
  line-height: 1.35;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bps-q-type {
  flex: none;
  font-weight: 650;
  color: color-mix(in srgb, var(--dsw-alias-brand-primary) 76%, var(--dsw-alias-label-primary));
}

.bps-q-sep {
  flex: none;
  opacity: 0.55;
}

.bps-q-meta-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bps-q-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.bps-q-actions .bps-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
}

.bps-q-actions .bps-icon-btn-danger {
  margin-left: 3px;
}

.bps-icon-btn {
  appearance: none;
  -webkit-appearance: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
}

.bps-icon-btn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1));
  border-color: var(--dsw-alias-border-l1);
}

.bps-icon-btn:disabled {
  opacity: 0.28;
  cursor: not-allowed;
}

.bps-icon-btn-danger:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, transparent);
}

.bps-queue-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px 12px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
}

.bps-queue-foot-loading {
  color: color-mix(in srgb, var(--dsw-alias-brand-primary) 72%, var(--dsw-alias-label-secondary));
}

/* ---------- 右侧：实时预览 ---------- */

.bps-preview-head {
  padding-bottom: 6px;
}

.bps-pager {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.bps-pager-btn {
  border-color: color-mix(in srgb, var(--dsw-alias-border-l1) 75%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 35%, var(--dsw-alias-bg-layer-1));
}

.bps-page-indicator {
  min-width: 86px;
  padding: 0 6px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.bps-preview-body {
  padding: 4px 16px 18px;
  min-width: 0;
}

.bps-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.bps-paper {
  /* 预览纸张视为打印稿画布：仅此处允许近白纸色与纸面墨色的字面色。 */
  --bps-paper-ink: #1c2430;
  --bps-paper-bg: color-mix(in srgb, var(--dsw-alias-bg-base) 6%, #ffffff);
  position: relative;
  width: min(100%, 540px);
  border-radius: 4px;
  overflow: hidden;
  background: #ffffff;
  background: var(--bps-paper-bg);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--bps-paper-ink) 11%, transparent),
    0 24px 46px -28px color-mix(in srgb, var(--bps-paper-ink) 46%, transparent);
  color: var(--bps-paper-ink);
}

.bps-paper-landscape {
  width: min(100%, 680px);
}

.bps-paper-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  color: color-mix(in srgb, var(--bps-paper-ink) 52%, transparent);
}

.bps-paper-empty-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: 2px;
  border-radius: 14px;
  color: color-mix(in srgb, var(--bps-paper-ink) 40%, transparent);
  background: color-mix(in srgb, var(--bps-paper-ink) 5%, transparent);
  border: 1px dashed color-mix(in srgb, var(--bps-paper-ink) 20%, transparent);
}

.bps-paper-empty-title {
  font-size: 13px;
  font-weight: 620;
  color: color-mix(in srgb, var(--bps-paper-ink) 68%, transparent);
}

.bps-paper-empty-desc {
  font-size: 11px;
  line-height: 1.5;
  max-width: 240px;
  color: color-mix(in srgb, var(--bps-paper-ink) 46%, transparent);
}

.bps-cell-guide {
  position: absolute;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed color-mix(in srgb, var(--bps-paper-ink) 15%, transparent);
  border-radius: 2px;
  pointer-events: none;
}

.bps-cell-empty {
  border-color: color-mix(in srgb, var(--bps-paper-ink) 24%, transparent);
  background: color-mix(in srgb, var(--bps-paper-ink) 2.2%, transparent);
}

.bps-cell-empty-label {
  font-size: 10px;
  letter-spacing: 0.1em;
  font-weight: 560;
  color: color-mix(in srgb, var(--bps-paper-ink) 38%, transparent);
}

.bps-placed {
  position: absolute;
  z-index: 1;
  overflow: hidden;
  border-radius: 1px;
  background: transparent;
}

.bps-placed-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}

.bps-placed-skeleton {
  position: absolute;
  inset: 0;
  overflow: hidden;
  display: grid;
  place-items: center;
  border-radius: 2px;
  background: color-mix(in srgb, var(--bps-paper-ink) 4.5%, transparent);
}

.bps-skeleton-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 22%, color-mix(in srgb, var(--bps-paper-ink) 10%, transparent) 50%, transparent 78%);
  transform: translateX(-100%);
  animation: bps-shimmer 1.45s ease-in-out infinite;
}

.bps-skeleton-ring {
  position: relative;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.7px solid color-mix(in srgb, var(--bps-paper-ink) 16%, transparent);
  border-top-color: color-mix(in srgb, var(--bps-paper-ink) 42%, transparent);
  animation: bps-spin 0.8s linear infinite;
}

.bps-placed-error {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px;
  text-align: center;
  overflow: hidden;
  color: color-mix(in srgb, var(--bps-paper-ink) 60%, transparent);
  background:
    repeating-linear-gradient(135deg, color-mix(in srgb, var(--bps-paper-ink) 5%, transparent) 0 6px, transparent 6px 12px),
    color-mix(in srgb, var(--bps-paper-ink) 3%, transparent);
}

.bps-placed-error-icon {
  color: color-mix(in srgb, var(--bps-paper-ink) 55%, transparent);
}

.bps-placed-error-text {
  font-size: 10px;
  font-weight: 580;
  line-height: 1.25;
  color: color-mix(in srgb, var(--bps-paper-ink) 66%, transparent);
  word-break: break-word;
}

.bps-paper-caption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 3px 8px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

.bps-paper-caption span + span::before {
  content: "·";
  margin-right: 8px;
  opacity: 0.6;
}

.bps-plan-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 34px 20px;
  border-radius: 14px;
  border: 1px dashed color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, var(--dsw-alias-bg-base));
  text-align: center;
}

.bps-plan-error-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, var(--dsw-alias-bg-layer-1));
}

.bps-plan-error-title {
  font-size: 13px;
  font-weight: 650;
  color: var(--dsw-alias-label-primary);
}

.bps-plan-error-reason {
  max-width: 360px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

.bps-plan-error-hint {
  max-width: 360px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary);
}

/* ---------- 拖拽覆盖态 ---------- */

.bps-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  border-radius: 16px;
  pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 74%, transparent);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  animation: bps-fade 0.14s ease-out;
}

.bps-drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  width: min(400px, 86%);
  padding: 26px 22px;
  border-radius: 18px;
  border: 1.5px dashed var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 26px 60px -30px color-mix(in srgb, var(--dsw-alias-border-l2) 100%, transparent);
  text-align: center;
  animation: bps-pop 0.16s ease-out;
}

.bps-drop-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  margin-bottom: 4px;
  border-radius: 15px;
  color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent);
}

.bps-drop-title {
  font-size: 15px;
  font-weight: 680;
  color: var(--dsw-alias-label-primary);
}

.bps-drop-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.5;
}

/* ---------- 隐藏节点 ---------- */

.bps-print-frame {
  position: fixed;
  top: 0;
  left: -10000px;
  width: 900px;
  height: 1100px;
  border: 0;
  pointer-events: none;
}

.bps-download-anchor {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

/* ---------- 动画 ---------- */

@keyframes bps-spin {
  to { transform: rotate(360deg); }
}

@keyframes bps-shimmer {
  0% { transform: translateX(-100%); }
  60%, 100% { transform: translateX(100%); }
}

@keyframes bps-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes bps-rise {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes bps-pop {
  from { opacity: 0; transform: scale(0.97); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes bps-indeterminate {
  0% { transform: translateX(-110%); }
  100% { transform: translateX(270%); }
}

/* ---------- 响应式（容器查询；按宿主主面板可用宽度自适应） ---------- */

@container bps (max-width: 1120px) {
  .bps-grid {
    grid-template-columns: minmax(236px, 278px) minmax(0, 1fr);
    grid-template-areas:
      "settings queue"
      "settings preview";
  }
}

@container bps (max-width: 760px) {
  .bps-shell {
    padding: 16px 14px 26px;
    gap: 13px;
  }
  .bps-header {
    align-items: stretch;
  }
  .bps-header-main {
    flex-basis: 100%;
  }
  .bps-logo {
    width: 40px;
    height: 40px;
    border-radius: 12px;
  }
  .bps-title {
    font-size: 19px;
  }
  .bps-actions {
    width: 100%;
    flex: 1 1 100%;
  }
  .bps-actions .bps-btn {
    flex: 1 1 auto;
    min-width: 104px;
    padding-left: 10px;
    padding-right: 10px;
  }
  .bps-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "settings"
      "queue"
      "preview";
    gap: 13px;
  }
  .bps-panel-head {
    padding: 12px 13px 9px;
  }
  .bps-settings-body {
    padding: 2px 13px 14px;
  }
  .bps-queue-list {
    padding-left: 10px;
    padding-right: 10px;
    max-height: 420px;
  }
  .bps-notices {
    padding-left: 10px;
    padding-right: 10px;
  }
  .bps-empty {
    width: calc(100% - 20px);
    margin-left: 10px;
    margin-right: 10px;
  }
  .bps-preview-body {
    padding: 2px 12px 15px;
  }
  .bps-page-indicator {
    min-width: 74px;
  }
}

@container bps (max-width: 390px) {
  .bps-presets {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .bps-btn {
    font-size: 12.5px;
    padding-left: 9px;
    padding-right: 9px;
    gap: 5px;
  }
  .bps-paper-empty-desc {
    max-width: 190px;
  }
}

/* 不支持容器查询的旧内核退化为视口媒体查询 */
@supports not (container-type: inline-size) {
  @media (max-width: 1120px) {
    .bps-grid {
      grid-template-columns: minmax(236px, 278px) minmax(0, 1fr);
      grid-template-areas:
        "settings queue"
        "settings preview";
    }
  }
  @media (max-width: 760px) {
    .bps-grid {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        "settings"
        "queue"
        "preview";
    }
  }
}

/* ---------- 尊重系统减弱动效偏好 ---------- */

@media (prefers-reduced-motion: reduce) {
  .bps-root *,
  .bps-root *::before,
  .bps-root *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
  .bps-spinner,
  .bps-skeleton-ring {
    animation: none;
    border-top-color: currentColor;
  }
  .bps-skeleton-shimmer,
  .bps-progress-fill-indeterminate {
    animation: none;
  }
  .bps-skeleton-shimmer {
    transform: none;
    opacity: 0.5;
  }
}
`;
