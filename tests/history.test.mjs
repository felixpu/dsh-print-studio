/**
 * 本地打印历史模块单元测试（node:test，不依赖浏览器或额外依赖）。
 *
 * 覆盖：
 * - matchesHistoryQuery 纯函数（空查询、大小写、多词 AND、中文、重复空白、extraText、容错）。
 * - addHistoryRecord 输入校验（在无 indexedDB 环境也先给出中文校验错误，且以 Promise 拒绝表达）。
 * - 无 indexedDB 时各 API 返回可读错误的可拒绝 Promise，不抛同步异常。
 * - 用轻量内存 IndexedDB 测试替身跑通：建库/建 store 与索引、完整 record 与原 Blob 保存、
 *   30 条裁剪、createdAt 降序、同毫秒保新增、删除（含不存在）、清空、错误转换、重试与 versionchange 重连。
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import {
  HISTORY_LIMIT,
  __resetHistoryStoreForTests,
  addHistoryRecord,
  clearHistoryRecords,
  deleteHistoryRecord,
  getHistoryDatabaseName,
  listHistoryRecords,
  matchesHistoryQuery,
} from '../src/client/history.js';

const DB_NAME = 'dsh-print-studio-history';
const STORE_NAME = 'history';
const ORIGINAL_INDEXED_DB_DESCRIPTOR = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');

const VALID_SETTINGS = Object.freeze({
  paper: 'A4',
  orientation: 'landscape',
  rows: 1,
  cols: 2,
  marginMm: 8,
  gapMm: 6,
  scale: 100,
});

function makePdfBlob(text = '%PDF-1.4\n% history-store mock pdf\n') {
  return new Blob([text], { type: 'application/pdf' });
}

function makeInput(overrides = {}) {
  const input = {
    action: 'print',
    fileName: '批量打印-20261228.pdf',
    sourceNames: ['发票-一月.pdf', '发票-一月.pdf', '合同 报告.pdf'],
    sourceCount: 3,
    unitCount: 2,
    sheetCount: 1,
    settings: { ...VALID_SETTINGS },
    pdf: makePdfBlob(),
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (key === 'settings' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
      input.settings = { ...VALID_SETTINGS, ...value };
    } else {
      input[key] = value;
    }
  }
  return input;
}

function restoreOriginalIndexedDB() {
  if (ORIGINAL_INDEXED_DB_DESCRIPTOR) {
    Object.defineProperty(globalThis, 'indexedDB', ORIGINAL_INDEXED_DB_DESCRIPTOR);
  } else {
    delete globalThis.indexedDB;
  }
}

function domError(name, message) {
  const error = new Error(message);
  error.name = name;
  return error;
}

/**
 * 轻量 IndexedDB 测试替身：只实现本模块用到的 open/onupgradeneeded、事务内请求队列、
 * add/getAll/delete/clear 以及连接关闭。事件通过微任务异步派发。
 * 存值不做结构化克隆（保留同一对象引用），便于断言 Blob 没有被转换或复制。
 */
