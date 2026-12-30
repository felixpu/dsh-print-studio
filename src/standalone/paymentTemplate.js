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

/** 单份表格高度（9 行 × 10.4987mm = 94.4883mm）。 */
export const PAYMENT_FORM_HEIGHT_MM = PAYMENT_ROW_COUNT * PAYMENT_ROW_HEIGHT_MM;
export const PAYMENT_CONTENT_HEIGHT_MM = PAYMENT_FORM_HEIGHT_MM;

/**
 * 每页份数 k = 1 / 2 / 3 的精确版式测算：
 * - k=1：原版式，top=12mm，宽 179.87mm，scale=1，字号 13.02/10.23/9.3pt；
 * - k=2：原尺寸 scale=1，gap=6mm，总块高 2×94.4883+6=194.9766mm，
 *       垂直居中 top=bottom=(297-194.9766)/2=51.0117mm，宽 179.87mm；
 * - k=3：top=bottom=8mm，gap=4mm，可用高度 297-16-2×4=273mm，
 *       scale=273/(3×94.4883)=91/94.4883≈0.9630822；单份高≈91.00mm、宽≈173.2296mm；
 *       标题≈12.5393pt、正文≈9.8523pt、小字≈8.9567pt（统一按比例缩放）。
 * 不支持每页 4 份（会缩到约 71%，正文过小）。
 */
export const PAYMENT_PAGE_LAYOUTS = Object.freeze({
  1: Object.freeze({
    perPage: 1,
    scale: 1,
    topMm: 12,
    bottomMm: 0,
    gapMm: 0,
    formWidthMm: PAYMENT_TABLE_WIDTH_MM,
    formHeightMm: round(PAYMENT_FORM_HEIGHT_MM, 4),
    tableWidthMm: PAYMENT_TABLE_WIDTH_MM,
    rowHeightMm: PAYMENT_ROW_HEIGHT_MM,
    titlePt: PAYMENT_FONT_TITLE_PT,
    bodyPt: PAYMENT_FONT_BODY_PT,
    smallPt: PAYMENT_FONT_SMALL_PT,
  }),
  2: Object.freeze({
    perPage: 2,
    scale: 1,
    topMm: 51.0117,
    bottomMm: 51.0117,
    gapMm: 6,
    formWidthMm: PAYMENT_TABLE_WIDTH_MM,
    formHeightMm: round(PAYMENT_FORM_HEIGHT_MM, 4),
    tableWidthMm: PAYMENT_TABLE_WIDTH_MM,
    rowHeightMm: PAYMENT_ROW_HEIGHT_MM,
    titlePt: PAYMENT_FONT_TITLE_PT,
    bodyPt: PAYMENT_FONT_BODY_PT,
    smallPt: PAYMENT_FONT_SMALL_PT,
  }),
  3: Object.freeze({
    perPage: 3,
    scale: round(91 / PAYMENT_FORM_HEIGHT_MM, 6),
    topMm: 8,
    bottomMm: 8,
    gapMm: 4,
    formWidthMm: round(PAYMENT_TABLE_WIDTH_MM * (91 / PAYMENT_FORM_HEIGHT_MM), 4),
    formHeightMm: 91,
    tableWidthMm: round(PAYMENT_TABLE_WIDTH_MM * (91 / PAYMENT_FORM_HEIGHT_MM), 4),
    rowHeightMm: round(91 / PAYMENT_ROW_COUNT, 4),
    titlePt: round(PAYMENT_FONT_TITLE_PT * (91 / PAYMENT_FORM_HEIGHT_MM), 4),
    bodyPt: round(PAYMENT_FONT_BODY_PT * (91 / PAYMENT_FORM_HEIGHT_MM), 4),
    smallPt: round(PAYMENT_FONT_SMALL_PT * (91 / PAYMENT_FORM_HEIGHT_MM), 4),
  }),
});

/** 规范化每页份数：仅允许 1 / 2 / 3（其他值回落到 fallback）。 */
export function normalizePerPage(value, fallback = 2) {
  const number = Number(value);
  if (number === 1 || number === 2 || number === 3) return number;
  return fallback === 1 || fallback === 3 ? fallback : 2;
}

