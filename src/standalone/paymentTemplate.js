/**
 * 付款申请单模板（按「付款申请单.xltx」打印区 A1:G9 还原）。
 *
 * 模板事实：
 * - 单表、A4 纵向单页；打印区 A1:G9；Excel 缩放 93%，水平居中；
 * - 列宽字符 A13 / B5.1640625 / C14.6640625 / D16.1640625 / E17.83203125 / F17.83203125 / G14.6640625
 *   → px@96 [96, 41, 108, 118, 130, 130, 108]，93% 后约 179.87mm；
 * - 9 行各 32pt（93% 后 10.4987mm）；上边距 12mm，左右下边距 0；
 * - 宋体；标题 14pt 粗体（93% 后 13.02pt）；正文 11pt（10.23pt）；地址电话 10pt（9.3pt）；
 * - 全表细黑框、无填充、无图片/水印/公式；不还原 Excel 分页预览的「第1页」。
 *
 * 本模块为纯函数（不依赖 DOM / React），可直接被打印稿生成与单元测试复用。
 */

export const PAYMENT_SHEET_NAME = '付款申请单打印';
export const PAYMENT_TITLE = '付款申请单';

export const PAYMENT_SCALE = 0.93;
export const PAYMENT_ROW_COUNT = 9;
export const PAYMENT_ROW_HEIGHT_MM = 10.4987;
export const PAYMENT_ROW_HEIGHT_PT = 32;
export const PAYMENT_TOP_MARGIN_MM = 12;
export const PAYMENT_PAGE_WIDTH_MM = 210;
export const PAYMENT_PAGE_HEIGHT_MM = 297;
export const PAYMENT_TABLE_WIDTH_MM = 179.87;
export const PAYMENT_PX_PER_MM_96 = 96 / 25.4;
export const PAYMENT_PAGE_WIDTH_PX = PAYMENT_PAGE_WIDTH_MM * PAYMENT_PX_PER_MM_96;
export const PAYMENT_PAGE_HEIGHT_PX = PAYMENT_PAGE_HEIGHT_MM * PAYMENT_PX_PER_MM_96;

export const PAYMENT_FONT_FAMILY = '"SimSun", "宋体", "Songti SC", serif';
export const PAYMENT_FONT_TITLE_PT = 13.02;
export const PAYMENT_FONT_BODY_PT = 10.23;
export const PAYMENT_FONT_SMALL_PT = 9.3;

const COLUMN_CHARS = [13, 5.1640625, 14.6640625, 16.1640625, 17.83203125, 17.83203125, 14.6640625];
const COLUMN_PX = [96, 41, 108, 118, 130, 130, 108];
const PX_TO_SCALED_MM = (25.4 / 96) * PAYMENT_SCALE; // 0.2460625 mm/px
const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export const PAYMENT_COLUMNS = Object.freeze(
  COLUMN_PX.map((px, index) => Object.freeze({
    key: COLUMN_LETTERS[index],
    charWidth: COLUMN_CHARS[index],
    px,
    /** 按 93% 缩放后的印刷宽度（mm）。 */
    widthMm: round(px * PX_TO_SCALED_MM, 4),
  })),
);

function columnSpanWidthMm(startIndex, span) {
  let total = 0;
  for (let index = startIndex; index < startIndex + span; index += 1) {
    total += COLUMN_PX[index] * PX_TO_SCALED_MM;
  }
  return total;
}

