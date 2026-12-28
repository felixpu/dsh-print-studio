/**
 * 批量打印浏览器端引擎。
 *
 * 对外契约（docs/ENGINE-CONTRACT.md）：
 * - loadDocument(file, id)
 * - renderPagePreview(doc, pageIndex, maxEdge = 1400)
 * - buildOutputPdf(docs, settings, onProgress)
 * - disposeDocument(doc)
 *
 * 额外具名导出是给单元测试使用的纯函数，UI 不需要依赖它们。
 *
 * 设计要点：
 * - 原件字节只保存在本模块状态表里（WeakMap + id Map），任何库拿到的都是副本：
 *   PDF.js 会转移（detach）传入的 ArrayBuffer，因此预览/解析永远传 `bytes.slice()`。
 * - PDF 预览 worker 源码在构建时通过 esbuild define 注入为
 *   `__PDFJS_WORKER_SOURCE__`，运行期转成 Blob URL 交给 PDF.js，不依赖额外运行时文件或网络。
 * - 输出 PDF 用 pdf-lib 嵌入原始 PDF 页面为 Form XObject（保留矢量），
 *   页面旋转、CropBox 偏移都在绘制变换里补偿。
 */

import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, degrees } from 'pdf-lib';

import { buildSheets, MM_TO_PT } from '../shared/layout.js';

/** 构建时由 scripts/build.mjs 通过 esbuild define 替换为 PDF.js worker 源码字符串。 */
const WORKER_SOURCE = typeof __PDFJS_WORKER_SOURCE__ === 'string' ? __PDFJS_WORKER_SOURCE__ : '';

// 单张纸最多 6×6=36 格，界面可能同屏展示同一 PDF 的 36 页预览；
// 上限留足余量，避免 LRU 淘汰时 revoke 掉仍在屏幕上的 object URL。
const MAX_PREVIEW_CACHE = 64;
const MAX_PREVIEW_EDGE = 4096;

/* ------------------------------------------------------------------ */
/* 错误                                                                */
/* ------------------------------------------------------------------ */

function engineError(message) {
  const error = new Error(message);
  error.name = 'PrintStudioError';
  error.isPrintStudioError = true;
  return error;
}

function isEngineError(error) {
  return !!(error && error.isPrintStudioError);
}

function errorText(error) {
  if (!error) return '未知错误';
  if (typeof error === 'string') return error;
  return String(error.message || error);
}

/* ------------------------------------------------------------------ */
/* 文件类型嗅探（纯函数）                                              */
/* ------------------------------------------------------------------ */

const IMAGE_EXT_MIMES = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  dib: 'image/bmp',
});

const SUPPORTED_IMAGE_MIMES = new Set(Object.values(IMAGE_EXT_MIMES));

