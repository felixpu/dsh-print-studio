import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BASE_INFO_LIMIT,
  BASE_INFO_STORAGE_KEY,
  createEmptyBaseInfo,
  getBaseInfoStorageKey,
  loadBaseInfo,
  makeBaseId,
  normalizeBaseInfo,
  removePayee,
  removePayer,
  saveBaseInfo,
  setBaseDefaults,
  upsertPayee,
  upsertPayer,
} from '../src/standalone/baseInfoStore.js';

const KEY = 'print-toolbox:payment-request:base-info:v1';

const EMPTY_DEFAULTS = { payerId: '', payeeId: '', department: '', handler: '' };

/** 中文提示断言用。 */
const CHINESE = /[\u4e00-\u9fff]/;

/** 内存版 localStorage 假实现；记录调用，便于断言读写行为。 */
function createFakeStorage(initial = {}, options = {}) {
  const data = new Map(Object.entries(initial));
  const calls = { get: [], set: [], remove: [] };
  return {
    calls,
    getItem(key) {
      calls.get.push(key);
      if (options.failGet) throw options.failGet;
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      calls.set.push([key, value]);
      if (options.failSet) throw options.failSet;
      data.set(key, String(value));
    },
    removeItem(key) {
      calls.remove.push(key);
      data.delete(key);
    },
    read(key) {
      return data.has(key) ? data.get(key) : null;
    },
  };
}

/** 临时替换/还原全局属性（测试 crypto、localStorage 不可用场景）。 */
function withGlobal(name, descriptor, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, descriptor);
  try {
    return fn();
  } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

test('存储键与空数据结构符合约定，且每次返回全新对象', () => {
  assert.equal(BASE_INFO_STORAGE_KEY, KEY);
  assert.equal(BASE_INFO_LIMIT, 200);

  const empty = createEmptyBaseInfo();
  assert.deepEqual(empty, {
    version: 1,
    payers: [],
    payees: [],
    defaults: EMPTY_DEFAULTS,
  });
  assert.deepEqual(Object.keys(empty), ['version', 'payers', 'payees', 'defaults']);
  assert.deepEqual(Object.keys(empty.defaults), ['payerId', 'payeeId', 'department', 'handler']);

  const another = createEmptyBaseInfo();
  assert.notEqual(empty, another);
  assert.notEqual(empty.payers, another.payers);
  assert.notEqual(empty.payees, another.payees);
  assert.notEqual(empty.defaults, another.defaults);

  empty.payers.push({ id: 'p1', name: '甲', taxNo: '', addressPhone: '' });
  empty.defaults.department = '财务部';
  assert.deepEqual(another, createEmptyBaseInfo());
});

test('normalizeBaseInfo：非对象/损坏输入返回空结构且不抛错', () => {
  const invalidInputs = [
    undefined, null, 0, 42, true, false, 'text', Symbol('x'), 10n,
    () => {}, [], [{ id: 'p1', name: '数组里的项不应被当作 info' }],
  ];
  for (const raw of invalidInputs) {
    assert.deepEqual(normalizeBaseInfo(raw), createEmptyBaseInfo());
  }

  // 带抛错 getter 的恶意对象：整体降级为空，不向调用方抛错
  const hostile = {};
  Object.defineProperty(hostile, 'payers', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.deepEqual(normalizeBaseInfo(hostile), createEmptyBaseInfo());

  // 分区类型不对 → 对应分区为空
  assert.deepEqual(normalizeBaseInfo({ payers: 'oops', payees: { id: 'x' }, defaults: [] }), createEmptyBaseInfo());
  assert.deepEqual(normalizeBaseInfo({ version: 99 }), createEmptyBaseInfo());
  assert.deepEqual(normalizeBaseInfo({ payers: { p1: { id: 'p1', name: '甲' } } }).payers, []);
  assert.deepEqual(normalizeBaseInfo({ payers: [{ id: 'p1', name: '甲' }], defaults: 'bad' }).defaults, EMPTY_DEFAULTS);
});

test('normalizeBaseInfo：保留合法项、trim 字符串并丢弃非法/空/重复项', () => {
  const raw = {
    version: 7,
    extra: 'drop me',
    payers: [
      { id: ' p1 ', name: ' 甲公司 ', taxNo: ' 91110000X ', addressPhone: ' 北京市 1 号 ', extra: 'drop' },
      { id: 'p1', name: '重复 id 的第二条', taxNo: 'T2' },
      { id: '   ', name: '空 id' },
      { id: 'p2', name: '   ', taxNo: 'T3' },
      { id: 'p3', name: '' },
      { id: 'p4', name: '乙公司', taxNo: 12345, addressPhone: null },
      { id: 9, name: '数字 id' },
      null, 'text', [], 42,
      { id: 'p5', name: '丙公司' },
    ],
    payees: [
      { id: 's1', name: ' 供应商一 ', bank: ' 中国工商银行 ', bankAccount: ' 6222 0000 ', phone: 'ignored' },
      { id: 's1', name: '重复供应商' },
      { id: 's2', name: '供应商二', bankAccount: ['bad'], bank: { bad: true } },
    ],
    defaults: {
      payerId: ' p5 ',
      payeeId: ' missing ',
      department: ' 财务部 ',
      handler: ' 张三 ',
      extra: 'drop',
    },
  };

  const normalized = normalizeBaseInfo(raw);
  assert.deepEqual(normalized, {
    version: 1,
    payers: [
      { id: 'p1', name: '甲公司', taxNo: '91110000X', addressPhone: '北京市 1 号' },
      { id: 'p4', name: '乙公司', taxNo: '', addressPhone: '' },
      { id: 'p5', name: '丙公司', taxNo: '', addressPhone: '' },
    ],
    payees: [
      { id: 's1', name: '供应商一', bank: '中国工商银行', bankAccount: '6222 0000' },
      { id: 's2', name: '供应商二', bank: '', bankAccount: '' },
    ],
    defaults: { payerId: 'p5', payeeId: '', department: '财务部', handler: '张三' },
  });

  // 只输出白名单字段，不携带额外属性
  assert.equal(Object.hasOwn(normalized, 'extra'), false);
  for (const item of normalized.payers) {
    assert.deepEqual(Object.keys(item), ['id', 'name', 'taxNo', 'addressPhone']);
  }
  for (const item of normalized.payees) {
    assert.deepEqual(Object.keys(item), ['id', 'name', 'bank', 'bankAccount']);
  }
  assert.deepEqual(Object.keys(normalized.defaults), ['payerId', 'payeeId', 'department', 'handler']);

  // 不修改入参
  assert.equal(raw.payers[0].id, ' p1 ');
  assert.equal(raw.payers[0].name, ' 甲公司 ');
  assert.equal(raw.defaults.payerId, ' p5 ');
  assert.equal(raw.version, 7);
});

test('normalizeBaseInfo：defaults 仅接受字符串，引用不存在 ID 清空，引用存在保留', () => {
  const cleaned = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }],
    payees: [{ id: 's1', name: '乙' }],
    defaults: { payerId: 'nope', payeeId: 123, department: null, handler: { x: 1 } },
  });
  assert.deepEqual(cleaned.defaults, EMPTY_DEFAULTS);

  const kept = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }],
    payees: [{ id: 's1', name: '乙' }],
    defaults: { payerId: 'p1', payeeId: 's1', department: ' d ', handler: ' h ' },
  });
  assert.deepEqual(kept.defaults, { payerId: 'p1', payeeId: 's1', department: 'd', handler: 'h' });

  // 默认 ID 张冠李戴：把付款单位 id 填到 payeeId → 清空
  const mismatched = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }],
    payees: [{ id: 's1', name: '乙' }],
    defaults: { payerId: 's1', payeeId: 'p1' },
  });
  assert.deepEqual(mismatched.defaults, EMPTY_DEFAULTS);
});