function createMockIndexedDB() {
  const databases = new Map();
  const openCalls = [];
  const control = {
    failNextOpen: null,
    throwNextOpen: null,
    blockNextOpen: false,
    failNextAdd: null,
    failNextGetAll: null,
  };

  class MockStoreView {
    constructor(tx, storeName) {
      this._tx = tx;
      this._storeName = storeName;
    }

    _store() {
      return this._tx._record.stores.get(this._storeName);
    }

    _requireReadWrite() {
      if (this._tx._mode !== 'readwrite') {
        throw domError('ReadOnlyError', 'The transaction is read-only');
      }
    }

    _request(run) {
      const request = { result: undefined, error: null, onsuccess: null, onerror: null };
      this._tx._enqueue({ request, run });
      return request;
    }

    add(value) {
      this._requireReadWrite();
      return this._request(() => {
        if (this._tx._controls.failNextAdd) {
          const error = this._tx._controls.failNextAdd;
          this._tx._controls.failNextAdd = null;
          throw error;
        }
        const store = this._store();
        const key = store.keyPath ? value[store.keyPath] : undefined;
        if (key === undefined) throw domError('DataError', 'missing key');
        if (store.data.has(key)) throw domError('ConstraintError', 'The key already exists in the object store');
        store.data.set(key, value);
        return key;
      });
    }

    getAll() {
      return this._request(() => {
        if (this._tx._controls.failNextGetAll) {
          const error = this._tx._controls.failNextGetAll;
          this._tx._controls.failNextGetAll = null;
          throw error;
        }
        return Array.from(this._store().data.values());
      });
    }

    delete(key) {
      this._requireReadWrite();
      return this._request(() => {
        this._store().data.delete(key);
        return undefined;
      });
    }

    clear() {
      this._requireReadWrite();
      return this._request(() => {
        this._store().data.clear();
        return undefined;
      });
    }
  }

  class MockTransaction {
    constructor(record, storeNames, mode, controls) {
      this._record = record;
      this._storeNames = storeNames;
      this._mode = mode;
      this._controls = controls;
      this._queue = [];
      this._scheduled = false;
      this._done = false;
      this._aborted = false;
      this.error = null;
      this.oncomplete = null;
      this.onerror = null;
      this.onabort = null;
    }

    objectStore(storeName) {
      if (!this._storeNames.includes(storeName)) {
        throw domError('NotFoundError', `store ${storeName} is not in this transaction`);
      }
      return new MockStoreView(this, storeName);
    }

    abort() {
      if (this._done || this._aborted) return;
      this._aborted = true;
      this.error = this.error || domError('AbortError', 'The transaction was aborted');
      this.onabort?.({ target: this, error: this.error });
    }

    _enqueue(task) {
      if (this._aborted || this._done) {
        throw domError('TransactionInactiveError', 'The transaction is not active');
      }
      this._queue.push(task);
      this._schedule();
    }

    _schedule() {
      if (this._scheduled || this._done || this._aborted) return;
      if (this._queue.length === 0) {
        this._finish();
        return;
      }
      this._scheduled = true;
      queueMicrotask(() => {
        this._scheduled = false;
        if (this._done || this._aborted) return;
        this._runNext();
      });
    }

    _runNext() {
      const task = this._queue.shift();
      if (!task) {
        this._schedule();
        return;
      }
      const { request, run } = task;
      try {
        request.result = run();
      } catch (error) {
        request.error = error;
        this.error = error;
        this._aborted = true;
        request.onerror?.({ target: request, error });
        this.onerror?.({ target: request, error });
        this.onabort?.({ target: this, error });
        return;
      }
      request.onsuccess?.({ target: request });
      if (this._aborted || this._done) return;
      // 回调中可能又入队了请求（如裁剪删除）；_schedule 会等整个队列清空后才触发 oncomplete。
      this._schedule();
    }

    _finish() {
      if (this._done || this._aborted) return;
      this._done = true;
      this.oncomplete?.({ target: this });
    }
  }

  function createConnection(name, record) {
    const connection = {
      name,
      version: record.version,
      closed: false,
      objectStoreNames: { contains: (storeName) => record.stores.has(storeName) },
      createObjectStore(storeName, options = {}) {
        if (record.stores.has(storeName)) {
          throw domError('ConstraintError', `store ${storeName} already exists`);
        }
        const store = {
          keyPath: options.keyPath ?? null,
          autoIncrement: !!options.autoIncrement,
          indexes: new Map(),
          data: new Map(),
        };
        record.stores.set(storeName, store);
        return {
          createIndex(indexName, keyPath, indexOptions = {}) {
            store.indexes.set(indexName, { keyPath, unique: !!indexOptions.unique });
          },
        };
      },
      transaction(storeNames, mode = 'readonly') {
        if (connection.closed) throw domError('InvalidStateError', 'The database connection is closing');
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        for (const storeName of names) {
          if (!record.stores.has(storeName)) throw domError('NotFoundError', `store ${storeName} not found`);
        }
        return new MockTransaction(record, names, mode, control);
      },
      close() {
        if (!connection.closed) {
          connection.closed = true;
          record.connections.delete(connection);
        }
      },
      onversionchange: null,
      onclose: null,
    };
    record.connections.add(connection);
    return connection;
  }

  const idb = {
    open(name, version) {
      openCalls.push({ name, version });
      if (control.throwNextOpen) {
        const error = control.throwNextOpen;
        control.throwNextOpen = null;
        throw error;
      }
      const request = {
        result: undefined,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (control.blockNextOpen) {
          control.blockNextOpen = false;
          request.onblocked?.({ target: request });
          return;
        }
        if (control.failNextOpen) {
          const error = control.failNextOpen;
          control.failNextOpen = null;
          request.error = error;
          request.onerror?.({ target: request, error });
          return;
        }
        let record = databases.get(name);
        const oldVersion = record ? record.version : 0;
        const targetVersion = version === undefined ? 1 : version;
        if (!record) {
          record = { version: 0, stores: new Map(), connections: new Set() };
          databases.set(name, record);
        }
        const connection = createConnection(name, record);
        request.result = connection;
        if (oldVersion < targetVersion) {
          record.version = targetVersion;
          request.onupgradeneeded?.({ target: request, oldVersion, newVersion: targetVersion });
        }
        queueMicrotask(() => {
          request.onsuccess?.({ target: request });
        });
      });
      return request;
    },
  };

  return { idb, openCalls, databases, control };
}

function getDatabaseRecord(mock) {
  return mock.databases.get(DB_NAME);
}

function getStoreRecord(mock) {
  return getDatabaseRecord(mock).stores.get(STORE_NAME);
}

async function withMockIdb(run) {
  const mock = createMockIndexedDB();
  __resetHistoryStoreForTests();
  globalThis.indexedDB = mock.idb;
  try {
    await run(mock);
  } finally {
    __resetHistoryStoreForTests();
    restoreOriginalIndexedDB();
  }
}

const ORIGINAL_SCOPE_DESCRIPTOR = Object.getOwnPropertyDescriptor(globalThis, '__PRINT_TOOLBOX_SCOPE__');

function setTestScope(value) {
  Object.defineProperty(globalThis, '__PRINT_TOOLBOX_SCOPE__', {
    configurable: true,
    writable: true,
    value,
  });
}

