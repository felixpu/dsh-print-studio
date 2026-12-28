import assert from 'node:assert/strict';
import test from 'node:test';

import * as engine from '../src/client/engine.js';
import { MM_TO_PT } from '../src/shared/layout.js';

const {
  buildOutputPdf,
  computeDrawTransform,
  describePdfError,
  detectFileKind,
  disposeDocument,
  loadDocument,
  mmRectToPdfRect,
  normalizeRotation,
  renderPagePreview,
  sniffImageMime,
} = engine;

function fakeFile(bytes, name, type = '') {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return {
    name,
    type,
    size: data.byteLength,
    async arrayBuffer() {
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    },
  };
}

test('导出契约要求的四个函数', () => {
  for (const name of ['loadDocument', 'renderPagePreview', 'buildOutputPdf', 'disposeDocument']) {
    assert.equal(typeof engine[name], 'function', `${name} 应为函数`);
  }
});

test('文件头嗅探五种图片格式', () => {
  assert.equal(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png');
  assert.equal(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0])), 'image/jpeg');
  assert.equal(sniffImageMime(new TextEncoder().encode('GIF89a....')), 'image/gif');
  const webp = new Uint8Array(16);
  webp.set(new TextEncoder().encode('RIFF'), 0);
  webp.set(new TextEncoder().encode('WEBP'), 8);
  assert.equal(sniffImageMime(webp), 'image/webp');
  assert.equal(sniffImageMime(new Uint8Array([0x42, 0x4d, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])), 'image/bmp');
  assert.equal(sniffImageMime(new TextEncoder().encode('RIFFxxxxAVI ')), null);
  assert.equal(sniffImageMime(new Uint8Array([0x42, 0x4d])), null);
  assert.equal(sniffImageMime(null), null);
});

test('detectFileKind 识别 PDF（允许头部前有少量垃圾字节）与空文件', () => {
  const pdf = new TextEncoder().encode('junk\n%PDF-1.7\nrest');
  assert.deepEqual(detectFileKind(pdf, { name: 'a.bin' }), { kind: 'pdf' });
  // 超过前 1024 字节才出现 %PDF- 的不算
  const late = new Uint8Array(1100);
  late.set(new TextEncoder().encode('%PDF-1.4'), 1050);
  assert.equal(detectFileKind(late, { name: 'a.pdf' }).kind, 'pdf'); // 扩展名兜底，由 PDF.js 判定有效性
  assert.deepEqual(detectFileKind(new Uint8Array(0), { name: 'a.pdf' }), { kind: null, reason: 'empty' });
});

test('detectFileKind 处理图片魔数、扩展名与不支持类型', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  assert.deepEqual(detectFileKind(png, { name: 'photo.bin' }), { kind: 'image', mime: 'image/png' });
  assert.deepEqual(detectFileKind(png, { name: 'photo.png', type: 'image/png' }), { kind: 'image', mime: 'image/png' });

  // 文件头损坏但扩展名/类型声称是支持格式：仍按图片处理，交给解码阶段给「解码失败」
  assert.deepEqual(detectFileKind(new Uint8Array([1, 2, 3]), { name: 'bad.png' }), { kind: 'image', mime: 'image/png' });
  assert.deepEqual(detectFileKind(new Uint8Array([1, 2, 3]), { name: 'bad', type: 'image/jpeg' }), { kind: 'image', mime: 'image/jpeg' });

  // 不支持的图片格式（SVG/TIFF 等）与不支持的文件类型
  assert.deepEqual(
    detectFileKind(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), { name: 'a.svg', type: 'image/svg+xml' }),
    { kind: null, reason: 'unsupported-image' },
  );
  assert.deepEqual(
    detectFileKind(new TextEncoder().encode('hello world'), { name: 'a.txt', type: 'text/plain' }),
    { kind: null, reason: 'unsupported' },
  );
});

test('normalizeRotation 归一化到 0/90/180/270', () => {
  assert.equal(normalizeRotation(0), 0);
  assert.equal(normalizeRotation(90), 90);
  assert.equal(normalizeRotation(180), 180);
  assert.equal(normalizeRotation(270), 270);
  assert.equal(normalizeRotation(360), 0);
  assert.equal(normalizeRotation(450), 90);
  assert.equal(normalizeRotation(-90), 270);
  assert.equal(normalizeRotation(-450), 270);
  assert.equal(normalizeRotation('90'), 90);
  assert.equal(normalizeRotation(undefined), 0);
  assert.equal(normalizeRotation(NaN), 0);
});