function hasBytes(bytes, signature, offset = 0) {
  if (!bytes || bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

/** 只根据文件头判断图片格式；无法识别返回 null。 */
export function sniffImageMime(bytes) {
  if (!bytes || bytes.length < 2) return null;
  if (hasBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (hasBytes(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (hasBytes(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (hasBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && hasBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (hasBytes(bytes, [0x42, 0x4d]) && bytes.length >= 14) return 'image/bmp';
  return null;
}

function looksLikePdf(bytes) {
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i += 1) {
    if (
      bytes[i] === 0x25
      && bytes[i + 1] === 0x50
      && bytes[i + 2] === 0x44
      && bytes[i + 3] === 0x46
      && bytes[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

export function fileNameOf(file) {
  const raw = file && typeof file.name === 'string' ? file.name.trim() : '';
  return raw || '未命名文件';
}

function extensionOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(name || '');
  return match ? match[1].toLowerCase() : '';
}

/**
 * 判定文件类型。
 * 返回 { kind: 'pdf' } | { kind: 'image', mime } | { kind: null, reason }。
 * reason: 'empty' | 'unsupported-image' | 'unsupported'。
 */
export function detectFileKind(bytes, file = {}) {
  if (!bytes || bytes.length === 0) return { kind: null, reason: 'empty' };
  if (looksLikePdf(bytes)) return { kind: 'pdf' };

  const sniffed = sniffImageMime(bytes);
  if (sniffed) return { kind: 'image', mime: sniffed };

  const type = typeof file.type === 'string' ? file.type.toLowerCase().trim() : '';
  const extension = extensionOf(fileNameOf(file));
  if (type === 'application/pdf' || extension === 'pdf') return { kind: 'pdf' };

  const extMime = IMAGE_EXT_MIMES[extension];
  if (extMime) return { kind: 'image', mime: extMime };
  if (SUPPORTED_IMAGE_MIMES.has(type)) return { kind: 'image', mime: type };
  if (type.startsWith('image/')) return { kind: null, reason: 'unsupported-image' };
  return { kind: null, reason: 'unsupported' };
}

/* ------------------------------------------------------------------ */
/* 排版坐标与旋转（纯函数）                                            */
/* ------------------------------------------------------------------ */

/** PDF 的 /Rotate 归一化到 0/90/180/270（顺时针角度）。 */
export function normalizeRotation(angle) {
  const value = Number(angle);
  if (!Number.isFinite(value)) return 0;
  const quarter = Math.round(value / 90) % 4;
  return ((quarter + 4) % 4) * 90;
}

/**
 * layout.js 给的 placed 是毫米、左上角原点；转换成 PDF pt、左下角原点。
 */
export function mmRectToPdfRect(placed, paperHeightMm) {
  if (!(paperHeightMm > 0)) throw engineError('纸张高度无效，无法转换排版坐标');
  if (!placed || !(placed.width > 0) || !(placed.height > 0)) {
    throw engineError('排版尺寸无效，无法写入 PDF');
  }
  return {
    x: placed.x * MM_TO_PT,
    y: (paperHeightMm - placed.y - placed.height) * MM_TO_PT,
    width: placed.width * MM_TO_PT,
    height: placed.height * MM_TO_PT,
  };
}

/**
 * 计算 pdf-lib drawPage 需要的变换参数。
 *
 * rect 是目标矩形（PDF pt、左下角原点）；sourceWidth/sourceHeight 是源页面未旋转时的
 * 包围盒宽高（源用户空间单位）；sourceRotation 是源 PDF 的 /Rotate（顺时针角度）。
 *
 * 返回 { x, y, xScale, yScale, rotate }，供
 * `page.drawPage(embedded, { x, y, xScale, yScale, rotate: degrees(rotate) })` 使用。
 *
 * 推导：drawPage 生成的变换是 translate(x,y) · rotateCCW(rotate) · scale(xScale,yScale)。
 * pdf-lib 的 embedPage 不会应用页面 /Rotate，因此这里用逆时针旋转补偿：
 * /Rotate 90（顺时针 90°）= PDF 逆时针旋转 270°，并相应平移原点，让内容恰好落在 rect 内。
 */
export function computeDrawTransform(rect, sourceWidth, sourceHeight, sourceRotation) {
  if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
    throw engineError('源页面尺寸无效，无法嵌入 PDF');
  }
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) {
    throw engineError('目标排版尺寸无效，无法嵌入 PDF');
  }
  const quarter = normalizeRotation(sourceRotation) / 90;
  const swapped = quarter === 1 || quarter === 3;
  const rotate = ((4 - quarter) % 4) * 90;
  let x = rect.x;
  let y = rect.y;
  if (rotate === 90) {
    x = rect.x + rect.width;
    y = rect.y;
  } else if (rotate === 180) {
    x = rect.x + rect.width;
    y = rect.y + rect.height;
  } else if (rotate === 270) {
    x = rect.x;
    y = rect.y + rect.height;
  }
  // drawPage 的算子顺序是 translate → rotate → scale（矩阵 T·R·S，缩放先作用于源坐标）。
  // 因此 90°/270° 时：xScale 控制旋转后的纵向长度（目标高 / 源宽），
  // yScale 控制旋转后的横向长度（目标宽 / 源高）。
  const xScale = swapped ? rect.height / sourceWidth : rect.width / sourceWidth;
  const yScale = swapped ? rect.width / sourceHeight : rect.height / sourceHeight;
  return {
    x,
    y,
    xScale,
    yScale,
    rotate,
  };
}

/* ------------------------------------------------------------------ */
/* 文档状态表                                                          */
/* ------------------------------------------------------------------ */

const statesByDoc = new WeakMap();
const statesById = new Map();
let autoIdCounter = 0;

function rememberState(doc, state) {
  statesByDoc.set(doc, state);
  if (doc.id !== undefined && doc.id !== null) statesById.set(String(doc.id), state);
}

function lookupState(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const direct = statesByDoc.get(doc);
  if (direct && !direct.disposed) return direct;
  if (direct) statesByDoc.delete(doc);
  const id = doc.id;
  if (id !== undefined && id !== null) {
    const byId = statesById.get(String(id));
    if (byId && !byId.disposed) return byId;
  }
  return null;
}

function createState(doc, fields) {
  return {
    id: doc.id,
    name: doc.name,
    kind: doc.kind,
    bytes: fields.bytes,
    mime: fields.mime || 'application/octet-stream',
    pdfMeta: fields.pdfMeta || null,
    previews: new Map(),
    inflight: new Map(),
    urls: new Set(),
    pdfSession: null,
    disposed: false,
  };
}

/* ------------------------------------------------------------------ */
/* 浏览器端辅助                                                        */
/* ------------------------------------------------------------------ */

function safeRevoke(url) {
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch {
    /* 忽略释放失败 */
  }
}

function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const binary = atob(dataUrl.slice(comma + 1));
  const mime = /^data:([^;]+)/.exec(header);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return new Blob([out], { type: mime ? mime[1] : 'application/octet-stream' });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('浏览器无法编码图片'));
        },
        type,
        quality,
      );
      return;
    }
    try {
      resolve(dataUrlToBlob(canvas.toDataURL(type, quality)));
    } catch (error) {
      reject(error);
    }
  });
}

function decodeError(name) {
  return engineError(`图片「${name}」解码失败，文件可能已损坏或格式不受支持`);
}

/** 用 HTMLImageElement 解码（与 <img> 使用同一解码器，保证能显示）。 */
async function loadImageElement(bytes, mime, name) {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    throw engineError('当前环境不支持图片解码');
  }
  let url;
  try {
    url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch (error) {
    throw decodeError(name);
  }
  const image = new Image();
  image.decoding = 'async';
  try {
    if (typeof image.decode === 'function') {
      image.src = url;
      await image.decode();
    } else {
      await new Promise((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('decode error'));
        image.src = url;
      });
    }
    if (!(image.naturalWidth > 0) || !(image.naturalHeight > 0)) throw new Error('empty image size');
    return {
      image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      revoke: () => safeRevoke(url),
    };
  } catch (error) {
    safeRevoke(url);
    throw decodeError(name);
  }
}

