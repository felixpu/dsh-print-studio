/** 纯排版计算：不依赖浏览器 API，界面预览与 PDF 生成共用同一份结果。 */

export const MM_TO_PT = 72 / 25.4;

export const PAGE_SIZES = Object.freeze({
  A4: Object.freeze({ label: 'A4', widthMm: 210, heightMm: 297 }),
  A5: Object.freeze({ label: 'A5', widthMm: 148, heightMm: 210 }),
  B5: Object.freeze({ label: 'B5', widthMm: 176, heightMm: 250 }),
  Letter: Object.freeze({ label: 'Letter', widthMm: 215.9, heightMm: 279.4 }),
});

export const DEFAULT_SETTINGS = Object.freeze({
  paper: 'A4',
  orientation: 'portrait',
  rows: 1,
  cols: 1,
  marginMm: 8,
  gapMm: 6,
  scale: 100,
});

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function clampInteger(value, min, max, fallback) {
  const number = Math.round(clampNumber(value, min, max, fallback));
  return number;
}

/** 把任意输入收敛到可安全绘制的设置范围。 */
export function normalizeSettings(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    paper: Object.hasOwn(PAGE_SIZES, source.paper) ? source.paper : DEFAULT_SETTINGS.paper,
    orientation: source.orientation === 'landscape' ? 'landscape' : 'portrait',
    rows: clampInteger(source.rows, 1, 6, DEFAULT_SETTINGS.rows),
    cols: clampInteger(source.cols, 1, 6, DEFAULT_SETTINGS.cols),
    marginMm: clampNumber(source.marginMm, 0, 20, DEFAULT_SETTINGS.marginMm),
    gapMm: clampNumber(source.gapMm, 0, 20, DEFAULT_SETTINGS.gapMm),
    scale: clampNumber(source.scale, 25, 100, DEFAULT_SETTINGS.scale),
  };
}

/** 纸张物理尺寸（毫米与 pt），已应用横竖方向。 */
export function getPaper(raw = {}) {
  const settings = normalizeSettings(raw);
  const base = PAGE_SIZES[settings.paper];
  const landscape = settings.orientation === 'landscape';
  const widthMm = landscape ? base.heightMm : base.widthMm;
  const heightMm = landscape ? base.widthMm : base.heightMm;
  return {
    name: settings.paper,
    widthMm,
    heightMm,
    widthPt: widthMm * MM_TO_PT,
    heightPt: heightMm * MM_TO_PT,
  };
}

/** 单张纸的网格计划：行优先，坐标自左上角起算，单位为毫米。 */
export function computeSheetPlan(raw = {}) {
  const settings = normalizeSettings(raw);
  const paper = getPaper(settings);
  const innerWidth = paper.widthMm - 2 * settings.marginMm;
  const innerHeight = paper.heightMm - 2 * settings.marginMm;
  const cellWidth = (innerWidth - (settings.cols - 1) * settings.gapMm) / settings.cols;
  const cellHeight = (innerHeight - (settings.rows - 1) * settings.gapMm) / settings.rows;
  if (!(cellWidth > 1) || !(cellHeight > 1)) {
    throw new Error('页边距或间距过大，纸张上没有可排版的区域');
  }
  const cells = [];
  for (let row = 0; row < settings.rows; row += 1) {
    for (let col = 0; col < settings.cols; col += 1) {
      cells.push({
        row,
        col,
        x: settings.marginMm + col * (cellWidth + settings.gapMm),
        y: settings.marginMm + row * (cellHeight + settings.gapMm),
        width: cellWidth,
        height: cellHeight,
      });
    }
  }
  return { settings, paper, rows: settings.rows, cols: settings.cols, cells };
}

/**
 * 在单元格内等比适配并居中；scale 是相对「刚好铺满单元格」的百分比。
 * 返回值单位为毫米，左上角原点。
 */
export function placeInCell(cell, sourceWidth, sourceHeight, scale = 100) {
  if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
    throw new Error('页面尺寸无效，无法排版');
  }
  const ratio = clampNumber(scale, 25, 100, 100) / 100;
  const fit = Math.min(cell.width / sourceWidth, cell.height / sourceHeight);
  const width = sourceWidth * fit * ratio;
  const height = sourceHeight * fit * ratio;
  return {
    x: cell.x + (cell.width - width) / 2,
    y: cell.y + (cell.height - height) / 2,
    width,
    height,
  };
}

/** 把队列展开成页序列并分到每张纸上。 */
export function buildSheets(docs, raw = {}) {
  const settings = normalizeSettings(raw);
  const plan = computeSheetPlan(settings);
  const pages = [];
  for (const doc of docs || []) {
    if (!doc || !Array.isArray(doc.pages)) continue;
    doc.pages.forEach((page, pageIndex) => {
      if (!page || !(page.width > 0) || !(page.height > 0)) {
        throw new Error(`「${doc.name || '未命名文件'}」第 ${pageIndex + 1} 页尺寸无效`);
      }
      pages.push({ doc, docId: doc.id, pageIndex, page });
    });
  }
  const capacity = settings.rows * settings.cols;
  const sheets = [];
  for (let start = 0; start < pages.length; start += capacity) {
    const slice = pages.slice(start, start + capacity);
    const cells = slice.map((item, slot) => {
      const cell = plan.cells[slot];
      return {
        cell,
        item,
        placed: placeInCell(cell, item.page.width, item.page.height, settings.scale),
      };
    });
    sheets.push({ index: sheets.length, cells });
  }
  return {
    settings,
    paper: plan.paper,
    rows: plan.rows,
    cols: plan.cols,
    cells: plan.cells,
    pages,
    sheets,
    totalItems: pages.length,
    pageCount: sheets.length,
  };
}