test('normalizeBaseInfo：每种列表最多保留 BASE_INFO_LIMIT 条，非法项不占名额', () => {
  const payers = Array.from({ length: BASE_INFO_LIMIT + 25 }, (_, i) => ({ id: `p${i}`, name: `公司${i}` }));
  const payees = Array.from({ length: BASE_INFO_LIMIT + 25 }, (_, i) => ({ id: `s${i}`, name: `供应商${i}` }));
  const result = normalizeBaseInfo({ payers, payees });
  assert.equal(result.payers.length, BASE_INFO_LIMIT);
  assert.equal(result.payees.length, BASE_INFO_LIMIT);
  assert.equal(result.payers[0].id, 'p0');
  assert.equal(result.payers.at(-1).id, `p${BASE_INFO_LIMIT - 1}`);
  assert.equal(result.payees[0].id, 's0');
  assert.equal(result.payees.at(-1).id, `s${BASE_INFO_LIMIT - 1}`);

  // 前面混入 300 个非法项，仍应收满 200 条合法项
  const mixed = [
    ...Array.from({ length: 300 }, () => null),
    ...Array.from({ length: 50 }, (_, i) => ({ id: 'dup', name: `重复${i}` })),
    ...payers.slice(0, BASE_INFO_LIMIT),
  ];
  const mixedResult = normalizeBaseInfo({ payers: mixed });
  assert.equal(mixedResult.payers.length, BASE_INFO_LIMIT);
  assert.equal(mixedResult.payers[0].id, 'dup');
  assert.equal(mixedResult.payers.at(-1).id, `p${BASE_INFO_LIMIT - 2}`);
});

test('normalizeBaseInfo：不复制原型链字段，防止原型污染', () => {
  const raw = JSON.parse(
    '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}},'
    + '"payers":[{"id":"p1","name":"甲","__proto__":{"polluted":"item"}}],'
    + '"defaults":{"__proto__":{"payerId":"evil"},"department":"财务"}}',
  );
  const normalized = normalizeBaseInfo(raw);

  assert.equal({}.polluted, undefined);
  assert.equal({}.polluted2, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.getPrototypeOf(normalized), Object.prototype);
  assert.equal(Object.getPrototypeOf(normalized.payers[0]), Object.prototype);
  assert.equal(Object.getPrototypeOf(normalized.defaults), Object.prototype);
  assert.equal(Object.hasOwn(normalized, '__proto__'), false);
  assert.deepEqual(normalized.payers, [{ id: 'p1', name: '甲', taxNo: '', addressPhone: '' }]);
  assert.deepEqual(normalized.defaults, { ...EMPTY_DEFAULTS, department: '财务' });

  // 继承来的 id/name 不算自有字段 → 该项被丢弃
  const inheritedItem = Object.create({ id: 'p9', name: '原型上的名称' });
  inheritedItem.taxNo = 'T9';
  assert.deepEqual(normalizeBaseInfo({ payers: [inheritedItem] }).payers, []);

  // info 本身的 payers 若只挂在原型上，同样不采信
  const inheritedInfo = Object.create({ payers: [{ id: 'p1', name: '原型上的公司' }] });
  assert.deepEqual(normalizeBaseInfo(inheritedInfo), createEmptyBaseInfo());

  // defaults 的继承字段不采信
  const defaultsWithProto = Object.create({ payerId: 'p1', department: '继承部门' });
  defaultsWithProto.handler = '张三';
  assert.deepEqual(normalizeBaseInfo({ defaults: defaultsWithProto }).defaults, { ...EMPTY_DEFAULTS, handler: '张三' });
  assert.equal({}.payerId, undefined);
});