function cleanupTestScope() {
  try {
    delete globalThis.__PRINT_TOOLBOX_SCOPE__;
  } catch {
    /* ignore */
  }
}

beforeEach(() => {
  __resetHistoryStoreForTests();
  delete globalThis.indexedDB;
  cleanupTestScope();
});

afterEach(() => {
  __resetHistoryStoreForTests();
  restoreOriginalIndexedDB();
  cleanupTestScope();
});

/* ------------------------------------------------------------------ */
/* 常量与搜索纯函数                                                    */
/* ------------------------------------------------------------------ */

test('HISTORY_LIMIT 固定为 30', () => {
  assert.equal(HISTORY_LIMIT, 30);
});

test('matchesHistoryQuery：空查询与纯空白查询恒为 true（含缺失字段的容错）', () => {
  const record = { fileName: '批量打印-发票.pdf', sourceNames: ['合同.pdf'] };
  assert.equal(matchesHistoryQuery(record, ''), true);
  assert.equal(matchesHistoryQuery(record, '   \t\n\u3000 '), true);
  assert.equal(matchesHistoryQuery(record, undefined), true);
  assert.equal(matchesHistoryQuery(record, null), true);
  assert.equal(matchesHistoryQuery(null, '   '), true);
});

test('matchesHistoryQuery：大小写不敏感，多词按空白分词且全部命中（AND）', () => {
  const record = { fileName: 'Invoice_2026_May.PDF', sourceNames: ['合同 FINAL.docx', 'Report-Q2.pdf'] };
  assert.equal(matchesHistoryQuery(record, 'invoice'), true);
  assert.equal(matchesHistoryQuery(record, 'INVOICE q2'), true);
  assert.equal(matchesHistoryQuery(record, '  invoice \t FINAL   report '), true);
  assert.equal(matchesHistoryQuery(record, 'invoice missing'), false);
  assert.equal(matchesHistoryQuery(record, 'PDF 合同 Q2'), true);
  assert.equal(matchesHistoryQuery(record, 'MAY report'), true);
  assert.equal(matchesHistoryQuery(record, 'docx'), true);
});

test('matchesHistoryQuery：中文文件名/来源文件名与重复空白', () => {
  const record = { fileName: '批量打印-年度账单.pdf', sourceNames: ['报销单-张三.pdf', '差旅合同.pdf'] };
  assert.equal(matchesHistoryQuery(record, '年度账单'), true);
  assert.equal(matchesHistoryQuery(record, '   批量      账单  '), true);
  assert.equal(matchesHistoryQuery(record, '张三'), true); // 命中的是来源文件名
  assert.equal(matchesHistoryQuery(record, '差旅 合同'), true);
  assert.equal(matchesHistoryQuery(record, '差旅报销'), false); // 不跨来源拼词，非连续子串不命中
  assert.equal(matchesHistoryQuery(record, '批量 不存在'), false);
  assert.equal(matchesHistoryQuery(record, '批量\u3000账单'), true); // 全角空格同样分词
});

test('matchesHistoryQuery：extraText 参与命中，未传时仅按文件名与来源名', () => {
  const record = { fileName: 'output.pdf', sourceNames: ['a.pdf'], action: 'print' };
  assert.equal(matchesHistoryQuery(record, '打印'), false);
  assert.equal(matchesHistoryQuery(record, '打印 成功'), false);
  assert.equal(matchesHistoryQuery(record, '打印 成功', '操作：打印 / 状态：成功'), true);
  assert.equal(matchesHistoryQuery(record, 'PRINT', 'print download'), true);
  assert.equal(matchesHistoryQuery(record, 'print'), false); // action 字段不参与搜索，只能通过 extraText 提供
  assert.equal(matchesHistoryQuery(record, 'a', ''), true);
  assert.equal(matchesHistoryQuery(null, '下载', '操作 下载'), true);
  assert.equal(matchesHistoryQuery(null, '下载'), false);
});

test('matchesHistoryQuery：缺失/非法字段容错不抛异常', () => {
  assert.equal(matchesHistoryQuery({}, 'x'), false);
  assert.equal(matchesHistoryQuery({ fileName: 'x' }, 'x'), true);
  assert.equal(matchesHistoryQuery({ fileName: 123, sourceNames: 'bad' }, 'x'), false);
  assert.equal(matchesHistoryQuery({ sourceNames: ['甲.pdf', null, 7, '乙.pdf'] }, '乙'), true);
  assert.equal(matchesHistoryQuery({ fileName: 'a', sourceNames: ['b'] }, 'A B'), true);
});

/* ------------------------------------------------------------------ */
/* 输入校验（无 indexedDB 环境，验证拒绝而非同步抛出）                   */
/* ------------------------------------------------------------------ */