/** 读取图片自然宽高（不保留解码结果，避免长期占用解码内存）。 */
async function readImageSize(bytes, mime, name) {
  const loaded = await loadImageElement(bytes, mime, name);
  const { width, height } = loaded;
  loaded.revoke();
  return { width, height };
}

/* ------------------------------------------------------------------ */
/* PDF.js worker 与预览                                                */
/* ------------------------------------------------------------------ */

let pdfWorkerBlobUrl = null;

function ensurePdfWorker() {
  if (pdfWorkerBlobUrl) return;
  if (
    typeof Worker === 'undefined'
    || typeof Blob === 'undefined'
    || typeof URL === 'undefined'
    || typeof URL.createObjectURL !== 'function'
  ) {
    throw engineError('当前环境不支持 PDF 预览所需的 Web Worker');
  }
  if (typeof WORKER_SOURCE !== 'string' || WORKER_SOURCE.length < 1000) {
    throw engineError('PDF 预览组件未正确打包（缺少 worker 源码），请重新构建插件');
  }
  const blob = new Blob([WORKER_SOURCE], { type: 'text/javascript' });
  pdfWorkerBlobUrl = URL.createObjectURL(blob);
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerBlobUrl;
}

export function describePdfError(error, name, action) {
  const code = error && error.name;
  if (code === 'PasswordException') {
    return engineError(`「${name}」已加密，需要密码，无法${action}`);
  }
  if (code === 'InvalidPDFException' || code === 'FormatError' || code === 'MissingPDFException') {
    return engineError(`「${name}」不是有效的 PDF 文件或已损坏，无法${action}`);
  }
  return engineError(`「${name}」PDF ${action}失败：${errorText(error)}`);
}