/** 取 k 份一页的版式；支持传 1/2/3、{perPage} 或已是版式对象。 */
export function getPaymentPageLayout(value) {
  let perPage = value;
  if (value && typeof value === 'object') {
    perPage = value.perPage !== undefined ? value.perPage : value.k;
  } else if (typeof value === 'string') {
    const matched = value.match(/[123]/);
    perPage = matched ? Number(matched[0]) : value;
  }
  const k = normalizePerPage(perPage, 1);
  return PAYMENT_PAGE_LAYOUTS[k];
}

/** 从 options 读取每页份数：优先 perPage，兼容 layout: 1|2|3|{perPage}。 */
function perPageFromOptions(options, fallback = 2) {
  if (!options || typeof options !== 'object') return normalizePerPage(fallback, 2);
  if (options.perPage !== undefined) return normalizePerPage(options.perPage, fallback);
  if (options.layout !== undefined) return getPaymentPageLayout(options.layout).perPage;
  return normalizePerPage(fallback, 2);
}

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

function fitOptionsFor(fit, layout) {
  const scale = layout && Number.isFinite(Number(layout.scale)) ? Number(layout.scale) : 1;
  const bodyBase = layout && Number.isFinite(Number(layout.bodyPt)) ? Number(layout.bodyPt) : PAYMENT_FONT_BODY_PT;
  const smallBase = layout && Number.isFinite(Number(layout.smallPt)) ? Number(layout.smallPt) : PAYMENT_FONT_SMALL_PT;
  const bodyScale = bodyBase / PAYMENT_FONT_BODY_PT;
  const smallScale = smallBase / PAYMENT_FONT_SMALL_PT;
  const bodySizes = [10.23, 9.6, 9.0, 8.4, 7.8, 7.2, 6.8, 6.4].map((size) => size * bodyScale);
  const smallSizes = [9.3, 8.8, 8.2, 7.6, 7.0, 6.6].map((size) => size * smallScale);
  if (fit === 'wrapSmall') {
    return { sizes: smallSizes, wrap: true, scale };
  }
  if (fit === 'wrap') {
    return { sizes: bodySizes, wrap: true, scale };
  }
  return { sizes: bodySizes, wrap: false, scale };
}