test('loadBaseInfo：读取 JSON 并规范化，不写入 storage', () => {
  const storage = createFakeStorage({
    [KEY]: JSON.stringify({
      version: 5,
      payers: [
        { id: ' p1 ', name: ' 甲公司 ', taxNo: ' T1 ', addressPhone: ' A1 ' },
        { id: 'p1', name: '重复项' },
        { id: 'bad', name: '  ' },
      ],
      payees: [{ id: 's1', name: ' 供应商 ', bank: ' 工行 ', bankAccount: ' 6222 ' }],
      defaults: { payerId: ' p1 ', payeeId: 'nope', department: ' 财务部 ', handler: ' 李四 ' },
    }),
  });

  const loaded = loadBaseInfo(storage);
  assert.deepEqual(loaded, {
    version: 1,
    payers: [{ id: 'p1', name: '甲公司', taxNo: 'T1', addressPhone: 'A1' }],
    payees: [{ id: 's1', name: '供应商', bank: '工行', bankAccount: '6222' }],
    defaults: { payerId: 'p1', payeeId: '', department: '财务部', handler: '李四' },
  });
  assert.deepEqual(storage.calls.get, [KEY]);
  assert.deepEqual(storage.calls.set, []);
  assert.deepEqual(storage.calls.remove, []);

  // 返回全新对象，与 storage 内容无共享引用
  loaded.payers[0].name = '改名';
  loaded.defaults.handler = '王五';
  const reloaded = loadBaseInfo(storage);
  assert.equal(reloaded.payers[0].name, '甲公司');
  assert.equal(reloaded.defaults.handler, '李四');
});

test('loadBaseInfo：没存过、JSON 损坏、取错类型或 storage 不可用一律返回空且不抛错', () => {
  assert.deepEqual(loadBaseInfo(createFakeStorage()), createEmptyBaseInfo());

  const badValues = [
    '{not valid json', '', 'null', '[]', '"just a string"', '123', 'true',
    '{"payers":"oops"}', '{"payers":[', 'undefined',
    123, {}, null, undefined, () => {},
  ];
  for (const badValue of badValues) {
    const storage = createFakeStorage({ [KEY]: badValue });
    assert.deepEqual(
      loadBaseInfo(storage),
      createEmptyBaseInfo(),
      `坏值应降级为空：${typeof badValue === 'string' ? badValue : String(badValue)}`,
    );
    assert.deepEqual(storage.calls.set, [], 'load 不应写入 storage');
  }

  const brokenStorage = createFakeStorage({}, { failGet: new Error('SecurityError: denied') });
  assert.deepEqual(loadBaseInfo(brokenStorage), createEmptyBaseInfo());

  for (const badStorage of [null, {}, { getItem: 'not-a-function' }, { getItem() { throw new Error('boom'); } }]) {
    assert.deepEqual(loadBaseInfo(badStorage), createEmptyBaseInfo());
  }
});

test('loadBaseInfo/saveBaseInfo：默认使用 globalThis.localStorage，其不可用或抛错时安全处理', () => {
  // 访问 localStorage 本身就抛错（例如隐私模式/沙箱）
  withGlobal('localStorage', {
    configurable: true,
    get() {
      throw new Error('SecurityError: localStorage denied');
    },
  }, () => {
    assert.deepEqual(loadBaseInfo(), createEmptyBaseInfo());
    assert.throws(() => saveBaseInfo(createEmptyBaseInfo()), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /保存基础资料失败/);
      assert.match(error.message, CHINESE);
      return true;
    });
  });

  withGlobal('localStorage', { configurable: true, value: undefined }, () => {
    assert.deepEqual(loadBaseInfo(), createEmptyBaseInfo());
    assert.throws(() => saveBaseInfo(createEmptyBaseInfo()), /保存基础资料失败/);
  });

  // 默认 storage 可用时正常读写
  const fake = createFakeStorage({ [KEY]: JSON.stringify({ payers: [{ id: 'p1', name: '甲' }] }) });
  withGlobal('localStorage', { configurable: true, value: fake }, () => {
    assert.deepEqual(loadBaseInfo().payers, [{ id: 'p1', name: '甲', taxNo: '', addressPhone: '' }]);
    const saved = saveBaseInfo(normalizeBaseInfo({ payees: [{ id: 's1', name: '供应商' }] }));
    assert.equal(saved.payees.length, 1);
    assert.equal(JSON.parse(fake.read(KEY)).payees[0].name, '供应商');
  });
});

test('saveBaseInfo：规范化后写入固定键并返回写入内容，不修改入参', () => {
  const storage = createFakeStorage();
  const input = {
    version: 9,
    payers: [
      { id: ' p1 ', name: ' 甲公司 ', taxNo: ' T1 ', addressPhone: ' A1 ', extra: 'x' },
      { id: 'p2', name: '  ' },
      { id: 'p1', name: '重复' },
    ],
    payees: [{ id: 's1', name: ' 供应商 ', bank: ' 工行 ', bankAccount: ' 6222 ' }],
    defaults: { payerId: 'p1', payeeId: 'missing', department: ' 财务部 ', handler: ' 李四 ' },
    extra: 'drop',
  };
  const before = JSON.parse(JSON.stringify(input));

  const expected = {
    version: 1,
    payers: [{ id: 'p1', name: '甲公司', taxNo: 'T1', addressPhone: 'A1' }],
    payees: [{ id: 's1', name: '供应商', bank: '工行', bankAccount: '6222' }],
    defaults: { payerId: 'p1', payeeId: '', department: '财务部', handler: '李四' },
  };

  const result = saveBaseInfo(input, storage);
  assert.deepEqual(result, expected);
  assert.deepEqual(storage.calls.set.map(([key]) => key), [KEY]);
  assert.deepEqual(JSON.parse(storage.read(KEY)), expected);
  assert.equal(storage.read('other'), null);
  assert.deepEqual(storage.calls.get, [], 'save 不需要先读');
  assert.deepEqual(storage.calls.remove, []);
  assert.deepEqual(input, before);

  // 返回值与写入内容无共享引用
  result.payers[0].name = '被改';
  assert.equal(JSON.parse(storage.read(KEY)).payers[0].name, '甲公司');

  // 空/非对象输入也能安全保存为空结构
  const emptyStorage = createFakeStorage();
  assert.deepEqual(saveBaseInfo({}, emptyStorage), createEmptyBaseInfo());
  assert.deepEqual(JSON.parse(emptyStorage.read(KEY)), createEmptyBaseInfo());
  const anotherStorage = createFakeStorage();
  assert.deepEqual(saveBaseInfo(null, anotherStorage), createEmptyBaseInfo());
  assert.deepEqual(JSON.parse(anotherStorage.read(KEY)), createEmptyBaseInfo());
});