/** 读取 PDF 页数与每页宽高（pt，已含 /Rotate、CropBox 与 UserUnit）。 */
async function readPdfPages(bytes, name) {
  ensurePdfWorker();
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
  try {
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;
    if (!(pageCount > 0)) throw engineError(`「${name}」中没有可打印的页面`);
    const pages = [];
    const meta = [];
    for (let i = 1; i <= pageCount; i += 1) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const width = viewport.width;
      const height = viewport.height;
      if (!(width > 0) || !(height > 0)) {
        throw engineError(`「${name}」第 ${i} 页尺寸无效，无法读取`);
      }
      const view = Array.isArray(page.view) && page.view.length === 4
        ? page.view.map((value) => Number(value))
        : [0, 0, width, height];
      pages.push({ width, height });
      meta.push({
        view,
        rotation: normalizeRotation(page.rotate),
        width,
        height,
      });
    }
    return { pages, meta };
  } catch (error) {
    if (isEngineError(error)) throw error;
    throw describePdfError(error, name, '读取');
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      /* worker 已终止时忽略 */
    }
  }
}

async function getPdfSession(state) {
  if (state.disposed) throw engineError(`「${state.name}」已被移除，无法预览`);
  if (state.pdfSession) return state.pdfSession;
  ensurePdfWorker();
  const promise = (async () => {
    const loadingTask = pdfjsLib.getDocument({ data: state.bytes.slice(), isEvalSupported: false });
    try {
      const pdf = await loadingTask.promise;
      return { loadingTask, pdf };
    } catch (error) {
      try {
        await loadingTask.destroy();
      } catch {
        /* ignore */
      }
      throw describePdfError(error, state.name, '预览');
    }
  })();
  state.pdfSession = promise;
  promise.catch(() => {
    if (state.pdfSession === promise) state.pdfSession = null;
  });
  const session = await promise;
  if (state.disposed) {
    try {
      await session.loadingTask.destroy();
    } catch {
      /* ignore */
    }
    if (state.pdfSession === promise) state.pdfSession = null;
    throw engineError(`「${state.name}」已被移除，无法预览`);
  }
  return session;
}

async function renderPdfPreview(state, pageIndex, limit) {
  if (typeof document === 'undefined') throw engineError('当前环境不支持 PDF 预览');
  const session = await getPdfSession(state);
  if (!session.pdf || session.pdf.destroyed) throw engineError(`「${state.name}」预览会话已关闭，请重试`);
  const page = await session.pdf.getPage(pageIndex + 1);
  const base = page.getViewport({ scale: 1 });
  const longest = Math.max(base.width, base.height);
  if (!(longest > 0)) throw engineError(`「${state.name}」第 ${pageIndex + 1} 页尺寸无效`);
  const viewport = page.getViewport({ scale: limit / longest });
  const width = Math.max(1, Math.round(viewport.width));
  const height = Math.max(1, Math.round(viewport.height));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('浏览器无法创建预览画布');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  return URL.createObjectURL(blob);
}