test('addHistoryRecord：非法 input 返回拒绝的中文校验 Error，不依赖 IndexedDB，也不是同步抛出', async () => {
  assert.equal('indexedDB' in globalThis, false);
  const cases = [
    { label: 'input 为 null', input: null, expected: /输入必须是对象/ },
    { label: 'input 为数组', input: [], expected: /输入必须是对象/ },
    { label: 'input 为字符串', input: 'x', expected: /输入必须是对象/ },
    { label: 'action 非法', input: makeInput({ action: 'upload' }), expected: /action 只能是/ },
    { label: 'action 缺失', input: makeInput({ action: undefined }), expected: /action 只能是/ },
    { label: 'fileName 空白', input: makeInput({ fileName: '   ' }), expected: /fileName 必须是非空字符串/ },
    { label: 'fileName 类型错误', input: makeInput({ fileName: 42 }), expected: /fileName 必须是非空字符串/ },
    { label: 'sourceNames 非数组', input: makeInput({ sourceNames: 'a.pdf' }), expected: /sourceNames 必须是字符串数组/ },
    { label: 'sourceNames 缺失', input: makeInput({ sourceNames: undefined }), expected: /sourceNames 必须是字符串数组/ },
    { label: 'sourceNames 含非字符串', input: makeInput({ sourceNames: ['ok.pdf', 7] }), expected: /sourceNames\[1\] 必须是字符串/ },
    { label: 'sourceCount 负数', input: makeInput({ sourceCount: -1 }), expected: /sourceCount 必须是非负整数/ },
    { label: 'sourceCount 小数', input: makeInput({ sourceCount: 1.5 }), expected: /sourceCount 必须是非负整数/ },
    { label: 'sourceCount 字符串', input: makeInput({ sourceCount: '2' }), expected: /sourceCount 必须是非负整数/ },
    { label: 'unitCount 缺失', input: makeInput({ unitCount: undefined }), expected: /unitCount 必须是非负整数/ },
    { label: 'unitCount NaN', input: makeInput({ unitCount: Number.NaN }), expected: /unitCount 必须是非负整数/ },
    { label: 'sheetCount 为 0', input: makeInput({ sheetCount: 0 }), expected: /sheetCount 必须是大于 0 的整数/ },
    { label: 'sheetCount 小数', input: makeInput({ sheetCount: 1.2 }), expected: /sheetCount 必须是大于 0 的整数/ },
    { label: 'settings 为 null', input: makeInput({ settings: null }), expected: /settings 必须是对象/ },
    { label: 'settings 非对象', input: makeInput({ settings: 'A4' }), expected: /settings 必须是对象/ },
    { label: 'settings.paper 为空', input: makeInput({ settings: { paper: '' } }), expected: /settings\.paper 必须是非空字符串/ },
    { label: 'settings.orientation 类型错误', input: makeInput({ settings: { orientation: 1 } }), expected: /settings\.orientation 必须是非空字符串/ },
    { label: 'settings.rows 为 0', input: makeInput({ settings: { rows: 0 } }), expected: /settings\.rows 必须是大于 0 的整数/ },
    { label: 'settings.rows 小数', input: makeInput({ settings: { rows: 1.5 } }), expected: /settings\.rows 必须是大于 0 的整数/ },
    { label: 'settings.cols 缺失', input: makeInput({ settings: { cols: undefined } }), expected: /settings\.cols 必须是大于 0 的整数/ },
    { label: 'settings.marginMm 负数', input: makeInput({ settings: { marginMm: -0.1 } }), expected: /settings\.marginMm 必须是大于等于 0 的有限数字/ },
    { label: 'settings.gapMm 为 Infinity', input: makeInput({ settings: { gapMm: Infinity } }), expected: /settings\.gapMm 必须是大于等于 0 的有限数字/ },
    { label: 'settings.gapMm 为字符串', input: makeInput({ settings: { gapMm: '6' } }), expected: /settings\.gapMm 必须是大于等于 0 的有限数字/ },
    { label: 'settings.scale 为 0', input: makeInput({ settings: { scale: 0 } }), expected: /settings\.scale 必须是大于 0 的有限数字/ },
    { label: 'settings.scale 为负数', input: makeInput({ settings: { scale: -10 } }), expected: /settings\.scale 必须是大于 0 的有限数字/ },
    { label: 'settings.scale 为 NaN', input: makeInput({ settings: { scale: Number.NaN } }), expected: /settings\.scale 必须是大于 0 的有限数字/ },
    { label: 'pdf 为 undefined', input: makeInput({ pdf: undefined }), expected: /pdf 必须是 Blob/ },
    { label: 'pdf 为 Uint8Array', input: makeInput({ pdf: new Uint8Array([0x25, 0x50, 0x44, 0x46]) }), expected: /pdf 必须是 Blob/ },
    { label: 'pdf 为 ArrayBuffer', input: makeInput({ pdf: new ArrayBuffer(8) }), expected: /pdf 必须是 Blob/ },
    { label: 'pdf 为长相像 Blob 的普通对象', input: makeInput({ pdf: { size: 10, type: 'application/pdf' } }), expected: /pdf 必须是 Blob/ },
    { label: 'pdf 为空 Blob', input: makeInput({ pdf: new Blob([], { type: 'application/pdf' }) }), expected: /pdf 不能为空/ },
  ];

  for (const { label, input, expected } of cases) {
    let promise;
    assert.doesNotThrow(() => {
      promise = addHistoryRecord(input);
    }, `${label} 不应同步抛出`);
    assert.ok(promise instanceof Promise, `${label} 应返回 Promise`);
    await assert.rejects(
      promise,
      (error) => {
        assert.ok(error instanceof Error, label);
        assert.equal(error.name, 'HistoryStoreError', label);
        assert.match(error.message, /^打印历史参数无效：/, `${label}: ${error.message}`);
        assert.match(error.message, expected, `${label}: ${error.message}`);
        return true;
      },
      label,
    );
  }
  assert.equal('indexedDB' in globalThis, false);
});