function pickCellFit(text, cellWidthMm, fit, layout) {
  const options = fitOptionsFor(fit, layout);
  const content = String(text == null ? '' : text);
  const rowHeightMm = layout && Number.isFinite(Number(layout.rowHeightMm)) ? Number(layout.rowHeightMm) : PAYMENT_ROW_HEIGHT_MM;
  const scale = options.scale || 1;
  const availableWidthMm = Math.max(1, cellWidthMm - 2.4);
  const availableHeightMm = rowHeightMm - 0.7 * scale;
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

function formatPt(value) {
  return String(Math.round(Number(value) * 100) / 100);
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

function colgroupHtml(layout) {
  const scale = layout && Number.isFinite(Number(layout.scale)) ? Number(layout.scale) : 1;
  return PAYMENT_COLUMNS.map((column) => {
    const width = round(column.widthMm * scale, 4);
    return `<col style="width:${width}mm" />`;
  }).join('');
}

function cellInnerHtml(cell, values, layout) {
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
  const resolvedLayout = layout || PAYMENT_PAGE_LAYOUTS[1];
  const cellWidthMm = columnSpanWidthMm(cell.col, cell.span) * resolvedLayout.scale;
  const picked = pickCellFit(text, cellWidthMm, fit, resolvedLayout);
  const isWrap = fit === 'wrap' || fit === 'wrapSmall';
  const lineHeight = round(picked.fontSizePt * (25.4 / 72) * 1.16, 3);
  const maxHeight = round(Math.min(resolvedLayout.rowHeightMm - 0.6 * resolvedLayout.scale, lineHeight * picked.maxLines), 3);
  const fontSize = formatPt(picked.fontSizePt);
  if (isWrap) {
    const style = `font-size:${fontSize}pt;line-height:1.16;-webkit-line-clamp:${picked.maxLines};max-height:${maxHeight}mm`;
    return `<span class="pay-content pay-content-wrap" style="${style}">${escapeHtml(text)}</span>`;
  }
  const style = `font-size:${fontSize}pt;line-height:1.16`;
  return `<span class="pay-content pay-content-single" style="${style}">${escapeHtml(text)}</span>`;
}

/**
 * 渲染单份申请单的表格（单值页面/页内表单共用同一份栅格）。
 * values 中缺失/空值输出为空单元格；所有文字经 escapeHtml 转义。
 * layout 可选：传入 1/2/3 或版式对象时输出带 --pay-* CSS 变量的单份块（供页级构建或缩放单独使用）；
 * 不传 layout 时保持原单份 A4 页面 HTML 与尺寸不变（兼容旧调用/旧测试）。
 */
export function renderPaymentSheetHtml(rawValues, layout) {
  const values = normalizePaymentValues(rawValues);
  const hasLayout = layout !== undefined && layout !== null;
  const resolvedLayout = hasLayout ? getPaymentPageLayout(layout) : PAYMENT_PAGE_LAYOUTS[1];
  const rowsHtml = PAYMENT_ROWS.map((row) => {
    const cellsHtml = row.map((cell) => {
      if (cell.kind === 'title') {
        return `<td class="pay-cell pay-cell-title" colspan="${cell.span}" align="center">${cellInnerHtml(cell, values, resolvedLayout)}</td>`;
      }
      if (cell.kind === 'label') {
        const alignClass = cell.align === 'center' ? ' pay-label-center' : ' pay-label-left';
        return `<td class="pay-cell pay-cell-label${alignClass}" colspan="${cell.span}">${cellInnerHtml(cell, values, resolvedLayout)}</td>`;
      }
      // 所有用户填写内容（含日期、收付款字段与签字栏）统一靠左；标题和标签保持模板原对齐。
      const alignClass = ' pay-align-left';
      const isWrap = cell.fit === 'wrap' || cell.fit === 'wrapSmall';
      const smallClass = cell.fit === 'wrapSmall' ? ' pay-field-small' : '';
      const fitClass = isWrap ? ' pay-field-wrap' : ' pay-field-single';
      return `<td class="pay-cell pay-cell-field${fitClass}${smallClass}${alignClass}" colspan="${cell.span}" data-field="${escapeHtml(cell.field)}">${cellInnerHtml(cell, values, resolvedLayout)}</td>`;
    }).join('');
    return `<tr>${cellsHtml}</tr>`;
  }).join('');

  const layoutStyle = hasLayout
    ? ` style="--pay-sheet-width:${resolvedLayout.formWidthMm}mm;--pay-sheet-height:${resolvedLayout.formHeightMm}mm;--pay-sheet-padding-top:0mm;--pay-table-width:${resolvedLayout.tableWidthMm}mm;--pay-row-height:${resolvedLayout.rowHeightMm}mm;--pay-title-pt:${resolvedLayout.titlePt}pt;--pay-body-pt:${resolvedLayout.bodyPt}pt;--pay-small-pt:${resolvedLayout.smallPt}pt"`
    : '';
  const layoutAttr = hasLayout ? ` data-per-page="${resolvedLayout.perPage}"` : '';
  return [
    `<div class="pay-sheet" data-payment-sheet${layoutAttr}${layoutStyle}>`,
    '<table class="pay-table" role="presentation" aria-label="付款申请单">',
    `<colgroup>${colgroupHtml(resolvedLayout)}</colgroup>`,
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

/* 以上固定值为 k=1 兼容基线；以下变量覆盖仅在使用页级/缩放版式时由 --pay-* 覆盖，未设置时结果与基线相同。 */
.pay-sheet {
  width: var(--pay-sheet-width, 210mm);
  height: var(--pay-sheet-height, 297mm);
  padding-top: var(--pay-sheet-padding-top, 12mm);
}
.pay-table {
  width: var(--pay-table-width, 179.87mm);
}
.pay-table tr {
  height: var(--pay-row-height, 10.4987mm);
}
.pay-cell {
  height: var(--pay-row-height, 10.4987mm);
  font-size: var(--pay-body-pt, 10.23pt);
}
.pay-cell-title {
  font-size: var(--pay-title-pt, 13.02pt);
}
.pay-cell-label {
  font-size: var(--pay-body-pt, 10.23pt);
}
.pay-field-small .pay-content-wrap {
  font-size: var(--pay-small-pt, 9.3pt);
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

.pay-stage-pages {
  flex-direction: column;
  align-items: center;
  gap: 18px;
}

.pay-stage .pay-sheet {
  flex: none;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
}

/* 页级多份版式：A4 210×297mm；每页按该页实际份数 k=1/2/3 应用对应 --pay-* 变量。 */
.pay-page {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  padding-top: var(--pay-top, 12mm);
  gap: var(--pay-gap, 0mm);
  background: #ffffff;
  color: #000000;
  overflow: hidden;
  flex: none;
  page-break-after: avoid;
  break-after: avoid;
}

.pay-stage-pages .pay-page {
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
}

/* k=1：原版式 scale=1；top=12mm；表格宽 179.87mm；字体 13.02/10.23/9.3pt。 */
.pay-page-k1 {
  --pay-top: 12mm;
  --pay-gap: 0mm;
  --pay-layout-scale: 1;
  --pay-sheet-width: 179.87mm;
  --pay-sheet-height: 94.4883mm;
  --pay-sheet-padding-top: 0mm;
  --pay-table-width: 179.87mm;
  --pay-row-height: 10.4987mm;
  --pay-title-pt: 13.02pt;
  --pay-body-pt: 10.23pt;
  --pay-small-pt: 9.3pt;
}

/* k=2：scale=1；gap=6mm；总块高 194.9766mm；垂直居中 top=51.0117mm；宽 179.87mm；字体不变。 */
.pay-page-k2 {
  --pay-top: 51.0117mm;
  --pay-gap: 6mm;
  --pay-layout-scale: 1;
  --pay-sheet-width: 179.87mm;
  --pay-sheet-height: 94.4883mm;
  --pay-sheet-padding-top: 0mm;
  --pay-table-width: 179.87mm;
  --pay-row-height: 10.4987mm;
  --pay-title-pt: 13.02pt;
  --pay-body-pt: 10.23pt;
  --pay-small-pt: 9.3pt;
}

/* k=3：top/bottom=8mm；gap=4mm；可用高度 273mm；scale≈0.963082；单份 173.2296×91mm；
   标题≈12.5393pt、正文≈9.8523pt、小字≈8.9567pt；总块高 281mm。 */
.pay-page-k3 {
  --pay-top: 8mm;
  --pay-gap: 4mm;
  --pay-layout-scale: 0.963082;
  --pay-sheet-width: 173.2296mm;
  --pay-sheet-height: 91mm;
  --pay-sheet-padding-top: 0mm;
  --pay-table-width: 173.2296mm;
  --pay-row-height: 10.1111mm;
  --pay-title-pt: 12.5393pt;
  --pay-body-pt: 9.8523pt;
  --pay-small-pt: 8.9567pt;
}

.pay-page .pay-sheet {
  flex: none;
  margin: 0;
  border-radius: 0;
  box-shadow: none;
  break-after: auto;
  page-break-after: auto;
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

body.pay-doc-preview .pay-stage-pages .pay-page {
  box-shadow: none;
}

body.pay-doc-preview.pay-doc-preview-multi {
  height: auto;
  overflow: visible;
}

body.pay-doc-preview .pay-stage-pages {
  gap: 0;
}

/* 打印稿：@page A4 portrait；单值旧路径保持单页；页级数组按每页 k 版式，页间强制分页，最后一页不额外分页。 */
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
  html.pay-html-multi,
  html.pay-html-multi body.pay-doc-multi {
    height: auto !important;
    overflow: visible !important;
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
  .pay-stage-pages {
    gap: 0 !important;
  }
  .pay-stage .pay-sheet {
    box-shadow: none !important;
    margin: 0 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .pay-page {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    box-sizing: border-box !important;
    width: 210mm !important;
    height: 297mm !important;
    margin: 0 !important;
    padding-top: var(--pay-top, 12mm) !important;
    gap: var(--pay-gap, 0mm) !important;
    overflow: hidden !important;
    box-shadow: none !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .pay-page .pay-sheet {
    box-shadow: none !important;
    margin: 0 !important;
    break-after: auto !important;
    page-break-after: auto !important;
  }
  /* 屏幕预览会按视口缩放页面；实际打印必须恢复 A4 原尺寸。 */
  .pay-page,
  .pay-stage > .pay-sheet {
    zoom: 1 !important;
  }
  .pay-stage-pages .pay-page:not(:last-child) {
    break-after: page;
    page-break-after: always;
  }
  .pay-stage-pages .pay-page:last-child {
    break-after: auto;
    page-break-after: auto;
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
  .pay-stage-pages {
    gap: 14px;
  }
  .pay-stage-pages .pay-page {
    margin: 0 auto;
  }
}

`;

/**
 * 仅用于“新标签页打印稿”的屏幕适配脚本：把 A4 纸按当前窗口大小整体缩放，避免打印预览
 * 固定 100% 宽度/高度导致表格被窗口裁切。打印媒体下 CSS 会强制 zoom:1；脚本不调用 window.print()。
 */
const PAYMENT_SCREEN_FIT_SCRIPT = [
  '<script data-pay-fit-script>',
  '(function () {',
  '  var PAGE_W = 210 * 96 / 25.4;',
  '  var PAGE_H = 297 * 96 / 25.4;',
  '  function targets() {',
  '    var list = document.querySelectorAll(\'.pay-stage-pages .pay-page\');',
  '    if (list.length) return list;',
  '    var single = document.querySelector(\'.pay-stage > .pay-sheet\');',
  '    return single ? [single] : [];',
  '  }',
  '  function fitPreview() {',
  '    var nodes = targets();',
  '    if (!nodes.length) return;',
  '    var toolbar = document.querySelector(\'.pay-toolbar\');',
  '    var toolbarH = toolbar ? toolbar.getBoundingClientRect().height : 0;',
  '    var availableW = Math.max(200, document.documentElement.clientWidth - 24);',
  '    var availableH = Math.max(200, window.innerHeight - toolbarH - 56);',
  '    var scale = Math.min(1, availableW / PAGE_W, availableH / PAGE_H);',
  '    if (!isFinite(scale) || scale <= 0) scale = 1;',
  '    scale = Math.max(0.25, scale);',
  '    for (var i = 0; i < nodes.length; i += 1) {',
  '      nodes[i].style.zoom = String(scale);',
  '    }',
  '  }',
  '  function resetPreviewZoom() {',
  '    var nodes = targets();',
  '    for (var i = 0; i < nodes.length; i += 1) nodes[i].style.zoom = \'\';',
  '  }',
  '  var frame = 0;',
  '  function scheduleFit() {',
  '    if (frame) cancelAnimationFrame(frame);',
  '    frame = requestAnimationFrame(function () { frame = 0; fitPreview(); });',
  '  }',
  '  window.addEventListener(\'resize\', scheduleFit);',
  '  window.addEventListener(\'orientationchange\', scheduleFit);',
  '  window.addEventListener(\'beforeprint\', resetPreviewZoom);',
  '  window.addEventListener(\'afterprint\', scheduleFit);',
  '  var bar = document.querySelector(\'.pay-toolbar\');',
  '  if (bar && window.ResizeObserver) new ResizeObserver(scheduleFit).observe(bar);',
  '  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit).catch(function () {});',
  '  fitPreview();',
  '})();',
  '</script>',
].join('\n');

/** 打印稿/预览使用的完整 CSS（包含纸张表格 + 屏幕工具栏 + 打印媒体规则）。 */
export const PAYMENT_DOC_CSS = `${PAYMENT_SHEET_CSS}${PAYMENT_DOC_CHROME_CSS}`;

const PRINT_TEXT = {
  zh: {
    toolbarTitle: '付款申请单',
    toolbarTitleMulti: '付款申请单 · 共 {pages} 页 · 每页 {perPage} 份',
    printButton: '打印 / 另存为 PDF',
    hint: '点击「打印 / 另存为 PDF」后，在浏览器打印对话框中选择打印机，或选择「另存为 PDF」保存到本机。表单内容不会上传。',
    hintMulti: '点击「打印 / 另存为 PDF」后，在浏览器打印对话框中选择打印机，或选择「另存为 PDF」。共 {pages} 页、每页 {perPage} 份（末页按实际份数排版）；打印时请确保全部页面输出，每页对应各自版式；表单内容不会上传。',
  },
  en: {
    toolbarTitle: 'Payment request',
    toolbarTitleMulti: 'Payment request · {pages} pages · {perPage} per page',
    printButton: 'Print / Save as PDF',
    hint: 'Click “Print / Save as PDF”, then choose a printer or “Save as PDF” in the browser print dialog. This document is generated locally and is never uploaded.',
    hintMulti: 'Click “Print / Save as PDF”, then choose a printer or “Save as PDF”. {pages} pages total, {perPage} per page (the last page uses its actual count); make sure all pages are printed with their own layout. This document is generated locally and is never uploaded.',
  },
};

function formatPrintText(template, vars) {
  let text = String(template || '');
  for (const key of Object.keys(vars || {})) {
    text = text.split(`{${key}}`).join(String(vars[key] === undefined || vars[key] === null ? '' : vars[key]));
  }
  return text;
}

function toolbarHtmlFor(text, title, hint, enabled) {
  if (!enabled) return '';
  return [
    '<header class="pay-toolbar">',
    `<strong class="pay-toolbar-title">${escapeHtml(title)}</strong>`,
    `<button type="button" class="pay-toolbar-btn" onclick="window.print()">${escapeHtml(text.printButton)}</button>`,
    `<p class="pay-toolbar-hint">${escapeHtml(hint)}</p>`,
    '</header>',
  ].join('');
}

/**
 * 兼容单值对象或 values 数组（空数组回落为 1 张空白页，避免生成无效文档）。
 */
export function normalizePaymentValuesList(rawValuesOrArray) {
  if (Array.isArray(rawValuesOrArray)) {
    if (rawValuesOrArray.length === 0) return [normalizePaymentValues({})];
    return rawValuesOrArray.map((item) => normalizePaymentValues(item));
  }
  return [normalizePaymentValues(rawValuesOrArray)];
}

/**
 * 页级构建：把同一页的 1/2/3 份申请单放进一张 A4 `.pay-page`，按该页实际份数 k 应用对应版式
 * （k=1 原版；k=2 原尺寸垂直居中；k=3 缩放到 173.2296×91mm）。
 * pageValues 为该页的 values 数组（1..3 份；超过 3 份会抛出可读错误）。
 * options: { layout?: 1|2|3|{perPage}, perPage?: 1|2|3 }；layout.perPage 与实际份数不一致时仍按实际份数排版。
 */
export function buildPaymentPageHtml(pageValues, options = {}) {
  const list = normalizePaymentValuesList(pageValues);
  if (list.length > 3) throw new Error('每页最多 3 份申请单，请使用 buildPaymentPrintHtml 自动分页');
  const k = list.length;
  const requested = options && options.layout !== undefined
    ? options.layout
    : (options && options.perPage !== undefined ? options.perPage : undefined);
  const requestedLayout = requested !== undefined && requested !== null ? getPaymentPageLayout(requested) : null;
  const layout = requestedLayout && requestedLayout.perPage === k ? requestedLayout : PAYMENT_PAGE_LAYOUTS[k];
  const pageClass = `pay-page pay-page-k${k}`;
  const formsHtml = list.map((values) => renderPaymentSheetHtml(values, layout)).join('');
  return `<div class="${pageClass}" data-payment-page data-per-page="${k}">${formsHtml}</div>`;
}

/**
 * 生成完整独立的打印稿 HTML（新标签页直接 document.write，或下载为 .html 打开）。
 * - rawValuesOrArray 为单个 values 对象：保持原单份 A4 行为（旧测试/旧调用完全兼容）；
 * - rawValuesOrArray 为 values 数组：按 options.perPage（1/2/3，默认 2）分组分页，每页按实际份数 k 应用版式；
 *   总页数 = ceil(份数 / perPage)，每页一个 `.pay-page`，页间强制分页，最后一页不额外分页。
 * options: { lang?: 'zh'|'en', toolbar?: boolean, preview?: boolean, perPage?: 1|2|3 }
 * 打印稿包含屏幕工具栏按钮（onclick="window.print()"），但绝不自动调用 window.print()。
 */
export function buildPaymentPrintHtml(rawValuesOrArray, options = {}) {
  const lang = options.lang === 'en' ? 'en' : 'zh';
  const text = PRINT_TEXT[lang];
  const preview = Boolean(options.preview);
  const toolbar = options.toolbar !== false && !preview;
  const isArray = Array.isArray(rawValuesOrArray);

  if (!isArray) {
    // 旧单值路径：单份 A4 原版式，HTML 结构与 class 保持完全兼容。
    const values = normalizePaymentValues(rawValuesOrArray);
    const bodyClass = preview ? 'pay-doc pay-doc-preview' : 'pay-doc';
    const toolbarHtml = toolbarHtmlFor(text, text.toolbarTitle, text.hint, toolbar);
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
      preview ? '' : PAYMENT_SCREEN_FIT_SCRIPT,
      '</body>',
      '</html>',
    ].join('');
  }

  // 批量/分页路径：按 perPage 分组，页数 = ceil(份数/perPage)；每页按实际 k 版式。
  const valuesList = normalizePaymentValuesList(rawValuesOrArray);
  const perPage = perPageFromOptions(options, 2);
  const pages = [];
  for (let start = 0; start < valuesList.length; start += perPage) {
    pages.push(valuesList.slice(start, start + perPage));
  }
  const pageCount = pages.length;
  const formCount = valuesList.length;
  const multi = pageCount > 1;
  const declaredPerPage = pageCount > 1 || formCount >= perPage ? perPage : formCount;
  const htmlOpenTag = multi
    ? `<html lang="${lang === 'en' ? 'en' : 'zh-CN'}" class="pay-html pay-html-multi">`
    : `<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">`;
  const bodyClass = preview
    ? `pay-doc pay-doc-preview${multi ? ' pay-doc-preview-multi' : ''}`
    : `pay-doc pay-doc-pages${multi ? ' pay-doc-multi' : ''}`;
  const toolbarTitle = formatPrintText(text.toolbarTitleMulti, { pages: pageCount, perPage: declaredPerPage });
  const hint = formatPrintText(text.hintMulti, { pages: pageCount, perPage: declaredPerPage });
  const toolbarHtml = toolbarHtmlFor(text, toolbarTitle, hint, toolbar);
  const pagesHtml = pages.map((slice) => buildPaymentPageHtml(slice, { perPage: slice.length })).join('');
  return [
    '<!doctype html>',
    htmlOpenTag,
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(PAYMENT_TITLE)}</title>`,
    `<style>${PAYMENT_DOC_CSS}</style>`,
    '</head>',
    `<body class="${bodyClass}">`,
    toolbarHtml,
    `<main class="pay-stage pay-stage-pages">${pagesHtml}</main>`,
    preview ? '' : PAYMENT_SCREEN_FIT_SCRIPT,
    '</body>',
    '</html>',
  ].join('');
}

/**
 * 预览用文档：与打印稿同一套 HTML/CSS，只是不显示工具栏/灰底/阴影。
 * 单值对象保持旧单页输出；数组（如当前页 slice）使用页级构建，与打印稿同一页版式。
 */
export function buildPaymentPreviewHtml(rawValuesOrArray, options = {}) {
  return buildPaymentPrintHtml(rawValuesOrArray, { ...options, toolbar: false, preview: true });
}

/**
 * 回退下载文件名：
 * - 单份：付款申请单-YYYY-MM-DD.html（保持原规则）；
 * - 多份：付款申请单-YYYY-MM-DD-{份数}份-{页数}页.html（页数 = ceil(份数/perPage)）。
 */
export function paymentPrintFileName(rawValuesOrArray, options = {}) {
  const sheets = normalizePaymentValuesList(rawValuesOrArray);
  const values = sheets[0];
  const date = formatPaymentDate(values.date) || localTodayIso();
  const safeDate = date.replace(/[^0-9A-Za-z_-]+/g, '-') || 'blank';
  if (sheets.length <= 1) return `付款申请单-${safeDate}.html`;
  const perPage = perPageFromOptions(options, 2);
  const pageCount = Math.max(1, Math.ceil(sheets.length / perPage));
  return `付款申请单-${safeDate}-${sheets.length}份-${pageCount}页.html`;
}