async function renderImagePreview(state, pageIndex, limit) {
  if (pageIndex !== 0) {
    throw engineError(`「${state.name}」只有一张图片，第 ${pageIndex + 1} 页不存在`);
  }
  const loaded = await loadImageElement(state.bytes, state.mime, state.name);
  try {
    const longest = Math.max(loaded.width, loaded.height);
    if (longest <= limit) {
      return URL.createObjectURL(new Blob([state.bytes], { type: state.mime }));
    }
    const ratio = limit / longest;
    const canvasWidth = Math.max(1, Math.round(loaded.width * ratio));
    const canvasHeight = Math.max(1, Math.round(loaded.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器无法创建预览画布');
    context.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high';
    context.drawImage(loaded.image, 0, 0, canvasWidth, canvasHeight);
    const type = state.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await canvasToBlob(canvas, type, 0.9);
    return URL.createObjectURL(blob);
  } finally {
    loaded.revoke();
  }
}

/**
 * 判断缓存里的 object URL 是否仍然可读。
 * 界面在 onError 重试时可能先 revoke 掉引擎返回的 URL；此时 fetch 会 reject，
 * 引擎必须重新渲染而不是把已失效的 URL 再交出去。
 * 若运行环境没有 fetch 或被 CSP 拦截，退回「视为存活」以免影响主流程。
 */
async function previewUrlAlive(url) {
  if (typeof fetch !== 'function') return true;
  try {
    const response = await fetch(url);
    try {
      if (response.body && typeof response.body.cancel === 'function') await response.body.cancel();
    } catch {
      /* ignore */
    }
    return !!response.ok;
  } catch {
    return false;
  }
}

function cachePreview(state, key, url) {
  if (state.disposed) {
    if (state.urls.delete(url)) safeRevoke(url);
    throw engineError(`「${state.name}」已被移除，无法预览`);
  }
  state.urls.add(url);
  state.previews.delete(key);
  state.previews.set(key, url);
  while (state.previews.size > MAX_PREVIEW_CACHE) {
    const oldestKey = state.previews.keys().next().value;
    const oldestUrl = state.previews.get(oldestKey);
    state.previews.delete(oldestKey);
    if (state.urls.delete(oldestUrl)) safeRevoke(oldestUrl);
  }
  return url;
}

/* ------------------------------------------------------------------ */
/* 对外 API：加载 / 预览 / 释放                                        */
/* ------------------------------------------------------------------ */

/**
 * 读取一个文件并解析元数据。
 * @param {{ name?: string, size?: number, type?: string, arrayBuffer(): Promise<ArrayBuffer> }} file
 * @param {string} [id]
 * @returns {Promise<{ id: string, name: string, kind: 'pdf' | 'image', size: number, pages: Array<{ width: number, height: number }> }>}
 */
export async function loadDocument(file, id) {
  const name = fileNameOf(file);
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw engineError('没有可读取的文件');
  }
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    throw engineError(`「${name}」读取失败：${errorText(error)}`);
  }
  if (bytes.byteLength === 0) throw engineError(`「${name}」是空文件，无法读取`);

  const info = detectFileKind(bytes, file);
  if (!info.kind) {
    if (info.reason === 'empty') throw engineError(`「${name}」是空文件，无法读取`);
    if (info.reason === 'unsupported-image') {
      throw engineError(`不支持图片「${name}」的格式，仅支持 PNG、JPEG、WebP、GIF、BMP 图片`);
    }
    throw engineError(`不支持文件「${name}」的类型，仅支持 PDF 与 PNG、JPEG、WebP、GIF、BMP 图片`);
  }

  const docId = id !== undefined && id !== null && id !== ''
    ? id
    : `doc-${Date.now().toString(36)}-${(autoIdCounter += 1)}`;
  const size = typeof file.size === 'number' && file.size >= 0 ? file.size : bytes.byteLength;

  if (info.kind === 'pdf') {
    const { pages, meta } = await readPdfPages(bytes, name);
    const doc = { id: docId, name, kind: 'pdf', size, pages };
    rememberState(doc, createState(doc, { bytes, mime: 'application/pdf', pdfMeta: meta }));
    return doc;
  }

  const { width, height } = await readImageSize(bytes, info.mime, name);
  const doc = {
    id: docId,
    name,
    kind: 'image',
    size,
    pages: [{ width, height }],
  };
  rememberState(doc, createState(doc, { bytes, mime: info.mime }));
  return doc;
}

