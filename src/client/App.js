/**
 * 批量打印工作区界面：文件加载队列、排版设置、实时预览、输出（打印 / 下载）与历史记录弹窗；
 * 接收宿主注入的翻译函数 `t`，缺省回落到内置中文字典。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  DEFAULT_SETTINGS,
  PAGE_SIZES,
  buildSheets,
  normalizeSettings,
} from '../shared/layout.js';
import {
  buildOutputPdf,
  disposeDocument,
  loadDocument,
  renderPagePreview,
} from './engine.js';
import {
  HISTORY_LIMIT,
  addHistoryRecord,
  deleteHistoryRecord,
  listHistoryRecords,
  matchesHistoryQuery,
} from './history.js';
import { zh } from './i18n.js';
import { CSS } from './styles.js';

const MAX_LOAD_CONCURRENCY = 3;
const PREVIEW_MAX_EDGE = 1400;
const DOWNLOAD_URL_TTL_MS = 60000;

const FILE_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,application/pdf,image/png,image/jpeg,image/webp,image/gif,image/bmp';

const SUPPORTED_EXTENSIONS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const SUPPORTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
]);

const PAPER_ORDER = ['A4', 'A5', 'B5', 'Letter'];

const PRESETS = [
  { id: '1x1', rows: 1, cols: 1, key: 'preset.one' },
  { id: '2x1', rows: 2, cols: 1, key: 'preset.twoVertical' },
  { id: '1x2', rows: 1, cols: 2, key: 'preset.twoHorizontal' },
  { id: '2x2', rows: 2, cols: 2, key: 'preset.four' },
  { id: '3x2', rows: 3, cols: 2, key: 'preset.six' },
  { id: '3x3', rows: 3, cols: 3, key: 'preset.nine' },
];

/* ------------------------------ 纯工具函数 ------------------------------ */

let bpsInstanceCounter = 0;
function nextInstanceId() {
  bpsInstanceCounter += 1;
  return `bps-${Date.now().toString(36)}-${bpsInstanceCounter.toString(36)}`;
}

function interpolate(template, vars) {
  if (!vars) return template;
  let text = template;
  for (const name of Object.keys(vars)) {
    const value = vars[name];
    const replacement = value == null ? '' : String(value);
    text = text.split(`{${name}}`).join(replacement);
  }
  return text;
}

/** 调宿主注入的 t；t 缺失/返回键本身/抛错时回落到中文内置字典。 */
function translate(t, key, vars) {
  let text = '';
  if (typeof t === 'function') {
    try {
      const result = t(key);
      if (typeof result === 'string' && result && result !== key) text = result;
    } catch {
      text = '';
    }
  }
  if (!text) {
    const fallback = zh[key];
    text = typeof fallback === 'string' ? fallback : key;
  }
  return interpolate(text, vars);
}

