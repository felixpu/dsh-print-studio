/**
 * 批量打印插件 · 本地打印历史存储。
 *
 * 对外契约（UI 同时按此实现，签名不要漂移）：
 * - HISTORY_LIMIT = 30
 * - matchesHistoryQuery(record, query, extraText = '')
 * - addHistoryRecord(input)
 * - listHistoryRecords()
 * - deleteHistoryRecord(id)
 * - clearHistoryRecords()
 *
 * 设计要点：
 * - 历史只保存在当前浏览器的 IndexedDB（库名 dsh-print-studio-history，version 1，
 *   store `history`，keyPath `id`，另有 `createdAt` 索引），不上传、不写 localStorage。
 * - 记录里直接保存 UI 生成好的拼版 PDF Blob 原样引用，不转 ArrayBuffer、不复制；
 *   重新打印时由 UI 直接打开这份 Blob。
 * - 每次写入用单个 readwrite 事务完成「新增 + 裁剪到最近 HISTORY_LIMIT 条」；
 *   写操作在 transaction.oncomplete 才 resolve，保证数据已落盘。
 * - 模块级单例连接：打开成功后复用；打开失败清空缓存允许重试；遇到
 *   versionchange 主动关闭连接，下次调用重新打开。
 * - 所有存储错误都包装成带中文前缀的可读 Error 并拒绝 Promise；校验错误亦拒绝 Promise。
 * - 浏览器不支持/受限访问 IndexedDB 时，各异步 API 拒绝「当前浏览器环境不支持本地历史存储」，
 *   由 UI 捕获后降级，不抛出同步异常。
 */

/** 最多保留最近 30 条历史记录。 */
export const HISTORY_LIMIT = 30;

const DB_NAME = 'dsh-print-studio-history';
const DB_VERSION = 1;
const STORE_NAME = 'history';
const CREATED_AT_INDEX = 'createdAt';
const ACTIONS = Object.freeze(['print', 'download']);
const UNSUPPORTED_MESSAGE = '当前浏览器环境不支持本地历史存储';

function readPrintToolboxScope() {
  try {
    const raw = globalThis.__PRINT_TOOLBOX_SCOPE__;
    if (typeof raw === 'string') return raw.trim();
    if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
    return '';
  } catch {
    return '';
  }
}

function sanitizeScopeSuffix(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 80);
}

/**
 * 动态计算历史 IndexedDB 名称：
 * - 无 scope（DSH 插件 / 未登录静态环境 / 测试）：原 DB 名称 dsh-print-studio-history；
 * - 有 scope（登录后的打印工具箱）：`dsh-print-studio-history--<safeScope>`，同浏览器不同账号互不可见。
 * 每次 getDatabase() 打开时重新计算，不在模块加载期固化。
 */
export function getHistoryDatabaseName(rawScope) {
  const scope = arguments.length > 0 ? rawScope : readPrintToolboxScope();
  const safe = sanitizeScopeSuffix(scope);
  return safe ? `${DB_NAME}--${safe}` : DB_NAME;
}

/* ------------------------------------------------------------------ */
/* 错误与基础判定                                                      */
/* ------------------------------------------------------------------ */

function historyError(message) {
  const error = new Error(message);
  error.name = 'HistoryStoreError';
  return error;
}

function isHistoryError(error) {
  return !!(error && error.name === 'HistoryStoreError');
}

function errorDetail(error) {
  if (error === null || error === undefined) return '';
  if (typeof error === 'string') return error;
  const name = typeof error.name === 'string' ? error.name : '';
  const message = typeof error.message === 'string' ? error.message : String(error);
  if (name && name !== 'Error' && message && !message.includes(name)) return `${name}: ${message}`;
  return message || name;
}

/** 把底层 DOMException / Error 包装成中文可读的 HistoryStoreError；已是可读错误则原样返回。 */
function wrapStorageError(action, error) {
  if (isHistoryError(error)) return error;
  const detail = errorDetail(error);
  return historyError(detail ? `${action}：${detail}` : action);
}

