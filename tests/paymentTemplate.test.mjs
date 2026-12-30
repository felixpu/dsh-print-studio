import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAYMENT_COLUMNS,
  PAYMENT_DOC_CSS,
  PAYMENT_FIELDS,
  PAYMENT_FORM_HEIGHT_MM,
  PAYMENT_MERGES,
  PAYMENT_PAGE_HEIGHT_MM,
  PAYMENT_PAGE_HEIGHT_PX,
  PAYMENT_PAGE_LAYOUTS,
  PAYMENT_PAGE_WIDTH_MM,
  PAYMENT_PAGE_WIDTH_PX,
  PAYMENT_ROW_HEIGHT_MM,
  PAYMENT_ROWS,
  PAYMENT_SCALE,
  PAYMENT_TABLE_WIDTH_MM,
  PAYMENT_TEMPLATE,
  buildPaymentPageHtml,
  buildPaymentPreviewHtml,
  buildPaymentPrintHtml,
  createEmptyPaymentValues,
  getPaymentPageLayout,
  normalizePerPage,
  escapeHtml,
  formatPaymentDate,
  localTodayIso,
  renderPaymentSheetHtml,
  paymentPrintFileName,
} from '../src/standalone/paymentTemplate.js';

test('模板栅格参数与 Excel 解析结果一致', () => {
  assert.equal(PAYMENT_SCALE, 0.93);
  assert.equal(PAYMENT_PAGE_WIDTH_MM, 210);
  assert.equal(PAYMENT_PAGE_HEIGHT_MM, 297);
  assert.equal(PAYMENT_ROW_HEIGHT_MM, 10.4987);
  assert.equal(PAYMENT_TABLE_WIDTH_MM, 179.87);
  assert.equal(PAYMENT_ROWS.length, 9);
  assert.equal(PAYMENT_MERGES.length, 15);
  assert.equal(PAYMENT_TEMPLATE.marginsMm.top, 12);
  assert.equal(PAYMENT_TEMPLATE.marginsMm.left, 0);
  assert.equal(PAYMENT_TEMPLATE.printableRange, 'A1:G9');
  const sum = PAYMENT_COLUMNS.reduce((total, column) => total + column.widthMm, 0);
  assert.ok(Math.abs(sum - 179.8718) < 0.01, `列宽合计应约为 179.87mm，实际 ${sum}`);
  const widths = PAYMENT_COLUMNS.map((column) => column.widthMm);
  assert.equal(new Set(widths).size, 5, '列宽不能等宽：E/F/G 同宽，其余各不同');
  for (const row of PAYMENT_ROWS) {
    assert.equal(row.reduce((total, cell) => total + cell.span, 0), 7, '每行 colspan 合计必须为 7');
  }
  assert.ok(Math.abs(PAYMENT_PAGE_WIDTH_PX - 793.7) < 0.1);
  assert.ok(Math.abs(PAYMENT_PAGE_HEIGHT_PX - 1122.5) < 0.1);
});

test('固定标签、字段与合并区映射正确', () => {
  const html = renderPaymentSheetHtml({});
  const expectedTexts = [
    '付 款 申 请 单',
    '部门', '日期', '收款单位', '付款单位', '付款理由',
    '开户银行', '税号', '银行账号', '地址电话', '金额',
    '出纳', '总经理', '财务经理', '部门负责人', '经办人',
  ];
  for (const label of expectedTexts) assert.ok(html.includes(label), `缺少标签：${label}`);
  assert.ok(html.includes('colspan="7"'));
  assert.ok(html.includes('colspan="6"'));
  assert.ok(html.includes('colspan="3"'));
  assert.ok(html.includes('colspan="2"'));
  assert.ok(!html.includes('第1页') && !html.includes('第 1 页'), '不能还原 Excel 分页预览的「第1页」');
  for (const key of Object.keys(PAYMENT_FIELDS)) {
    assert.ok(PAYMENT_FIELDS[key].maxLength > 0, `${key} 应设置 maxLength`);
    assert.ok(html.includes(`data-field="${key}"`), `缺少字段单元格：${key}`);
  }
  assert.equal(PAYMENT_FIELDS.payeeBankAccount.fit, 'single');
  assert.ok(PAYMENT_FIELDS.payeeBankAccount.maxLength >= 24);
});