test('saveBaseInfo：storage 不可用/配额等写入失败时抛出中文可读 Error', () => {
  const info = createEmptyBaseInfo();

  const unavailableStorages = [
    null,
    {},
    { setItem: 'not-a-function' },
    { getItem() { return null; } },
    { setItem: undefined },
  ];
  for (const badStorage of unavailableStorages) {
    assert.throws(() => saveBaseInfo(info, badStorage), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /保存基础资料失败/);
      assert.match(error.message, /本地存储/);
      assert.match(error.message, CHINESE);
      return true;
    });
  }

  // 配额不足类异常：包装成中文 Error，保留原始 cause
  const quotaError = new Error('QuotaExceededError: storage quota exceeded');
  quotaError.name = 'QuotaExceededError';
  const failingStorage = createFakeStorage({}, { failSet: quotaError });
  assert.throws(() => saveBaseInfo(info, failingStorage), (error) => {
    assert.ok(error instanceof Error);
    assert.notEqual(error, quotaError);
    assert.match(error.message, /保存基础资料失败/);
    assert.match(error.message, CHINESE);
    assert.match(error.message, /空间不足|本地存储/);
    assert.equal(error.cause, quotaError);
    return true;
  });
  assert.deepEqual(failingStorage.calls.set.map(([key]) => key), [KEY]);
  assert.equal(failingStorage.read(KEY), null, '写入失败时不应留下新数据');
  assert.deepEqual(failingStorage.calls.remove, []);

  // 普通异常同样转为中文 Error
  const genericError = new Error('some storage failure');
  const genericStorage = createFakeStorage({}, { failSet: genericError });
  assert.throws(() => saveBaseInfo(info, genericStorage), (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /保存基础资料失败/);
    assert.match(error.message, CHINESE);
    assert.equal(error.cause, genericError);
    return true;
  });
});