/**
 * 返回可在 <img> 中显示的预览地址（object URL）。同一 (页, maxEdge) 会命中缓存。
 */
export async function renderPagePreview(doc, pageIndex, maxEdge = 1400) {
  const name = (doc && doc.name) || '未命名文件';
  const state = lookupState(doc);
  if (!state) throw engineError(`「${name}」尚未加载或已被移除，请重新添加文件后再预览`);
  const index = Number(pageIndex);
  const totalPages = doc && Array.isArray(doc.pages) ? doc.pages.length : 0;
  if (!Number.isInteger(index) || index < 0 || index >= totalPages) {
    throw engineError(`「${name}」第 ${Number.isFinite(index) ? index + 1 : ''} 页不存在，无法预览`);
  }
  const requested = Number(maxEdge);
  const limit = Number.isFinite(requested) && requested > 0
    ? Math.min(Math.round(requested), MAX_PREVIEW_EDGE)
    : 1400;
  const key = `${index}:${limit}`;
  if (state.previews.has(key)) {
    const cached = state.previews.get(key);
    if (await previewUrlAlive(cached)) {
      if (state.previews.get(key) === cached) {
        state.previews.delete(key);
        state.previews.set(key, cached);
      }
      return cached;
    }
    // 已被外部 revoke（例如界面 onError 重试前主动释放）：丢弃缓存并重新渲染。
    if (state.previews.get(key) === cached) state.previews.delete(key);
    if (state.urls.delete(cached)) safeRevoke(cached);
  }
  if (state.inflight.has(key)) return state.inflight.get(key);

  const promise = (async () => {
    try {
      let url;
      if (state.kind === 'pdf') url = await renderPdfPreview(state, index, limit);
      else if (state.kind === 'image') url = await renderImagePreview(state, index, limit);
      else throw engineError(`「${name}」类型不受支持，无法预览`);
      return cachePreview(state, key, url);
    } catch (error) {
      if (isEngineError(error)) throw error;
      throw engineError(`「${name}」第 ${index + 1} 页预览生成失败：${errorText(error)}`);
    } finally {
      if (state.inflight.get(key) === promise) state.inflight.delete(key);
    }
  })();
  state.inflight.set(key, promise);
  return promise;
}