test('deleteHistoryRecord：非法 id 在校验阶段即以中文 Error 拒绝 Promise', async () => {
  for (const bad of ['', '   ', 123, null, undefined]) {
    let promise;
    assert.doesNotThrow(() => {
      promise = deleteHistoryRecord(bad);
    });
    assert.ok(promise instanceof Promise);
    await assert.rejects(
      promise,
      (error) => error instanceof Error
        && error.name === 'HistoryStoreError'
        && error.message === '打印历史参数无效：id 必须是非空字符串',
    );
  }
});

/* ------------------------------------------------------------------ */
/* 无 IndexedDB 环境                                                   */
/* ------------------------------------------------------------------ */

test('无 indexedDB：add/list/delete/clear 均返回可读错误的可拒绝 Promise，不崩溃', async () => {
  assert.equal('indexedDB' in globalThis, false);
  const addPromise = addHistoryRecord(makeInput());
  assert.ok(addPromise instanceof Promise);
  await assert.rejects(addPromise, (error) => {
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'HistoryStoreError');
    assert.equal(error.message, '当前浏览器环境不支持本地历史存储');
    return true;
  });

  const calls = [
    ['listHistoryRecords', () => listHistoryRecords()],
    ['deleteHistoryRecord', () => deleteHistoryRecord('missing-id')],
    ['clearHistoryRecords', () => clearHistoryRecords()],
  ];
  for (const [label, call] of calls) {
    let promise;
    assert.doesNotThrow(() => {
      promise = call();
    }, label);
    assert.ok(promise instanceof Promise, label);
    await assert.rejects(
      promise,
      (error) => error instanceof Error
        && error.name === 'HistoryStoreError'
        && error.message === '当前浏览器环境不支持本地历史存储',
      label,
    );
  }

  // 仅在 IndexedDB 缺失时拒绝：恢复模拟环境后，同一模块实例仍可正常使用。
  await withMockIdb(async () => {
    assert.deepEqual(await listHistoryRecords(), []);
  });
});

/* ------------------------------------------------------------------ */
/* IndexedDB 全流程（mock）                                            */
/* ------------------------------------------------------------------ */