test('makeBaseId：优先使用 crypto.randomUUID，格式为 prefix_uuid', () => {
  let calls = 0;
  withGlobal('crypto', {
    configurable: true,
    value: {
      randomUUID() {
        calls += 1;
        return `00000000-0000-4000-8000-${String(calls).padStart(12, '0')}`;
      },
    },
  }, () => {
    assert.equal(makeBaseId('payer'), 'payer_00000000-0000-4000-8000-000000000001');
    assert.equal(makeBaseId('payee'), 'payee_00000000-0000-4000-8000-000000000002');
    assert.equal(makeBaseId(), 'id_00000000-0000-4000-8000-000000000003');
    assert.equal(makeBaseId('  '), 'id_00000000-0000-4000-8000-000000000004');
    assert.equal(makeBaseId(123), 'id_00000000-0000-4000-8000-000000000005');
    assert.equal(makeBaseId(null), 'id_00000000-0000-4000-8000-000000000006');
    assert.equal(calls, 6);
  });

  // 真实运行环境中若 crypto.randomUUID 可用：输出的 uuid 段合法且大量生成不重复
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    const payerId = makeBaseId('payer');
    assert.match(
      payerId,
      /^payer_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    assert.match(makeBaseId(), /^id_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const ids = new Set(Array.from({ length: 300 }, () => makeBaseId('payer')));
    assert.equal(ids.size, 300);
    for (const id of ids) assert.ok(id.startsWith('payer_'));
  }
});

test('makeBaseId：无 crypto/randomUUID 或调用抛错时回退为时间+随机且唯一', () => {
  // crypto 不存在
  withGlobal('crypto', { configurable: true, value: undefined }, () => {
    const ids = new Set(Array.from({ length: 1000 }, () => makeBaseId('payer')));
    assert.equal(ids.size, 1000);
    for (const id of ids) assert.match(id, /^payer_[0-9a-z]+_[0-9a-z]+_[0-9a-z]*$/);
  });

  // crypto 存在但没有 randomUUID
  withGlobal('crypto', { configurable: true, value: {} }, () => {
    const ids = new Set(Array.from({ length: 1000 }, () => makeBaseId('payee')));
    assert.equal(ids.size, 1000);
    for (const id of ids) assert.match(id, /^payee_[0-9a-z]+_[0-9a-z]+_[0-9a-z]*$/);
    assert.match(makeBaseId(), /^id_[0-9a-z]+_[0-9a-z]+_[0-9a-z]*$/);
  });

  // randomUUID 调用抛错 / 返回非字符串
  withGlobal('crypto', {
    configurable: true,
    value: {
      randomUUID() {
        throw new Error('randomUUID disabled');
      },
    },
  }, () => {
    const ids = new Set(Array.from({ length: 1000 }, () => makeBaseId('payer')));
    assert.equal(ids.size, 1000);
    for (const id of ids) assert.ok(id.startsWith('payer_'));
  });

  withGlobal('crypto', { configurable: true, value: { randomUUID: () => undefined } }, () => {
    assert.match(makeBaseId(), /^id_[0-9a-z]+_[0-9a-z]+_[0-9a-z]*$/);
  });
});

test('upsertPayer：无 id 自动生成并追加，不修改入参，同名不自动合并', () => {
  const info = normalizeBaseInfo({
    payers: [{ id: 'p0', name: '已有公司' }],
    defaults: { payerId: 'p0', department: '财务部', handler: '张三' },
  });
  const infoSnapshot = structuredClone(info);
  const input = { name: ' 新公司 ', taxNo: ' TAX-1 ', addressPhone: ' 地址 ', bank: '非白名单字段', extra: 'ignored' };
  const inputSnapshot = structuredClone(input);

  const next = upsertPayer(info, input);
  assert.equal(next.payers.length, 2);
  assert.deepEqual(next.payers[0], info.payers[0]);
  const added = next.payers[1];
  assert.match(added.id, /^payer_/);
  assert.deepEqual(Object.keys(added), ['id', 'name', 'taxNo', 'addressPhone']);
  assert.deepEqual({ ...added, id: '' }, { id: '', name: '新公司', taxNo: 'TAX-1', addressPhone: '地址' });
  assert.deepEqual(next.defaults, { payerId: 'p0', payeeId: '', department: '财务部', handler: '张三' }, 'upsert 不自动改写默认项');
  assert.equal(next.payees.length, 0);

  assert.deepEqual(info, infoSnapshot, '不修改 info 入参');
  assert.deepEqual(input, inputSnapshot, '不修改 payer 入参');

  // 同名但无 id → 生成新 id 再存一条
  const again = upsertPayer(next, { name: ' 新公司 ' });
  assert.equal(again.payers.length, 3);
  assert.notEqual(again.payers[2].id, added.id);
  assert.equal(again.payers[2].name, '新公司');
  assert.deepEqual(next.payers.length, 2, '不修改 next 入参');

  // info 为空/非法同样可用
  const fromEmpty = upsertPayer(createEmptyBaseInfo(), { name: ' 第一家公司 ' });
  assert.equal(fromEmpty.payers.length, 1);
  assert.equal(fromEmpty.payers[0].name, '第一家公司');
  assert.match(fromEmpty.payers[0].id, /^payer_/);
  const fromNull = upsertPayer(null, { name: '空 info 也能加' });
  assert.equal(fromNull.payers.length, 1);
});

test('upsertPayer：带 id 新增/原位替换，字段 trim，非字符串字段回落为空', () => {
  const info = normalizeBaseInfo({
    payers: [
      { id: 'p1', name: '公司一', taxNo: 'T1', addressPhone: 'A1' },
      { id: 'p2', name: '公司二', taxNo: 'T2', addressPhone: 'A2' },
    ],
    defaults: { payerId: 'p2', department: '财务部' },
  });
  const snapshot = structuredClone(info);

  // 新 id → 追加
  const appended = upsertPayer(info, { id: ' p3 ', name: ' 公司三 ', taxNo: 123, addressPhone: ' A3 ', extra: 'x' });
  assert.deepEqual(appended.payers.map((item) => item.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(appended.payers[2], { id: 'p3', name: '公司三', taxNo: '', addressPhone: 'A3' });
  assert.deepEqual(appended.defaults, { payerId: 'p2', payeeId: '', department: '财务部', handler: '' });

  // 已有 id → 原位替换，顺序不变，默认引用保持有效
  const replaced = upsertPayer(info, {
    id: ' p1 ',
    name: ' 公司一（改名） ',
    taxNo: ' T1-new ',
    addressPhone: ' A1-new ',
  });
  assert.deepEqual(replaced.payers.map((item) => item.id), ['p1', 'p2']);
  assert.deepEqual(replaced.payers[0], {
    id: 'p1',
    name: '公司一（改名）',
    taxNo: 'T1-new',
    addressPhone: 'A1-new',
  });
  assert.deepEqual(replaced.payers[1], info.payers[1]);
  assert.deepEqual(replaced.defaults, info.defaults);
  assert.deepEqual(info, snapshot, '不修改 info 入参');

  // 已有 id 用空字符串字段替换 → 字段被清空而不是保留旧值
  const blankFields = upsertPayer(info, { id: 'p1', name: '只剩名称', taxNo: null, addressPhone: undefined });
  assert.deepEqual(blankFields.payers[0], { id: 'p1', name: '只剩名称', taxNo: '', addressPhone: '' });

  // 输入 id 非字符串或全空白 → 视为无 id，生成新项
  const numericId = upsertPayer(info, { id: 99, name: '数字 id 公司' });
  assert.equal(numericId.payers.length, 3);
  assert.match(numericId.payers[2].id, /^payer_/);
  const blankId = upsertPayer(info, { id: '   ', name: '空白 id 公司' });
  assert.equal(blankId.payers.length, 3);
  assert.match(blankId.payers[2].id, /^payer_/);
  assert.equal(blankId.payers[2].name, '空白 id 公司');
});

test('upsertPayer/upsertPayee：空名称或非法输入抛出中文 Error 且不修改入参', () => {
  const info = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }],
    payees: [{ id: 's1', name: '乙' }],
  });
  const snapshot = structuredClone(info);

  const badPayers = [
    { name: '   ' },
    { id: 'p2', name: '' },
    { id: 'p2', name: 123 },
    { id: 'p2', name: null },
    {},
    null,
    undefined,
    'text',
    42,
    [],
    [{ name: '数组不是合法输入' }],
  ];
  for (const bad of badPayers) {
    assert.throws(() => upsertPayer(info, bad), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /付款单位/);
      assert.match(error.message, CHINESE);
      return true;
    });
  }

  const badPayees = [{ name: '   ' }, { id: 's2', name: 0 }, {}, null, undefined, 'x', 7, [], { name: [] }];
  for (const bad of badPayees) {
    assert.throws(() => upsertPayee(info, bad), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /收款单位/);
      assert.match(error.message, CHINESE);
      return true;
    });
  }

  assert.deepEqual(info, snapshot, '抛错路径不得修改入参');
});