/** 字段定义：maxLength 与打印适配策略在表单/基础资料/打印稿中共用。 */
export const PAYMENT_FIELDS = Object.freeze({
  department: { label: '部门', maxLength: 24, fit: 'single' },
  date: { label: '日期', maxLength: 10, fit: 'single' },
  payeeName: { label: '收款单位', maxLength: 24, fit: 'single' },
  payeeBank: { label: '开户银行', maxLength: 40, fit: 'wrap' },
  payeeBankAccount: { label: '银行账号', maxLength: 32, fit: 'single' },
  payerName: { label: '付款单位', maxLength: 24, fit: 'single' },
  payerTaxNo: { label: '税号', maxLength: 24, fit: 'single' },
  payerAddressPhone: { label: '地址电话', maxLength: 48, fit: 'wrapSmall' },
  reason: { label: '付款理由', maxLength: 90, fit: 'wrap' },
  amount: { label: '金额', maxLength: 60, fit: 'single' },
  signCashier: { label: '出纳', maxLength: 12, fit: 'single' },
  signGeneralManager: { label: '总经理', maxLength: 12, fit: 'single' },
  signFinanceManager: { label: '财务经理', maxLength: 12, fit: 'single' },
  signDepartmentHead: { label: '部门负责人', maxLength: 12, fit: 'single' },
  signHandler: { label: '经办人', maxLength: 12, fit: 'single' },
});

export const PAYMENT_VALUE_KEYS = Object.freeze(Object.keys(PAYMENT_FIELDS));

/**
 * 栅格定义：每行布局与合并区。
 * cell: { key, span, kind: 'title' | 'label' | 'field', text?, field?, fit?, align? }
 */