test('addHistoryRecord：首次打开建库/建 store 与索引，返回完整 record，原 Blob 直接存入', async () => {
  await withMockIdb(async (mock) => {
    const input = makeInput({
      sourceNames: ['发票-一月.pdf', '', '   ', '发票-一月.pdf', '合同 报告.pdf'],
    });
    const before = Date.now();
    const record = await addHistoryRecord(input);
    const after = Date.now();

    // 打开参数：库名、版本 1
    assert.deepEqual(mock.openCalls, [{ name: DB_NAME, version: 1 }]);
    const database = getDatabaseRecord(mock);
    assert.equal(database.version, 1);
    const store = getStoreRecord(mock);
    assert.ok(store, '应创建 history store');
    assert.equal(store.keyPath, 'id');
    assert.deepEqual([...store.indexes.entries()], [['createdAt', { keyPath: 'createdAt', unique: false }]]);
    assert.equal(database.connections.size, 1);

    // 完整 record：指定字段 + id + createdAt，不夹带多余字段
    assert.equal(typeof record.id, 'string');
    assert.match(record.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(typeof record.createdAt, 'number');
    assert.ok(record.createdAt >= before && record.createdAt <= after);
    assert.equal(record.action, 'print');
    assert.equal(record.fileName, input.fileName);
    // 去空（空串、纯空白项）但保留顺序与重复份数
    assert.deepEqual(record.sourceNames, ['发票-一月.pdf', '发票-一月.pdf', '合同 报告.pdf']);
    assert.equal(record.sourceCount, 3);
    assert.equal(record.unitCount, 2);
    assert.equal(record.sheetCount, 1);
    assert.deepEqual(record.settings, VALID_SETTINGS);
    assert.deepEqual(
      Object.keys(record).sort(),
      ['action', 'createdAt', 'fileName', 'id', 'pdf', 'settings', 'sheetCount', 'sourceCount', 'sourceNames', 'unitCount'],
    );

    // pdf 保持原 Blob 引用，不转 ArrayBuffer、不复制
    assert.equal(record.pdf, input.pdf);
    assert.ok(record.pdf instanceof Blob);
    assert.equal(record.pdf.type, 'application/pdf');
    assert.ok(record.pdf.size > 0);
    const stored = store.data.get(record.id);
    assert.equal(stored, record);
    assert.equal(stored.pdf, input.pdf);
    assert.ok(stored.pdf instanceof Blob);
    assert.equal(store.data.size, 1);

    // 落盘后再 list：复用同一连接，内容一致
    const listed = await listHistoryRecords();
    assert.equal(mock.openCalls.length, 1);
    assert.equal(listed.length, 1);
    assert.equal(listed[0], record);
    assert.equal(listed[0].pdf, input.pdf);
  });
});

test('addHistoryRecord：支持 download 动作；list 严格按 createdAt 降序而非写入顺序', async () => {
  await withMockIdb(async (mock) => {
    const originalNow = Date.now;
    const times = [5000, 3000, 4000];
    let index = 0;
    Date.now = () => times[index++];
    let first;
    let second;
    let third;
    try {
      first = await addHistoryRecord(makeInput({ fileName: '最新-打印.pdf', action: 'print' }));
      second = await addHistoryRecord(makeInput({ fileName: '最早-下载.pdf', action: 'download' }));
      third = await addHistoryRecord(makeInput({ fileName: '中间-打印.pdf', action: 'print' }));
    } finally {
      Date.now = originalNow;
    }
    assert.equal(first.createdAt, 5000);
    assert.equal(second.createdAt, 3000);
    assert.equal(second.action, 'download');
    assert.equal(third.createdAt, 4000);

    const listed = await listHistoryRecords();
    assert.equal(listed.length, 3);
    assert.deepEqual(listed.map((item) => item.createdAt), [5000, 4000, 3000]);
    assert.deepEqual(listed.map((item) => item.fileName), ['最新-打印.pdf', '中间-打印.pdf', '最早-下载.pdf']);
    assert.deepEqual(listed.map((item) => item.id), [first.id, third.id, second.id]);
    assert.equal(mock.openCalls.length, 1);
    assert.equal(getStoreRecord(mock).data.size, 3);
  });
});

test('addHistoryRecord：超过 HISTORY_LIMIT 条时只保留最近 30 条，返回的仍是本次新增的完整 record', async () => {
  await withMockIdb(async (mock) => {
    const originalNow = Date.now;
    let now = 1_700_000_000_000;
    Date.now = () => now;
    const ids = [];
    const returned = [];
    try {
      for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) {
        now += 1000;
        const input = makeInput({
          fileName: `批量打印-${i}.pdf`,
          action: i % 2 === 0 ? 'print' : 'download',
        });
        const record = await addHistoryRecord(input);
        assert.equal(record.fileName, `批量打印-${i}.pdf`);
        assert.equal(record.createdAt, now);
        assert.equal(record.pdf, input.pdf);
        ids.push(record.id);
        returned.push(record);
        // 每次 add 的事务完成后，落盘数量都不超过上限
        assert.ok(getStoreRecord(mock).data.size <= HISTORY_LIMIT, `第 ${i + 1} 条写入后超限`);
      }
    } finally {
      Date.now = originalNow;
    }

    const store = getStoreRecord(mock);
    assert.equal(store.data.size, HISTORY_LIMIT);
    const records = await listHistoryRecords();
    assert.equal(records.length, HISTORY_LIMIT);
    // 最早 5 条被裁掉，其余按 createdAt 降序（最新在前）
    assert.deepEqual(records.map((item) => item.id), ids.slice(5).reverse());
    for (let index = 0; index < 5; index += 1) {
      assert.equal(store.data.has(ids[index]), false, `应删除最早的第 ${index} 条`);
    }
    for (let index = 5; index < ids.length; index += 1) {
      assert.equal(store.data.get(ids[index]), returned[index]);
    }
    assert.equal(returned.at(-1).id, ids.at(-1));
    assert.equal(mock.openCalls.length, 1);
  });
});

test('addHistoryRecord：同毫秒 createdAt 平局时本次新增不被裁掉', async () => {
  await withMockIdb(async (mock) => {
    const originalNow = Date.now;
    Date.now = () => 1_700_000_000_000;
    const ids = [];
    try {
      for (let i = 0; i < HISTORY_LIMIT + 1; i += 1) {
        const record = await addHistoryRecord(makeInput({ fileName: `同毫秒-${i}.pdf` }));
        ids.push(record.id);
      }
    } finally {
      Date.now = originalNow;
    }
    const store = getStoreRecord(mock);
    assert.equal(store.data.size, HISTORY_LIMIT);
    assert.equal(store.data.has(ids.at(-1)), true, '同毫秒时最新一次 add 应保留');
    // 同毫秒旧记录只按实现顺序裁掉 1 条，其余 29 条仍在（并列时哪条被裁不在契约内）
    const keptOldIds = ids.slice(0, -1).filter((id) => store.data.has(id));
    assert.equal(keptOldIds.length, HISTORY_LIMIT - 1);
    const records = await listHistoryRecords();
    assert.equal(records.length, HISTORY_LIMIT);
    assert.ok(records.some((item) => item.id === ids.at(-1)));
  });
});

test('deleteHistoryRecord：删除已有记录；不存在的 id 也正常 resolve 且不影响其他记录', async () => {
  await withMockIdb(async (mock) => {
    const first = await addHistoryRecord(makeInput({ fileName: '第一条.pdf' }));
    const second = await addHistoryRecord(makeInput({ fileName: '第二条.pdf' }));

    const deletedResult = await deleteHistoryRecord(first.id);
    assert.equal(deletedResult, undefined);
    assert.equal(getStoreRecord(mock).data.size, 1);
    assert.deepEqual((await listHistoryRecords()).map((item) => item.id), [second.id]);

    const missingResult = await deleteHistoryRecord('不存在的-id');
    assert.equal(missingResult, undefined);
    assert.deepEqual((await listHistoryRecords()).map((item) => item.id), [second.id]);

    await deleteHistoryRecord(second.id);
    assert.deepEqual(await listHistoryRecords(), []);
    assert.equal(getStoreRecord(mock).data.size, 0);
    assert.equal(mock.openCalls.length, 1);
  });
});