test('upsertPayer/upsertPayee：达到上限后新增抛中文 Error，原位替换仍可用', () => {
  const payers = Array.from({ length: BASE_INFO_LIMIT }, (_, i) => ({ id: `p${i}`, name: `公司${i}` }));
  const info = normalizeBaseInfo({ payers });
  assert.equal(info.payers.length, BASE_INFO_LIMIT);

  for (const input of [{ name: '超限公司' }, { id: 'p-new', name: '超限公司' }, { id: '   ', name: '超限公司' }]) {
    assert.throws(() => upsertPayer(info, input), (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /付款单位/);
      assert.match(error.message, /最多/);
      assert.match(error.message, CHINESE);
      return true;
    });
  }
  assert.equal(info.payers.length, BASE_INFO_LIMIT, '失败的 upsert 不修改 info');

  const replaced = upsertPayer(info, { id: 'p0', name: '公司零（改）' });
  assert.equal(replaced.payers.length, BASE_INFO_LIMIT);
  assert.equal(replaced.payers[0].name, '公司零（改）');
  assert.equal(replaced.payers[1].name, '公司1');
  assert.equal(info.payers[0].name, '公司0');

  const payees = Array.from({ length: BASE_INFO_LIMIT }, (_, i) => ({ id: `s${i}`, name: `供应商${i}` }));
  const payeeInfo = normalizeBaseInfo({ payees });
  assert.throws(() => upsertPayee(payeeInfo, { name: '超限供应商' }), (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /收款单位/);
    assert.match(error.message, /最多/);
    return true;
  });
  const payeeReplaced = upsertPayee(payeeInfo, { id: 's1', name: '供应商一（改）', bank: ' 工行 ', bankAccount: ' 6222 ' });
  assert.equal(payeeReplaced.payees.length, BASE_INFO_LIMIT);
  assert.equal(payeeReplaced.payees[1].name, '供应商一（改）');
  assert.equal(payeeReplaced.payees[1].bank, '工行');
  assert.equal(payeeReplaced.payees[1].bankAccount, '6222');
});

test('upsertPayee：字段为 name/bank/bankAccount，前缀 payee，只复制白名单字段', () => {
  const info = normalizeBaseInfo({ payees: [{ id: 's1', name: '供应商一' }] });
  const snapshot = structuredClone(info);
  const input = {
    name: ' 供应商二 ',
    bank: ' 建设银行 ',
    bankAccount: ' 6217 0000 ',
    taxNo: 'should-drop',
    addressPhone: 'should-drop',
    extra: 'should-drop',
  };
  const inputSnapshot = structuredClone(input);

  const next = upsertPayee(info, input);
  assert.equal(next.payees.length, 2);
  const added = next.payees[1];
  assert.match(added.id, /^payee_/);
  assert.deepEqual(Object.keys(added), ['id', 'name', 'bank', 'bankAccount']);
  assert.deepEqual({ ...added, id: '' }, { id: '', name: '供应商二', bank: '建设银行', bankAccount: '6217 0000' });
  assert.deepEqual(next.defaults, EMPTY_DEFAULTS);
  assert.deepEqual(info, snapshot);
  assert.deepEqual(input, inputSnapshot);

  // 替换已有 payee：默认引用保持
  const withDefault = setBaseDefaults(next, {
    payeeId: added.id,
    department: '采购部',
    handler: '王五',
  });
  const replaced = upsertPayee(withDefault, {
    id: added.id,
    name: ' 供应商二（改） ',
    bank: 1,
    bankAccount: null,
  });
  assert.equal(replaced.payees.length, 2);
  assert.equal(replaced.payees[1].name, '供应商二（改）');
  assert.equal(replaced.payees[1].bank, '');
  assert.equal(replaced.payees[1].bankAccount, '');
  assert.equal(replaced.defaults.payeeId, added.id);
  assert.equal(replaced.defaults.department, '采购部');
  assert.equal(replaced.defaults.handler, '王五');

  // 带 id 新增 payee → 追加
  const appended = upsertPayee(info, { id: ' s9 ', name: '供应商九', bank: ' 农行 ', bankAccount: ' 6228 ' });
  assert.deepEqual(appended.payees.map((item) => item.id), ['s1', 's9']);
  assert.deepEqual(appended.payees[1], { id: 's9', name: '供应商九', bank: '农行', bankAccount: '6228' });
});

test('upsertPayer：返回前会规范化原 info 中的非法项与悬空默认 ID', () => {
  const dirty = {
    version: 5,
    payers: [
      { id: 'p1', name: ' 甲 ' },
      { id: 'p2', name: '  ' },
      { id: 'p1', name: '重复' },
      { id: '', name: '空 id' },
    ],
    defaults: { payerId: 'p2', department: ' 财务 ' },
  };

  const next = upsertPayer(dirty, { id: 'p3', name: ' 丙 ' });
  assert.deepEqual(next.payers, [
    { id: 'p1', name: '甲', taxNo: '', addressPhone: '' },
    { id: 'p3', name: '丙', taxNo: '', addressPhone: '' },
  ]);
  assert.deepEqual(next.defaults, { payerId: '', payeeId: '', department: '财务', handler: '' });
  assert.equal(next.version, 1);
  assert.equal(dirty.payers[0].name, ' 甲 ', 'dirty 入参未被改动');
  assert.equal(dirty.version, 5);
});

test('removePayer：删除付款单位并只清理对应默认 payerId，不修改入参', () => {
  const info = normalizeBaseInfo({
    payers: [
      { id: 'p1', name: '公司一' },
      { id: 'p2', name: '公司二' },
    ],
    payees: [{ id: 's1', name: '供应商一' }],
    defaults: { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '张三' },
  });
  const snapshot = structuredClone(info);

  // 删除默认付款单位 → payerId 清空，其他默认保留
  const next = removePayer(info, ' p2 ');
  assert.deepEqual(next.payers, [{ id: 'p1', name: '公司一', taxNo: '', addressPhone: '' }]);
  assert.deepEqual(next.payees, info.payees);
  assert.deepEqual(next.defaults, { payerId: '', payeeId: 's1', department: '财务部', handler: '张三' });
  assert.deepEqual(info, snapshot);

  // 删除非默认付款单位 → 默认不变
  const next2 = removePayer(info, 'p1');
  assert.deepEqual(next2.payers.map((item) => item.id), ['p2']);
  assert.deepEqual(next2.defaults, { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '张三' });

  // 反复删除不存在的 id → 幂等，返回等值新对象
  const next3 = removePayer(next, 'p2');
  assert.deepEqual(next3, next);
  assert.notEqual(next3, next);

  // 不存在/非法 id → 返回规范化副本，不抛错
  for (const badId of ['missing', '', '   ', null, undefined, 42, { id: 'p2' }]) {
    const result = removePayer(info, badId);
    assert.deepEqual(result, info);
    assert.notEqual(result, info);
  }

  // 原数据带悬空默认 → 删除返回时被清理
  const dirty = { payers: [{ id: 'p1', name: '甲' }], defaults: { payerId: 'ghost', handler: ' 李四 ' } };
  const cleaned = removePayer(dirty, 'nope');
  assert.deepEqual(cleaned.defaults, { payerId: '', payeeId: '', department: '', handler: '李四' });
});