test('HTML 转义防 XSS，空值输出空白单元格', () => {
  assert.equal(escapeHtml('<a href="x">& \'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp; &#39;&lt;/a&gt;');
  const payload = '<script>alert("x")</script>&"\' onmouseover="alert(1)';
  const html = renderPaymentSheetHtml({
    department: payload,
    payeeName: payload,
    payerName: payload,
    reason: payload,
    payeeBank: payload,
    payerAddressPhone: payload,
    amount: payload,
    signCashier: payload,
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('onmouseover="alert'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&amp;&quot;&#39;'));
  const empty = renderPaymentSheetHtml({});
  assert.ok(empty.includes('pay-content-empty'));
  assert.ok(!empty.includes('undefined') && !empty.includes('null'));
});

test('银行账号保留前导零，金额自由格式原样输出，日期统一为 YYYY-MM-DD', () => {
  const html = renderPaymentSheetHtml({
    payeeBankAccount: '0001234567890123456789',
    amount: '人民币 12,345.67 元（含税）',
    date: '2026/12/29',
  });
  assert.ok(html.includes('0001234567890123456789'));
  assert.ok(html.includes('人民币 12,345.67 元（含税）'));
  assert.ok(html.includes('2026-12-29'));
  assert.equal(formatPaymentDate('2026年1月5日'), '2026-01-05');
  assert.equal(formatPaymentDate('2026-12-29'), '2026-12-29');
  assert.equal(formatPaymentDate(''), '');
  const today = localTodayIso(new Date(2026, 11, 29, 23, 30));
  assert.equal(today, '2026-12-29');
  assert.equal(createEmptyPaymentValues('2026-12-29').date, '2026-12-29');
});

test('长文本自动缩小字号并限制行数，不撑破固定行高', () => {
  const shortHtml = renderPaymentSheetHtml({ reason: '采购货款' });
  const longHtml = renderPaymentSheetHtml({ reason: '付款原因'.repeat(22) });
  const sizeOf = (html) => {
    const match = html.match(/pay-content-wrap" style="font-size:([0-9.]+)pt/);
    return match ? Number(match[1]) : NaN;
  };
  assert.equal(sizeOf(shortHtml), 10.23);
  assert.ok(sizeOf(longHtml) < 10.23, '长理由应自动缩小字号');
  assert.ok(/pay-content-wrap" style="[^"]*-webkit-line-clamp:\d+/.test(longHtml));
  assert.ok(/max-height:[0-9.]+mm/.test(longHtml));
  const longNameHtml = renderPaymentSheetHtml({ payerName: '超长付款单位名称'.repeat(3) });
  const nameSize = longNameHtml.match(/pay-content-single" style="font-size:([0-9.]+)pt/);
  assert.ok(nameSize && Number(nameSize[1]) < 10.23, '长单位名应自动缩小字号');
  const addressHtml = renderPaymentSheetHtml({ payerAddressPhone: '地址电话'.repeat(10) });
  assert.ok(/pay-cell-field[^"]*pay-field-small/.test(addressHtml));
});

test('打印稿包含 A4 纵向单页 / 边距 / 字体 / 字号 / 工具栏 / 打印媒体规则', () => {
  const values = { reason: '采购', amount: '100 元' };
  const doc = buildPaymentPrintHtml(values);
  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('<meta charset="utf-8"'));
  assert.ok(doc.includes('<title>付款申请单</title>'));
  assert.match(doc, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*0;/);
  assert.ok(doc.includes('width: 210mm;'));
  assert.ok(doc.includes('height: 297mm;'));
  assert.ok(doc.includes('padding-top: 12mm;'));
  assert.ok(doc.includes('width: 179.87mm;'));
  assert.ok(doc.includes('height: 10.4987mm;'));
  assert.ok(doc.includes('"SimSun", "宋体", "Songti SC", serif'));
  assert.ok(doc.includes('font-size: 13.02pt;'));
  assert.ok(doc.includes('font-size: 10.23pt;'));
  assert.ok(doc.includes('font-size: 9.3pt;'));
  assert.ok(doc.includes('onclick="window.print()"'));
  assert.ok(doc.includes('打印 / 另存为 PDF'));
  assert.ok(doc.includes('@media print'));
  assert.ok(doc.includes('.pay-toolbar {\n    display: none !important;'));
  assert.ok(doc.includes('background: #ffffff'));
  assert.ok(doc.includes(PAYMENT_DOC_CSS));
  // 打印稿只允许：工具栏按钮的 onclick + 屏幕自适应缩放脚本；不自动调 print()。
  assert.ok(doc.includes('data-pay-fit-script'), '打印稿含屏幕适应窗口缩放脚本');
  assert.ok(doc.includes('zoom: 1 !important;'), '打印媒体强制恢复 A4 原尺寸');
  assert.equal((doc.match(/window\.print\(\)/g) || []).length, 1, 'window.print 只出现在按钮 onclick');
});

test('预览与打印稿共用 renderPaymentSheetHtml，预览无工具栏/按钮', () => {
  const values = { payeeName: '测试收款单位', amount: '88.00 元' };
  const sheet = renderPaymentSheetHtml(values);
  const printDoc = buildPaymentPrintHtml(values);
  const previewDoc = buildPaymentPreviewHtml(values);
  assert.ok(printDoc.includes(sheet), '打印稿应直接嵌入同一份纸张 HTML');
  assert.ok(previewDoc.includes(sheet), '预览应直接嵌入同一份纸张 HTML');
  assert.ok(printDoc.includes('<header class="pay-toolbar">'));
  assert.ok(!previewDoc.includes('<header class="pay-toolbar">'));
  assert.ok(!previewDoc.includes('window.print'));
  assert.ok(previewDoc.includes('<body class="pay-doc pay-doc-preview">'));
  assert.ok(printDoc.includes('<body class="pay-doc">'), '打印稿 body 不应带预览 class');
  assert.ok(buildPaymentPrintHtml(values, { toolbar: false }).includes('<body class="pay-doc">'));
});

test('打印稿文件名与英文工具栏可工作', () => {
  assert.equal(paymentPrintFileName({ date: '2026-12-29' }), '付款申请单-2026-12-29.html');
  assert.equal(paymentPrintFileName({ date: '' }), `付款申请单-${localTodayIso()}.html`);
  const enDoc = buildPaymentPrintHtml({}, { lang: 'en' });
  assert.ok(enDoc.includes('Print / Save as PDF'));
  assert.ok(enDoc.includes('<html lang="en">'));
});

test('模板常量冻结，导出对象稳定', () => {
  assert.ok(Object.isFrozen(PAYMENT_TEMPLATE));
  assert.ok(Object.isFrozen(PAYMENT_COLUMNS));
  assert.ok(Object.isFrozen(PAYMENT_ROWS));
  assert.ok(Object.isFrozen(PAYMENT_FIELDS));
});

/* ------------------------------------------------------------------ */
/* 多份申请单 / 每页 1/2/3 份自动分页                                    */
/* ------------------------------------------------------------------ */

function makeValues(tag, overrides = {}) {
  return {
    date: '2026-12-29',
    department: `部门-${tag}`,
    amount: `金额-${tag}`,
    payeeName: `收款-${tag}`,
    payerName: `付款-${tag}`,
    reason: `理由-${tag}`,
    ...overrides,
  };
}

function near(actual, expected, epsilon = 0.002) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `期望约 ${expected}，实际 ${actual}`);
}

function countPages(html) {
  return (html.match(/data-payment-page/g) || []).length;
}

function pageKinds(html) {
  return [...html.matchAll(/class="pay-page pay-page-k(\d)"/g)].map((match) => Number(match[1]));
}

function pageChunks(html) {
  const parts = html.split('<div class="pay-page ').slice(1);
  return parts.map((part) => `<div class="pay-page ${part.split('</main>')[0]}`);
}

test('每页份数 k=1/2/3 的版式常量与尺寸测算精确', () => {
  near(PAYMENT_FORM_HEIGHT_MM, 94.4883, 0.0001);
  assert.equal(normalizePerPage(1), 1);
  assert.equal(normalizePerPage(2), 2);
  assert.equal(normalizePerPage(3), 3);
  assert.equal(normalizePerPage(4, 2), 2);
  assert.equal(normalizePerPage('3'), 3);
  assert.equal(normalizePerPage(undefined, 2), 2);
  assert.equal(getPaymentPageLayout(1).perPage, 1);
  assert.equal(getPaymentPageLayout({ perPage: 3 }).perPage, 3);

  const k1 = PAYMENT_PAGE_LAYOUTS[1];
  assert.equal(k1.scale, 1);
  assert.equal(k1.topMm, 12);
  assert.equal(k1.bottomMm, 0);
  assert.equal(k1.gapMm, 0);
  assert.equal(k1.formWidthMm, 179.87);
  near(k1.formHeightMm, 94.4883, 0.0001);
  assert.equal(k1.titlePt, 13.02);
  assert.equal(k1.bodyPt, 10.23);
  assert.equal(k1.smallPt, 9.3);

  const k2 = PAYMENT_PAGE_LAYOUTS[2];
  assert.equal(k2.scale, 1);
  assert.equal(k2.gapMm, 6);
  assert.equal(k2.formWidthMm, 179.87);
  near(k2.formHeightMm, 94.4883, 0.0001);
  near(k2.topMm, 51.0117, 0.0001);
  near(2 * k2.formHeightMm + k2.gapMm + 2 * k2.topMm, 297, 0.002);
  assert.equal(k2.titlePt, 13.02);
  assert.equal(k2.bodyPt, 10.23);
  assert.equal(k2.smallPt, 9.3);

  const k3 = PAYMENT_PAGE_LAYOUTS[3];
  near(k3.scale, 273 / (3 * 94.4883), 0.000002);
  near(k3.formHeightMm, 91, 0.0001);
  near(k3.formWidthMm, 179.87 * k3.scale, 0.0002);
  near(k3.formWidthMm, 173.2296, 0.001);
  near(k3.topMm, 8, 0);
  near(k3.bottomMm, 8, 0);
  assert.equal(k3.gapMm, 4);
  near(3 * k3.formHeightMm + 2 * k3.gapMm + k3.topMm + k3.bottomMm, 297, 0.001);
  near(k3.rowHeightMm, 91 / 9, 0.0002);
  near(k3.titlePt, 12.5393, 0.001);
  near(k3.bodyPt, 9.8523, 0.001);
  near(k3.smallPt, 8.9567, 0.001);
});

test('页级 CSS 包含 k=1/2/3 的 top/gap/尺寸/字号变量与页间强制分页', () => {
  const css = PAYMENT_DOC_CSS;
  assert.match(css, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*0;\s*\}/);
  assert.ok(css.includes('width: 210mm;') && css.includes('height: 297mm;'));
  // k1 / k2 / k3 版式变量
  assert.ok(css.includes('--pay-top: 12mm;'));
  assert.ok(css.includes('--pay-top: 51.0117mm;'));
  assert.ok(css.includes('--pay-gap: 6mm;'));
  assert.ok(css.includes('--pay-top: 8mm;'));
  assert.ok(css.includes('--pay-gap: 4mm;'));
  assert.ok(css.includes('--pay-sheet-width: 173.2296mm;'));
  assert.ok(css.includes('--pay-sheet-height: 91mm;'));
  assert.ok(css.includes('--pay-table-width: 173.2296mm;'));
  assert.ok(css.includes('--pay-row-height: 10.1111mm;'));
  assert.ok(css.includes('--pay-title-pt: 12.5393pt;'));
  assert.ok(css.includes('--pay-body-pt: 9.8523pt;'));
  assert.ok(css.includes('--pay-small-pt: 8.9567pt;'));
  // 每页固定 A4、页间分页、最后一页不强制分页
  assert.ok(css.includes('.pay-page-k1 {'));
  assert.ok(css.includes('.pay-page-k2 {'));
  assert.ok(css.includes('.pay-page-k3 {'));
  assert.match(css, /\.pay-page\s*\{[^}]*width:\s*210mm;[^}]*height:\s*297mm;/);
  assert.match(css, /\.pay-stage-pages \.pay-page:not\(:last-child\)\s*\{\s*break-after:\s*page;\s*page-break-after:\s*always;\s*\}/);
  assert.match(css, /\.pay-stage-pages \.pay-page:last-child\s*\{\s*break-after:\s*auto;\s*page-break-after:\s*auto;\s*\}/);
  assert.ok(css.includes('html.pay-html-multi'));
});

test('buildPaymentPageHtml：k=1/2/3 页内份数、版式变量、顺序与转义', () => {
  const values = [
    makeValues('A', { amount: '<script>alert(1)</script> A&B' }),
    makeValues('B'),
    makeValues('C'),
  ];
  const page1 = buildPaymentPageHtml(values.slice(0, 1), { perPage: 1 });
  assert.ok(page1.startsWith('<div class="pay-page pay-page-k1"'));
  assert.equal((page1.match(/data-payment-sheet/g) || []).length, 1);
  assert.ok(page1.includes('--pay-sheet-width:179.87mm'));
  assert.ok(page1.includes('--pay-table-width:179.87mm'));
  assert.ok(page1.includes('--pay-row-height:10.4987mm'));
  assert.ok(page1.includes('--pay-title-pt:13.02pt'));
  assert.ok(page1.includes('--pay-body-pt:10.23pt'));
  assert.ok(page1.includes('--pay-small-pt:9.3pt'));

  const page2 = buildPaymentPageHtml(values.slice(0, 2), { layout: 2 });
  assert.ok(page2.startsWith('<div class="pay-page pay-page-k2"'));
  assert.equal((page2.match(/data-payment-sheet/g) || []).length, 2);
  assert.ok(page2.includes('--pay-sheet-width:179.87mm'));
  assert.ok(page2.includes('--pay-sheet-height:94.4883mm'));
  assert.ok(page2.includes('--pay-row-height:10.4987mm'));
  assert.ok(page2.includes('--pay-title-pt:13.02pt'));
  assert.ok(page2.includes('--pay-body-pt:10.23pt'));

  const page3 = buildPaymentPageHtml(values, { layout: 3 });
  assert.ok(page3.startsWith('<div class="pay-page pay-page-k3"'));
  assert.equal((page3.match(/data-payment-sheet/g) || []).length, 3);
  assert.ok(page3.includes('--pay-sheet-width:173.2296mm'));
  assert.ok(page3.includes('--pay-sheet-height:91mm'));
  assert.ok(page3.includes('--pay-table-width:173.2296mm'));
  assert.ok(page3.includes('--pay-row-height:10.1111mm'));
  assert.ok(page3.includes('--pay-title-pt:12.5393pt'));
  assert.ok(page3.includes('--pay-body-pt:9.8523pt'));
  assert.ok(page3.includes('--pay-small-pt:8.9567pt'));

  // 每份 data-field 顺序与值保持：page3 中依次出现 A/B/C 的金额，转义生效、无原始脚本
  const amounts = [...page3.matchAll(/data-field="amount"[^>]*><span[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(amounts, [
    '&lt;script&gt;alert(1)&lt;/script&gt; A&amp;B',
    '金额-B',
    '金额-C',
  ]);
  assert.ok(!page3.includes('<script>'));
  const fieldOrder = [...page3.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(fieldOrder.length, 3 * 15);
  assert.deepEqual(fieldOrder.slice(0, 15), [
    'department', 'date', 'payeeName', 'payerName', 'reason', 'payeeBank', 'payerTaxNo',
    'payeeBankAccount', 'payerAddressPhone', 'amount',
    'signCashier', 'signGeneralManager', 'signFinanceManager', 'signDepartmentHead', 'signHandler',
  ]);

  // 不传 layout 的 renderPaymentSheetHtml 仍是旧单份结构（无 data-per-page / 变量）
  const legacy = renderPaymentSheetHtml(values[0]);
  assert.ok(legacy.startsWith('<div class="pay-sheet" data-payment-sheet>'));
  assert.ok(!legacy.includes('data-per-page'));
  // 传 layout 单独渲染单份时带缩放/字体变量
  const scaled = renderPaymentSheetHtml(values[0], 3);
  assert.ok(scaled.includes('data-per-page="3"'));
  assert.ok(scaled.includes('--pay-sheet-width:173.2296mm'));
  // k=3 非空单行/换行内容字号应低于 k=1（被缩放）
  const fontSizes = (html) => [...html.matchAll(/class="pay-content [^"]*" style="font-size:([0-9.]+)pt/g)].map((m) => Number(m[1]));
  const normalSizes = fontSizes(renderPaymentSheetHtml(values[0], 1));
  const scaledSizes = fontSizes(scaled);
  assert.ok(normalSizes.length > 0 && scaledSizes.length === normalSizes.length);
  scaledSizes.forEach((size, index) => assert.ok(size < normalSizes[index], `第 ${index} 个字段应缩小`));

  assert.throws(() => buildPaymentPageHtml([values[0], values[1], values[2], values[0]]), /每页最多 3 份/);
});

test('分组页数：perPage=1/2/3 的 N 页与每页实际 k 版式（末页按实际份数）', () => {
  const v = ['A', 'B', 'C', 'D'].map((tag) => makeValues(tag));
  const one = makeValues('only');

  // 3 份 perPage=2 → 2 页：第 1 页 k2（2 份）、第 2 页 k1（1 份）
  const p2 = buildPaymentPrintHtml(v.slice(0, 3), { perPage: 2 });
  assert.equal(countPages(p2), 2);
  assert.deepEqual(pageKinds(p2), [2, 1]);
  assert.ok(p2.includes('<body class="pay-doc pay-doc-pages pay-doc-multi">'));
  assert.ok(p2.includes('class="pay-html pay-html-multi"'));
  const chunks2 = pageChunks(p2);
  assert.equal((chunks2[0].match(/data-payment-sheet/g) || []).length, 2);
  assert.equal((chunks2[1].match(/data-payment-sheet/g) || []).length, 1);
  assert.ok(chunks2[0].includes('金额-A') && chunks2[0].includes('金额-B') && !chunks2[0].includes('金额-C'));
  assert.ok(chunks2[1].includes('金额-C') && !chunks2[1].includes('金额-A'));

  // 4 份 perPage=3 → 2 页：k3 + k1
  const p3 = buildPaymentPrintHtml(v, { perPage: 3 });
  assert.equal(countPages(p3), 2);
  assert.deepEqual(pageKinds(p3), [3, 1]);

  // 3 份 perPage=3 → 1 页 k3
  const p3one = buildPaymentPrintHtml(v.slice(0, 3), { perPage: 3 });
  assert.equal(countPages(p3one), 1);
  assert.deepEqual(pageKinds(p3one), [3]);
  assert.ok(p3one.includes('<body class="pay-doc pay-doc-pages">'));
  assert.ok(!p3one.includes('<body class="pay-doc pay-doc-pages pay-doc-multi">'));
  assert.ok(p3one.includes('<html lang="zh-CN">'));
  assert.ok(!p3one.includes('<html lang="zh-CN" class="pay-html pay-html-multi">'));

  // 4 份 perPage=1 → 4 页 k1
  const p1 = buildPaymentPrintHtml(v, { perPage: 1 });
  assert.equal(countPages(p1), 4);
  assert.deepEqual(pageKinds(p1), [1, 1, 1, 1]);

  // 默认 perPage=2：3 份 → 2 页；2 份 → 1 页 k2；1 份数组 → 1 页 k1
  assert.equal(countPages(buildPaymentPrintHtml(v.slice(0, 3))), 2);
  assert.deepEqual(pageKinds(buildPaymentPrintHtml(v.slice(0, 2))), [2]);
  assert.equal(countPages(buildPaymentPrintHtml([one])), 1);
  assert.deepEqual(pageKinds(buildPaymentPrintHtml([one])), [1]);

  // 单值对象旧路径：1 个旧版 .pay-sheet 页面，无 .pay-page，无多页 class
  const legacy = buildPaymentPrintHtml(one);
  assert.ok(!legacy.includes('data-payment-page'));
  assert.ok(legacy.includes('<body class="pay-doc">'));
  assert.ok(legacy.includes('<main class="pay-stage">'));
  assert.ok(legacy.includes('data-payment-sheet'));
});

test('多页打印稿：工具栏页数/每页份数提示、不自动 print、纸张尺寸与末页规则', () => {
  const values = ['A', 'B', 'C', 'D'].map((tag) => makeValues(tag));
  const zhDoc = buildPaymentPrintHtml(values, { perPage: 3 });
  assert.ok(zhDoc.includes('付款申请单 · 共 2 页 · 每页 3 份'));
  assert.ok(zhDoc.includes('每页 3 份') && zhDoc.includes('确保全部页面输出'));
  assert.ok(zhDoc.includes('打印 / 另存为 PDF'));
  assert.ok(zhDoc.includes('onclick="window.print()"'));
  assert.ok(zhDoc.includes('data-pay-fit-script'));
  assert.equal((zhDoc.match(/window\.print\(\)/g) || []).length, 1, '不自动打印：仅按钮 onclick 一处');
  assert.equal(zhDoc.split('onclick="window.print()"').length - 1, 1, '只允许工具栏一个手动打印按钮');

  const enDoc = buildPaymentPrintHtml(values, { perPage: 2, lang: 'en' });
  assert.ok(enDoc.includes('Payment request · 2 pages · 2 per page'));
  assert.ok(enDoc.includes('Print / Save as PDF'));
  assert.ok(enDoc.includes('<html lang="en" class="pay-html pay-html-multi">'));

  // 多页打印 CSS：每页 A4、强制分页、工具栏隐藏、html/body 高度自动
  assert.ok(zhDoc.includes('html.pay-html-multi'));
  assert.ok(zhDoc.includes('height: auto !important;'));
  assert.ok(zhDoc.includes('overflow: visible !important;'));
  assert.ok(zhDoc.includes('@page {\n  size: A4 portrait;\n  margin: 0;\n}'));
  assert.ok(zhDoc.includes('break-after: page;\n    page-break-after: always;'));
  assert.ok(zhDoc.includes('break-after: auto;\n    page-break-after: auto;'));
  // 每页恰好一张 .pay-page，纸张宽高 210×297mm
  assert.equal(countPages(zhDoc), 2);
  assert.ok(zhDoc.includes('.pay-page {'));
  // 基础 k 样式仍在
  assert.ok(zhDoc.includes('width: 179.87mm;'));
  assert.ok(zhDoc.includes('height: 10.4987mm;'));
  assert.ok(zhDoc.includes('padding-top: 12mm;'));
});

test('预览按页构建：多份页显示整页（含同页其它份）、无工具栏/无自动 print；单值旧路径兼容', () => {
  const values = ['A', 'B', 'C'].map((tag) => makeValues(tag));
  const pagePreview = buildPaymentPreviewHtml(values.slice(0, 2), { perPage: 2, lang: 'zh' });
  assert.ok(pagePreview.includes('class="pay-page pay-page-k2"'));
  assert.equal((pagePreview.match(/data-payment-sheet/g) || []).length, 2);
  assert.ok(pagePreview.includes('金额-A') && pagePreview.includes('金额-B'));
  assert.ok(!pagePreview.includes('<header class="pay-toolbar">'));
  assert.ok(!pagePreview.includes('onclick="window.print()"'));
  assert.ok(!pagePreview.includes('window.print'));
  assert.ok(pagePreview.includes('<body class="pay-doc pay-doc-preview">'));
  assert.ok(pagePreview.includes('--pay-sheet-width:179.87mm'));

  // 末页 1 份：即便全局 perPage=2，也按实际 1 份的原版式
  const lastPagePreview = buildPaymentPreviewHtml(values.slice(2, 3), { perPage: 2, lang: 'zh' });
  assert.ok(lastPagePreview.includes('class="pay-page pay-page-k1"'));
  assert.equal((lastPagePreview.match(/data-payment-sheet/g) || []).length, 1);

  // 单值对象：保持旧单份预览输出（同一 renderPaymentSheetHtml 输出被直接嵌入）
  const single = values[0];
  const legacyPreview = buildPaymentPreviewHtml(single, { lang: 'zh' });
  assert.ok(legacyPreview.includes('<body class="pay-doc pay-doc-preview">'));
  assert.ok(legacyPreview.includes(`<main class="pay-stage">${renderPaymentSheetHtml(single)}</main>`));
  assert.ok(!legacyPreview.includes('data-payment-page'));
});

test('多份打印下载文件名：单份原规则；多份含份数与页数（按 perPage 计算）', () => {
  const values = ['A', 'B', 'C', 'D'].map((tag) => makeValues(tag));
  assert.equal(paymentPrintFileName(values[0]), '付款申请单-2026-12-29.html');
  assert.equal(paymentPrintFileName([values[0]]), '付款申请单-2026-12-29.html');
  assert.equal(paymentPrintFileName(values.slice(0, 3), { perPage: 2 }), '付款申请单-2026-12-29-3份-2页.html');
  assert.equal(paymentPrintFileName(values, { perPage: 3 }), '付款申请单-2026-12-29-4份-2页.html');
  assert.equal(paymentPrintFileName(values.slice(0, 3), { perPage: 3 }), '付款申请单-2026-12-29-3份-1页.html');
  assert.equal(paymentPrintFileName(values.slice(0, 2), { perPage: 2 }), '付款申请单-2026-12-29-2份-1页.html');
  assert.equal(paymentPrintFileName(values, { perPage: 1 }), '付款申请单-2026-12-29-4份-4页.html');
  assert.equal(paymentPrintFileName(values, { perPage: 2 }), '付款申请单-2026-12-29-4份-2页.html');
  // 默认 perPage=2
  assert.equal(paymentPrintFileName(values.slice(0, 3)), '付款申请单-2026-12-29-3份-2页.html');
  // 第一份日期为空时回落今天
  const noDate = [makeValues('X', { date: '' }), makeValues('Y', { date: '' })];
  assert.match(paymentPrintFileName(noDate), /^付款申请单-\d{4}-\d{2}-\d{2}-2份-1页\.html$/);
});

test('所有填写内容统一靠左，标题和标签保留模板对齐', () => {
  const html = renderPaymentSheetHtml(makeValues('ALIGN'));
  const cells = html.match(/<td class="pay-cell[^"]*"[^>]*>/g) || [];
  const fields = cells.filter((tag) => tag.includes('pay-cell-field'));
  assert.equal(fields.length, 15, '10 个填写字段 + 5 个签字字段');
  for (const tag of fields) {
    assert.match(tag, /pay-align-left/, tag);
    assert.ok(!tag.includes('pay-align-center') && !tag.includes('pay-align-right'), tag);
  }
  assert.ok(html.includes('pay-cell-label pay-label-center'), '带居中模板属性的标签保持居中');
  assert.ok(html.includes('pay-cell-label pay-label-left'), '原靠左标签保持靠左');
  assert.ok(/<td class="pay-cell pay-cell-title"[^>]*align="center">/.test(html), '标题保持居中');
  assert.ok(PAYMENT_DOC_CSS.includes('.pay-align-left { text-align: left; }'));
});