test('clearHistoryRecords：清空全部记录并 resolve，空库再次清空也正常', async () => {
  await withMockIdb(async (mock) => {
    await addHistoryRecord(makeInput({ fileName: 'a.pdf' }));
    await addHistoryRecord(makeInput({ fileName: 'b.pdf' }));
    assert.equal(getStoreRecord(mock).data.size, 2);

    const cleared = await clearHistoryRecords();
    assert.equal(cleared, undefined);
    assert.equal(getStoreRecord(mock).data.size, 0);
    assert.deepEqual(await listHistoryRecords(), []);

    const clearedAgain = await clearHistoryRecords();
    assert.equal(clearedAgain, undefined);
    assert.deepEqual(await listHistoryRecords(), []);
    assert.equal(mock.openCalls.length, 1);
  });
});

/* ------------------------------------------------------------------ */
/* 错误转换、重试与连接生命周期                                        */
/* ------------------------------------------------------------------ */

test('打开失败：open 抛错/异步出错/blocked 都转换为中文可读 Error，清空缓存后重试成功', async () => {
  await withMockIdb(async (mock) => {
    // 1) indexedDB.open 同步抛错
    mock.control.throwNextOpen = domError('SecurityError', 'open denied');
    await assert.rejects(addHistoryRecord(makeInput()), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'HistoryStoreError');
      assert.match(error.message, /^无法打开本地历史存储：/);
      assert.match(error.message, /open denied/);
      return true;
    });
    assert.equal(mock.openCalls.length, 1);

    // 2) open 请求异步出错
    mock.control.failNextOpen = domError('UnknownError', 'disk unavailable');
    await assert.rejects(listHistoryRecords(), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'HistoryStoreError');
      assert.match(error.message, /^无法打开本地历史存储：/);
      assert.match(error.message, /disk unavailable/);
      return true;
    });
    assert.equal(mock.openCalls.length, 2);

    // 3) 升级被其他页面阻塞
    mock.control.blockNextOpen = true;
    await assert.rejects(listHistoryRecords(), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /本地历史存储被其他页面占用/);
      return true;
    });
    assert.equal(mock.openCalls.length, 3);

    // 4) 重试成功并复用连接
    const record = await addHistoryRecord(makeInput());
    assert.equal(mock.openCalls.length, 4);
    const records = await listHistoryRecords();
    assert.equal(mock.openCalls.length, 4);
    assert.deepEqual(records.map((item) => item.id), [record.id]);
  });
});

test('写入/读取请求失败：转换为中文可读 Error 并拒绝，不吞错；事务中止后连接仍可用', async () => {
  await withMockIdb(async (mock) => {
    // 写入配额错误：事务中止、Promise 拒绝、不残留记录
    mock.control.failNextAdd = domError('QuotaExceededError', 'quota exceeded');
    await assert.rejects(addHistoryRecord(makeInput({ fileName: '失败的写入.pdf' })), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'HistoryStoreError');
      assert.match(error.message, /^保存打印历史失败：/);
      assert.match(error.message, /QuotaExceededError/);
      assert.match(error.message, /quota exceeded/);
      return true;
    });
    assert.deepEqual(await listHistoryRecords(), []);
    assert.equal(getStoreRecord(mock).data.size, 0);

    // 读取请求错误：list 拒绝
    const ok = await addHistoryRecord(makeInput({ fileName: '正常记录.pdf' }));
    mock.control.failNextGetAll = domError('UnknownError', 'read failed');
    await assert.rejects(listHistoryRecords(), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'HistoryStoreError');
      assert.match(error.message, /^读取打印历史失败：/);
      assert.match(error.message, /read failed/);
      return true;
    });

    // 失败后仍能正常读取，之前成功的记录还在
    const records = await listHistoryRecords();
    assert.deepEqual(records.map((item) => item.id), [ok.id]);
    assert.equal(mock.openCalls.length, 1);
  });
});

test('连接管理：versionchange 主动关闭并让出，下次调用重开且数据保留；onclose 后同样可重连', async () => {
  await withMockIdb(async (mock) => {
    const record = await addHistoryRecord(makeInput({ fileName: '重连保留.pdf' }));
    const database = getDatabaseRecord(mock);
    assert.equal(mock.openCalls.length, 1);
    const firstConnection = [...database.connections][0];
    assert.equal(firstConnection.closed, false);
    assert.equal(typeof firstConnection.onversionchange, 'function');

    // 模拟其他页面要求升级：关闭连接并清空模块级缓存
    firstConnection.onversionchange({ target: firstConnection });
    assert.equal(firstConnection.closed, true);
    assert.equal(database.connections.size, 0);

    // 下次调用重新打开，数据仍在
    const records = await listHistoryRecords();
    assert.equal(mock.openCalls.length, 2);
    assert.equal(database.connections.size, 1);
    const secondConnection = [...database.connections][0];
    assert.notEqual(secondConnection, firstConnection);
    assert.equal(secondConnection.closed, false);
    assert.deepEqual(records.map((item) => item.id), [record.id]);

    // 连接异常关闭（onclose）后也能重连
    secondConnection.closed = true;
    database.connections.delete(secondConnection);
    secondConnection.onclose({ target: secondConnection });
    const again = await listHistoryRecords();
    assert.equal(mock.openCalls.length, 3);
    assert.deepEqual(again.map((item) => item.id), [record.id]);
  });
});