test('removePayee：删除收款单位并只清理对应默认 payeeId，不修改入参', () => {
  const info = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '公司一' }],
    payees: [
      { id: 's1', name: '供应商一', bank: '工行', bankAccount: '6222' },
      { id: 's2', name: '供应商二', bank: '建行', bankAccount: '6217' },
    ],
    defaults: { payerId: 'p1', payeeId: 's1', department: '采购部', handler: '王五' },
  });
  const snapshot = structuredClone(info);

  const next = removePayee(info, 's1');
  assert.deepEqual(next.payees, [{ id: 's2', name: '供应商二', bank: '建行', bankAccount: '6217' }]);
  assert.deepEqual(next.payers, info.payers);
  assert.deepEqual(next.defaults, { payerId: 'p1', payeeId: '', department: '采购部', handler: '王五' });
  assert.deepEqual(info, snapshot);

  // 删除非默认收款单位 → 默认保留
  const keepDefault = removePayee(info, 's2');
  assert.deepEqual(keepDefault.payees.map((item) => item.id), ['s1']);
  assert.deepEqual(keepDefault.defaults, { payerId: 'p1', payeeId: 's1', department: '采购部', handler: '王五' });

  // 不存在/非法 id 安全返回副本
  const noop = removePayee(info, 'ghost');
  assert.deepEqual(noop, info);
  assert.notEqual(noop, info);
  assert.deepEqual(removePayee(info, null), info);
  assert.deepEqual(removePayee(info, 123), info);
  assert.deepEqual(removePayee(info, '   '), info);

  // 删除全部收款单位后 payeeId 必为空
  const allRemoved = removePayee(removePayee(info, 's2'), 's1');
  assert.deepEqual(allRemoved.payees, []);
  assert.equal(allRemoved.defaults.payeeId, '');
  assert.equal(allRemoved.defaults.payerId, 'p1');
});

test('setBaseDefaults：合并提供的字段，忽略未知/非字符串字段，不修改入参', () => {
  const info = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }, { id: 'p2', name: '乙' }],
    payees: [{ id: 's1', name: '供应商' }],
    defaults: { payerId: 'p1', payeeId: '', department: '旧部门', handler: '旧经办人' },
  });
  const snapshot = structuredClone(info);

  const merged = setBaseDefaults(info, {
    payeeId: ' s1 ',
    department: ' 财务部 ',
    handler: ' 张三 ',
    payerId: 'p2',
    extra: '非法字段',
    taxNo: '非法字段',
  });
  assert.deepEqual(merged.defaults, { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '张三' });
  assert.equal(Object.hasOwn(merged.defaults, 'extra'), false);
  assert.equal(Object.hasOwn(merged.defaults, 'taxNo'), false);
  assert.deepEqual(Object.keys(merged.defaults), ['payerId', 'payeeId', 'department', 'handler']);
  assert.deepEqual(merged.payers, info.payers);
  assert.deepEqual(merged.payees, info.payees);
  assert.deepEqual(info, snapshot);

  // 只提供部分字段 → 其它字段保留
  const partial = setBaseDefaults(merged, { handler: ' 李四 ' });
  assert.deepEqual(partial.defaults, { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '李四' });
  assert.deepEqual(merged.defaults.handler, '张三', '不修改 merged 入参');

  // 空字符串/全空白 → 清空对应字段
  const cleared = setBaseDefaults(partial, { department: '   ', payerId: '' });
  assert.deepEqual(cleared.defaults, { payerId: '', payeeId: 's1', department: '', handler: '李四' });

  // 非字符串值忽略，保留旧值
  const ignored = setBaseDefaults(partial, { payerId: 123, payeeId: null, department: { x: 1 }, handler: ['张三'] });
  assert.deepEqual(ignored.defaults, partial.defaults);
  assert.notEqual(ignored.defaults, partial.defaults);

  // 继承属性不采信，只认自有属性
  const inheritedPatch = Object.create({ payerId: 'p1', department: '继承部门' });
  inheritedPatch.handler = ' 王五 ';
  const inheritedResult = setBaseDefaults(partial, inheritedPatch);
  assert.deepEqual(inheritedResult.defaults, { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '王五' });
  assert.deepEqual(partial.defaults, { payerId: 'p2', payeeId: 's1', department: '财务部', handler: '李四' });
});

test('setBaseDefaults：引用不存在的 ID 被清空，非法 patch 忽略', () => {
  const info = normalizeBaseInfo({
    payers: [{ id: 'p1', name: '甲' }],
    payees: [{ id: 's1', name: '供应商' }],
    defaults: { payerId: 'p1', payeeId: 's1', department: '财务部', handler: '张三' },
  });
  const snapshot = structuredClone(info);

  // payerId 指向不存在 → 该字段清空，其它字段按 patch 生效
  const dangling = setBaseDefaults(info, { payerId: 'ghost', handler: '李四' });
  assert.deepEqual(dangling.defaults, { payerId: '', payeeId: 's1', department: '财务部', handler: '李四' });

  // payeeId 填了 payer 的 id（不在 payees 中）→ 清空
  const wrongRef = setBaseDefaults(info, { payeeId: 'p1' });
  assert.deepEqual(wrongRef.defaults, { payerId: 'p1', payeeId: '', department: '财务部', handler: '张三' });
  assert.deepEqual(info, snapshot);

  // 非法 patch → 返回规范化后的新对象，默认值不变
  for (const badPatch of [null, undefined, 'text', 42, true, [], [{ payerId: 'ghost' }], () => {}]) {
    const result = setBaseDefaults(info, badPatch);
    assert.deepEqual(result, info);
    assert.notEqual(result, info);
  }

  // patch 含 __proto__ 自有键 → 不污染原型、不改变默认 payerId
  const pollutedPatch = JSON.parse('{"__proto__":{"payerId":"ghost"},"handler":"王五"}');
  const safe = setBaseDefaults(info, pollutedPatch);
  assert.equal({}.payerId, undefined);
  assert.equal(Object.prototype.payerId, undefined);
  assert.equal(Object.hasOwn(safe.defaults, 'payerId'), true);
  assert.deepEqual(safe.defaults, { payerId: 'p1', payeeId: 's1', department: '财务部', handler: '王五' });

  // 原始 info 本身带悬空默认 → 调用后被清理
  const dirty = { payers: [{ id: 'p1', name: '甲' }], defaults: { payerId: 'ghost', payeeId: 'ghost', handler: '张三' } };
  const cleaned = setBaseDefaults(dirty, { department: ' 财务部 ' });
  assert.deepEqual(cleaned.defaults, { payerId: '', payeeId: '', department: '财务部', handler: '张三' });
  assert.equal(dirty.defaults.payerId, 'ghost', '不修改 dirty 入参');
});