function errorMessage(error, fallback) {
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

function formatBytes(size) {
  const value = Number(size);
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) {
    const kb = value / 1024;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(value) {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (!date || Number.isNaN(date.getTime())) return '—';
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function hasPdfBlob(record) {
  const pdf = record && record.pdf;
  return typeof Blob !== 'undefined' && pdf instanceof Blob && pdf.size > 0;
}

function layoutLabelFor(rawSettings, tx) {
  const normalized = normalizeSettings(rawSettings);
  const preset = PRESETS.find((item) => item.rows === normalized.rows && item.cols === normalized.cols);
  if (preset) return tx(preset.key);
  return tx('layout.custom', { rows: normalized.rows, cols: normalized.cols });
}

function settingsSummaryText(rawSettings, tx) {
  const normalized = normalizeSettings(rawSettings);
  const paper = PAGE_SIZES[normalized.paper].label;
  const orientation = tx(normalized.orientation === 'landscape' ? 'settings.landscape' : 'settings.portrait');
  return `${paper} · ${orientation} · ${layoutLabelFor(normalized, tx)}`;
}

function historyLayoutLine(record, tx) {
  const normalized = normalizeSettings(record && record.settings);
  const paper = `${PAGE_SIZES[normalized.paper].label} ${tx(normalized.orientation === 'landscape' ? 'settings.landscape' : 'settings.portrait')}`;
  const layout = layoutLabelFor(normalized, tx);
  const sheets = record && typeof record.sheetCount === 'number' && Number.isFinite(record.sheetCount) ? record.sheetCount : '—';
  const files = record && typeof record.sourceCount === 'number' && Number.isFinite(record.sourceCount) ? record.sourceCount : '—';
  const units = record && typeof record.unitCount === 'number' && Number.isFinite(record.unitCount) ? record.unitCount : '—';
  return tx('history.layoutSummary', { paper, layout, sheets, files, units });
}

function historySearchExtra(record, tx) {
  const normalized = normalizeSettings(record && record.settings);
  const isDownload = Boolean(record && record.action === 'download');
  const isLandscape = normalized.orientation === 'landscape';
  const dateText = formatDateTime(record && record.createdAt);
  return [
    dateText,
    dateText.slice(0, 10),
    isDownload ? 'download' : 'print',
    tx(isDownload ? 'history.actionDownload' : 'history.actionPrint'),
    normalized.paper,
    PAGE_SIZES[normalized.paper].label,
    normalized.orientation,
    tx(isLandscape ? 'settings.landscape' : 'settings.portrait'),
    layoutLabelFor(normalized, tx),
    tx('preset.dims', { rows: normalized.rows, cols: normalized.cols }),
    `${normalized.rows}x${normalized.cols}`,
    `${normalized.rows}×${normalized.cols}`,
    String(normalized.marginMm),
    String(normalized.gapMm),
    String(normalized.scale),
    record && record.sheetCount != null ? String(record.sheetCount) : '',
    record && record.sourceCount != null ? String(record.sourceCount) : '',
    record && record.unitCount != null ? String(record.unitCount) : '',
  ].join(' ');
}

/** “打印/下载”这类精确动作词按记录动作过滤，避免所有生成文件名里的“批量打印”干扰。 */
function historyMatchesActionWords(record, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const action = record && record.action === 'download' ? 'download' : 'print';
  for (const word of words) {
    if ((word === '打印' || word === 'print') && action !== 'print') return false;
    if ((word === '下载' || word === 'download') && action !== 'download') return false;
  }
  return true;
}

function formatMm(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return String(Math.round(number * 10) / 10);
}

function buildPdfFileName(prefix) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const cleaned = String(prefix || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return `${cleaned || 'print'}-${stamp}.pdf`;
}

function getExtension(name) {
  const base = String(name || '');
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

function isSupportedFile(file) {
  if (!file) return false;
  if (SUPPORTED_EXTENSIONS.has(getExtension(file.name))) return true;
  return SUPPORTED_MIME_TYPES.has(String(file.type || '').toLowerCase());
}

function looksLikeFolder(file) {
  if (!file) return false;
  if (file.type) return false;
  if (Number(file.size) !== 0) return false;
  const name = file.name || '';
  if (!name) return true;
  return !/\.[a-z0-9]{1,5}$/i.test(name);
}

function previewKeyOf(item) {
  const docId = item && item.docId != null ? item.docId : item && item.doc ? item.doc.id : 'doc';
  const pageIndex = item && item.pageIndex != null ? item.pageIndex : 0;
  return `${docId}:${pageIndex}`;
}

function revokeIfBlob(url) {
  if (typeof url !== 'string' || !url.startsWith('blob:')) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch {
    /* 已释放或环境不支持时忽略 */
  }
}

function disposeSafely(doc) {
  if (!doc) return;
  try {
    const result = disposeDocument(doc);
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* 释放失败不影响界面 */
  }
}

function isFileDrag(event) {
  const dataTransfer = event && event.dataTransfer;
  if (!dataTransfer) return false;
  const types = dataTransfer.types;
  if (!types) return false;
  if (typeof types.includes === 'function') return types.includes('Files');
  for (let i = 0; i < types.length; i += 1) {
    if (types[i] === 'Files') return true;
  }
  return false;
}

function extractDroppedFiles(dataTransfer) {
  const files = [];
  let folderCount = 0;
  if (!dataTransfer) return { files, folderCount };
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  let usedItems = false;
  for (const item of items) {
    if (!item || item.kind !== 'file') continue;
    usedItems = true;
    let entry = null;
    try {
      entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
    } catch {
      entry = null;
    }
    if (entry && entry.isDirectory) {
      folderCount += 1;
      continue;
    }
    let file = null;
    try {
      file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
    } catch {
      file = null;
    }
    if (file) files.push(file);
  }
  if (!usedItems || (files.length === 0 && folderCount === 0)) {
    const list = dataTransfer.files ? Array.from(dataTransfer.files) : [];
    if (list.length) files.push(...list);
  }
  return { files, folderCount };
}

/* ------------------------------ 图标 ------------------------------ */

function Svg({ size = 16, children, className = '' }) {
  return (
    <svg
      className={className ? `bps-icon ${className}` : 'bps-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function PrinterIcon(props) {
  return (
    <Svg {...props}>
      <path d="M7 8V4.6A1.6 1.6 0 0 1 8.6 3h6.8A1.6 1.6 0 0 1 17 4.6V8" />
      <rect x="3.5" y="8" width="17" height="9.2" rx="2.2" />
      <path d="M7 13.6h10V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" />
      <path d="M10 16.6h4M10 18.9h2.6" />
      <circle cx="17" cy="11" r="0.8" fill="currentColor" stroke="none" />
    </Svg>
  );
}

function UploadIcon(props) {
  return (
    <Svg {...props}>
      <path d="M12 15.5V4" />
      <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
      <path d="M4.5 15v3A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </Svg>
  );
}

function DownloadIcon(props) {
  return (
    <Svg {...props}>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 16v2A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" />
    </Svg>
  );
}

function FileTextIcon(props) {
  return (
    <Svg {...props}>
      <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 6.8 20V4.2a.7.7 0 0 1 .2-.7z" />
      <path d="M14 3.5V8h4" />
      <path d="M9.5 12.4h5M9.5 15.8h5" />
    </Svg>
  );
}

function ImageIcon(props) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="8.5" cy="10" r="1.4" />
      <path d="m4.5 17 4.2-4.2 3.3 3.3 2.5-2.5 4.5 4.4" />
    </Svg>
  );
}

function TrashIcon(props) {
  return (
    <Svg {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" />
      <path d="m6.6 7 .8 11.6A1.5 1.5 0 0 0 8.9 20h6.2a1.5 1.5 0 0 0 1.5-1.4L17.4 7" />
      <path d="M10 11v5M14 11v5" />
    </Svg>
  );
}

function ArrowUpIcon(props) {
  return (
    <Svg {...props}>
      <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />
    </Svg>
  );
}

function ArrowDownIcon(props) {
  return (
    <Svg {...props}>
      <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
    </Svg>
  );
}

function CopyIcon(props) {
  return (
    <Svg {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </Svg>
  );
}

function ChevronLeftIcon(props) {
  return (
    <Svg {...props}>
      <path d="m14.5 6-6 6 6 6" />
    </Svg>
  );
}

function ChevronRightIcon(props) {
  return (
    <Svg {...props}>
      <path d="m9.5 6 6 6-6 6" />
    </Svg>
  );
}

function SlidersIcon(props) {
  return (
    <Svg {...props}>
      <path d="M4 7h8.5M16.5 7H20M4 12h2.5M10.5 12H20M4 17h9.5M18.5 17H20" />
      <circle cx="14.5" cy="7" r="2" />
      <circle cx="8.5" cy="12" r="2" />
      <circle cx="16.5" cy="17" r="2" />
    </Svg>
  );
}

function ListIcon(props) {
  return (
    <Svg {...props}>
      <path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H16" />
      <circle cx="4.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="17.5" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  );
}

function EyeIcon(props) {
  return (
    <Svg {...props}>
      <path d="M2.6 12S6.1 5.6 12 5.6 21.4 12 21.4 12 17.9 18.4 12 18.4 2.6 12 2.6 12z" />
      <circle cx="12" cy="12" r="2.7" />
    </Svg>
  );
}

function LockIcon(props) {
  return (
    <Svg {...props}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </Svg>
  );
}

function AlertTriangleIcon(props) {
  return (
    <Svg {...props}>
      <path d="M10.3 5.3 3.2 17.9A1.9 1.9 0 0 0 4.8 20.8h14.4a1.9 1.9 0 0 0 1.6-2.9L13.7 5.3a2 2 0 0 0-3.4 0z" />
      <path d="M12 10v4.2" />
      <circle cx="12" cy="17" r="0.75" fill="currentColor" stroke="none" />
    </Svg>
  );
}

function CloseIcon(props) {
  return (
    <Svg {...props}>
      <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
    </Svg>
  );
}

function PlusIcon(props) {
  return (
    <Svg {...props}>
      <path d="M12 5.5v13M5.5 12h13" />
    </Svg>
  );
}

function MinusIcon(props) {
  return (
    <Svg {...props}>
      <path d="M5.5 12h13" />
    </Svg>
  );
}

function CheckCircleIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="m8.4 12.2 2.5 2.5 4.7-5.1" />
    </Svg>
  );
}

function PortraitIcon(props) {
  return (
    <Svg {...props}>
      <rect x="7" y="3.5" width="10" height="17" rx="1.6" />
      <path d="M9.6 7.2h4.8M9.6 10h3.2" />
    </Svg>
  );
}

function LandscapeIcon(props) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="7" width="17" height="10" rx="1.6" />
      <path d="M7 10h4M7 13.2h2.6" />
    </Svg>
  );
}

function SearchIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4.3 4.3" />
    </Svg>
  );
}

function HistoryIcon(props) {
  return (
    <Svg {...props}>
      <path d="M3.6 12a8.4 8.4 0 1 0 2.5-5.9" />
      <path d="M3.6 4.6v4h4" />
      <path d="M12 7.6V12l3 1.8" />
    </Svg>
  );
}

/* ------------------------------ 小组件 ------------------------------ */

function GridGlyph({ rows, cols }) {
  const total = rows * cols;
  const cells = [];
  for (let i = 0; i < total; i += 1) cells.push(<span key={i} className="bps-glyph-cell" />);
  return (
    <span
      className="bps-glyph"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
      aria-hidden="true"
    >
      {cells}
    </span>
  );
}

/**
 * 兼顾滑块的数值输入：输入过程中允许暂时超出范围，不打断键入；
 * 仅在合法范围内即时提交，失焦时统一夹取并回填。
 */
function NumberBox({
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled = false,
  ariaLabel,
  className = 'bps-number',
  integer = false,
}) {
  const [draft, setDraft] = useState(() => String(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value));
  }, [value]);

  const clampValue = (number) => {
    let next = Math.min(max, Math.max(min, number));
    if (integer) next = Math.round(next);
    return next;
  };

  return (
    <input
      type="number"
      className={className}
      value={draft}
      min={min}
      max={max}
      step={step}
      inputMode={integer ? 'numeric' : 'decimal'}
      disabled={disabled}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < min || parsed > max) return;
        const next = integer ? Math.round(parsed) : parsed;
        if (next >= min && next <= max && next !== value) onChange(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        const parsed = Number(draft);
        if (draft === '' || !Number.isFinite(parsed)) {
          setDraft(String(value));
          return;
        }
        const next = clampValue(parsed);
        setDraft(String(next));
        if (next !== value) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/* ------------------------------ 弹窗与设置/历史子组件 ------------------------------ */

const MODAL_FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Modal({ titleId, initialFocusRef, onClose, size = 'md', children }) {
  const dialogRef = useRef(null);
  const backdropDownRef = useRef(false);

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
        /* 无法聚焦时仍保证对话框可访问 */
      }
    }
  }, [initialFocusRef]);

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
    const focusables = Array.from(dialog.querySelectorAll(MODAL_FOCUSABLE_SELECTOR)).filter((element) => {
      if (element.hasAttribute('hidden')) return false;
      if (element.getAttribute('aria-hidden') === 'true') return false;
      return element.getClientRects().length > 0;
    });
    if (focusables.length === 0) {
      event.preventDefault();
      try {
        dialog.focus();
      } catch {
        /* 忽略 */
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
          /* 忽略 */
        }
      }
    } else if (!inside || active === last || active === dialog) {
      event.preventDefault();
      try {
        first.focus();
      } catch {
        /* 忽略 */
      }
    }
  }

  return (
    <div
      className={`bps-modal-backdrop bps-modal-backdrop-${size}`}
      onMouseDown={(event) => {
        backdropDownRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // 在 click 阶段关闭：让默认聚焦先结束，组件卸载后焦点才能稳定回到触发按钮。
        const startedOnBackdrop = backdropDownRef.current;
        backdropDownRef.current = false;
        if (startedOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`bps-modal bps-modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>
  );
}

function HistoryRow({ record, tx, busy, deleting, deleteBusy, onReprint, onDelete }) {
  const fileName = record && record.fileName ? String(record.fileName) : tx('history.unnamedFile');
  const isPrint = Boolean(record && record.action === 'print');
  const actionText = tx(isPrint ? 'history.actionPrint' : 'history.actionDownload');
  const dateText = formatDateTime(record && record.createdAt);
  const pdfAvailable = hasPdfBlob(record);
  const sizeText = pdfAvailable ? formatBytes(record.pdf.size) : '';
  const sourceNames = record && Array.isArray(record.sourceNames)
    ? record.sourceNames.filter((name) => typeof name === 'string' && name.trim())
    : [];
  const sourcesText = tx('history.sourcesLabel', {
    names: sourceNames.length > 0 ? sourceNames.join(tx('history.listSeparator')) : tx('history.unknownSource'),
  });
  const reprintLabel = tx('history.reprintAria', { fileName });
  const deleteLabel = tx('history.deleteAria', { fileName });

  return (
    <li className="bps-history-item">
      <div className="bps-history-item-head">
        <span className={`bps-history-action ${isPrint ? 'bps-history-action-print' : 'bps-history-action-download'}`}>
          {isPrint ? <PrinterIcon size={13} /> : <DownloadIcon size={13} />}
          <span>{actionText}</span>
        </span>
        <span className="bps-history-time">{dateText}</span>
        {!pdfAvailable && (
          <span className="bps-history-missing">{tx('history.pdfMissingChip')}</span>
        )}
        {sizeText && (
          <span className="bps-history-size" title={tx('history.fileSize', { size: sizeText })}>
            {sizeText}
          </span>
        )}
      </div>
      <div className="bps-history-file" title={fileName}>{fileName}</div>
      <div className="bps-history-sources" title={sourcesText}>{sourcesText}</div>
      <div className="bps-history-layout">{historyLayoutLine(record, tx)}</div>
      <div className="bps-history-item-actions">
        <button
          type="button"
          className="bps-btn bps-btn-secondary bps-btn-sm"
          onClick={() => onReprint(record)}
          disabled={busy || deleting}
          aria-label={reprintLabel}
          title={reprintLabel}
        >
          <PrinterIcon size={14} />
          <span>{tx('history.reprint')}</span>
        </button>
        <button
          type="button"
          className="bps-btn bps-btn-ghost bps-btn-sm bps-history-delete-btn"
          onClick={() => onDelete(record)}
          disabled={deleteBusy}
          aria-label={deleteLabel}
          title={deleteLabel}
        >
          {deleting
            ? <span className="bps-spinner bps-spinner-sm" aria-hidden="true" />
            : <TrashIcon size={14} />}
          <span>{deleting ? tx('history.deleting') : tx('history.delete')}</span>
        </button>
      </div>
    </li>
  );
}

function SettingsFields({
  tx,
  idPrefix,
  settings,
  updateSettings,
  bumpGridSetting,
  disabled,
  totalUnits,
  perSheet,
  summarySheets,
}) {
  return (
    <div className="bps-settings-columns">
      <div className="bps-settings-col">
        <div className="bps-field">
          <div className="bps-field-label" id={`${idPrefix}-paper-label`}>
            <span>{tx('settings.paper')}</span>
          </div>
          <div className="bps-seg" role="group" aria-labelledby={`${idPrefix}-paper-label`}>
            {PAPER_ORDER.map((paperId) => (
              <button
                key={paperId}
                type="button"
                className="bps-seg-btn"
                aria-pressed={settings.paper === paperId}
                onClick={() => updateSettings({ paper: paperId })}
                disabled={disabled}
              >
                <span>{PAGE_SIZES[paperId].label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bps-field">
          <div className="bps-field-label" id={`${idPrefix}-orientation-label`}>
            <span>{tx('settings.orientation')}</span>
          </div>
          <div className="bps-seg" role="group" aria-labelledby={`${idPrefix}-orientation-label`}>
            {['portrait', 'landscape'].map((orientation) => (
              <button
                key={orientation}
                type="button"
                className="bps-seg-btn"
                aria-pressed={settings.orientation === orientation}
                onClick={() => updateSettings({ orientation })}
                disabled={disabled}
              >
                <span className="bps-seg-icon">
                  {orientation === 'portrait' ? <PortraitIcon size={14} /> : <LandscapeIcon size={14} />}
                </span>
                <span>{orientation === 'portrait' ? tx('settings.portrait') : tx('settings.landscape')}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bps-field">
          <div className="bps-field-label" id={`${idPrefix}-layout-label`}>
            <span>{tx('settings.layout')}</span>
            <span className="bps-field-label-note">{tx('settings.customGrid')}</span>
          </div>
          <div className="bps-presets" role="group" aria-labelledby={`${idPrefix}-layout-label`}>
            {PRESETS.map((preset) => {
              const label = tx(preset.key);
              const dims = tx('preset.dims', { rows: preset.rows, cols: preset.cols });
              const active = settings.rows === preset.rows && settings.cols === preset.cols;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="bps-preset-btn"
                  aria-pressed={active}
                  onClick={() => updateSettings({ rows: preset.rows, cols: preset.cols })}
                  disabled={disabled}
                  title={`${label} · ${dims}`}
                >
                  <GridGlyph rows={preset.rows} cols={preset.cols} />
                  <span className="bps-preset-text">
                    <span className="bps-preset-name">{label}</span>
                    <span className="bps-preset-dims">{dims}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="bps-steppers">
            <div className="bps-stepper">
              <span className="bps-stepper-label" id={`${idPrefix}-rows-label`}>
                {tx('settings.rows')}
              </span>
              <div className="bps-stepper-box" role="group" aria-labelledby={`${idPrefix}-rows-label`}>
                <button
                  type="button"
                  className="bps-step-btn"
                  onClick={() => bumpGridSetting('rows', -1)}
                  disabled={disabled || settings.rows <= 1}
                  aria-label={tx('settings.rowsMinus')}
                  title={tx('settings.rowsMinus')}
                >
                  <MinusIcon size={13} />
                </button>
                <NumberBox
                  className="bps-step-value"
                  value={settings.rows}
                  min={1}
                  max={6}
                  step={1}
                  integer
                  onChange={(next) => updateSettings({ rows: next })}
                  disabled={disabled}
                  ariaLabel={tx('settings.rowsAria')}
                />
                <button
                  type="button"
                  className="bps-step-btn"
                  onClick={() => bumpGridSetting('rows', 1)}
                  disabled={disabled || settings.rows >= 6}
                  aria-label={tx('settings.rowsPlus')}
                  title={tx('settings.rowsPlus')}
                >
                  <PlusIcon size={13} />
                </button>
              </div>
            </div>
            <div className="bps-stepper">
              <span className="bps-stepper-label" id={`${idPrefix}-cols-label`}>
                {tx('settings.cols')}
              </span>
              <div className="bps-stepper-box" role="group" aria-labelledby={`${idPrefix}-cols-label`}>
                <button
                  type="button"
                  className="bps-step-btn"
                  onClick={() => bumpGridSetting('cols', -1)}
                  disabled={disabled || settings.cols <= 1}
                  aria-label={tx('settings.colsMinus')}
                  title={tx('settings.colsMinus')}
                >
                  <MinusIcon size={13} />
                </button>
                <NumberBox
                  className="bps-step-value"
                  value={settings.cols}
                  min={1}
                  max={6}
                  step={1}
                  integer
                  onChange={(next) => updateSettings({ cols: next })}
                  disabled={disabled}
                  ariaLabel={tx('settings.colsAria')}
                />
                <button
                  type="button"
                  className="bps-step-btn"
                  onClick={() => bumpGridSetting('cols', 1)}
                  disabled={disabled || settings.cols >= 6}
                  aria-label={tx('settings.colsPlus')}
                  title={tx('settings.colsPlus')}
                >
                  <PlusIcon size={13} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bps-settings-col">
        <div className="bps-field">
          <label className="bps-field-label" htmlFor={`${idPrefix}-margin-range`}>
            <span>{tx('settings.margin')}</span>
          </label>
          <div className="bps-range-row">
            <input
              id={`${idPrefix}-margin-range`}
              type="range"
              className="bps-range"
              min={0}
              max={20}
              step={1}
              value={settings.marginMm}
              onChange={(event) => updateSettings({ marginMm: Number(event.target.value) })}
              disabled={disabled}
            />
            <span className="bps-number-wrap">
              <NumberBox
                value={settings.marginMm}
                min={0}
                max={20}
                step={1}
                onChange={(next) => updateSettings({ marginMm: next })}
                disabled={disabled}
                ariaLabel={tx('settings.marginAria')}
              />
              <span className="bps-unit">{tx('unit.mm')}</span>
            </span>
          </div>
        </div>

        <div className="bps-field">
          <label className="bps-field-label" htmlFor={`${idPrefix}-gap-range`}>
            <span>{tx('settings.gap')}</span>
          </label>
          <div className="bps-range-row">
            <input
              id={`${idPrefix}-gap-range`}
              type="range"
              className="bps-range"
              min={0}
              max={20}
              step={1}
              value={settings.gapMm}
              onChange={(event) => updateSettings({ gapMm: Number(event.target.value) })}
              disabled={disabled}
            />
            <span className="bps-number-wrap">
              <NumberBox
                value={settings.gapMm}
                min={0}
                max={20}
                step={1}
                onChange={(next) => updateSettings({ gapMm: next })}
                disabled={disabled}
                ariaLabel={tx('settings.gapAria')}
              />
              <span className="bps-unit">{tx('unit.mm')}</span>
            </span>
          </div>
        </div>

        <div className="bps-field">
          <label className="bps-field-label" htmlFor={`${idPrefix}-scale-range`}>
            <span>{tx('settings.scale')}</span>
          </label>
          <div className="bps-range-row">
            <input
              id={`${idPrefix}-scale-range`}
              type="range"
              className="bps-range"
              min={25}
              max={100}
              step={1}
              value={settings.scale}
              onChange={(event) => updateSettings({ scale: Number(event.target.value) })}
              disabled={disabled}
            />
            <span className="bps-number-wrap">
              <NumberBox
                value={settings.scale}
                min={25}
                max={100}
                step={1}
                onChange={(next) => updateSettings({ scale: next })}
                disabled={disabled}
                ariaLabel={tx('settings.scaleAria')}
              />
              <span className="bps-unit">{tx('unit.percent')}</span>
            </span>
          </div>
        </div>

        <div className="bps-summary">
          <div className="bps-summary-main">
            <span className="bps-summary-item">{tx('summary.total', { count: totalUnits })}</span>
            <span className="bps-summary-item">{tx('summary.perSheet', { count: perSheet })}</span>
            <span className="bps-summary-item">{tx('summary.sheets', { count: summarySheets })}</span>
          </div>
          <div className="bps-summary-hint">{tx('summary.unitsHint')}</div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ 主组件 ------------------------------ */

export default function App({ t } = {}) {
  const tx = useCallback((key, vars) => translate(t, key, vars), [t]);
  const [idPrefix] = useState(nextInstanceId);

  /* ---- 设置 ---- */
  const [settings, setSettings] = useState(() => normalizeSettings(DEFAULT_SETTINGS));
  const updateSettings = useCallback((patch) => {
    setSettings((prev) => normalizeSettings({ ...prev, ...patch }));
  }, []);
  const bumpGridSetting = useCallback((key, delta) => {
    setSettings((prev) => {
      const current = normalizeSettings(prev);
      return normalizeSettings({ ...current, [key]: current[key] + delta });
    });
  }, []);

  /* ---- 队列 / 提示 / 预览 / 输出 ---- */
  const [entries, setEntries] = useState([]);
  const [notices, setNotices] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [previews, setPreviews] = useState({});
  const [output, setOutput] = useState({ status: 'idle' });
  const [dragActive, setDragActive] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [historyRecords, setHistoryRecords] = useState([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadError, setHistoryLoadError] = useState(null);
  const [historyActionError, setHistoryActionError] = useState(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyDeletingId, setHistoryDeletingId] = useState(null);

  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const shellRef = useRef(null);
  const settingsBtnRef = useRef(null);
  const historyBtnRef = useRef(null);
  const historySearchRef = useRef(null);
  const lastModalTriggerRef = useRef(null);
  const wasModalOpenRef = useRef(false);
  const historySeqRef = useRef(0);
  const entriesRef = useRef(entries);
  const fileInputRef = useRef(null);
  const downloadRef = useRef(null);
  const printUrlRef = useRef(null);
  const downloadUrlsRef = useRef([]);
  const cancelledRef = useRef(new Set());
  const loadQueueRef = useRef([]);
  const activeLoadsRef = useRef(0);
  const liveDocsRef = useRef(new Map());
  const previewCacheRef = useRef(new Map());
  const previewRetriesRef = useRef(new Map());
  const dragDepthRef = useRef(0);
  const idSeqRef = useRef(0);
  const noticeSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const dismissNotice = useCallback((id) => {
    setNotices((prev) => prev.filter((notice) => notice.id !== id));
  }, []);

  const pushNotice = useCallback((level, key, params) => {
    if (!mountedRef.current) return;
    noticeSeqRef.current += 1;
    const id = `notice-${noticeSeqRef.current}`;
    setNotices((prev) => [...prev, { id, level, key, params }]);
  }, []);

  /* ---- 历史记录：加载 / 写入 / 弹窗 ---- */
  const refreshHistory = useCallback(async () => {
    historySeqRef.current += 1;
    const seq = historySeqRef.current;
    setHistoryLoading(true);
    setHistoryLoadError(null);
    setHistoryActionError(null);
    try {
      const records = await listHistoryRecords();
      if (!mountedRef.current || seq !== historySeqRef.current) return;
      const list = Array.isArray(records) ? records.slice(0, HISTORY_LIMIT) : [];
      setHistoryRecords(list);
      setHistoryLoaded(true);
      setHistoryLoading(false);
    } catch (error) {
      if (!mountedRef.current || seq !== historySeqRef.current) return;
      setHistoryLoading(false);
      setHistoryLoadError({ reason: errorMessage(error, '') });
    }
  }, []);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  const saveHistoryEntry = useCallback((payload) => {
    Promise.resolve()
      .then(() => addHistoryRecord(payload))
      .then((record) => {
        if (!mountedRef.current || !record || record.id == null) return;
        setHistoryRecords((prev) => [record, ...prev.filter((item) => item && item.id !== record.id)].slice(0, HISTORY_LIMIT));
        setHistoryLoaded(true);
      })
      .catch((error) => {
        if (!mountedRef.current) return;
        const reason = errorMessage(error, tx('notice.unknownError'));
        pushNotice('warn', 'notice.historySaveFailed', { reason });
      });
  }, [pushNotice, tx]);

  const openSettingsModal = useCallback(() => {
    if (busyRef.current) return;
    lastModalTriggerRef.current = settingsBtnRef.current;
    wasModalOpenRef.current = true;
    dragDepthRef.current = 0;
    setDragActive(false);
    setActiveModal('settings');
  }, []);

  const openHistoryModal = useCallback(() => {
    if (busyRef.current) return;
    lastModalTriggerRef.current = historyBtnRef.current;
    wasModalOpenRef.current = true;
    dragDepthRef.current = 0;
    setDragActive(false);
    setActiveModal('history');
    refreshHistory();
  }, [refreshHistory]);

  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (activeModal) {
      if (shell) {
        try {
          shell.inert = true;
        } catch {
          /* 内核不支持 inert 时仍由遮罩、焦点循环与 aria-hidden 兜底 */
        }
        shell.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    if (shell) {
      try {
        shell.inert = false;
      } catch {
        /* 忽略 */
      }
      shell.removeAttribute('aria-hidden');
    }
    if (wasModalOpenRef.current) {
      wasModalOpenRef.current = false;
      const trigger = lastModalTriggerRef.current;
      lastModalTriggerRef.current = null;
      if (trigger && typeof trigger.focus === 'function') {
        try {
          trigger.focus({ preventScroll: true });
        } catch {
          try {
            trigger.focus();
          } catch {
            /* 忽略 */
          }
        }
      }
    }
  }, [activeModal]);

  /* ---- 文档派生 ---- */
  const docs = useMemo(
    () => entries.filter((entry) => entry.status === 'ready').map((entry) => entry.doc),
    [entries],
  );
  const loadingCount = useMemo(
    () => entries.reduce((count, entry) => count + (entry.status === 'loading' ? 1 : 0), 0),
    [entries],
  );
  const readyUnits = useMemo(
    () => docs.reduce((sum, doc) => sum + (doc && Array.isArray(doc.pages) ? doc.pages.length : 0), 0),
    [docs],
  );

  const planned = useMemo(() => {
    try {
      return { plan: buildSheets(docs, settings), error: null };
    } catch (error) {
      return { plan: null, error };
    }
  }, [docs, settings]);

  const plan = planned.plan;
  const planError = planned.error;
  const pageCount = plan ? plan.pageCount : 0;
  const safePage = Math.min(currentPage, Math.max(0, pageCount - 1));
  const currentSheet = plan && plan.sheets.length > 0 ? plan.sheets[safePage] || null : null;

  useEffect(() => {
    setCurrentPage((prev) => {
      const next = Math.min(prev, Math.max(0, pageCount - 1));
      return next === prev ? prev : next;
    });
  }, [pageCount]);

  /* ---- 预览缓存 ---- */
  const beginPreview = useCallback((doc, pageIndex, key) => {
    const cache = previewCacheRef.current;
    const existing = cache.get(key);
    if (existing && !existing.disposed) return existing;

    const entry = { status: 'loading', url: null, error: null, disposed: false };
    cache.set(key, entry);

    Promise.resolve()
      .then(() => renderPagePreview(doc, pageIndex, PREVIEW_MAX_EDGE))
      .then(
        (url) => {
          if (entry.disposed) {
            revokeIfBlob(url);
            return;
          }
          entry.status = 'ready';
          entry.url = url;
          if (mountedRef.current && previewCacheRef.current.get(key) === entry) {
            previewRetriesRef.current.delete(key);
            setPreviews((prev) => ({ ...prev, [key]: { status: 'ready', url } }));
          }
        },
        (error) => {
          if (entry.disposed) return;
          entry.status = 'error';
          entry.error = errorMessage(error, zh['preview.loadFailed']);
          if (mountedRef.current && previewCacheRef.current.get(key) === entry) {
            setPreviews((prev) => ({ ...prev, [key]: { status: 'error', error: entry.error } }));
          }
        },
      );

    return entry;
  }, []);

  useEffect(() => {
    if (!currentSheet) return;
    const cache = previewCacheRef.current;
    const patch = {};
    for (const cell of currentSheet.cells) {
      const item = cell.item;
      const key = previewKeyOf(item);
      let entry = cache.get(key);
      if (!entry || entry.disposed) entry = beginPreview(item.doc, item.pageIndex, key);
      if (entry.status === 'ready') patch[key] = { status: 'ready', url: entry.url };
      else if (entry.status === 'error') patch[key] = { status: 'error', error: entry.error };
      else patch[key] = { status: 'loading' };
    }
    setPreviews((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of Object.keys(patch)) {
        const value = patch[key];
        const old = prev[key];
        if (!old || old.status !== value.status || old.url !== value.url || old.error !== value.error) {
          next[key] = value;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [currentSheet, beginPreview]);

  const handlePreviewImageError = useCallback((key, doc, pageIndex) => {
    if (!mountedRef.current) return;
    const cache = previewCacheRef.current;
    const retries = previewRetriesRef.current.get(key) || 0;
    // 引擎的预览 LRU 可能回收 object URL；失效后丢弃本地缓存并重新请求一次。
    if (retries < 1 && doc) {
      previewRetriesRef.current.set(key, retries + 1);
      const stale = cache.get(key);
      if (stale) {
        stale.disposed = true;
        if (stale.url) revokeIfBlob(stale.url);
        cache.delete(key);
      }
      setPreviews((prev) => ({ ...prev, [key]: { status: 'loading' } }));
      beginPreview(doc, pageIndex, key);
      return;
    }
    const current = cache.get(key);
    const message = zh['preview.imageLoadFailed'];
    if (current && !current.disposed) {
      current.status = 'error';
      current.error = message;
      current.url = null;
    }
    setPreviews((prev) => ({ ...prev, [key]: { status: 'error', error: message } }));
  }, [beginPreview]);

  const purgeDocPreviews = useCallback((docId) => {
    const prefix = `${docId}:`;
    const cache = previewCacheRef.current;
    for (const [key, entry] of Array.from(cache.entries())) {
      if (!key.startsWith(prefix)) continue;
      entry.disposed = true;
      if (entry.url) revokeIfBlob(entry.url);
      cache.delete(key);
    }
    for (const key of Array.from(previewRetriesRef.current.keys())) {
      if (key.startsWith(prefix)) previewRetriesRef.current.delete(key);
    }
    if (!mountedRef.current) return;
    setPreviews((prev) => {
      let changed = false;
      const next = {};
      for (const key of Object.keys(prev)) {
        if (key.startsWith(prefix)) changed = true;
        else next[key] = prev[key];
      }
      return changed ? next : prev;
    });
  }, []);

  /* ---- 文件加载队列（并发上限，保持选择顺序，单项失败不影响其他） ---- */
  function pumpLoadQueue() {
    if (!mountedRef.current) return;
    while (activeLoadsRef.current < MAX_LOAD_CONCURRENCY && loadQueueRef.current.length > 0) {
      const task = loadQueueRef.current.shift();
      if (cancelledRef.current.has(task.key)) {
        cancelledRef.current.delete(task.key);
        continue;
      }
      activeLoadsRef.current += 1;
      runLoadTask(task);
    }
  }

  async function runLoadTask(task) {
    let doc = null;
    let failure = null;
    let invalid = false;
    try {
      doc = await loadDocument(task.file, task.key);
      if (!doc || !Array.isArray(doc.pages) || doc.pages.length === 0) invalid = true;
    } catch (error) {
      failure = error;
    }
    activeLoadsRef.current = Math.max(0, activeLoadsRef.current - 1);

    const cancelled = cancelledRef.current.has(task.key);
    if (cancelled) cancelledRef.current.delete(task.key);
    if (cancelled || !mountedRef.current) {
      if (doc) disposeSafely(doc);
      pumpLoadQueue();
      return;
    }

    if (invalid) {
      setEntries((prev) => prev.filter((entry) => entry.key !== task.key));
      pushNotice('error', 'notice.invalidDocument', { name: task.name });
    } else if (failure) {
      setEntries((prev) => prev.filter((entry) => entry.key !== task.key));
      const reason = errorMessage(failure, tx('notice.unknownError'));
      if (task.name && reason.includes(task.name)) {
        pushNotice('error', 'notice.loadFailedDirect', { reason });
      } else {
        pushNotice('error', 'notice.loadFailed', { name: task.name, reason });
      }
    } else {
      liveDocsRef.current.set(task.key, doc);
      setEntries((prev) => prev.map((entry) => (
        entry.key === task.key ? { key: task.key, status: 'ready', doc, file: task.file } : entry
      )));
    }
    pumpLoadQueue();
  }

  function addFiles(fileList, meta = {}) {
    if (!mountedRef.current) return;
    if (busyRef.current) {
      pushNotice('warn', 'notice.busy');
      return;
    }
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList || []);
    if (!files.length && !meta.folderCount) return;

    const accepted = [];
    const unsupportedNames = [];
    let folderCount = Number.isFinite(meta.folderCount) ? meta.folderCount : 0;
    for (const file of files) {
      if (!file) continue;
      if (looksLikeFolder(file)) {
        folderCount += 1;
        continue;
      }
      if (isSupportedFile(file)) accepted.push(file);
      else unsupportedNames.push(file.name || tx('queue.unnamed'));
    }

    if (folderCount > 0) pushNotice('warn', 'notice.folderSkipped', { count: folderCount });
    if (unsupportedNames.length > 0) {
      const shown = unsupportedNames.slice(0, 4);
      let names = shown.join(tx('notice.listSeparator'));
      const rest = unsupportedNames.length - shown.length;
      if (rest > 0) names = `${names} ${tx('notice.moreFiles', { count: rest })}`;
      pushNotice('error', 'notice.unsupportedFiles', { count: unsupportedNames.length, names });
    }
    if (accepted.length === 0) return;

    const newEntries = [];
    for (const file of accepted) {
      idSeqRef.current += 1;
      const key = `bpsdoc-${Date.now().toString(36)}-${idSeqRef.current.toString(36)}`;
      const name = file.name || tx('queue.unnamed');
      newEntries.push({
        key,
        status: 'loading',
        name,
        size: Number.isFinite(file.size) ? file.size : 0,
      });
      loadQueueRef.current.push({ key, file, name });
    }
    setEntries((prev) => {
      if (meta.insertAfterKey) {
        const index = prev.findIndex((entry) => entry.key === meta.insertAfterKey);
        if (index >= 0) {
          return [...prev.slice(0, index + 1), ...newEntries, ...prev.slice(index + 1)];
        }
      }
      return [...prev, ...newEntries];
    });
    pumpLoadQueue();
  }

  function cancelLoading(key) {
    cancelledRef.current.add(key);
    loadQueueRef.current = loadQueueRef.current.filter((task) => task.key !== key);
    setEntries((prev) => prev.filter((entry) => entry.key !== key));
  }

  function removeReadyEntry(entry) {
    const doc = entry.doc;
    liveDocsRef.current.delete(entry.key);
    purgeDocPreviews(doc && doc.id != null ? doc.id : entry.key);
    setEntries((prev) => prev.filter((item) => item.key !== entry.key));
    disposeSafely(doc);
  }

  function handleRemoveEntry(entry) {
    if (busyRef.current) return;
    if (entry.status === 'loading') cancelLoading(entry.key);
    else removeReadyEntry(entry);
  }

  function handleMoveEntry(key, delta) {
    if (busyRef.current) return;
    setEntries((prev) => {
      const index = prev.findIndex((entry) => entry.key === key);
      if (index < 0) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = prev.slice();
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function handleDuplicateEntry(entry) {
    if (busyRef.current || entry.status !== 'ready' || !entry.file) return;
    // 重新读取同一个 File 生成独立文档 ID，这样复制项可独立预览和释放。
    addFiles([entry.file], { folderCount: 0, insertAfterKey: entry.key });
  }

  function openFilePicker() {
    if (busyRef.current) return;
    const input = fileInputRef.current;
    if (!input) return;
    try {
      input.value = '';
      input.click();
    } catch {
      /* 浏览器拒绝打开选择器时忽略 */
    }
  }

  function handleFileInputChange(event) {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) addFiles(files, { folderCount: 0 });
  }

  /* ---- 整个工作区的拖拽 ---- */
  function handleWorkspaceDragEnter(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (busyRef.current || activeModal) return;
    dragDepthRef.current += 1;
    setDragActive(true);
  }

  function handleWorkspaceDragOver(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      if (event.dataTransfer) event.dataTransfer.dropEffect = busyRef.current || activeModal ? 'none' : 'copy';
    } catch {
      /* 部分浏览器禁止写入 dropEffect */
    }
  }

  function handleWorkspaceDragLeave(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (dragDepthRef.current > 0) dragDepthRef.current -= 1;
    if (dragDepthRef.current === 0 || busyRef.current) {
      dragDepthRef.current = 0;
      setDragActive(false);
    }
  }

  function handleWorkspaceDrop(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDragActive(false);
    if (activeModal) return;
    if (busyRef.current) {
      pushNotice('warn', 'notice.busy');
      return;
    }
    const { files, folderCount } = extractDroppedFiles(event.dataTransfer);
    addFiles(files, { folderCount });
  }

  /* ---- 输出：下载 / 打印 ---- */
  const clearDownloadUrls = useCallback(() => {
    const list = downloadUrlsRef.current;
    for (const item of list) {
      if (item && item.timer) clearTimeout(item.timer);
      if (item) revokeIfBlob(item.url);
    }
    downloadUrlsRef.current = [];
  }, []);

  function trackDownloadUrl(url) {
    clearDownloadUrls();
    const timer = setTimeout(() => {
      const list = downloadUrlsRef.current;
      const index = list.findIndex((item) => item && item.url === url);
      if (index >= 0) {
        list.splice(index, 1);
        revokeIfBlob(url);
      }
    }, DOWNLOAD_URL_TTL_MS);
    downloadUrlsRef.current.push({ url, timer });
  }

  function openPrintTab() {
    try {
      // 同步打开空白标签页，异步生成完成后再导航，避免被弹窗拦截。
      return window.open('', '_blank');
    } catch {
      return null;
    }
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = downloadRef.current;
    if (!anchor) {
      revokeIfBlob(url);
      throw new Error(tx('notice.unknownError'));
    }
    try {
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
    } catch (error) {
      revokeIfBlob(url);
      throw error;
    }
    trackDownloadUrl(url);
  }

  async function handleHistoryDelete(record) {
    if (!record || record.id == null) return;
    if (historyDeletingId != null) return;
    setHistoryActionError(null);
    setHistoryDeletingId(record.id);
    try {
      await deleteHistoryRecord(record.id);
      if (!mountedRef.current) return;
      setHistoryRecords((prev) => prev.filter((item) => item && item.id !== record.id));
    } catch (error) {
      if (!mountedRef.current) return;
      const reason = errorMessage(error, tx('history.unknownError'));
      setHistoryActionError({ key: 'history.deleteFailed', params: { reason } });
    } finally {
      if (mountedRef.current) {
        setHistoryDeletingId((current) => (current === record.id ? null : current));
      }
    }
  }

  function handleHistoryReprint(record) {
    if (busyRef.current) return;
    if (!hasPdfBlob(record)) {
      setHistoryActionError({ key: 'history.reprintMissingPdf' });
      return;
    }
    const pdf = record.pdf;
    const fileName = record.fileName
      ? String(record.fileName)
      : buildPdfFileName(tx('output.fileNamePrefix'));
    setHistoryActionError(null);

    const printTab = openPrintTab();
    if (printTab && !printTab.closed) {
      let url = null;
      try {
        url = URL.createObjectURL(pdf);
        let opened = false;
        try {
          printTab.location.href = url;
          opened = true;
        } catch {
          revokeIfBlob(url);
          url = null;
        }
        if (opened && !printTab.closed) {
          if (printUrlRef.current) revokeIfBlob(printUrlRef.current);
          printUrlRef.current = url;
          url = null;
          setOutput({
            status: 'success',
            action: 'print',
            text: { key: 'status.printOpened' },
            hintKey: 'status.printHint',
          });
          closeModal();
          return;
        }
        if (url) {
          revokeIfBlob(url);
          url = null;
        }
      } catch {
        if (url) revokeIfBlob(url);
      }
      try {
        if (!printTab.closed) printTab.close();
      } catch {
        /* 浏览器不允许关闭标签页时忽略 */
      }
    } else if (printTab) {
      try {
        if (!printTab.closed) printTab.close();
      } catch {
        /* 忽略 */
      }
    }

    // 新标签页被拦截或打开失败：回退为与主流程一致的 anchor 下载，并关闭弹窗展示主状态。
    try {
      triggerBlobDownload(pdf, fileName);
    } catch (error) {
      const reason = errorMessage(error, tx('history.unknownError'));
      setHistoryActionError({ key: 'history.reprintFailed', params: { reason } });
      return;
    }
    setOutput({
      status: 'success',
      action: 'print',
      text: { key: 'status.printWindowBlocked', params: { filename: fileName } },
      hintKey: 'status.printHint',
    });
    closeModal();
  }

  async function handleGenerate(action) {
    if (busyRef.current) return;
    if (docs.length === 0 || loadingCount > 0 || !plan) return;
    busyRef.current = true;
    // 必须在点击事件的同一轮内同步开标签页；生成 PDF 是异步的。
    const printTab = action === 'print' ? openPrintTab() : null;
    let printTabUsed = false;
    jobSeqRef.current += 1;
    const jobId = jobSeqRef.current;
    const initialTotal = plan.pageCount;
    setOutput({ status: 'generating', action, done: 0, total: initialTotal, jobId });

    try {
      const bytes = await buildOutputPdf(docs, settings, (progress) => {
        if (!mountedRef.current) return;
        const rawDone = Number(progress && progress.done);
        const rawTotal = Number(progress && progress.total);
        const done = Number.isFinite(rawDone) ? Math.max(0, Math.floor(rawDone)) : 0;
        const total = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.max(0, Math.floor(rawTotal)) : initialTotal;
        setOutput((prev) => (
          prev.status === 'generating' && prev.jobId === jobId
            ? { ...prev, done, total }
            : prev
        ));
      });

      if (!bytes) throw new Error(tx('status.emptyOutput'));
      const byteLength = typeof bytes.byteLength === 'number' ? bytes.byteLength : bytes.length;
      if (!Number.isFinite(byteLength) || byteLength <= 0) throw new Error(tx('status.emptyOutput'));
      if (!mountedRef.current) return;

      const blob = new Blob([bytes], { type: 'application/pdf' });
      const filename = buildPdfFileName(tx('output.fileNamePrefix'));
      const historyBase = {
        fileName: filename,
        sourceNames: docs.map((doc) => doc.name),
        sourceCount: docs.length,
        unitCount: plan.totalItems,
        sheetCount: plan.pageCount,
        settings: plan.settings,
        pdf: blob,
      };

      if (action === 'download') {
        triggerBlobDownload(blob, filename);
        busyRef.current = false;
        setOutput({
          status: 'success',
          action: 'download',
          text: { key: 'status.downloadStarted', params: { filename } },
          hintKey: null,
        });
        saveHistoryEntry({ action: 'download', ...historyBase });
        return;
      }

      // 顶层 PDF 标签页由浏览器 PDF 查看器接管，不在隐藏 iframe 上自动提交打印任务。
      if (printTab && !printTab.closed) {
        const url = URL.createObjectURL(blob);
        let opened = false;
        try {
          printTab.location.href = url;
          opened = true;
        } catch {
          revokeIfBlob(url);
        }
        if (opened && !printTab.closed) {
          if (printUrlRef.current) revokeIfBlob(printUrlRef.current);
          printUrlRef.current = url;
          printTabUsed = true;
          busyRef.current = false;
          setOutput({
            status: 'success',
            action: 'print',
            text: { key: 'status.printOpened' },
            hintKey: 'status.printHint',
          });
          saveHistoryEntry({ action: 'print', ...historyBase });
          return;
        }
        if (opened) revokeIfBlob(url);
      }

      // 新标签页被拦截或无法打开时，退回为下载 PDF，避免丢失生成结果。
      triggerBlobDownload(blob, filename);
      busyRef.current = false;
      setOutput({
        status: 'success',
        action: 'print',
        text: { key: 'status.printWindowBlocked', params: { filename } },
        hintKey: 'status.printHint',
      });
      saveHistoryEntry({ action: 'print', ...historyBase });
    } catch (error) {
      busyRef.current = false;
      if (mountedRef.current) {
        const reason = errorMessage(error, tx('notice.unknownError'));
        setOutput({
          status: 'error',
          action,
          text: { key: 'status.generateFailed', params: { reason } },
          hintKey: action === 'print' ? 'status.printHint' : null,
        });
      }
    } finally {
      busyRef.current = false;
      if (printTab && !printTabUsed) {
        try {
          if (!printTab.closed) printTab.close();
        } catch {
          /* 浏览器不允许关闭空白标签页时忽略 */
        }
      }
    }
  }

  /* ---- 卸载清理 ---- */
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      historySeqRef.current += 1;
      for (const task of loadQueueRef.current) cancelledRef.current.add(task.key);
      loadQueueRef.current = [];
      for (const entry of entriesRef.current) {
        if (entry.status === 'loading') cancelledRef.current.add(entry.key);
      }
      for (const doc of liveDocsRef.current.values()) disposeSafely(doc);
      liveDocsRef.current.clear();

      const cache = previewCacheRef.current;
      for (const entry of cache.values()) {
        entry.disposed = true;
        if (entry.url) revokeIfBlob(entry.url);
      }
      cache.clear();
      previewRetriesRef.current.clear();

      if (printUrlRef.current) {
        revokeIfBlob(printUrlRef.current);
        printUrlRef.current = null;
      }
      const downloads = downloadUrlsRef.current;
      for (const item of downloads) {
        if (item && item.timer) clearTimeout(item.timer);
        if (item) revokeIfBlob(item.url);
      }
      downloadUrlsRef.current = [];
    };
  }, []);

  /* ---- 预览翻页 ---- */
  function goPrevSheet() {
    setCurrentPage((prev) => {
      const current = Math.min(prev, Math.max(0, pageCount - 1));
      return Math.max(0, current - 1);
    });
  }

  function goNextSheet() {
    setCurrentPage((prev) => {
      const current = Math.min(prev, Math.max(0, pageCount - 1));
      return Math.min(Math.max(0, pageCount - 1), current + 1);
    });
  }

  /* ---- 渲染期派生量 ---- */
  const isGenerating = output.status === 'generating';
  const isBusy = isGenerating;
  const generateDisabled = isBusy || loadingCount > 0 || docs.length === 0 || !plan;
  const generatingDownload = isGenerating && output.action === 'download';
  const generatingPrint = isGenerating && output.action === 'print';

  const perSheet = settings.rows * settings.cols;
  const totalUnits = plan ? plan.totalItems : readyUnits;
  const summarySheets = plan ? pageCount : '—';
  const settingsSummary = settingsSummaryText(settings, tx);
  const trimmedHistoryQuery = historyQuery.trim();
  const filteredHistory = historyRecords.filter((record) => (
    historyMatchesActionWords(record, trimmedHistoryQuery)
    && matchesHistoryQuery(record, trimmedHistoryQuery, historySearchExtra(record, tx))
  ));
  const historyHasRecords = historyRecords.length > 0;
  const historyBusyDeleting = historyDeletingId != null;
  const historyCountText = historyLoaded && !historyLoading && !historyLoadError && historyHasRecords
    ? (trimmedHistoryQuery
      ? tx('history.matchCount', { shown: filteredHistory.length, total: historyRecords.length })
      : tx('history.totalCount', { count: historyRecords.length }))
    : '';

  let statusView = null;
  if (output.status === 'generating') {
    const total = output.total > 0 ? output.total : pageCount;
    const rawDone = output.done > 0 ? output.done : 0;
    const done = total > 0 ? Math.min(rawDone, total) : rawDone;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    statusView = {
      tone: 'busy',
      icon: <span className="bps-spinner" aria-hidden="true" />,
      text: tx('status.generating', { done, total }),
      hint: null,
      pct,
      done,
      total,
      showProgress: true,
    };
  } else if (output.status === 'success') {
    statusView = {
      tone: 'success',
      icon: <CheckCircleIcon size={17} />,
      text: tx(output.text.key, output.text.params),
      hint: output.hintKey ? tx(output.hintKey) : null,
      pct: null,
      showProgress: false,
    };
  } else if (output.status === 'error') {
    statusView = {
      tone: 'error',
      icon: <AlertTriangleIcon size={17} />,
      text: tx(output.text.key, output.text.params),
      hint: output.hintKey ? tx(output.hintKey) : null,
      pct: null,
      showProgress: false,
    };
  }

  const sheetCells = currentSheet ? currentSheet.cells : [];
  const occupiedSlots = new Set();
  let previewsLoading = false;
  if (currentSheet && plan) {
    for (const cell of currentSheet.cells) {
      occupiedSlots.add(cell.cell.row * plan.cols + cell.cell.col);
      const state = previews[previewKeyOf(cell.item)];
      if (!state || state.status === 'loading') previewsLoading = true;
    }
  }

  return (
    <div
      className="bps-root"
      onDragEnter={handleWorkspaceDragEnter}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      <style>{CSS}</style>
      <div className="bps-shell" ref={shellRef}>
        <header className="bps-header">
          <div className="bps-header-main">
            <div className="bps-logo" aria-hidden="true">
              <PrinterIcon size={24} />
            </div>
            <div className="bps-title-wrap">
              <h1 className="bps-title">{tx('app.title')}</h1>
              <p className="bps-subtitle">{tx('app.subtitle')}</p>
              <div className="bps-header-meta">
                <span className="bps-chip">
                  <LockIcon size={12} />
                  <span>{tx('app.privacy')}</span>
                </span>
              </div>
            </div>
          </div>
          <div className="bps-header-controls">
            <div className="bps-actions bps-actions-tools" role="group" aria-label={tx('actions.toolsLabel')}>
              <button type="button" className="bps-btn bps-btn-ghost" onClick={openFilePicker} disabled={isBusy}>
                <UploadIcon size={16} />
                <span>{tx('actions.addFiles')}</span>
              </button>
              <button
                ref={settingsBtnRef}
                type="button"
                className="bps-btn bps-btn-ghost bps-tool-btn"
                onClick={openSettingsModal}
                disabled={isBusy}
                aria-haspopup="dialog"
                title={`${tx('actions.settings')} · ${settingsSummary}`}
              >
                <SlidersIcon size={16} />
                <span className="bps-tool-text">
                  <span className="bps-tool-label">{tx('actions.settings')}</span>
                  <span className="bps-tool-summary">{settingsSummary}</span>
                </span>
              </button>
              <button
                ref={historyBtnRef}
                type="button"
                className="bps-btn bps-btn-ghost bps-tool-btn bps-history-open"
                onClick={openHistoryModal}
                disabled={isBusy}
                aria-haspopup="dialog"
                aria-label={historyLoaded
                  ? tx('history.openAriaWithCount', { count: historyRecords.length })
                  : tx('actions.history')}
                title={tx('actions.history')}
              >
                <HistoryIcon size={16} />
                <span className="bps-tool-label">{tx('actions.history')}</span>
                {historyLoaded && (
                  <span className="bps-badge" aria-hidden="true">{historyRecords.length}</span>
                )}
              </button>
            </div>
            <div className="bps-actions bps-actions-output" role="group" aria-label={tx('actions.groupLabel')}>
              <button
                type="button"
                className="bps-btn bps-btn-secondary"
                onClick={() => handleGenerate('download')}
                disabled={generateDisabled}
                aria-busy={generatingDownload || undefined}
              >
                {generatingDownload
                  ? <span className="bps-spinner bps-spinner-sm" aria-hidden="true" />
                  : <DownloadIcon size={16} />}
                <span>{generatingDownload ? tx('actions.generating') : tx('actions.downloadPdf')}</span>
              </button>
              <button
                type="button"
                className="bps-btn bps-btn-primary"
                onClick={() => handleGenerate('print')}
                disabled={generateDisabled}
                aria-busy={generatingPrint || undefined}
                title={tx('actions.printTitle')}
              >
                {generatingPrint
                  ? <span className="bps-spinner bps-spinner-sm" aria-hidden="true" />
                  : <PrinterIcon size={16} />}
                <span>
                  {generatingPrint ? tx('actions.generating') : tx('actions.print')}
                </span>
              </button>
            </div>
          </div>
        </header>

        {statusView && (
          <div
            className={`bps-statusbar bps-statusbar-${statusView.tone}`}
            role={output.status === 'error' ? 'alert' : 'status'}
            aria-live={output.status === 'error' ? 'assertive' : 'polite'}
            aria-atomic="true"
          >
            <div className="bps-status-row">
              <span className="bps-status-icon">{statusView.icon}</span>
              <div className="bps-status-text">
                <span className="bps-status-primary">{statusView.text}</span>
                {statusView.hint && <span className="bps-status-hint">{statusView.hint}</span>}
              </div>
              {statusView.pct != null && (
                <span className="bps-status-percent">{statusView.pct}%</span>
              )}
            </div>
            {statusView.showProgress && (
              <div
                className="bps-progress-track"
                role="progressbar"
                aria-label={tx('status.progressLabel')}
                aria-valuemin={0}
                aria-valuemax={statusView.total > 0 ? statusView.total : 100}
                aria-valuenow={statusView.total > 0 ? statusView.done : 0}
                aria-valuetext={statusView.text}
              >
                <div
                  className={statusView.total > 0
                    ? 'bps-progress-fill'
                    : 'bps-progress-fill bps-progress-fill-indeterminate'}
                  style={statusView.total > 0 ? { width: `${statusView.pct}%` } : undefined}
                />
              </div>
            )}
          </div>
        )}

        <div className="bps-grid">
          {/* ===================== 中间：待打队列 ===================== */}
          <section className="bps-panel bps-queue" aria-labelledby={`${idPrefix}-queue-title`}>
            <div className="bps-panel-head">
              <h2 className="bps-panel-title" id={`${idPrefix}-queue-title`}>
                <span className="bps-panel-icon"><ListIcon size={16} /></span>
                <span>{tx('queue.title')}</span>
                {entries.length > 0 && (
                  <span className="bps-count-pill">
                    {loadingCount > 0 && docs.length === 0
                      ? tx('queue.statsLoading', { count: loadingCount })
                      : tx('queue.stats', { files: docs.length, pages: readyUnits })}
                  </span>
                )}
              </h2>
              <button
                type="button"
                className="bps-btn bps-btn-secondary bps-btn-sm"
                onClick={openFilePicker}
                disabled={isBusy}
              >
                <PlusIcon size={14} />
                <span>{tx('queue.addShort')}</span>
              </button>
            </div>

            {notices.length > 0 && (
              <div className="bps-notices">
                {notices.map((notice) => (
                  <div
                    key={notice.id}
                    className={`bps-notice bps-notice-${notice.level}`}
                    role={notice.level === 'error' ? 'alert' : 'status'}
                  >
                    <span className="bps-notice-icon"><AlertTriangleIcon size={14} /></span>
                    <span className="bps-notice-text">{tx(notice.key, notice.params)}</span>
                    <button
                      type="button"
                      className="bps-notice-close"
                      onClick={() => dismissNotice(notice.id)}
                      aria-label={tx('notice.dismiss')}
                      title={tx('notice.dismiss')}
                    >
                      <CloseIcon size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {entries.length === 0 ? (
              <button
                type="button"
                className="bps-empty"
                onClick={openFilePicker}
                disabled={isBusy}
              >
                <span className="bps-empty-icon"><UploadIcon size={22} /></span>
                <span className="bps-empty-title">{tx('queue.emptyTitle')}</span>
                <span className="bps-empty-desc">{tx('queue.emptyDesc')}</span>
                <span className="bps-empty-formats">{tx('queue.emptyFormats')}</span>
                <span className="bps-empty-cta">
                  <PlusIcon size={14} />
                  <span>{tx('queue.chooseFiles')}</span>
                </span>
              </button>
            ) : (
              <ul className="bps-queue-list" aria-label={tx('queue.title')}>
                {entries.map((entry, index) => {
                  const loading = entry.status === 'loading';
                  const doc = loading ? null : entry.doc;
                  const isPdf = Boolean(doc && doc.kind === 'pdf');
                  const pages = doc && Array.isArray(doc.pages) ? doc.pages.length : 0;
                  const name = loading ? entry.name : (doc && doc.name ? doc.name : entry.name) || tx('queue.unnamed');
                  const atTop = index === 0;
                  const atBottom = index === entries.length - 1;
                  const removeLabel = loading
                    ? tx('queue.cancelAria', { name })
                    : tx('queue.removeAria', { name });
                  return (
                    <li key={entry.key} className="bps-queue-item">
                      <span className="bps-q-order" aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="bps-q-kind" aria-hidden="true">
                        {loading
                          ? <span className="bps-spinner bps-spinner-sm" />
                          : isPdf ? <FileTextIcon size={17} /> : <ImageIcon size={17} />}
                      </span>
                      <div className="bps-q-main">
                        <div className="bps-q-name" title={name}>{name}</div>
                        <div className="bps-q-meta">
                          {loading ? (
                            <span className="bps-q-meta-text">{tx('queue.loadingMeta')}</span>
                          ) : (
                            <>
                              <span className="bps-q-type">
                                {isPdf ? tx('queue.badgePdf') : tx('queue.badgeImage')}
                              </span>
                              <span className="bps-q-sep" aria-hidden="true">·</span>
                              <span className="bps-q-meta-text">
                                {tx(isPdf ? 'queue.meta' : 'queue.metaImage', {
                                  pages,
                                  size: formatBytes(doc && doc.size != null ? doc.size : entry.size),
                                })}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="bps-q-actions">
                        <button
                          type="button"
                          className="bps-icon-btn"
                          onClick={() => handleDuplicateEntry(entry)}
                          disabled={isBusy || loading || !entry.file}
                          aria-label={tx('queue.duplicateAria', { name })}
                          title={tx('queue.duplicate')}
                        >
                          <CopyIcon size={14} />
                        </button>
                        <button
                          type="button"
                          className="bps-icon-btn"
                          onClick={() => handleMoveEntry(entry.key, -1)}
                          disabled={isBusy || atTop}
                          aria-label={tx('queue.moveUpAria', { name })}
                          title={tx('queue.moveUp')}
                        >
                          <ArrowUpIcon size={14} />
                        </button>
                        <button
                          type="button"
                          className="bps-icon-btn"
                          onClick={() => handleMoveEntry(entry.key, 1)}
                          disabled={isBusy || atBottom}
                          aria-label={tx('queue.moveDownAria', { name })}
                          title={tx('queue.moveDown')}
                        >
                          <ArrowDownIcon size={14} />
                        </button>
                        <button
                          type="button"
                          className="bps-icon-btn bps-icon-btn-danger"
                          onClick={() => handleRemoveEntry(entry)}
                          disabled={isBusy}
                          aria-label={removeLabel}
                          title={removeLabel}
                        >
                          <TrashIcon size={14} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {entries.length > 0 && (
              <div
                className={`bps-queue-foot${loadingCount > 0 ? ' bps-queue-foot-loading' : ''}`}
                role="status"
                aria-live="polite"
              >
                {loadingCount > 0 ? (
                  <>
                    <span className="bps-spinner bps-spinner-sm" aria-hidden="true" />
                    <span>{tx('queue.loading', { count: loadingCount })}</span>
                  </>
                ) : (
                  <span>{tx('queue.dropHint')}</span>
                )}
              </div>
            )}
          </section>

          {/* ===================== 右侧：实时预览 ===================== */}
          <section className="bps-panel bps-preview" aria-labelledby={`${idPrefix}-preview-title`}>
            <div className="bps-panel-head bps-preview-head">
              <h2 className="bps-panel-title" id={`${idPrefix}-preview-title`}>
                <span className="bps-panel-icon"><EyeIcon size={16} /></span>
                <span>{tx('preview.title')}</span>
              </h2>
              <div className="bps-pager">
                <button
                  type="button"
                  className="bps-icon-btn bps-pager-btn"
                  onClick={goPrevSheet}
                  disabled={!plan || safePage <= 0}
                  aria-label={tx('preview.prev')}
                  title={tx('preview.prev')}
                >
                  <ChevronLeftIcon size={15} />
                </button>
                <span className="bps-page-indicator">
                  {tx('preview.pageIndicator', {
                    current: pageCount > 0 ? safePage + 1 : 0,
                    total: pageCount,
                  })}
                </span>
                <button
                  type="button"
                  className="bps-icon-btn bps-pager-btn"
                  onClick={goNextSheet}
                  disabled={!plan || pageCount === 0 || safePage >= pageCount - 1}
                  aria-label={tx('preview.next')}
                  title={tx('preview.next')}
                >
                  <ChevronRightIcon size={15} />
                </button>
              </div>
            </div>
            <div className="bps-preview-body">
              {planError ? (
                <div className="bps-plan-error" role="alert">
                  <span className="bps-plan-error-icon"><AlertTriangleIcon size={20} /></span>
                  <span className="bps-plan-error-title">
                    {tx('preview.invalidPlan', {
                      reason: errorMessage(planError, tx('notice.unknownError')),
                    })}
                  </span>
                  <span className="bps-plan-error-hint">{tx('preview.invalidPlanHint')}</span>
                </div>
              ) : plan ? (
                <div className="bps-stage">
                  {currentSheet ? (
                    <>
                      <div
                        className={`bps-paper${plan.paper.widthMm > plan.paper.heightMm ? ' bps-paper-landscape' : ''}`}
                        style={{ aspectRatio: `${plan.paper.widthMm} / ${plan.paper.heightMm}` }}
                        role="group"
                        aria-label={tx('preview.paperAria', {
                          current: safePage + 1,
                          total: pageCount,
                        })}
                        aria-busy={previewsLoading || undefined}
                      >
                        {plan.cells.map((cell, slot) => {
                          const occupied = occupiedSlots.has(slot);
                          return (
                            <div
                              key={`guide-${slot}`}
                              className={`bps-cell-guide${occupied ? '' : ' bps-cell-empty'}`}
                              style={{
                                left: `${(cell.x / plan.paper.widthMm) * 100}%`,
                                top: `${(cell.y / plan.paper.heightMm) * 100}%`,
                                width: `${(cell.width / plan.paper.widthMm) * 100}%`,
                                height: `${(cell.height / plan.paper.heightMm) * 100}%`,
                              }}
                              aria-hidden="true"
                            >
                              {!occupied && (
                                <span className="bps-cell-empty-label">{tx('preview.emptySlot')}</span>
                              )}
                            </div>
                          );
                        })}

                        {sheetCells.map(({ item, placed }, index) => {
                          const key = previewKeyOf(item);
                          const state = previews[key] || { status: 'loading' };
                          const docName = item && item.doc && item.doc.name ? item.doc.name : '';
                          const pageNumber = (item && item.pageIndex != null ? item.pageIndex : 0) + 1;
                          return (
                            <div
                              key={`${key}-${index}`}
                              className="bps-placed"
                              style={{
                                left: `${(placed.x / plan.paper.widthMm) * 100}%`,
                                top: `${(placed.y / plan.paper.heightMm) * 100}%`,
                                width: `${(placed.width / plan.paper.widthMm) * 100}%`,
                                height: `${(placed.height / plan.paper.heightMm) * 100}%`,
                              }}
                            >
                              {state.status === 'ready' ? (
                                <img
                                  className="bps-placed-img"
                                  src={state.url}
                                  alt={tx('preview.imageAlt', { name: docName, page: pageNumber })}
                                  draggable={false}
                                  onDragStart={(event) => event.preventDefault()}
                                  onError={() => handlePreviewImageError(key, item.doc, item.pageIndex)}
                                />
                              ) : state.status === 'error' ? (
                                <div
                                  className="bps-placed-error"
                                  role="img"
                                  aria-label={tx('preview.loadFailedAria', {
                                    name: docName,
                                    page: pageNumber,
                                  })}
                                  title={state.error || tx('preview.loadFailed')}
                                >
                                  <span className="bps-placed-error-icon">
                                    <AlertTriangleIcon size={16} />
                                  </span>
                                  <span className="bps-placed-error-text">{tx('preview.loadFailed')}</span>
                                </div>
                              ) : (
                                <div
                                  className="bps-placed-skeleton"
                                  role="img"
                                  aria-label={tx('preview.loadingAria', {
                                    name: docName,
                                    page: pageNumber,
                                  })}
                                >
                                  <span className="bps-skeleton-shimmer" aria-hidden="true" />
                                  <span className="bps-skeleton-ring" aria-hidden="true" />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="bps-paper-caption">
                        <span>{PAGE_SIZES[settings.paper].label}</span>
                        <span>
                          {tx(settings.orientation === 'landscape' ? 'settings.landscape' : 'settings.portrait')}
                        </span>
                        <span>
                          {`${formatMm(plan.paper.widthMm)} × ${formatMm(plan.paper.heightMm)} ${tx('unit.mm')}`}
                        </span>
                        <span>{tx('preset.dims', { rows: plan.rows, cols: plan.cols })}</span>
                      </div>
                    </>
                  ) : (
                    <div
                      className={`bps-paper${plan.paper.widthMm > plan.paper.heightMm ? ' bps-paper-landscape' : ''}`}
                      style={{ aspectRatio: `${plan.paper.widthMm} / ${plan.paper.heightMm}` }}
                      role="img"
                      aria-label={tx('preview.blankPaper')}
                    >
                      <div className="bps-paper-empty">
                        <span className="bps-paper-empty-icon"><EyeIcon size={24} /></span>
                        <span className="bps-paper-empty-title">{tx('preview.emptyTitle')}</span>
                        <span className="bps-paper-empty-desc">{tx('preview.emptyDesc')}</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={FILE_ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileInputChange}
      />
      <a
        ref={downloadRef}
        className="bps-download-anchor"
        aria-hidden="true"
        tabIndex={-1}
      />

      {activeModal === 'settings' && (
        <Modal titleId={`${idPrefix}-settings-title`} onClose={closeModal} size="settings">
          <div className="bps-modal-head">
            <div className="bps-modal-heading">
              <h2 className="bps-modal-title" id={`${idPrefix}-settings-title`}>
                <span className="bps-modal-title-icon"><SlidersIcon size={18} /></span>
                <span>{tx('actions.settings')}</span>
              </h2>
              <p className="bps-modal-subtitle">{tx('settings.modalSubtitle')}</p>
            </div>
            <button
              type="button"
              className="bps-modal-close"
              onClick={closeModal}
              aria-label={tx('modal.close')}
              title={tx('modal.close')}
            >
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="bps-modal-body bps-settings-modal-body">
            <SettingsFields
              tx={tx}
              idPrefix={idPrefix}
              settings={settings}
              updateSettings={updateSettings}
              bumpGridSetting={bumpGridSetting}
              disabled={isBusy}
              totalUnits={totalUnits}
              perSheet={perSheet}
              summarySheets={summarySheets}
            />
          </div>
          <div className="bps-modal-foot">
            <span className="bps-modal-foot-note" title={settingsSummary}>{settingsSummary}</span>
            <button type="button" className="bps-btn bps-btn-primary" onClick={closeModal}>
              {tx('modal.done')}
            </button>
          </div>
        </Modal>
      )}

      {activeModal === 'history' && (
        <Modal
          titleId={`${idPrefix}-history-title`}
          initialFocusRef={historySearchRef}
          onClose={closeModal}
          size="history"
        >
          <div className="bps-modal-head">
            <div className="bps-modal-heading">
              <h2 className="bps-modal-title" id={`${idPrefix}-history-title`}>
                <span className="bps-modal-title-icon"><HistoryIcon size={18} /></span>
                <span>{tx('history.title')}</span>
              </h2>
              <p className="bps-modal-subtitle">{tx('history.subtitle', { limit: HISTORY_LIMIT })}</p>
            </div>
            <button
              type="button"
              className="bps-modal-close"
              onClick={closeModal}
              aria-label={tx('modal.close')}
              title={tx('modal.close')}
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <div className="bps-history-searchbar">
            <div className="bps-search-box">
              <span className="bps-search-icon" aria-hidden="true"><SearchIcon size={16} /></span>
              <input
                ref={historySearchRef}
                type="search"
                className="bps-search-input"
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                placeholder={tx('history.searchPlaceholder')}
                aria-label={tx('history.searchPlaceholder')}
                autoComplete="off"
                spellCheck={false}
              />
              {historyQuery !== '' && (
                <button
                  type="button"
                  className="bps-search-clear"
                  onClick={() => setHistoryQuery('')}
                  aria-label={tx('history.clearSearch')}
                  title={tx('history.clearSearch')}
                >
                  <CloseIcon size={13} />
                </button>
              )}
            </div>
            {historyCountText && (
              <span className="bps-history-count" aria-live="polite">{historyCountText}</span>
            )}
          </div>

          {historyActionError && (
            <div className="bps-history-alert" role="alert" aria-live="assertive">
              <span className="bps-history-alert-icon"><AlertTriangleIcon size={15} /></span>
              <span className="bps-history-alert-text">{tx(historyActionError.key, historyActionError.params)}</span>
              <button
                type="button"
                className="bps-history-alert-close"
                onClick={() => setHistoryActionError(null)}
                aria-label={tx('notice.dismiss')}
                title={tx('notice.dismiss')}
              >
                <CloseIcon size={12} />
              </button>
            </div>
          )}

          <div className="bps-history-body">
            {historyLoading && !historyHasRecords ? (
              <div className="bps-history-state" role="status" aria-live="polite">
                <span className="bps-spinner" aria-hidden="true" />
                <span className="bps-history-state-title">{tx('history.loading')}</span>
              </div>
            ) : historyLoadError && !historyHasRecords ? (
              <div className="bps-history-state bps-history-state-error" role="alert">
                <span className="bps-history-state-icon"><AlertTriangleIcon size={22} /></span>
                <span className="bps-history-state-title">
                  {tx('history.loadFailed', {
                    reason: historyLoadError.reason || tx('history.unknownError'),
                  })}
                </span>
                <button
                  type="button"
                  className="bps-btn bps-btn-secondary bps-btn-sm"
                  onClick={() => refreshHistory()}
                >
                  <span>{tx('history.retry')}</span>
                </button>
              </div>
            ) : !historyHasRecords ? (
              <div className="bps-history-state">
                <span className="bps-history-state-icon"><HistoryIcon size={24} /></span>
                <span className="bps-history-state-title">{tx('history.emptyTitle')}</span>
                <span className="bps-history-state-desc">{tx('history.emptyDesc')}</span>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="bps-history-state">
                <span className="bps-history-state-icon"><SearchIcon size={22} /></span>
                <span className="bps-history-state-title">{tx('history.noResultsTitle')}</span>
                <span className="bps-history-state-desc">{tx('history.noResultsDesc')}</span>
                <button
                  type="button"
                  className="bps-btn bps-btn-secondary bps-btn-sm"
                  onClick={() => setHistoryQuery('')}
                >
                  <span>{tx('history.clearSearch')}</span>
                </button>
              </div>
            ) : (
              <>
                {historyLoadError && (
                  <div className="bps-history-inline-error" role="alert">
                    <AlertTriangleIcon size={14} />
                    <span>
                      {tx('history.loadFailed', {
                        reason: historyLoadError.reason || tx('history.unknownError'),
                      })}
                    </span>
                    <button
                      type="button"
                      className="bps-btn bps-btn-ghost bps-btn-sm"
                      onClick={() => refreshHistory()}
                    >
                      <span>{tx('history.retry')}</span>
                    </button>
                  </div>
                )}
                {historyLoading && (
                  <div className="bps-history-refreshing" role="status" aria-live="polite">
                    <span className="bps-spinner bps-spinner-sm" aria-hidden="true" />
                    <span>{tx('history.refreshing')}</span>
                  </div>
                )}
                <ul className="bps-history-list" aria-label={tx('history.listLabel')}>
                  {filteredHistory.map((record, index) => (
                    <HistoryRow
                      key={record && record.id != null ? String(record.id) : `record-${index}`}
                      record={record}
                      tx={tx}
                      busy={isBusy}
                      deleting={historyDeletingId === (record && record.id)}
                      deleteBusy={historyBusyDeleting}
                      onReprint={handleHistoryReprint}
                      onDelete={handleHistoryDelete}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        </Modal>
      )}

      {dragActive && !isBusy && !activeModal && (
        <div className="bps-drop-overlay" aria-hidden="true">
          <div className="bps-drop-card">
            <span className="bps-drop-icon"><UploadIcon size={26} /></span>
            <span className="bps-drop-title">{tx('drop.title')}</span>
            <span className="bps-drop-desc">{tx('drop.desc')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
