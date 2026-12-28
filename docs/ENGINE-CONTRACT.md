# 印刷引擎与界面契约

本文件固定 UI 与引擎之间的接口，避免并行开发时接口漂移。

## 纯排版模块 `src/shared/layout.js`

- `DEFAULT_SETTINGS`：`paper: 'A4'`, `orientation: 'portrait'`, `rows: 1`, `cols: 1`, `marginMm: 8`, `gapMm: 6`, `scale: 100`。
- `PAGE_SIZES` 与 `normalizeSettings(raw)`、`getPaper(settings)`、`computeSheetPlan(settings)`。
- `placeInCell(cell, sourceWidth, sourceHeight, scale)` 返回单元格内按比例居中、缩放后的毫米矩形。
- `buildSheets(docs, settings)`：`docs` 是队列顺序的文档对象数组，每个对象至少有 `id, name, kind: 'pdf' | 'image', pages: [{ width, height }]`（宽高为 PDF pt 或图片 px）。返回 `{ settings, paper, rows, cols, cells, pages, sheets, totalItems, pageCount }`；每个 item 含 `doc, docId, pageIndex, page`，每个 placement 含 `cell, item, placed`。

## 浏览器引擎 `src/client/engine.js`

只通过具名导出暴露以下函数（允许新增内部导出，但以下签名保持稳定）：

```js
// 读取一个文件，返回文档描述；PDF 需解析页数和每页宽高（pt），图片读取自然宽高（px）。
export async function loadDocument(file, id)
// 返回 { id, name, kind, size, pages: [{ width, height }] }

// 返回一个可在 <img> 显示的单页预览地址（data URL 或 object URL）。
// PDF 页用 PDF.js 渲染，图片直接生成可显示的预览。
export async function renderPagePreview(doc, pageIndex, maxEdge = 1400)

// 用当前队列和排版设置生成最终拼版 PDF（只在浏览器内处理原件）。
// onProgress({ done, total }) 为可选进度回调；返回 Uint8Array（完整 PDF 字节）。
export async function buildOutputPdf(docs, settings, onProgress)

// 释放某文档占用的缓存/资源；删除文档时由 UI 调用。
export async function disposeDocument(doc)
```

`loadDocument` 失败时抛出带中文可读信息的 `Error`。`renderPagePreview` 和 `buildOutputPdf` 失败时同样抛出可读错误。引擎不得把文件上传到网络。

## 界面模块

- `src/client/App.js` 默认导出 React 组件，接收 `{ t }`（翻译函数）。
- `src/client/styles.js` 导出 `const CSS` 字符串；样式只使用 `--dsw-alias-*` 主题 token，不导入 Harness 的 Client 包作为运行时模块。
- `src/client/index.js` 注册 `main` 与 `sidebar.panellist`，文案由 `src/client/i18n.js` 提供。

## 构建

`scripts/build.mjs` 产出 `client/client.js`（`window.__ModuleLoader__.load` 包装、id 为 `dsh-print-studio`、运行时从参数 `require` 取 React）。依赖安装与构建命令由引擎负责人在本项目内完成。