export const PAYMENT_ROWS = Object.freeze([
  Object.freeze([
    Object.freeze({ key: 'A1', col: 0, span: 7, kind: 'title', text: '付 款 申 请 单', align: 'center' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A2', col: 0, span: 1, kind: 'label', text: '部门', align: 'left' }),
    Object.freeze({ key: 'B2', col: 1, span: 3, kind: 'field', field: 'department', fit: 'single', align: 'left' }),
    Object.freeze({ key: 'E2', col: 4, span: 1, kind: 'label', text: '日期', align: 'center' }),
    Object.freeze({ key: 'F2', col: 5, span: 2, kind: 'field', field: 'date', fit: 'single', align: 'left' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A3', col: 0, span: 1, kind: 'label', text: '收款单位', align: 'left' }),
    Object.freeze({ key: 'B3', col: 1, span: 3, kind: 'field', field: 'payeeName', fit: 'single', align: 'left' }),
    Object.freeze({ key: 'E3', col: 4, span: 1, kind: 'label', text: '付款单位', align: 'center' }),
    Object.freeze({ key: 'F3', col: 5, span: 2, kind: 'field', field: 'payerName', fit: 'single', align: 'left' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A4', col: 0, span: 1, kind: 'label', text: '付款理由', align: 'left' }),
    Object.freeze({ key: 'B4', col: 1, span: 6, kind: 'field', field: 'reason', fit: 'wrap', align: 'center' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A5', col: 0, span: 1, kind: 'label', text: '开户银行', align: 'left' }),
    Object.freeze({ key: 'B5', col: 1, span: 3, kind: 'field', field: 'payeeBank', fit: 'wrap', align: 'center' }),
    Object.freeze({ key: 'E5', col: 4, span: 1, kind: 'label', text: '税号', align: 'center' }),
    Object.freeze({ key: 'F5', col: 5, span: 2, kind: 'field', field: 'payerTaxNo', fit: 'single', align: 'center' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A6', col: 0, span: 1, kind: 'label', text: '银行账号', align: 'left' }),
    Object.freeze({ key: 'B6', col: 1, span: 3, kind: 'field', field: 'payeeBankAccount', fit: 'single', align: 'center' }),
    Object.freeze({ key: 'E6', col: 4, span: 1, kind: 'label', text: '地址电话', align: 'center' }),
    Object.freeze({ key: 'F6', col: 5, span: 2, kind: 'field', field: 'payerAddressPhone', fit: 'wrapSmall', align: 'center' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A7', col: 0, span: 1, kind: 'label', text: '金额', align: 'left' }),
    Object.freeze({ key: 'B7', col: 1, span: 6, kind: 'field', field: 'amount', fit: 'single', align: 'left' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A8', col: 0, span: 2, kind: 'label', text: '出纳', align: 'center' }),
    Object.freeze({ key: 'C8', col: 2, span: 2, kind: 'label', text: '总经理', align: 'center' }),
    Object.freeze({ key: 'E8', col: 4, span: 1, kind: 'label', text: '财务经理', align: 'center' }),
    Object.freeze({ key: 'F8', col: 5, span: 1, kind: 'label', text: '部门负责人', align: 'center' }),
    Object.freeze({ key: 'G8', col: 6, span: 1, kind: 'label', text: '经办人', align: 'center' }),
  ]),
  Object.freeze([
    Object.freeze({ key: 'A9', col: 0, span: 2, kind: 'field', field: 'signCashier', fit: 'single', align: 'center' }),
    Object.freeze({ key: 'C9', col: 2, span: 2, kind: 'field', field: 'signGeneralManager', fit: 'single', align: 'center' }),
    Object.freeze({ key: 'E9', col: 4, span: 1, kind: 'field', field: 'signFinanceManager', fit: 'single', align: 'center' }),
    Object.freeze({ key: 'F9', col: 5, span: 1, kind: 'field', field: 'signDepartmentHead', fit: 'single', align: 'center' }),
    Object.freeze({ key: 'G9', col: 6, span: 1, kind: 'field', field: 'signHandler', fit: 'single', align: 'center' }),
  ]),
]);

/** 15 个横向合并区（与解析结果一致）。 */
export const PAYMENT_MERGES = Object.freeze([
  'A1:G1',
  'B2:D2', 'F2:G2',
  'B3:D3', 'F3:G3',
  'B4:G4',
  'B5:D5', 'F5:G5',
  'B6:D6', 'F6:G6',
  'B7:G7',
  'A8:B8', 'C8:D8',
  'A9:B9', 'C9:D9',
]);

/** 分组字段（用于基础资料与打印稿字段命名对照）。 */
export const PAYMENT_GROUPS = Object.freeze({
  payee: Object.freeze({ name: 'payeeName', bank: 'payeeBank', bankAccount: 'payeeBankAccount' }),
  payer: Object.freeze({ name: 'payerName', taxNo: 'payerTaxNo', addressPhone: 'payerAddressPhone' }),
  signature: Object.freeze(['signCashier', 'signGeneralManager', 'signFinanceManager', 'signDepartmentHead', 'signHandler']),
});

export const PAYMENT_TEMPLATE = Object.freeze({
  sheetName: PAYMENT_SHEET_NAME,
  title: PAYMENT_TITLE,
  paper: Object.freeze({
    name: 'A4',
    orientation: 'portrait',
    widthMm: PAYMENT_PAGE_WIDTH_MM,
    heightMm: PAYMENT_PAGE_HEIGHT_MM,
  }),
  marginsMm: Object.freeze({ top: PAYMENT_TOP_MARGIN_MM, right: 0, bottom: 0, left: 0 }),
  scale: PAYMENT_SCALE,
  tableWidthMm: PAYMENT_TABLE_WIDTH_MM,
  rowCount: PAYMENT_ROW_COUNT,
  rowHeightMm: PAYMENT_ROW_HEIGHT_MM,
  rowHeightPt: PAYMENT_ROW_HEIGHT_PT,
  columns: PAYMENT_COLUMNS,
  rows: PAYMENT_ROWS,
  merges: PAYMENT_MERGES,
  fields: PAYMENT_FIELDS,
  groups: PAYMENT_GROUPS,
  font: Object.freeze({
    family: PAYMENT_FONT_FAMILY,
    titlePt: PAYMENT_FONT_TITLE_PT,
    bodyPt: PAYMENT_FONT_BODY_PT,
    smallPt: PAYMENT_FONT_SMALL_PT,
  }),
  printableRange: 'A1:G9',
});

/* ------------------------------ 值处理与格式化 ------------------------------ */

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** 本地日期（避免 toISOString 的 UTC 偏移导致日期差一天）。 */
export function localTodayIso(date = new Date()) {
  const current = date instanceof Date ? date : new Date(date);
  if (!current || Number.isNaN(current.getTime())) return '';
  return `${current.getFullYear()}-${pad2(current.getMonth() + 1)}-${pad2(current.getDate())}`;
}

/** 打印日期统一为 YYYY-MM-DD（与 input[type=date] 的 value 一致）。 */
export function formatPaymentDate(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  const matched = text.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if (matched) {
    const month = Number(matched[2]);
    const day = Number(matched[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${matched[1]}-${pad2(month)}-${pad2(day)}`;
    }
    return text;
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return localTodayIso(parsed);
  return text;
}

export function createEmptyPaymentValues(today = localTodayIso()) {
  const values = {};
  for (const key of PAYMENT_VALUE_KEYS) values[key] = '';
  values.date = formatPaymentDate(today);
  return values;
}

export function normalizePaymentValues(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const values = {};
  for (const key of PAYMENT_VALUE_KEYS) {
    const value = source[key];
    values[key] = value === null || value === undefined ? '' : String(value);
  }
  values.date = formatPaymentDate(values.date);
  return values;
}

/* ------------------------------ 文本估算与自动适配 ------------------------------ */

function estimateTextWidthMm(text, fontSizePt) {
  const emMm = fontSizePt * (25.4 / 72);
  let units = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (ch === ' ' || ch === '\u3000') units += ch === '\u3000' ? 1 : 0.32;
    else if (code > 0x2e7f) units += 1;
    else if (/[A-Z@#%&MW]/.test(ch)) units += 0.68;
    else if (/[0-9]/.test(ch)) units += 0.56;
    else if (/[a-z]/.test(ch)) units += 0.52;
    else units += 0.42;
  }
  return units * emMm;
}

function fitOptionsFor(fit) {
  if (fit === 'wrapSmall') {
    return { sizes: [9.3, 8.8, 8.2, 7.6, 7.0, 6.6], wrap: true };
  }
  if (fit === 'wrap') {
    return { sizes: [10.23, 9.6, 9.0, 8.4, 7.8, 7.2, 6.8, 6.4], wrap: true };
  }
  return { sizes: [10.23, 9.6, 9.0, 8.4, 7.8, 7.2, 6.8, 6.4], wrap: false };
}

function pickCellFit(text, cellWidthMm, fit) {
  const options = fitOptionsFor(fit);
  const content = String(text == null ? '' : text);
  const availableWidthMm = Math.max(1, cellWidthMm - 2.4);
  const availableHeightMm = PAYMENT_ROW_HEIGHT_MM - 0.7;
  const lineHeightFactor = 1.16;
  const base = options.sizes[0];
  if (!content) return { fontSizePt: base, maxLines: 1 };
  for (const pt of options.sizes) {
    const lineHeightMm = pt * (25.4 / 72) * lineHeightFactor;
    const maxLines = options.wrap ? Math.max(1, Math.floor(availableHeightMm / lineHeightMm)) : 1;
    const capacity = availableWidthMm * maxLines;
    if (estimateTextWidthMm(content, pt) <= capacity) return { fontSizePt: pt, maxLines };
  }
  const pt = options.sizes[options.sizes.length - 1];
  const lineHeightMm = pt * (25.4 / 72) * lineHeightFactor;
  const maxLines = options.wrap ? Math.max(1, Math.floor(availableHeightMm / lineHeightMm)) : 1;
  return { fontSizePt: pt, maxLines };
}

/* ------------------------------ HTML 生成 ------------------------------ */

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function colgroupHtml() {
  return PAYMENT_COLUMNS.map((column) => `<col style="width:${column.widthMm}mm" />`).join('');
}

function cellInnerHtml(cell, values) {
  if (cell.kind === 'title') {
    return `<span class="pay-title">${escapeHtml(cell.text)}</span>`;
  }
  if (cell.kind === 'label') {
    return `<span class="pay-label">${escapeHtml(cell.text)}</span>`;
  }
  const raw = values[cell.field] == null ? '' : values[cell.field];
  let text = String(raw);
  const fit = cell.fit || (PAYMENT_FIELDS[cell.field] && PAYMENT_FIELDS[cell.field].fit) || 'single';
  if (fit === 'single') text = text.replace(/[\r\n\t]+/g, ' ');
  text = text.trim();
  if (!text) return '<span class="pay-content pay-content-empty"></span>';
  const cellWidthMm = columnSpanWidthMm(cell.col, cell.span);
  const picked = pickCellFit(text, cellWidthMm, fit);
  const isWrap = fit === 'wrap' || fit === 'wrapSmall';
  const lineHeight = round(picked.fontSizePt * (25.4 / 72) * 1.16, 3);
  const maxHeight = round(Math.min(PAYMENT_ROW_HEIGHT_MM - 0.6, lineHeight * picked.maxLines), 3);
  if (isWrap) {
    const style = `font-size:${picked.fontSizePt}pt;line-height:1.16;-webkit-line-clamp:${picked.maxLines};max-height:${maxHeight}mm`;
    return `<span class="pay-content pay-content-wrap" style="${style}">${escapeHtml(text)}</span>`;
  }
  const style = `font-size:${picked.fontSizePt}pt;line-height:1.16`;
  return `<span class="pay-content pay-content-single" style="${style}">${escapeHtml(text)}</span>`;
}

/**
 * 仅渲染 A4 纸张 + 栅格表格（屏幕预览与打印稿共用同一份 HTML）。
 * values 中缺失/空值输出为空单元格；所有文字经 escapeHtml 转义。
 */
export function renderPaymentSheetHtml(rawValues) {
  const values = normalizePaymentValues(rawValues);
  const rowsHtml = PAYMENT_ROWS.map((row) => {
    const cellsHtml = row.map((cell) => {
      if (cell.kind === 'title') {
        return `<td class="pay-cell pay-cell-title" colspan="${cell.span}" align="center">${cellInnerHtml(cell, values)}</td>`;
      }
      if (cell.kind === 'label') {
        const alignClass = cell.align === 'center' ? ' pay-label-center' : ' pay-label-left';
        return `<td class="pay-cell pay-cell-label${alignClass}" colspan="${cell.span}">${cellInnerHtml(cell, values)}</td>`;
      }
      const alignClass = cell.align === 'center' ? ' pay-align-center' : cell.align === 'right' ? ' pay-align-right' : ' pay-align-left';
      const isWrap = cell.fit === 'wrap' || cell.fit === 'wrapSmall';
      const smallClass = cell.fit === 'wrapSmall' ? ' pay-field-small' : '';
      const fitClass = isWrap ? ' pay-field-wrap' : ' pay-field-single';
      return `<td class="pay-cell pay-cell-field${fitClass}${smallClass}${alignClass}" colspan="${cell.span}" data-field="${escapeHtml(cell.field)}">${cellInnerHtml(cell, values)}</td>`;
    }).join('');
    return `<tr>${cellsHtml}</tr>`;
  }).join('');

  return [
    '<div class="pay-sheet" data-payment-sheet>',
    '<table class="pay-table" role="presentation" aria-label="付款申请单">',
    `<colgroup>${colgroupHtml()}</colgroup>`,
    `<tbody>${rowsHtml}</tbody>`,
    '</table>',
    '</div>',
  ].join('');
}

export const PAYMENT_SHEET_CSS = `
/* 付款申请单：A4 纵向单页；版心宽 179.87mm 居中，上边距 12mm；9 行 × 10.4987mm。 */
.pay-sheet {
  width: 210mm;
  height: 297mm;
  box-sizing: border-box;
  padding-top: 12mm;
  margin: 0;
  background: #ffffff;
  color: #000000;
  overflow: hidden;
  page-break-after: avoid;
  break-after: avoid;
}

.pay-table {
  width: 179.87mm;
  margin: 0 auto;
  border-collapse: collapse;
  table-layout: fixed;
  font-family: "SimSun", "宋体", "Songti SC", serif;
  color: #000000;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.pay-table tr {
  height: 10.4987mm;
}

.pay-cell {
  box-sizing: border-box;
  height: 10.4987mm;
  padding: 0 1.2mm;
  border: 0.75pt solid #000000;
  vertical-align: middle;
  overflow: hidden;
  background: #ffffff;
  color: #000000;
  font-family: "SimSun", "宋体", "Songti SC", serif;
  font-size: 10.23pt;
  font-weight: 400;
  line-height: 1.16;
  white-space: nowrap;
}

.pay-cell-title {
  padding: 0 2mm;
  text-align: center;
  font-size: 13.02pt;
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
}

.pay-title {
  display: block;
  width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: clip;
}

.pay-cell-label {
  padding-left: 1.5mm;
  padding-right: 1.2mm;
  font-size: 10.23pt;
  white-space: nowrap;
  overflow: hidden;
}

.pay-label {
  display: block;
  width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: clip;
}

.pay-cell-label.pay-label-left {
  text-align: left;
}

.pay-cell-label.pay-label-center {
  padding-left: 0.5mm;
  padding-right: 0.5mm;
  text-align: center;
}

.pay-cell-field {
  padding-left: 1.2mm;
  padding-right: 1.2mm;
}

.pay-align-left { text-align: left; }
.pay-align-center { text-align: center; }
.pay-align-right { text-align: right; }

.pay-content {
  display: block;
  width: 100%;
  max-height: 9.4mm;
  overflow: hidden;
  font-family: "SimSun", "宋体", "Songti SC", serif;
  white-space: nowrap;
}

.pay-content-single {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pay-content-wrap {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  text-overflow: ellipsis;
}

.pay-field-small .pay-content-wrap {
  font-size: 9.3pt;
}

.pay-content-empty {
  display: block;
  min-height: 1px;
}
`;

const PAYMENT_DOC_CHROME_CSS = `
/* 屏幕文档（打印稿新标签页 / 预览 iframe 共用）。 */
* { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
}

body.pay-doc {
  background: #e8edf4;
  color: #000000;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

.pay-toolbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 12px 18px;
  background: #ffffff;
  border-bottom: 1px solid #d8e0ec;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}

.pay-toolbar-title {
  margin: 0 auto 0 0;
  font-size: 14px;
  font-weight: 700;
  color: #0f1b2d;
}

.pay-toolbar-btn {
  appearance: none;
  -webkit-appearance: none;
  border: 0;
  border-radius: 9px;
  background: #2563eb;
  color: #ffffff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  padding: 10px 18px;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.12s ease;
}

.pay-toolbar-btn:hover { background: #1d4ed8; }
.pay-toolbar-btn:active { transform: translateY(1px); }
.pay-toolbar-btn:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.pay-toolbar-hint {
  flex-basis: 100%;
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: #51617a;
}

.pay-stage {
  display: flex;
  justify-content: center;
  padding: 20px 12px 36px;
}

.pay-stage .pay-sheet {
  flex: none;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
}

/* 预览 iframe：只显示纸张，无工具栏/灰底/阴影，不滚动。 */
body.pay-doc-preview {
  width: 210mm;
  height: 297mm;
  background: #ffffff;
  overflow: hidden;
}

body.pay-doc-preview .pay-toolbar {
  display: none !important;
}

body.pay-doc-preview .pay-stage {
  display: block;
  padding: 0;
}

body.pay-doc-preview .pay-stage .pay-sheet {
  box-shadow: none;
}

/* 打印稿：仅保留 A4 单页与表格；隐藏工具栏/灰底/阴影。 */
@page {
  size: A4 portrait;
  margin: 0;
}

@media print {
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    width: 210mm;
    height: 297mm;
    overflow: hidden;
  }
  body.pay-doc {
    background: #ffffff !important;
  }
  .pay-toolbar {
    display: none !important;
  }
  .pay-stage {
    display: block !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  .pay-stage .pay-sheet {
    box-shadow: none !important;
    margin: 0 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
}

@media screen and (max-width: 760px) {
  .pay-stage {
    padding: 12px 0 24px;
    overflow-x: auto;
    justify-content: flex-start;
  }
  body.pay-doc:not(.pay-doc-preview) .pay-sheet {
    margin: 0 auto;
  }
}
`;

/** 打印稿/预览使用的完整 CSS（包含纸张表格 + 屏幕工具栏 + 打印媒体规则）。 */
export const PAYMENT_DOC_CSS = `${PAYMENT_SHEET_CSS}${PAYMENT_DOC_CHROME_CSS}`;

const PRINT_TEXT = {
  zh: {
    toolbarTitle: '付款申请单',
    printButton: '打印 / 另存为 PDF',
    hint: '点击「打印 / 另存为 PDF」后，在浏览器打印对话框中选择打印机，或选择「另存为 PDF」保存到本机。表单内容不会上传。',
  },
  en: {
    toolbarTitle: 'Payment request',
    printButton: 'Print / Save as PDF',
    hint: 'Click “Print / Save as PDF”, then choose a printer or “Save as PDF” in the browser print dialog. This document is generated locally and is never uploaded.',
  },
};

/**
 * 生成完整独立的打印稿 HTML（新标签页直接 document.write，或下载为 .html 打开）。
 * options: { lang?: 'zh'|'en', toolbar?: boolean, preview?: boolean }
 * 打印稿包含屏幕工具栏按钮（onclick="window.print()"），但绝不自动调用 window.print()。
 */
export function buildPaymentPrintHtml(rawValues, options = {}) {
  const values = normalizePaymentValues(rawValues);
  const lang = options.lang === 'en' ? 'en' : 'zh';
  const text = PRINT_TEXT[lang];
  const preview = Boolean(options.preview);
  const toolbar = options.toolbar !== false && !preview;
  const bodyClass = preview ? 'pay-doc pay-doc-preview' : 'pay-doc';
  const toolbarHtml = toolbar
    ? [
      '<header class="pay-toolbar">',
      `<strong class="pay-toolbar-title">${escapeHtml(text.toolbarTitle)}</strong>`,
      `<button type="button" class="pay-toolbar-btn" onclick="window.print()">${escapeHtml(text.printButton)}</button>`,
      `<p class="pay-toolbar-hint">${escapeHtml(text.hint)}</p>`,
      '</header>',
    ].join('')
    : '';
  return [
    '<!doctype html>',
    `<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">`,
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(PAYMENT_TITLE)}</title>`,
    `<style>${PAYMENT_DOC_CSS}</style>`,
    '</head>',
    `<body class="${bodyClass}">`,
    toolbarHtml,
    `<main class="pay-stage">${renderPaymentSheetHtml(values)}</main>`,
    '</body>',
    '</html>',
  ].join('');
}

/** 预览用文档：与打印稿同一套 HTML/CSS，只是不显示工具栏/灰底/阴影。 */
export function buildPaymentPreviewHtml(rawValues, options = {}) {
  return buildPaymentPrintHtml(rawValues, { ...options, toolbar: false, preview: true });
}

/** 回退下载用的打印稿文件名：付款申请单-YYYY-MM-DD.html */
export function paymentPrintFileName(rawValues) {
  const values = normalizePaymentValues(rawValues);
  const date = formatPaymentDate(values.date) || localTodayIso();
  const safeDate = date.replace(/[^0-9A-Za-z_-]+/g, '-') || 'blank';
  return `付款申请单-${safeDate}.html`;
}