test('毫米左上角坐标转换为 PDF pt 左下角坐标', () => {
  const rect = mmRectToPdfRect({ x: 10, y: 20, width: 100, height: 50 }, 297);
  assert.ok(Math.abs(rect.x - 10 * MM_TO_PT) < 1e-9);
  assert.ok(Math.abs(rect.y - (297 - 20 - 50) * MM_TO_PT) < 1e-9);
  assert.ok(Math.abs(rect.width - 100 * MM_TO_PT) < 1e-9);
  assert.ok(Math.abs(rect.height - 50 * MM_TO_PT) < 1e-9);
  // 整页铺满时上下翻转后应贴合 [0, paperHeight]
  const full = mmRectToPdfRect({ x: 0, y: 0, width: 210, height: 297 }, 297);
  assert.ok(Math.abs(full.y) < 1e-9);
  assert.ok(Math.abs(full.y + full.height - 297 * MM_TO_PT) < 1e-9);
  assert.throws(() => mmRectToPdfRect({ x: 0, y: 0, width: 0, height: 10 }, 297), /尺寸无效/);
  assert.throws(() => mmRectToPdfRect({ x: 0, y: 0, width: 10, height: 10 }, 0), /纸张高度无效/);
});

/** 模拟 pdf-lib drawPage 的变换：translate(x,y) · rotateCCW(deg) · scale(xScale,yScale)
 *  矩阵作用于点时为 T·R·S·p，即先缩放、再旋转、最后平移。 */
function applyDrawTransform(transform, u, v) {
  const rad = (transform.rotate * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = u * transform.xScale;
  const sy = v * transform.yScale;
  return {
    x: transform.x + sx * cos - sy * sin,
    y: transform.y + sx * sin + sy * cos,
  };
}

test('computeDrawTransform 不旋转时直接等比映射到目标矩形', () => {
  const rect = { x: 10, y: 20, width: 100, height: 50 };
  const t = computeDrawTransform(rect, 200, 100, 0);
  assert.equal(t.rotate, 0);
  assert.ok(Math.abs(t.x - 10) < 1e-9);
  assert.ok(Math.abs(t.y - 20) < 1e-9);
  assert.ok(Math.abs(t.xScale - 0.5) < 1e-9);
  assert.ok(Math.abs(t.yScale - 0.5) < 1e-9);
  const bl = applyDrawTransform(t, 0, 0);
  const tr = applyDrawTransform(t, 200, 100);
  assert.ok(Math.abs(bl.x - 10) < 1e-9 && Math.abs(bl.y - 20) < 1e-9);
  assert.ok(Math.abs(tr.x - 110) < 1e-9 && Math.abs(tr.y - 70) < 1e-9);
});

test('computeDrawTransform 旋转 90/180/270 后四个角恰好落在目标矩形内且方向正确', () => {
  // 源页面 200×100（未旋转），pdf-lib drawPage 的矩阵作用于点为 T·R·S。
  // 90°/270° 时显示尺寸 100×200（目标矩形 60×120 等比）；180° 时显示尺寸仍 200×100（目标 120×60 等比）。
  const cases = [
    {
      rotation: 90,
      rect: { x: 10, y: 20, width: 60, height: 120 },
      expected: { rotate: 270, bl: { x: 10, y: 140 }, tr: { x: 70, y: 20 } },
    },
    {
      rotation: 180,
      rect: { x: 10, y: 20, width: 120, height: 60 },
      expected: { rotate: 180, bl: { x: 130, y: 80 }, tr: { x: 10, y: 20 } },
    },
    {
      rotation: 270,
      rect: { x: 10, y: 20, width: 60, height: 120 },
      expected: { rotate: 90, bl: { x: 70, y: 20 }, tr: { x: 10, y: 140 } },
    },
  ];
  for (const { rotation, rect, expected } of cases) {
    const t = computeDrawTransform(rect, 200, 100, rotation);
    assert.equal(t.rotate, expected.rotate, `rotation=${rotation} 的补偿角`);
    assert.ok(Math.abs(Math.abs(t.xScale) - Math.abs(t.yScale)) < 1e-9, `rotation=${rotation} 应等比缩放`);
    const cornerBL = applyDrawTransform(t, 0, 0);
    const cornerTR = applyDrawTransform(t, 200, 100);
    const cornerTL = applyDrawTransform(t, 0, 100);
    const cornerBR = applyDrawTransform(t, 200, 0);
    for (const corner of [cornerBL, cornerTR, cornerTL, cornerBR]) {
      assert.ok(corner.x >= rect.x - 1e-9 && corner.x <= rect.x + rect.width + 1e-9, `rotation=${rotation} x 落在目标矩形内`);
      assert.ok(corner.y >= rect.y - 1e-9 && corner.y <= rect.y + rect.height + 1e-9, `rotation=${rotation} y 落在目标矩形内`);
    }
    assert.ok(
      Math.abs(cornerBL.x - expected.bl.x) < 1e-9 && Math.abs(cornerBL.y - expected.bl.y) < 1e-9,
      `rotation=${rotation} 源左下角落点`,
    );
    assert.ok(
      Math.abs(cornerTR.x - expected.tr.x) < 1e-9 && Math.abs(cornerTR.y - expected.tr.y) < 1e-9,
      `rotation=${rotation} 源右上角落点`,
    );
  }
});

test('computeDrawTransform /Rotate 90 时源左上角转到目标右上角（与 PDF.js 预览同向）', () => {
  const rect = { x: 0, y: 0, width: 200, height: 300 };
  // 源页面 300 宽 × 200 高（未旋转），/Rotate 90（顺时针）后显示 200×300，目标 200×300 等比
  const t = computeDrawTransform(rect, 300, 200, 90);
  // 源左上角 (0, 200) 在顺时针旋转后应位于显示页右上角 (200, 300)
  const sourceTopLeft = applyDrawTransform(t, 0, 200);
  assert.ok(Math.abs(sourceTopLeft.x - 200) < 1e-9);
  assert.ok(Math.abs(sourceTopLeft.y - 300) < 1e-9);
  // 源左下角 (0,0) → 显示页左上角 (0,300)
  const sourceBottomLeft = applyDrawTransform(t, 0, 0);
  assert.ok(Math.abs(sourceBottomLeft.x - 0) < 1e-9);
  assert.ok(Math.abs(sourceBottomLeft.y - 300) < 1e-9);
  // 源右下角 (300,0) → 显示页左下角 (0,0)
  const sourceBottomRight = applyDrawTransform(t, 300, 0);
  assert.ok(Math.abs(sourceBottomRight.x - 0) < 1e-9);
  assert.ok(Math.abs(sourceBottomRight.y - 0) < 1e-9);
});

test('computeDrawTransform 拒绝非法尺寸', () => {
  assert.throws(() => computeDrawTransform({ x: 0, y: 0, width: 10, height: 10 }, 0, 10, 0), /源页面尺寸无效/);
  assert.throws(() => computeDrawTransform({ x: 0, y: 0, width: 0, height: 10 }, 10, 10, 0), /目标排版尺寸无效/);
});

test('describePdfError 把 PDF.js 错误映射为中文可读信息', () => {
  const encrypted = describePdfError({ name: 'PasswordException' }, '加密.pdf', '读取');
  assert.ok(encrypted instanceof Error);
  assert.match(encrypted.message, /「加密\.pdf」已加密，需要密码，无法读取/);

  const invalid = describePdfError({ name: 'InvalidPDFException' }, '坏.pdf', '读取');
  assert.match(invalid.message, /「坏\.pdf」不是有效的 PDF 文件或已损坏，无法读取/);

  const format = describePdfError({ name: 'FormatError' }, '坏2.pdf', '读取');
  assert.match(format.message, /不是有效的 PDF 文件或已损坏/);

  const other = describePdfError(new Error('boom'), 'x.pdf', '预览');
  assert.match(other.message, /「x\.pdf」PDF 预览失败：boom/);
});

test('loadDocument：空文件、不支持类型、空参数都抛出中文可读 Error', async () => {
  await assert.rejects(() => loadDocument(fakeFile([], '空.pdf', 'application/pdf'), 'e1'), (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /「空\.pdf」是空文件，无法读取/);
    return true;
  });
  await assert.rejects(() => loadDocument(fakeFile(new TextEncoder().encode('hello'), '笔记.txt', 'text/plain'), 'e2'), /不支持文件「笔记\.txt」的类型/);
  await assert.rejects(
    () => loadDocument(fakeFile(new TextEncoder().encode('<svg/>'), '图.svg', 'image/svg+xml'), 'e3'),
    /不支持图片「图\.svg」的格式，仅支持 PNG、JPEG、WebP、GIF、BMP/,
  );
  await assert.rejects(() => loadDocument(null, 'e4'), /没有可读取的文件/);
  await assert.rejects(() => loadDocument({ name: '坏.pdf', async arrayBuffer() { throw new Error('磁盘错误'); } }, 'e5'), /「坏\.pdf」读取失败/);
});

