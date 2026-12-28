/**
 * 引擎端到端冒烟测试：用无头 Chrome 加载用 scripts/build.mjs 打出的引擎单文件 bundle，
 * 验证 PDF.js Blob worker、PDF /Rotate 旋转页预览与输出补偿、五种图片格式、错误处理、
 * preview 缓存/释放、进度回调与拼版 PDF 的真实像素结果。
 *
 * 环境没有 Chrome 或 Node 没有全局 WebSocket 时自动跳过。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PDFDocument, PDFName, degrees, rgb } from 'pdf-lib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const sleep = (ms) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate)) || null;
}

/** 4 页 PDF：每页 200×100，四象限纯色（源左下红、右下绿、左上蓝、右品红），各页 /Rotate = 0/90/180/270。 */
async function makeRotationsPdf() {
  const doc = await PDFDocument.create();
  const quadrants = [
    { x: 0, y: 0, color: rgb(1, 0, 0) },
    { x: 100, y: 0, color: rgb(0, 0.7, 0) },
    { x: 0, y: 50, color: rgb(0, 0, 1) },
    { x: 100, y: 50, color: rgb(1, 0, 1) },
  ];
  for (const rotation of [0, 90, 180, 270]) {
    const page = doc.addPage([200, 100]);
    for (const quadrant of quadrants) {
      page.drawRectangle({
        x: quadrant.x,
        y: quadrant.y,
        width: 100,
        height: 50,
        color: quadrant.color,
      });
    }
    page.setRotation(degrees(rotation));
  }
  return doc.save();
}

async function makeBlankPdf() {
  const doc = await PDFDocument.create();
  doc.addPage([120, 160]);
  return doc.save();
}

/** 1×1 品红 GIF（GIF89a，LZW: clear=4、像素 0、end=5，3-bit 码宽）。 */
function makeGifFixture() {
  return Uint8Array.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
    0xff, 0x00, 0xff, 0xff, 0xff, 0xff,
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x44, 0x01, 0x00,
    0x3b,
  ]);
}

/** 4×4 青色 24-bit 未压缩 BMP。 */
function makeBmpFixture() {
  const width = 4;
  const height = 4;
  const rowBytes = (width * 3 + 3) & ~3;
  const pixelBytes = rowBytes * height;
  const bytes = new Uint8Array(54 + pixelBytes);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d], 0);
  view.setUint32(2, 54 + pixelBytes, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelBytes, true);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = 54 + y * rowBytes + x * 3;
      bytes[offset] = 255; // B
      bytes[offset + 1] = 255; // G
      bytes[offset + 2] = 0; // R → 青色
    }
  }
  return bytes;
}

function makeIndexHtml() {
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8"><title>print-studio engine smoke</title></head><body>',
    '<script>',
    'window.__PAGE_ERRORS__ = [];',
    'window.addEventListener("error", function (e) { window.__PAGE_ERRORS__.push(String(e.message || e.error)); });',
    'window.addEventListener("unhandledrejection", function (e) { window.__PAGE_ERRORS__.push("unhandledrejection: " + String(e.reason)); });',
    'window.__pluginLoaded = null;',
    'window.__ModuleLoader__ = { load: function (def) { window.__pluginLoaded = def; } };',
    '</script>',
    '<script src="/engine-bundle.js"></script>',
    '<script type="module" src="/runner.mjs"></script>',
    '</body></html>',
    '',
  ].join('\n');
}

