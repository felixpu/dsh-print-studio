import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildSheets,
  computeSheetPlan,
  DEFAULT_SETTINGS,
  getPaper,
  normalizeSettings,
  PAGE_SIZES,
  placeInCell,
} from '../src/shared/layout.js';

test('默认设置为 A4 竖版、一页一张', () => {
  assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
  const paper = getPaper({});
  assert.equal(paper.name, 'A4');
  assert.equal(paper.widthMm, 210);
  assert.equal(paper.heightMm, 297);
  assert.ok(Math.abs(paper.widthPt - (210 * 72) / 25.4) < 1e-9);
});

test('横版交换纸张宽高', () => {
  const paper = getPaper({ orientation: 'landscape' });
  assert.equal(paper.widthMm, 297);
  assert.equal(paper.heightMm, 210);
});

test('无效输入被收敛到安全范围', () => {
  const settings = normalizeSettings({
    paper: 'Poster',
    orientation: 'sideways',
    rows: 99,
    cols: -1,
    marginMm: 100,
    gapMm: -3,
    scale: 500,
  });
  assert.deepEqual(settings, {
    paper: 'A4',
    orientation: 'portrait',
    rows: 6,
    cols: 1,
    marginMm: 20,
    gapMm: 0,
    scale: 100,
  });
});

test('2×1 在竖版 A4 上形成上下两张等宽单元格', () => {
  const plan = computeSheetPlan({ rows: 2, cols: 1, marginMm: 10, gapMm: 6 });
  assert.equal(plan.cells.length, 2);
  const [top, bottom] = plan.cells;
  assert.equal(top.x, bottom.x);
  assert.equal(top.width, bottom.width);
  assert.ok(Math.abs(top.height - (297 - 20 - 6) / 2) < 1e-9);
  assert.equal(bottom.y, top.y + top.height + 6);
  assert.ok(bottom.y + bottom.height <= 297 - 10 + 1e-9);
});

test('横版 1×2 形成左右两张等高单元格', () => {
  const plan = computeSheetPlan({
    paper: 'A4',
    orientation: 'landscape',
    rows: 1,
    cols: 2,
    marginMm: 8,
    gapMm: 4,
  });
  const [left, right] = plan.cells;
  assert.equal(left.y, right.y);
  assert.equal(left.height, right.height);
  assert.equal(left.width, right.width);
  assert.ok(right.x > left.x + left.width);
  assert.ok(right.x + right.width <= 297 - 8 + 1e-9);
});

test('适配单元格时保持长宽比并居中', () => {
  const cell = { x: 10, y: 20, width: 100, height: 200 };
  const tall = placeInCell(cell, 100, 200, 100);
  assert.deepEqual(tall, { x: 10, y: 20, width: 100, height: 200 });
  const square = placeInCell(cell, 100, 100, 100);
  assert.equal(square.width, 100);
  assert.equal(square.height, 100);
  assert.equal(square.x, 10);
  assert.equal(square.y, 70);
  const scaled = placeInCell(cell, 100, 200, 50);
  assert.equal(scaled.width, 50);
  assert.equal(scaled.height, 100);
  assert.equal(scaled.x, 35);
  assert.equal(scaled.y, 70);
});

test('非法源页面尺寸抛出可读错误', () => {
  assert.throws(() => placeInCell({ x: 0, y: 0, width: 10, height: 10 }, 0, 10), /尺寸无效/);
});

test('极端的 A5 6×6 页边距/间距仍得到正尺寸单元格', () => {
  const plan = computeSheetPlan({ paper: 'A5', rows: 6, cols: 6, marginMm: 20, gapMm: 20 });
  assert.equal(plan.cells.length, 36);
  assert.ok(plan.cells.every((cell) => cell.width > 0 && cell.height > 0));
  const last = plan.cells[plan.cells.length - 1];
  assert.ok(last.x + last.width <= 148 - 20 + 1e-9);
  assert.ok(last.y + last.height <= 210 - 20 + 1e-9);
});

test('PDF 页与图片按队列顺序展平并分页', () => {
  const docs = [
    { id: 'a', name: '发票.pdf', kind: 'pdf', pages: [{ width: 595, height: 842 }, { width: 595, height: 842 }] },
    { id: 'b', name: '回单.png', kind: 'image', pages: [{ width: 1000, height: 1400 }] },
    { id: 'c', name: '清单.pdf', kind: 'pdf', pages: [{ width: 842, height: 595 }] },
  ];
  const result = buildSheets(docs, { rows: 2, cols: 1, scale: 80 });
  assert.equal(result.totalItems, 4);
  assert.equal(result.pageCount, 2);
  assert.equal(result.sheets[0].cells.length, 2);
  assert.equal(result.sheets[1].cells.length, 2);
  assert.deepEqual(result.sheets.flatMap((sheet) => sheet.cells.map((cell) => `${cell.item.docId}:${cell.item.pageIndex}`)), [
    'a:0',
    'a:1',
    'b:0',
    'c:0',
  ]);
  const first = result.sheets[0].cells[0];
  assert.ok(first.placed.width <= first.cell.width + 1e-9);
  assert.ok(first.placed.height <= first.cell.height + 1e-9);
});

test('每种预置纸张都能生成基本网格', () => {
  for (const name of Object.keys(PAGE_SIZES)) {
    const result = buildSheets([], { paper: name, rows: 2, cols: 2 });
    assert.equal(result.cells.length, 4);
    assert.equal(result.totalItems, 0);
    assert.equal(result.pageCount, 0);
  }
});