test('renderPagePreview：未加载或非法的文档给出中文错误', async () => {
  await assert.rejects(() => renderPagePreview({ id: 'nope', name: '幽灵.pdf', kind: 'pdf', pages: [] }, 0), /尚未加载或已被移除/);
  await assert.rejects(() => renderPagePreview(null, 0), /尚未加载或已被移除/);
});

test('buildOutputPdf：空队列、非法页面尺寸、未加载文档都抛出中文 Error', async () => {
  await assert.rejects(() => buildOutputPdf([], {}), /打印队列为空/);
  await assert.rejects(() => buildOutputPdf(null, {}), /打印队列为空/);

  const ghost = { id: 'ghost-1', name: '幽灵.pdf', kind: 'pdf', pages: [{ width: 100, height: 100 }] };
  await assert.rejects(() => buildOutputPdf([ghost], {}), /「幽灵\.pdf」的数据已不在内存中/);

  const badPage = { id: 'bad-1', name: '坏页.pdf', kind: 'pdf', pages: [{ width: 0, height: 10 }] };
  await assert.rejects(() => buildOutputPdf([badPage], {}), /「坏页\.pdf」第 1 页尺寸无效/);
});

test('disposeDocument 对未知/空文档幂等且不抛错', async () => {
  await disposeDocument(null);
  await disposeDocument(undefined);
  await disposeDocument({ id: 'never-loaded', name: 'x.pdf', kind: 'pdf', pages: [] });
});