/** 释放某文档占用的缓存、object URL 与 PDF.js worker 会话。可重复调用。 */
export async function disposeDocument(doc) {
  if (!doc) return;
  const state = lookupState(doc);
  if (!state) return;
  state.disposed = true;
  statesByDoc.delete(doc);
  if (state.id !== undefined && state.id !== null) {
    const key = String(state.id);
    if (statesById.get(key) === state) statesById.delete(key);
  }
  for (const url of state.urls) safeRevoke(url);
  state.urls.clear();
  state.previews.clear();
  state.inflight.clear();
  const session = state.pdfSession;
  state.pdfSession = null;
  if (session) {
    try {
      const opened = await Promise.resolve(session).catch(() => null);
      if (opened && opened.loadingTask) {
        try {
          await opened.loadingTask.destroy();
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* pdf-lib 输出                                                        */
/* ------------------------------------------------------------------ */

function isBlankPdfPage(srcPage) {
  try {
    const node = srcPage.node;
    const contents = typeof node.Contents === 'function' ? node.Contents() : undefined;
    return contents === undefined || contents === null;
  } catch {
    return false;
  }
}

async function loadOutputPdfSource(state, outDoc) {
  let srcDoc;
  try {
    srcDoc = await PDFDocument.load(state.bytes.slice(), { updateMetadata: false });
  } catch (error) {
    const text = errorText(error);
    if (error && (error.name === 'EncryptedPDFError' || /encrypt/i.test(text))) {
      throw engineError(`「${state.name}」已加密，无法写入拼版 PDF（请先解除加密再生成）`);
    }
    throw engineError(`「${state.name}」PDF 解析失败，文件可能已损坏，无法写入拼版 PDF`);
  }
  if (!outDoc) throw engineError('拼版 PDF 文档尚未创建');
  return { state, srcDoc, pages: new Map() };
}

async function embedPdfPage(source, pageIndex, outDoc) {
  if (source.pages.has(pageIndex)) return source.pages.get(pageIndex);
  const state = source.state;
  const meta = state.pdfMeta && state.pdfMeta[pageIndex];
  if (!meta) {
    throw engineError(`「${state.name}」第 ${pageIndex + 1} 页缺少页面信息，无法生成拼版 PDF`);
  }
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= source.srcDoc.getPageCount()) {
    throw engineError(`「${state.name}」第 ${pageIndex + 1} 页不存在，无法生成拼版 PDF`);
  }
  const [x0, y0, x1, y1] = meta.view;
  const viewWidth = x1 - x0;
  const viewHeight = y1 - y0;
  if (!(viewWidth > 0) || !(viewHeight > 0)) {
    throw engineError(`「${state.name}」第 ${pageIndex + 1} 页尺寸无效，无法生成拼版 PDF`);
  }
  let entry;
  try {
    if (isBlankPdfPage(source.srcDoc.getPage(pageIndex))) {
      entry = { blank: true, width: viewWidth, height: viewHeight, rotation: meta.rotation };
    } else {
      const srcPage = source.srcDoc.getPage(pageIndex);
      const embedded = await outDoc.embedPage(srcPage, {
        left: x0,
        bottom: y0,
        right: x1,
        top: y1,
      });
      entry = {
        blank: false,
        embedded,
        width: viewWidth,
        height: viewHeight,
        rotation: meta.rotation,
      };
    }
  } catch (error) {
    if (isEngineError(error)) throw error;
    throw engineError(`「${state.name}」第 ${pageIndex + 1} 页嵌入失败，无法生成拼版 PDF：${errorText(error)}`);
  }
  source.pages.set(pageIndex, entry);
  return entry;
}

async function rasterizeImageToPng(state) {
  if (typeof document === 'undefined') throw engineError('当前环境不支持图片转换');
  const loaded = await loadImageElement(state.bytes, state.mime, state.name);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = loaded.width;
    canvas.height = loaded.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器无法创建图片转换画布');
    context.drawImage(loaded.image, 0, 0, loaded.width, loaded.height);
    const blob = await canvasToBlob(canvas, 'image/png');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    loaded.revoke();
  }
}

async function embedImageForOutput(state, outDoc) {
  const name = state.name;
  const convertAndEmbed = async () => {
    const pngBytes = await rasterizeImageToPng(state);
    return outDoc.embedPng(pngBytes);
  };
  try {
    if (state.mime === 'image/png') {
      try {
        return await outDoc.embedPng(state.bytes.slice());
      } catch {
        return await convertAndEmbed();
      }
    }
    if (state.mime === 'image/jpeg') {
      try {
        return await outDoc.embedJpg(state.bytes.slice());
      } catch {
        return await convertAndEmbed();
      }
    }
    return await convertAndEmbed();
  } catch (error) {
    if (isEngineError(error)) throw error;
    throw engineError(`「${name}」图片处理失败，无法写入拼版 PDF：${errorText(error)}`);
  }
}

/**
 * 用 buildSheets 的排版结果生成拼版 PDF。
 *
 * @param {Array} docs 队列顺序的文档对象（loadDocument 的返回值）
 * @param {object} settings 版式设置
 * @param {(progress: { done: number, total: number }) => void} [onProgress]
 *        total = 输出张数（buildSheets().pageCount）；开始时回调 { done: 0, total }，
 *        每完成一张回调一次，done 递增 1。
 * @returns {Promise<Uint8Array>}
 */
export async function buildOutputPdf(docs, settings, onProgress) {
  const report = typeof onProgress === 'function' ? onProgress : null;
  const list = Array.isArray(docs) ? docs.filter((item) => item) : [];
  if (list.length === 0) throw engineError('打印队列为空，无法生成拼版 PDF');

  const plan = buildSheets(list, settings);
  if (plan.totalItems === 0 || plan.pageCount === 0) {
    throw engineError('打印队列中没有可排版的页面，无法生成拼版 PDF');
  }
  const total = plan.pageCount;
  const notify = (done) => {
    if (!report) return;
    try {
      report({ done, total });
    } catch {
      /* 进度回调自身异常不影响生成 */
    }
  };

  // 一次性解析所有用到的文档状态；缺任何一份都在创建输出前失败，避免半成品。
  const docStates = new Map();
  for (const item of plan.pages) {
    if (!item || !item.doc) continue;
    if (docStates.has(item.doc)) continue;
    const state = lookupState(item.doc);
    if (!state) {
      const missingName = item.doc.name || '未命名文件';
      throw engineError(`「${missingName}」的数据已不在内存中，请重新添加文件后再生成拼版 PDF`);
    }
    if (item.doc.kind && item.doc.kind !== state.kind) {
      throw engineError(`「${item.doc.name || state.name}」的类型信息不一致，请重新添加文件后再生成`);
    }
    docStates.set(item.doc, state);
  }

  notify(0);

  let outDoc;
  try {
    outDoc = await PDFDocument.create();
  } catch (error) {
    throw engineError(`无法创建拼版 PDF：${errorText(error)}`);
  }

  const pdfSources = new Map();
  const imageCache = new Map();
  const paperHeightMm = plan.paper.heightMm;
  const pageSize = [plan.paper.widthPt, plan.paper.heightPt];
  let done = 0;

  for (const sheet of plan.sheets) {
    let page;
    try {
      page = outDoc.addPage(pageSize);
    } catch (error) {
      throw engineError(`无法创建第 ${done + 1} 张拼版页：${errorText(error)}`);
    }
    for (const entry of sheet.cells) {
      const { item, placed } = entry;
      const state = docStates.get(item.doc);
      const rect = mmRectToPdfRect(placed, paperHeightMm);
      const label = `「${state.name}」第 ${item.pageIndex + 1} 页`;
      try {
        if (state.kind === 'pdf') {
          let source = pdfSources.get(state);
          if (!source) {
            source = await loadOutputPdfSource(state, outDoc);
            pdfSources.set(state, source);
          }
          const info = await embedPdfPage(source, item.pageIndex, outDoc);
          if (!info.blank) {
            const transform = computeDrawTransform(rect, info.width, info.height, info.rotation);
            page.drawPage(info.embedded, {
              x: transform.x,
              y: transform.y,
              xScale: transform.xScale,
              yScale: transform.yScale,
              rotate: degrees(transform.rotate),
            });
          }
        } else if (state.kind === 'image') {
          if (item.pageIndex !== 0) {
            throw engineError(`「${state.name}」只有一张图片，第 ${item.pageIndex + 1} 页不存在`);
          }
          let image = imageCache.get(state);
          if (!image) {
            image = await embedImageForOutput(state, outDoc);
            imageCache.set(state, image);
          }
          page.drawImage(image, {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          });
        } else {
          throw engineError(`「${state.name}」类型不受支持，无法生成拼版 PDF`);
        }
      } catch (error) {
        if (isEngineError(error)) throw error;
        throw engineError(`${label}写入拼版 PDF 失败：${errorText(error)}`);
      }
    }
    done += 1;
    notify(done);
  }

  let bytes;
  try {
    bytes = await outDoc.save();
  } catch (error) {
    if (isEngineError(error)) throw error;
    const text = errorText(error);
    if (/encrypt/i.test(text)) {
      throw engineError('拼版 PDF 保存失败：源文件可能已加密，无法写入');
    }
    throw engineError(`拼版 PDF 保存失败：${text}`);
  }
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  return bytes;
}