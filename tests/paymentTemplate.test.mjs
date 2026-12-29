import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PAYMENT_COLUMNS,
  PAYMENT_DOC_CSS,
  PAYMENT_FIELDS,
  PAYMENT_MERGES,
  PAYMENT_PAGE_HEIGHT_MM,
  PAYMENT_PAGE_HEIGHT_PX,
  PAYMENT_PAGE_WIDTH_MM,
  PAYMENT_PAGE_WIDTH_PX,
  PAYMENT_ROW_HEIGHT_MM,
  PAYMENT_ROWS,
  PAYMENT_SCALE,
  PAYMENT_TABLE_WIDTH_MM,
  PAYMENT_TEMPLATE,
  buildPaymentPreviewHtml,
  buildPaymentPrintHtml,
  createEmptyPaymentValues,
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
  // 打印稿不自动调 print()：除按钮的 onclick 属性外，不出现脚本块/自动调用。
  assert.ok(!doc.includes('<script'));
  assert.ok(!/window\.print\(\)\s*;?\s*<\/script>/.test(doc));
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