test('端到端：upsert → setBaseDefaults → save → load 往返一致，且不自动落盘', () => {
  const storage = createFakeStorage();
  let info = createEmptyBaseInfo();

  // 仅内存操作期间不写 storage
  info = upsertPayer(info, { id: ' p1 ', name: ' 我方公司 ', taxNo: ' 税号 ', addressPhone: ' 地址 ' });
  info = upsertPayee(info, { name: ' 供应商 ', bank: ' 工行 ', bankAccount: ' 6222 ' });
  assert.equal(storage.calls.set.length, 0, 'upsert 不自动写入 storage');

  info = setBaseDefaults(info, { payerId: 'p1', payeeId: info.payees[0].id, department: ' 财务部 ', handler: ' 张三 ' });
  assert.equal(storage.calls.set.length, 0, 'setBaseDefaults 不自动写入 storage');

  const saved = saveBaseInfo(info, storage);
  assert.equal(storage.calls.set.length, 1);
  assert.equal(storage.calls.set[0][0], KEY);

  const loaded = loadBaseInfo(storage);
  assert.deepEqual(loaded, saved);
  assert.equal(loaded.payers.length, 1);
  assert.equal(loaded.payers[0].name, '我方公司');
  assert.equal(loaded.payers[0].taxNo, '税号');
  assert.equal(loaded.payers[0].addressPhone, '地址');
  assert.equal(loaded.payees.length, 1);
  assert.equal(loaded.payees[0].name, '供应商');
  assert.equal(loaded.payees[0].bank, '工行');
  assert.equal(loaded.payees[0].bankAccount, '6222');
  assert.match(loaded.payees[0].id, /^payee_/);
  assert.equal(loaded.defaults.payerId, 'p1');
  assert.equal(loaded.defaults.payeeId, loaded.payees[0].id);
  assert.equal(loaded.defaults.department, '财务部');
  assert.equal(loaded.defaults.handler, '张三');

  // 重新载入后的数据可继续编辑并再次保存
  const edited = removePayer(loaded, 'p1');
  assert.equal(edited.defaults.payerId, '');
  const resaved = saveBaseInfo(edited, storage);
  assert.deepEqual(loadBaseInfo(storage), resaved);
  assert.equal(loadBaseInfo(storage).payers.length, 0);
  assert.equal(loadBaseInfo(storage).payees.length, 1);
});

/* ------------------------------------------------------------------ */
/* 登录账号 scope 隔离                                                  */
/* ------------------------------------------------------------------ */

test('getBaseInfoStorageKey：无 scope 保持原键；有 scope 加安全后缀且每次动态计算', () => {
  assert.equal(getBaseInfoStorageKey(), KEY);
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'user-1' }, () => {
    assert.equal(getBaseInfoStorageKey(), `${KEY}:user-1`);
    // scope 变化后同一模块不缓存旧值
    globalThis.__PRINT_TOOLBOX_SCOPE__ = 'user-2';
    assert.equal(getBaseInfoStorageKey(), `${KEY}:user-2`);
  });
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: '../a b:c' }, () => {
    assert.equal(getBaseInfoStorageKey(), `${KEY}:a_b_c`);
  });
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: '   ' }, () => {
    assert.equal(getBaseInfoStorageKey(), KEY);
  });
  assert.equal(getBaseInfoStorageKey(), KEY);
});

test('不同账号 scope 的基础资料读写互不可见，业务数据不互相覆盖', () => {
  const storage = createFakeStorage();
  const infoA = upsertPayee(createEmptyBaseInfo(), {
    id: 'p-a', name: '收款单位 A', bank: 'A 银行', bankAccount: '000A',
  });
  const infoB = upsertPayee(createEmptyBaseInfo(), {
    id: 'p-b', name: '收款单位 B', bank: 'B 银行', bankAccount: '000B',
  });

  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-a' }, () => {
    saveBaseInfo(infoA, storage);
  });
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-b' }, () => {
    // 新账号看不到 acct-a 的数据
    assert.deepEqual(loadBaseInfo(storage), createEmptyBaseInfo());
    saveBaseInfo(infoB, storage);
    assert.equal(loadBaseInfo(storage).payees[0].name, '收款单位 B');
  });
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-a' }, () => {
    assert.equal(loadBaseInfo(storage).payees[0].name, '收款单位 A');
  });

  // 无 scope 时（静态站 / DSH / 测试）使用基础键，与账号隔离键互不干扰
  assert.equal(storage.read(KEY), null);
  assert.ok(storage.read(`${KEY}:acct-a`));
  assert.ok(storage.read(`${KEY}:acct-b`));
  saveBaseInfo(infoA, storage);
  assert.ok(storage.read(KEY));
  assert.equal(loadBaseInfo(storage).payees[0].name, '收款单位 A');
  // 清理无 scope 键后，账号键数据仍在
  storage.removeItem(KEY);
  assert.equal(loadBaseInfo(storage).payees.length, 0);
  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-a' }, () => {
    assert.equal(loadBaseInfo(storage).payees[0].name, '收款单位 A');
  });
});