function unsupportedError() {
  return historyError(UNSUPPORTED_MESSAGE);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBlobValue(value) {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

/* ------------------------------------------------------------------ */
/* 搜索（纯函数）                                                      */
/* ------------------------------------------------------------------ */

/** 以空白分词（含连续空白、制表符、换行、全角空格），英文忽略大小写；中文整词按子串匹配。 */
function splitQueryWords(query) {
  const text = typeof query === 'string' ? query : query === null || query === undefined ? '' : String(query);
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed.toLowerCase().split(/\s+/u).filter(Boolean);
}

function extraTextValue(extraText) {
  if (extraText === null || extraText === undefined) return '';
  if (Array.isArray(extraText)) return extraText.join(' ');
  return String(extraText);
}

/**
 * 纯函数：判断一条历史记录是否命中搜索词。
 * query 去空白后为空 → true；否则按空白分词，所有词均需命中（大小写不敏感）。
 * 被搜索文本 = record.fileName + record.sourceNames.join(' ') + extraText。
 * record/字段缺失时容错，不抛异常（仅按空文本处理）。
 */
export function matchesHistoryQuery(record, query, extraText = '') {
  const words = splitQueryWords(query);
  if (words.length === 0) return true;
  const fileName = record && typeof record.fileName === 'string' ? record.fileName : '';
  const sourceNames = record && Array.isArray(record.sourceNames)
    ? record.sourceNames.filter((name) => typeof name === 'string').join(' ')
    : '';
  const haystack = `${fileName} ${sourceNames} ${extraTextValue(extraText)}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/* ------------------------------------------------------------------ */
/* 输入校验与记录构造                                                  */
/* ------------------------------------------------------------------ */

function invalidInput(message) {
  return historyError(`打印历史参数无效：${message}`);
}

function assertNonNegativeInteger(value, label) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw invalidInput(`${label} 必须是非负整数`);
  }
}

function assertPositiveInteger(value, label) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw invalidInput(`${label} 必须是大于 0 的整数`);
  }
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidInput(`${label} 必须是非空字符串`);
  }
}

function assertFiniteNumber(value, label, min, exclusive = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || (exclusive ? value <= min : value < min)) {
    const comparator = exclusive ? '大于' : '大于等于';
    throw invalidInput(`${label} 必须是${comparator} ${min} 的有限数字`);
  }
}

/** 同步校验 UI 传入的 input；任何不合法都抛出中文可读的 HistoryStoreError（由 async 函数转为拒绝）。 */
function validateHistoryInput(input) {
  if (!isPlainObject(input)) throw invalidInput('输入必须是对象');
  if (!ACTIONS.includes(input.action)) throw invalidInput('action 只能是 "print" 或 "download"');
  assertNonEmptyString(input.fileName, 'fileName');
  if (!Array.isArray(input.sourceNames)) throw invalidInput('sourceNames 必须是字符串数组');
  input.sourceNames.forEach((name, index) => {
    if (typeof name !== 'string') throw invalidInput(`sourceNames[${index}] 必须是字符串`);
  });
  assertNonNegativeInteger(input.sourceCount, 'sourceCount');
  assertNonNegativeInteger(input.unitCount, 'unitCount');
  assertPositiveInteger(input.sheetCount, 'sheetCount');
  if (!isPlainObject(input.settings)) throw invalidInput('settings 必须是对象');
  const settings = input.settings;
  assertNonEmptyString(settings.paper, 'settings.paper');
  assertNonEmptyString(settings.orientation, 'settings.orientation');
  assertPositiveInteger(settings.rows, 'settings.rows');
  assertPositiveInteger(settings.cols, 'settings.cols');
  assertFiniteNumber(settings.marginMm, 'settings.marginMm', 0);
  assertFiniteNumber(settings.gapMm, 'settings.gapMm', 0);
  assertFiniteNumber(settings.scale, 'settings.scale', 0, true);
  if (!isBlobValue(input.pdf)) throw invalidInput('pdf 必须是 Blob（application/pdf 的完整输出）');
  if (!(input.pdf.size > 0)) throw invalidInput('pdf 不能为空（Blob size 必须大于 0）');
}

/** 生成记录 id：优先 crypto.randomUUID()，不可用时回退到基于随机字节的 UUID v4。 */
function generateId() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    try {
      return cryptoApi.randomUUID();
    } catch {
      // 非安全上下文等场景 randomUUID 不可用，继续走回退。
    }
  }
  const bytes = new Uint8Array(16);
  let filled = false;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    try {
      cryptoApi.getRandomValues(bytes);
      filled = true;
    } catch {
      // 继续走 Math.random 回退。
    }
  }
  if (!filled || bytes.every((byte) => byte === 0)) {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  // 设置 UUID v4 的版本位与变体位。
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 由已校验 input 构造完整 record；pdf 保持原 Blob 引用直接存入，不复制。 */
function buildRecord(input) {
  return {
    id: generateId(),
    createdAt: Date.now(),
    action: input.action,
    fileName: input.fileName,
    // 去空（空字符串/纯空白项），保留顺序与重复份数。
    sourceNames: input.sourceNames.filter((name) => name.trim() !== ''),
    sourceCount: input.sourceCount,
    unitCount: input.unitCount,
    sheetCount: input.sheetCount,
    settings: {
      paper: input.settings.paper,
      orientation: input.settings.orientation,
      rows: input.settings.rows,
      cols: input.settings.cols,
      marginMm: input.settings.marginMm,
      gapMm: input.settings.gapMm,
      scale: input.settings.scale,
    },
    pdf: input.pdf,
  };
}

/* ------------------------------------------------------------------ */
/* IndexedDB 连接管理                                                  */
/* ------------------------------------------------------------------ */

/** 按数据库名分别缓存连接：scope 切换后各自使用对应 DB，旧连接保留给原账号。 */
const connections = new Map();

/** 动态读取全局 indexedDB（访问本身也可能在受限环境抛 SecurityError）。 */
function getIndexedDB() {
  try {
    const idb = globalThis.indexedDB;
    if (!idb || typeof idb.open !== 'function') return null;
    return idb;
  } catch {
    return null;
  }
}

function resetConnection(db) {
  if (!db) return;
  for (const [name, entry] of connections) {
    if (entry && entry.db === db) {
      connections.delete(name);
      return;
    }
  }
}

/** 打开数据库；onupgradeneeded 首次创建 history store（keyPath id）与 createdAt 索引。 */
function openDatabase(idb, dbName, entry) {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = idb.open(dbName, DB_VERSION);
    } catch (error) {
      reject(wrapStorageError('无法打开本地历史存储', error));
      return;
    }
    if (!request || typeof request !== 'object') {
      reject(historyError('无法打开本地历史存储：浏览器返回了无效的打开请求'));
      return;
    }

    let settled = false;
    let upgradeError = null;
    let openedDb = null;

    const closeOpened = () => {
      if (!openedDb) return;
      try {
        openedDb.close();
      } catch {
        // 连接已不可用，忽略关闭失败。
      }
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(wrapStorageError('无法打开本地历史存储', error || request.error));
    };

    const onVersionChange = () => {
      // 其他页面需要升级/删除数据库时主动让路关闭；下次调用会重新打开。
      closeOpened();
      resetConnection(openedDb);
    };

    const onClose = () => {
      resetConnection(openedDb);
    };

    request.onupgradeneeded = (event) => {
      try {
        const db = (event && event.target && event.target.result) || request.result;
        if (!db) return;
        if (!db.objectStoreNames || typeof db.objectStoreNames.contains !== 'function' || !db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          if (store && typeof store.createIndex === 'function') {
            store.createIndex(CREATED_AT_INDEX, 'createdAt', { unique: false });
          }
        }
      } catch (error) {
        // 升级失败：以可读错误拒绝打开请求，并尽量中止升级事务；随后若又触发 onsuccess 会被 settled 拦下并关闭连接。
        upgradeError = error;
        fail(error);
        try {
          if (request.transaction && typeof request.transaction.abort === 'function') request.transaction.abort();
        } catch {
          // 升级事务可能已中止，忽略。
        }
      }
    };

    request.onerror = () => {
      fail(upgradeError || request.error || new Error('打开请求失败'));
    };

    request.onblocked = () => {
      fail(historyError('本地历史存储被其他页面占用，请关闭其他打印页面后重试'));
    };

    request.onsuccess = () => {
      const db = request.result;
      if (settled) {
        // 已因升级失败/blocked 拒绝但随后又打开成功，关闭连接避免泄漏。
        try {
          if (db && typeof db.close === 'function') db.close();
        } catch {
          // 忽略。
        }
        return;
      }
      settled = true;
      if (!db || typeof db.transaction !== 'function') {
        try {
          if (db && typeof db.close === 'function') db.close();
        } catch {
          // 忽略。
        }
        reject(historyError('无法打开本地历史存储：浏览器返回了无效的数据库连接'));
        return;
      }
      openedDb = db;
      entry.db = db;
      try {
        // 属性处理器与 addEventListener 在真实 IDBDatabase 上均可用；属性写法便于测试替身。
        db.onversionchange = onVersionChange;
        db.onclose = onClose;
      } catch {
        // 少数环境处理器赋值受限，不影响读写。
      }
      resolve(db);
    };
  });
}

/** 取得模块级单例连接；打开失败会清空缓存，下一次调用可重试。 */
function getDatabase() {
  const idb = getIndexedDB();
  if (!idb) return Promise.reject(unsupportedError());
  const dbName = getHistoryDatabaseName();
  let entry = connections.get(dbName);
  if (!entry) {
    entry = { openPromise: null, db: null };
    connections.set(dbName, entry);
  }
  if (!entry.openPromise) {
    entry.openPromise = openDatabase(idb, dbName, entry).catch((error) => {
      if (connections.get(dbName) === entry) connections.delete(dbName);
      throw wrapStorageError('无法打开本地历史存储', error);
    });
  }
  return entry.openPromise;
}

function beginTransaction(db, mode) {
  try {
    return db.transaction(STORE_NAME, mode);
  } catch (error) {
    if (error && error.name === 'InvalidStateError') resetConnection(db);
    throw wrapStorageError('无法访问本地打印历史', error);
  }
}

function eventError(tx, event) {
  return (
    (tx && tx.error)
    || (event && event.error)
    || (event && event.target && event.target.error)
    || null
  );
}

function abortQuietly(tx) {
  try {
    if (tx && typeof tx.abort === 'function') tx.abort();
  } catch {
    // 事务可能已自动中止，忽略。
  }
}

/* ------------------------------------------------------------------ */
/* 排序与裁剪                                                          */
/* ------------------------------------------------------------------ */

function createdAtValue(record) {
  const value = record && record.createdAt;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * 按 createdAt 降序排序（最新在前）。newestId 用于裁剪时打破同毫秒平局：
 * 让本次 add 的新记录排在同样时间戳的旧记录之前，保证新记录不被裁掉。
 */
function sortByCreatedAtDesc(records, newestId = null) {
  return records.slice().sort((a, b) => {
    const diff = createdAtValue(b) - createdAtValue(a);
    if (diff !== 0) return diff;
    if (newestId !== null) {
      if (a && a.id === newestId) return -1;
      if (b && b.id === newestId) return 1;
    }
    return 0;
  });
}

/* ------------------------------------------------------------------ */
/* 对外异步 API                                                        */
/* ------------------------------------------------------------------ */

/**
 * 新增一条历史记录并落盘，随后把总数裁剪到 HISTORY_LIMIT 条（保留 createdAt 最新的）。
 * 返回本次新增的完整 record（即使裁剪后旧记录被删，返回的仍是本次这条）。
 * 输入非法、环境不支持或存储出错时 Promise 拒绝并带中文可读 Error。
 */
export async function addHistoryRecord(input) {
  validateHistoryInput(input);
  const record = buildRecord(input);
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = beginTransaction(db, 'readwrite');
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(wrapStorageError('保存打印历史失败', error));
    };

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(record);
    };
    tx.onerror = (event) => fail(eventError(tx, event) || new Error('事务执行出错'));
    tx.onabort = (event) => fail(eventError(tx, event) || new Error('事务已中止'));

    try {
      const store = tx.objectStore(STORE_NAME);
      // add 与 getAll 在同一事务内按请求顺序执行：getAll 能看到刚写入的 record。
      store.add(record);
      const allRequest = store.getAll();
      allRequest.onsuccess = () => {
        try {
          const all = Array.isArray(allRequest.result) ? allRequest.result : [];
          const keep = sortByCreatedAtDesc(all, record.id).slice(0, HISTORY_LIMIT);
          const keepIds = new Set(keep.map((item) => item && item.id));
          for (const item of all) {
            if (item && !keepIds.has(item.id)) store.delete(item.id);
          }
        } catch (error) {
          fail(error);
          abortQuietly(tx);
        }
      };
      allRequest.onerror = () => fail(allRequest.error || new Error('读取历史记录失败'));
    } catch (error) {
      fail(error);
      abortQuietly(tx);
    }
  });
}

/**
 * 列出全部历史记录，按 createdAt 降序（最新在前）。
 * 环境不支持或存储出错时 Promise 拒绝并带中文可读 Error。
 */
export async function listHistoryRecords() {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = beginTransaction(db, 'readonly');
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    let rows = [];
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(wrapStorageError('读取打印历史失败', error));
    };

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(sortByCreatedAtDesc(rows));
    };
    tx.onerror = (event) => fail(eventError(tx, event) || new Error('事务执行出错'));
    tx.onabort = (event) => fail(eventError(tx, event) || new Error('事务已中止'));

    try {
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        rows = Array.isArray(request.result) ? request.result : [];
      };
      request.onerror = () => fail(request.error || new Error('读取历史记录失败'));
    } catch (error) {
      fail(error);
      abortQuietly(tx);
    }
  });
}

/**
 * 删除指定 id 的历史记录；记录不存在也正常 resolve（不抛）。
 * id 非法、环境不支持或存储出错时 Promise 拒绝并带中文可读 Error。
 */
export async function deleteHistoryRecord(id) {
  if (typeof id !== 'string' || id.trim() === '') {
    throw invalidInput('id 必须是非空字符串');
  }
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = beginTransaction(db, 'readwrite');
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(wrapStorageError('删除打印历史失败', error));
    };

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    tx.onerror = (event) => fail(eventError(tx, event) || new Error('事务执行出错'));
    tx.onabort = (event) => fail(eventError(tx, event) || new Error('事务已中止'));

    try {
      const store = tx.objectStore(STORE_NAME);
      const request = store.delete(id);
      request.onerror = () => fail(request.error || new Error('删除请求失败'));
    } catch (error) {
      fail(error);
      abortQuietly(tx);
    }
  });
}

/**
 * 清空全部历史记录。环境不支持或存储出错时 Promise 拒绝并带中文可读 Error。
 */
export async function clearHistoryRecords() {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = beginTransaction(db, 'readwrite');
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(wrapStorageError('清空打印历史失败', error));
    };

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    tx.onerror = (event) => fail(eventError(tx, event) || new Error('事务执行出错'));
    tx.onabort = (event) => fail(eventError(tx, event) || new Error('事务已中止'));

    try {
      const store = tx.objectStore(STORE_NAME);
      const request = store.clear();
      request.onerror = () => fail(request.error || new Error('清空请求失败'));
    } catch (error) {
      fail(error);
      abortQuietly(tx);
    }
  });
}

/**
 * 仅供单元测试在用例之间重置模块级连接单例；产品代码不需要调用。
 */
export function __resetHistoryStoreForTests() {
  const entries = Array.from(connections.values());
  connections.clear();
  for (const entry of entries) {
    const db = entry && entry.db;
    if (db) {
      try {
        if (typeof db.close === 'function') db.close();
      } catch {
        // 忽略。
      }
    }
  }
}