const RUNNER = String.raw`
import * as pdfjsLib from '/project/node_modules/pdfjs-dist/build/pdf.mjs';
import { buildSheets } from '/project/src/shared/layout.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/project/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';

const out = { logs: [], checks: [], failure: null, previewColors: [], progress: [], outputPdfB64: null };
window.__SMOKE__ = out;

function log() {
  out.logs.push(Array.prototype.map.call(arguments, function (part) {
    return typeof part === 'string' ? part : JSON.stringify(part);
  }).join(' '));
}
function check(condition, message) {
  if (!condition) throw new Error('CHECK FAILED: ' + message);
  out.checks.push(message);
}
function colorsClose(actual, expected, tolerance, label) {
  const ok = actual.length === 3 && expected.length === 3
    && actual.every(function (value, index) { return Math.abs(value - expected[index]) <= tolerance; });
  if (!ok) {
    throw new Error('COLOR MISMATCH ' + label + ': ' + JSON.stringify(actual) + ' vs ' + JSON.stringify(expected) + ' (tol ' + tolerance + ')');
  }
  out.checks.push('color ok: ' + label);
}
const b64ToBytes = function (b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};
const bytesToB64 = function (bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
};
async function expectReject(promise, pattern, label) {
  let error = null;
  try { await promise; } catch (caught) { error = caught; }
  if (!error) throw new Error('EXPECTED REJECTION: ' + label);
  if (!(error instanceof Error)) throw new Error('NOT AN ERROR: ' + label + ' -> ' + String(error));
  if (!/[\u4e00-\u9fff]/.test(error.message)) throw new Error('NOT CHINESE ERROR: ' + label + ' -> ' + error.message);
  if (pattern && !pattern.test(error.message)) throw new Error('ERROR MESSAGE MISMATCH: ' + label + ' -> ' + error.message);
  out.checks.push('reject ' + label + ' => ' + error.message);
  return error;
}
async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) throw new Error('image failed to load: ' + url);
  return img;
}
async function sampleUrl(url, points) {
  const img = await loadImage(url);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return points.map(function (point) {
    const fx = point[0];
    const fy = point[1];
    const x = Math.min(canvas.width - 1, Math.max(0, Math.round(fx * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.round(fy * canvas.height)));
    const data = ctx.getImageData(x, y, 1, 1).data;
    return [data[0], data[1], data[2]];
  });
}
async function makeCanvasFile(width, height, color, type, name) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
  ctx.fillRect(0, 0, width, height);
  const blob = await new Promise(function (resolve, reject) {
    canvas.toBlob(function (value) {
      if (value) resolve(value);
      else reject(new Error('canvas.toBlob returned null for ' + type));
    }, type, 0.95);
  });
  if (type === 'image/webp' && blob.type !== 'image/webp') throw new Error('browser cannot encode webp');
  return new File([blob], name, { type: type });
}
async function renderPdfCanvas(bytes, pageIndex, scale) {
  const task = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
  const pdf = await task.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale: scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport, background: '#ffffff' }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}
function pixelAt(canvas, x, y) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = ctx.getImageData(x, y, 1, 1).data;
  return [data[0], data[1], data[2]];
}
function samplePlaced(canvas, placed, points, scale) {
  const pxPerMm = (72 / 25.4) * scale;
  return points.map(function (point) {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.round((placed.x + point[0] * placed.width) * pxPerMm)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.round((placed.y + point[1] * placed.height) * pxPerMm)));
    return pixelAt(canvas, x, y);
  });
}

try {
  const fixtures = await (await fetch('/fixtures.json')).json();
  const engine = window.__pluginLoaded.factory(function (name) {
    if (name === 'react') return { createElement: function () { return null; }, Fragment: 'Fragment' };
    throw new Error('engine bundle unexpected require: ' + name);
  });
  check(typeof engine.loadDocument === 'function' && typeof engine.buildOutputPdf === 'function' && typeof engine.renderPagePreview === 'function', 'engine exports loaded from ModuleLoader wrapper');

  // ---------- PDF 加载与旋转页预览 ----------
  const rotDoc = await engine.loadDocument(new File([b64ToBytes(fixtures.rotationsPdf)], 'rotations.pdf', { type: 'application/pdf' }), 'doc-rot');
  check(rotDoc.kind === 'pdf' && rotDoc.name === 'rotations.pdf' && rotDoc.pages.length === 4 && rotDoc.size > 1000, 'rotations.pdf loaded as 4-page pdf');
  const expectedDims = [[200, 100], [100, 200], [200, 100], [100, 200]];
  rotDoc.pages.forEach(function (page, index) {
    check(Math.abs(page.width - expectedDims[index][0]) < 0.01 && Math.abs(page.height - expectedDims[index][1]) < 0.01, 'rotations.pdf page ' + (index + 1) + ' viewport dims ' + expectedDims[index].join('x'));
  });

  const QUADS = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  const PDF_COLORS = { red: [255, 0, 0], green: [0, 178, 0], blue: [0, 0, 255], magenta: [255, 0, 255] };
  const expectedPreview = [
    ['blue', 'magenta', 'red', 'green'],
    ['red', 'blue', 'green', 'magenta'],
    ['green', 'red', 'magenta', 'blue'],
    ['magenta', 'green', 'blue', 'red']
  ];
  const previewUrls = [];
  for (let i = 0; i < 4; i += 1) {
    const url = await engine.renderPagePreview(rotDoc, i, 320);
    check(typeof url === 'string' && (url.startsWith('blob:') || url.startsWith('data:')), 'pdf preview page ' + (i + 1) + ' returns displayable url');
    previewUrls.push(url);
    const img = await loadImage(url);
    const longest = Math.max(expectedDims[i][0], expectedDims[i][1]);
    const expW = Math.round(expectedDims[i][0] * 320 / longest);
    const expH = Math.round(expectedDims[i][1] * 320 / longest);
    check(Math.abs(img.naturalWidth - expW) <= 1 && Math.abs(img.naturalHeight - expH) <= 1, 'pdf preview page ' + (i + 1) + ' dims ' + expW + 'x' + expH + ' got ' + img.naturalWidth + 'x' + img.naturalHeight);
    const colors = await sampleUrl(url, QUADS);
    expectedPreview[i].forEach(function (name, q) {
      colorsClose(colors[q], PDF_COLORS[name], 65, 'preview page ' + (i + 1) + ' quadrant ' + q + ' expected ' + name);
    });
    out.previewColors.push(colors);
  }
  const again = await engine.renderPagePreview(rotDoc, 0, 320);
  check(again === previewUrls[0], 'preview cache returns same URL for same page+maxEdge');

  // 模拟界面 onError 重试：界面先 revoke 引擎返回的 URL 再重新请求，引擎必须重新渲染而不是返回失效 URL。
  URL.revokeObjectURL(previewUrls[1]);
  const retriedPreview = await engine.renderPagePreview(rotDoc, 1, 320);
  check(retriedPreview !== previewUrls[1] && retriedPreview.startsWith('blob:'), 'revoked cached preview url is regenerated on retry');
  const retriedImg = await loadImage(retriedPreview);
  check(retriedImg.naturalWidth === 160 && retriedImg.naturalHeight === 320, 'retried preview after UI revoke loads correctly');
  previewUrls[1] = retriedPreview;
  const againAfterRetry = await engine.renderPagePreview(rotDoc, 1, 320);
  check(againAfterRetry === retriedPreview, 'regenerated preview is cached again');

  // ---------- 图片格式加载与预览 ----------
  const pngFile = await makeCanvasFile(40, 30, [230, 30, 30], 'image/png', 'red.png');
  const jpegFile = await makeCanvasFile(40, 30, [30, 170, 30], 'image/jpeg', 'green.jpg');
  const webpFile = await makeCanvasFile(40, 30, [30, 30, 230], 'image/webp', 'blue.webp');
  const gifFile = new File([b64ToBytes(fixtures.gif)], 'magenta.gif', { type: 'image/gif' });
  const bmpFile = new File([b64ToBytes(fixtures.bmp)], 'cyan.bmp', { type: 'image/bmp' });
  const imageSpecs = [
    [pngFile, 'doc-png', 'red.png', 40, 30],
    [jpegFile, 'doc-jpeg', 'green.jpg', 40, 30],
    [webpFile, 'doc-webp', 'blue.webp', 40, 30],
    [gifFile, 'doc-gif', 'magenta.gif', 1, 1],
    [bmpFile, 'doc-bmp', 'cyan.bmp', 4, 4]
  ];
  const imageDocs = [];
  for (let i = 0; i < imageSpecs.length; i += 1) {
    const spec = imageSpecs[i];
    const doc = await engine.loadDocument(spec[0], spec[1]);
    check(doc.kind === 'image' && doc.name === spec[2] && doc.pages.length === 1, spec[2] + ' loaded as image');
    check(doc.pages[0].width === spec[3] && doc.pages[0].height === spec[4], spec[2] + ' natural dims ' + spec[3] + 'x' + spec[4]);
    imageDocs.push(doc);
  }

  const pngPreview1 = await engine.renderPagePreview(imageDocs[0], 0, 1400);
  const pngPreview2 = await engine.renderPagePreview(imageDocs[0], 0, 1400);
  check(pngPreview1 === pngPreview2, 'image preview cache hit');
  const pngImg = await loadImage(pngPreview1);
  check(pngImg.naturalWidth === 40 && pngImg.naturalHeight === 30, 'small image preview keeps natural dims');
  const pngPreviewSmall = await engine.renderPagePreview(imageDocs[0], 0, 20);
  const pngImgSmall = await loadImage(pngPreviewSmall);
  check(pngImgSmall.naturalWidth === 20 && pngImgSmall.naturalHeight === 15, 'image preview downscales to maxEdge 20');

  const previewCenters = [];
  for (let i = 0; i < imageDocs.length; i += 1) {
    const url = await engine.renderPagePreview(imageDocs[i], 0, 1400);
    const sample = await sampleUrl(url, [[0.5, 0.5]]);
    previewCenters.push(sample[0]);
  }
  colorsClose(previewCenters[0], [230, 30, 30], 30, 'png preview center red');
  check(previewCenters[1][1] > previewCenters[1][0] + 40 && previewCenters[1][1] > previewCenters[1][2] + 40, 'jpeg preview green dominant');
  check(previewCenters[2][2] > previewCenters[2][0] + 40 && previewCenters[2][2] > previewCenters[2][1] + 40, 'webp preview blue dominant');
  colorsClose(previewCenters[3], [255, 0, 255], 30, 'gif preview center magenta');
  colorsClose(previewCenters[4], [0, 255, 255], 30, 'bmp preview center cyan');

  // ---------- 空白页 PDF ----------
  const blankDoc = await engine.loadDocument(new File([b64ToBytes(fixtures.blankPdf)], 'blank.pdf', { type: 'application/pdf' }), 'doc-blank');
  check(blankDoc.kind === 'pdf' && blankDoc.pages.length === 1 && blankDoc.pages[0].width === 120 && blankDoc.pages[0].height === 160, 'blank.pdf loaded with dims 120x160');

  // ---------- 坏文件错误处理且不影响已加载队列 ----------
  await expectReject(engine.loadDocument(new File([new Uint8Array(0)], 'empty.pdf', { type: 'application/pdf' }), 'bad-empty'), /空文件/, 'empty.pdf');
  await expectReject(engine.loadDocument(new File([new TextEncoder().encode('%PDF-1.4\nthis is not a real pdf body')], 'broken.pdf', { type: 'application/pdf' }), 'bad-pdf'), /损坏|不是有效/, 'broken.pdf');
  await expectReject(engine.loadDocument(new File([new Uint8Array([1, 2, 3, 4])], 'bad.png', { type: 'image/png' }), 'bad-png'), /解码失败/, 'bad.png');
  await expectReject(engine.loadDocument(new File([new TextEncoder().encode('hello')], 'notes.txt', { type: 'text/plain' }), 'bad-txt'), /不支持文件/, 'notes.txt');
  await expectReject(engine.loadDocument(new File([new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')], 'vector.svg', { type: 'image/svg+xml' }), 'bad-svg'), /不支持图片/, 'vector.svg');
  const stillPreview = await engine.renderPagePreview(rotDoc, 0, 120);
  check((await loadImage(stillPreview)).naturalWidth === 120, 'loaded queue still previews after bad files');

  // ---------- 拼版输出 ----------
  const settings = { paper: 'A4', orientation: 'portrait', rows: 2, cols: 3, marginMm: 10, gapMm: 6, scale: 100 };
  const queue = [rotDoc, imageDocs[0], imageDocs[1], imageDocs[2], imageDocs[3], imageDocs[4], blankDoc];
  const plan = buildSheets(queue, settings);
  check(plan.pageCount === 2 && plan.totalItems === 10, 'plan has 10 items on 2 sheets');
  check(plan.paper.widthPt > 595 && plan.paper.widthPt < 596 && plan.paper.heightPt > 841 && plan.paper.heightPt < 843, 'plan paper A4 pt');

  const progress = [];
  const outBytes = await engine.buildOutputPdf(queue, settings, function (progressValue) {
    progress.push({ done: progressValue.done, total: progressValue.total });
  });
  out.progress = progress;
  check(outBytes instanceof Uint8Array && outBytes.length > 1000, 'output pdf bytes returned (' + outBytes.length + ')');
  check(String.fromCharCode(outBytes[0], outBytes[1], outBytes[2], outBytes[3], outBytes[4]) === '%PDF-', 'output starts with %PDF-');
  check(JSON.stringify(progress) === JSON.stringify([{ done: 0, total: 2 }, { done: 1, total: 2 }, { done: 2, total: 2 }]), 'progress reports 0..2 sheets of total 2');
  out.outputPdfB64 = bytesToB64(outBytes);

  const SCALE = 2;
  const sheetCanvas = [];
  for (let p = 0; p < plan.pageCount; p += 1) {
    sheetCanvas.push(await renderPdfCanvas(outBytes.slice(), p, SCALE));
  }
  check(sheetCanvas[0].width === Math.round(plan.paper.widthPt * SCALE), 'output page 1 renders at A4 pt width');

  for (let slot = 0; slot < 4; slot += 1) {
    const placed = plan.sheets[0].cells[slot].placed;
    const colors = samplePlaced(sheetCanvas[0], placed, QUADS, SCALE);
    colors.forEach(function (color, q) {
      colorsClose(color, out.previewColors[slot][q], 55, 'output sheet 1 cell ' + (slot + 1) + ' quadrant ' + q + ' matches rotated preview');
    });
  }
  const pngCenter = samplePlaced(sheetCanvas[0], plan.sheets[0].cells[4].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(pngCenter, [230, 30, 30], 35, 'output sheet 1 png cell center red');
  const jpegCenter = samplePlaced(sheetCanvas[0], plan.sheets[0].cells[5].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(jpegCenter, previewCenters[1], 45, 'output sheet 1 jpeg cell center matches preview');

  const webpCenter = samplePlaced(sheetCanvas[1], plan.sheets[1].cells[0].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(webpCenter, previewCenters[2], 45, 'output sheet 2 webp cell center matches preview');
  const gifCenter = samplePlaced(sheetCanvas[1], plan.sheets[1].cells[1].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(gifCenter, [255, 0, 255], 35, 'output sheet 2 gif cell center magenta');
  const bmpCenter = samplePlaced(sheetCanvas[1], plan.sheets[1].cells[2].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(bmpCenter, [0, 255, 255], 35, 'output sheet 2 bmp cell center cyan');
  const blankCenter = samplePlaced(sheetCanvas[1], plan.sheets[1].cells[3].placed, [[0.5, 0.5]], SCALE)[0];
  colorsClose(blankCenter, [255, 255, 255], 4, 'output sheet 2 blank pdf page stays white');
  colorsClose(pixelAt(sheetCanvas[0], 3, 3), [255, 255, 255], 4, 'output page margin stays white');
  const emptySlotCenter = samplePlaced(sheetCanvas[1], plan.cells[5], [[0.5, 0.5]], SCALE)[0];
  colorsClose(emptySlotCenter, [255, 255, 255], 4, 'output unused grid slot stays white');

  // ---------- dispose 行为 ----------
  const tempDoc = await engine.loadDocument(new File([b64ToBytes(fixtures.rotationsPdf)], 'temp.pdf', { type: 'application/pdf' }), 'doc-temp');
  const tempUrl = await engine.renderPagePreview(tempDoc, 0, 160);
  await loadImage(tempUrl);
  await engine.disposeDocument(tempDoc);
  let revoked = false;
  try { await fetch(tempUrl); } catch (caught) { revoked = true; }
  check(revoked, 'disposeDocument revokes cached preview object URL');
  await expectReject(engine.renderPagePreview(tempDoc, 0, 160), /已被移除/, 'preview after dispose');
  await expectReject(engine.buildOutputPdf([tempDoc], settings), /数据已不在内存中/, 'output with disposed doc');
  await engine.disposeDocument(tempDoc);
  check((await loadImage(await engine.renderPagePreview(rotDoc, 0, 160))).naturalWidth === 160, 'disposing another doc does not break loaded docs');
  await expectReject(engine.buildOutputPdf([], settings), /打印队列为空/, 'empty queue output');

  await engine.disposeDocument(rotDoc);
  for (let i = 0; i < imageDocs.length; i += 1) await engine.disposeDocument(imageDocs[i]);
  await engine.disposeDocument(blankDoc);
  log('runner finished');
} catch (error) {
  out.failure = String(error && error.stack ? error.stack : error);
}
out.done = true;
window.__SMOKE_DONE__ = true;
`;

class CDPClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
  }

  async open() {
    this.ws = new WebSocket(this.url);
    this.ws.addEventListener('message', (event) => {
      let message;
      try {
        const raw = typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8');
        message = JSON.parse(raw);
      } catch {
        return;
      }
      if (message.id && this.pending.has(message.id)) {
        const handlers = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) handlers.reject(new Error(`CDP error: ${JSON.stringify(message.error)}`));
        else handlers.resolve(message.result);
      }
    });
    await new Promise((resolveOpen, rejectOpen) => {
      this.ws.addEventListener('open', () => resolveOpen(), { once: true });
      this.ws.addEventListener('error', () => rejectOpen(new Error('CDP WebSocket 连接失败')), { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolveSend, rejectSend) => {
      this.pending.set(id, { resolve: resolveSend, reject: rejectSend });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

function countXObjects(doc, page) {
  const dict = page.node.normalizedEntries().XObject;
  const counts = { form: 0, image: 0 };
  if (!dict) return counts;
  for (const [, value] of dict.entries()) {
    const object = doc.context.lookup(value);
    const subtype = object && object.dict ? object.dict.get(PDFName.of('Subtype')) : null;
    const text = subtype ? subtype.toString() : '';
    if (text === '/Form') counts.form += 1;
    else if (text === '/Image') counts.image += 1;
  }
  return counts;
}

test('无头 Chrome 端到端冒烟：worker 预览、旋转补偿、五种图片、进度与拼版输出', { timeout: 150000 }, async (t) => {
  const chrome = findChrome();
  if (!chrome) {
    t.skip('未找到可用的 Chrome/Chromium，跳过浏览器端冒烟测试');
    return;
  }
  if (typeof WebSocket !== 'function') {
    t.skip('当前 Node 没有全局 WebSocket，跳过浏览器端冒烟测试');
    return;
  }

  const tmpDir = mkdtempSync(join(tmpdir(), 'dsh-print-studio-smoke-'));
  let chromeProcess = null;
  let server = null;
  let cdp = null;
  let chromeStderr = '';
  try {
    // 1) 用项目构建脚本打引擎入口（同时验证 --entry/--out 与 worker 注入）
    const build = spawnSync(process.execPath, [
      join(ROOT, 'scripts/build.mjs'),
      '--entry', 'src/client/engine.js',
      '--out', join(tmpDir, 'engine-bundle.js'),
    ], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(build.status, 0, `引擎临时构建失败：\n${build.stdout}\n${build.stderr}`);
    assert.ok(existsSync(join(tmpDir, 'engine-bundle.js')), '应生成 engine-bundle.js');

    // 2) 生成样本与页面
    const fixtures = {
      rotationsPdf: Buffer.from(await makeRotationsPdf()).toString('base64'),
      blankPdf: Buffer.from(await makeBlankPdf()).toString('base64'),
      gif: Buffer.from(makeGifFixture()).toString('base64'),
      bmp: Buffer.from(makeBmpFixture()).toString('base64'),
    };
    writeFileSync(join(tmpDir, 'fixtures.json'), JSON.stringify(fixtures));
    writeFileSync(join(tmpDir, 'index.html'), makeIndexHtml());
    writeFileSync(join(tmpDir, 'runner.mjs'), RUNNER);

    // 3) 仅监听 127.0.0.1 的临时静态服务器
    const MIME = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.mjs': 'text/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.pdf': 'application/pdf',
    };
    server = createServer((request, response) => {
      try {
        const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
        let filePath;
        if (pathname === '/' || pathname === '/index.html') {
          filePath = join(tmpDir, 'index.html');
        } else if (pathname.startsWith('/project/')) {
          filePath = resolve(ROOT, pathname.slice('/project/'.length));
          if (!filePath.startsWith(ROOT + sep)) {
            response.writeHead(403);
            response.end('forbidden');
            return;
          }
        } else {
          filePath = resolve(tmpDir, `.${pathname}`);
          if (!filePath.startsWith(tmpDir + sep)) {
            response.writeHead(403);
            response.end('forbidden');
            return;
          }
        }
        if (!existsSync(filePath)) {
          response.writeHead(404);
          response.end('not found');
          return;
        }
        response.writeHead(200, {
          'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        response.end(readFileSync(filePath));
      } catch (error) {
        response.writeHead(500);
        response.end(String(error));
      }
    });
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const httpPort = server.address().port;

    // 4) 启动无头 Chrome（临时 user-data-dir，不触碰 HOME）
    const profileDir = join(tmpDir, 'profile');
    mkdirSync(profileDir, { recursive: true });
    chromeProcess = spawn(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      '--disable-sync',
      '--mute-audio',
      '--remote-allow-origins=*',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    chromeProcess.stderr.on('data', (chunk) => {
      chromeStderr = (chromeStderr + chunk.toString()).slice(-4000);
    });

    const devtoolsFile = join(profileDir, 'DevToolsActivePort');
    const devtoolsDeadline = Date.now() + 20000;
    while (!existsSync(devtoolsFile) && Date.now() < devtoolsDeadline) {
      if (chromeProcess.exitCode !== null) throw new Error(`Chrome 提前退出（code ${chromeProcess.exitCode}）：\n${chromeStderr}`);
      await sleep(100);
    }
    if (!existsSync(devtoolsFile)) throw new Error(`等待 Chrome DevTools 端口超时：\n${chromeStderr}`);
    const devtoolsPort = readFileSync(devtoolsFile, 'utf8').trim().split('\n')[0];

    const targets = await (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)).json();
    const pageTarget = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
    if (!pageTarget) throw new Error(`未找到 Chrome page target：${JSON.stringify(targets)}`);

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/index.html` });

    // 5) 轮询页面内结果
    let smoke = null;
    let lastState = null;
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      let response;
      try {
        response = await cdp.send('Runtime.evaluate', {
          expression: '({ done: window.__SMOKE_DONE__ === true, hasResult: !!window.__SMOKE__, failure: window.__SMOKE__ ? window.__SMOKE__.failure : null, checks: window.__SMOKE__ ? window.__SMOKE__.checks.length : 0, logs: window.__SMOKE__ ? window.__SMOKE__.logs.slice(-6) : [], errors: window.__PAGE_ERRORS__ || [], loaded: !!window.__pluginLoaded })',
          returnByValue: true,
        });
      } catch {
        await sleep(150);
        continue;
      }
      if (response.exceptionDetails) {
        lastState = JSON.stringify(response.exceptionDetails).slice(0, 800);
        await sleep(150);
        continue;
      }
      const value = response.result && response.result.value;
      lastState = value;
      if (value && value.done) {
        const full = await cdp.send('Runtime.evaluate', { expression: 'window.__SMOKE__', returnByValue: true });
        smoke = full.result && full.result.value;
        break;
      }
      await sleep(150);
    }
    if (!smoke) {
      throw new Error(`浏览器冒烟超时。最后页面状态：${JSON.stringify(lastState)}\nChrome stderr：\n${chromeStderr}`);
    }
    if (smoke.failure) {
      throw new Error(`浏览器内冒烟检查失败：\n${smoke.failure}\n--- 日志 ---\n${(smoke.logs || []).join('\n')}`);
    }

    // 6) Node 侧进一步核对输出的拼版 PDF
    const outBytes = Buffer.from(smoke.outputPdfB64, 'base64');
    assert.equal(outBytes.subarray(0, 5).toString('latin1'), '%PDF-');
    const outDoc = await PDFDocument.load(outBytes);
    const pages = outDoc.getPages();
    assert.equal(pages.length, 2, '输出 PDF 应为 2 张');
    const a4w = (210 * 72) / 25.4;
    const a4h = (297 * 72) / 25.4;
    for (const page of pages) {
      const size = page.getSize();
      assert.ok(Math.abs(size.width - a4w) < 0.05, `页宽应为 A4 pt（实际 ${size.width}）`);
      assert.ok(Math.abs(size.height - a4h) < 0.05, `页高应为 A4 pt（实际 ${size.height}）`);
    }
    // 第 1 张：4 个 PDF 页以 Form XObject（矢量）嵌入 + 2 张图片；第 2 张：3 张图片，空白页不产生 XObject
    assert.deepEqual(countXObjects(outDoc, pages[0]), { form: 4, image: 2 }, '第 1 张 XObject 组成');
    assert.deepEqual(countXObjects(outDoc, pages[1]), { form: 0, image: 3 }, '第 2 张 XObject 组成');
    assert.deepEqual(smoke.progress, [{ done: 0, total: 2 }, { done: 1, total: 2 }, { done: 2, total: 2 }], '进度回调事件');
    assert.ok(smoke.checks.some((entry) => entry.includes('output sheet 1 cell 2 quadrant 0 matches rotated preview')), '旋转页输出像素核对已执行');
    assert.ok(smoke.checks.length >= 40, `浏览器内检查数量应充分（实际 ${smoke.checks.length}）`);
    console.log(`[smoke] 通过 ${smoke.checks.length} 项浏览器内检查；输出 PDF ${outBytes.length} 字节，2 张 A4`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProcess) {
      await new Promise((resolveExit) => {
        if (chromeProcess.exitCode !== null) {
          resolveExit();
          return;
        }
        const timer = setTimeout(resolveExit, 3000);
        chromeProcess.once('exit', () => {
          clearTimeout(timer);
          resolveExit();
        });
        try {
          chromeProcess.kill('SIGKILL');
        } catch {
          clearTimeout(timer);
          resolveExit();
        }
      });
    }
    if (server) {
      await new Promise((resolveClose) => server.close(resolveClose));
    }
    await sleep(150);
    rmSync(tmpDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  }
});