test('记录 id：crypto.randomUUID 不可用时回退生成合法且不同的 UUID', async () => {
  await withMockIdb(async (mock) => {
    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      get() {
        return {
          randomUUID() {
            throw new Error('randomUUID unavailable');
          },
        };
      },
    });
    try {
      const first = await addHistoryRecord(makeInput({ fileName: '回退一.pdf' }));
      const second = await addHistoryRecord(makeInput({ fileName: '回退二.pdf' }));
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      assert.match(first.id, uuidPattern);
      assert.match(second.id, uuidPattern);
      assert.notEqual(first.id, second.id);
      assert.equal(getStoreRecord(mock).data.size, 2);
    } finally {
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* 登录账号 scope 隔离                                                  */
/* ------------------------------------------------------------------ */

test('getHistoryDatabaseName：无 scope 保持原名；有 scope 加安全后缀且每次动态计算', () => {
  assert.equal(getHistoryDatabaseName(), DB_NAME);
  assert.equal(getHistoryDatabaseName('user-1'), `${DB_NAME}--user-1`);
  assert.equal(getHistoryDatabaseName('../a b:c'), `${DB_NAME}--a_b_c`);
  assert.equal(getHistoryDatabaseName('   '), DB_NAME);
  setTestScope('acct-A');
  assert.equal(getHistoryDatabaseName(), `${DB_NAME}--acct-A`);
  setTestScope('acct-B');
  assert.equal(getHistoryDatabaseName(), `${DB_NAME}--acct-B`);
  cleanupTestScope();
  assert.equal(getHistoryDatabaseName(), DB_NAME);
});

test('不同账号 scope 的历史 IndexedDB 完全隔离；清空/删除只影响当前账号，退出不清数据', async () => {
  await withMockIdb(async (mock) => {
    try {
      setTestScope('acct-a');
      const recordA = await addHistoryRecord(makeInput({ fileName: 'A-历史.pdf' }));
      assert.equal(getDatabaseRecordName(mock, 'acct-a').stores.get(STORE_NAME).data.size, 1);

      setTestScope('acct-b');
      // 新账号看不到 acct-a 的记录
      assert.deepEqual(await listHistoryRecords(), []);
      const recordB = await addHistoryRecord(makeInput({ fileName: 'B-历史.pdf' }));
      assert.deepEqual((await listHistoryRecords()).map((item) => item.fileName), ['B-历史.pdf']);

      // 切回 acct-a：复用对应连接/库，只看到自己的记录
      setTestScope('acct-a');
      const listA = await listHistoryRecords();
      assert.deepEqual(listA.map((item) => item.fileName), ['A-历史.pdf']);
      assert.equal(listA[0].id, recordA.id);

      // 两个账号分别建了不同名字的数据库
      assert.ok(mock.databases.has(`${DB_NAME}--acct-a`));
      assert.ok(mock.databases.has(`${DB_NAME}--acct-b`));

      // 清空只影响当前账号 acct-a，acct-b 数据仍在
      await clearHistoryRecords();
      assert.equal((await listHistoryRecords()).length, 0);
      setTestScope('acct-b');
      assert.equal((await listHistoryRecords()).length, 1);
      assert.equal((await listHistoryRecords())[0].id, recordB.id);

      // 无 scope 的兼容库（旧静态站 / DSH）独立存在，不受账号库影响
      cleanupTestScope();
      assert.equal(getHistoryDatabaseName(), DB_NAME);
      assert.deepEqual(await listHistoryRecords(), []);
      await addHistoryRecord(makeInput({ fileName: 'legacy.pdf' }));
      assert.equal((await listHistoryRecords()).length, 1);
      assert.ok(mock.databases.has(DB_NAME));

      // 删除账号 B 的记录不影响账号 A
      setTestScope('acct-b');
      const bList = await listHistoryRecords();
      await deleteHistoryRecord(bList[0].id);
      assert.equal((await listHistoryRecords()).length, 0);
      setTestScope('acct-a');
      assert.equal((await listHistoryRecords()).length, 0); // A 之前已清空；库仍然独立存在
      assert.ok(mock.databases.has(`${DB_NAME}--acct-a`));
      assert.ok(mock.databases.has(`${DB_NAME}--acct-b`));

      const openedNames = mock.openCalls.map((item) => item.name);
      assert.ok(openedNames.includes(`${DB_NAME}--acct-a`));
      assert.ok(openedNames.includes(`${DB_NAME}--acct-b`));
      assert.ok(openedNames.includes(DB_NAME));
    } finally {
      cleanupTestScope();
    }
  });
});

function getDatabaseRecordName(mock, safeScope) {
  return mock.databases.get(`${DB_NAME}--${safeScope}`);
}
