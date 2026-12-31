import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BASE_INFO_STORAGE_KEY,
  getBaseInfoStorageKey,
  getScopedStorageKey,
} from '../src/standalone/baseInfoStore.js';
import {
  PAYMENT_PRESET_BUILTINS,
  PAYMENT_PRESET_FIELDS,
  PAYMENT_PRESET_LIMIT,
  PAYMENT_PRESET_STORAGE_KEY,
  addPaymentPresetValue,
  createEmptyPaymentPresetState,
  getPaymentPresetOptions,
  loadPaymentPresetState,
  normalizePaymentPresetState,
  persistPaymentPresetState,
  savePaymentPresetState,
} from '../src/standalone/paymentPresetStore.js';

const KEY = 'print-toolbox:payment-request:field-presets:v1';
const BASE_KEY = 'print-toolbox:payment-request:base-info:v1';
const SIGN_FIELDS = [
  'signCashier',
  'signGeneralManager',
  'signFinanceManager',
  'signDepartmentHead',
  'signHandler',
];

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

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('常量与内置预置：字段白名单 8 项，部门/开户行/理由各 8–12 项，签字栏允许为空', () => {
  assert.equal(KEY, PAYMENT_PRESET_STORAGE_KEY);
  assert.equal(PAYMENT_PRESET_STORAGE_KEY, 'print-toolbox:payment-request:field-presets:v1');
  assert.equal(PAYMENT_PRESET_LIMIT, 20);
  assert.deepEqual(
    [...PAYMENT_PRESET_FIELDS],
    ['department', 'payeeBank', 'reason', ...SIGN_FIELDS],
  );
  assert.deepEqual(Object.keys(PAYMENT_PRESET_BUILTINS), [...PAYMENT_PRESET_FIELDS]);
  assert.ok(Object.isFrozen(PAYMENT_PRESET_BUILTINS));
  assert.ok(Object.isFrozen(PAYMENT_PRESET_FIELDS));
  for (const field of PAYMENT_PRESET_FIELDS) {
    assert.ok(Array.isArray(PAYMENT_PRESET_BUILTINS[field]));
    assert.ok(Object.isFrozen(PAYMENT_PRESET_BUILTINS[field]));
  }
  for (const field of ['department', 'payeeBank', 'reason']) {
    const list = PAYMENT_PRESET_BUILTINS[field];
    assert.ok(list.length >= 8 && list.length <= 12, `${field} 应有 8–12 项，实际 ${list.length}`);
    assert.equal(new Set(list).size, list.length, `${field} 不应重复`);
    for (const item of list) assert.equal(item, item.trim());
  }
  for (const field of SIGN_FIELDS) {
    assert.deepEqual([...PAYMENT_PRESET_BUILTINS[field]], []);
  }
});

test('createEmptyPaymentPresetState：全新独立结构，所有字段均有独立空 recent', () => {
  const a = createEmptyPaymentPresetState();
  const b = createEmptyPaymentPresetState();
  assert.equal(a.version, 1);
  assert.deepEqual(Object.keys(a.recent), [...PAYMENT_PRESET_FIELDS]);
  for (const field of PAYMENT_PRESET_FIELDS) assert.deepEqual(a.recent[field], []);
  a.recent.department.push('财务部');
  assert.deepEqual(b.recent.department, []);
});

test('normalizePaymentPresetState：容错坏输入、未知字段、原型污染，trim/去重/上限 20', () => {
  for (const bad of [undefined, null, 0, 1, true, 'x', [], () => {}, Symbol('x'), new Map()]) {
    assert.deepEqual(normalizePaymentPresetState(bad), createEmptyPaymentPresetState());
  }
  assert.deepEqual(normalizePaymentPresetState({ recent: 'bad' }), createEmptyPaymentPresetState());
  assert.deepEqual(normalizePaymentPresetState({ recent: [] }), createEmptyPaymentPresetState());
  assert.deepEqual(normalizePaymentPresetState({ recent: null }), createEmptyPaymentPresetState());

  const raw = {
    version: 999,
    extra: 'drop',
    recent: {
      department: ['  财务部  ', '', '   ', '财务部', 42, null, '销售部', '财务部'],
      payeeBank: 'not-array',
      unknownField: ['x'],
      __proto__: ['polluted'],
      constructor: ['bad'],
    },
  };
  const normalized = normalizePaymentPresetState(raw);
  assert.deepEqual(normalized, {
    version: 1,
    recent: {
      ...createEmptyPaymentPresetState().recent,
      department: ['财务部', '销售部'],
    },
  });
  assert.equal(Object.getPrototypeOf(normalized.recent), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized.recent, 'unknownField'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized.recent, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized.recent, 'constructor'), false);
  // 不修改入参
  assert.deepEqual(raw.recent.department, ['  财务部  ', '', '   ', '财务部', 42, null, '销售部', '财务部']);

  // 上限 20，保持顺序
  const many = Array.from({ length: 30 }, (_, index) => ` 值-${index} `);
  const limited = normalizePaymentPresetState({ recent: { reason: many } });
  assert.equal(limited.recent.reason.length, PAYMENT_PRESET_LIMIT);
  assert.equal(limited.recent.reason[0], '值-0');
  assert.equal(limited.recent.reason[19], '值-19');
  // 空对象/原型污染 recent 对象安全降级
  const pollutedRecent = JSON.parse('{"recent":{"department":["财务部"],"__proto__":{"x":1}}}');
  const normPolluted = normalizePaymentPresetState(pollutedRecent);
  assert.deepEqual(normPolluted.recent.department, ['财务部']);
  assert.equal(Object.prototype.hasOwnProperty.call(normPolluted.recent, '__proto__'), false);
});

test('addPaymentPresetValue：纯函数、新值置顶、去重、空/未知/内置值不生效、上限 20', () => {
  const state0 = createEmptyPaymentPresetState();
  const snapshot0 = clone(state0);

  const state1 = addPaymentPresetValue(state0, 'department', '  采购中心  ');
  assert.deepEqual(state0, snapshot0, '不得修改入参');
  assert.notEqual(state1, state0);
  assert.deepEqual(state1.recent.department, ['采购中心']);
  assert.deepEqual(state0.recent.department, []);

  const state2 = addPaymentPresetValue(state1, 'department', '采购中心');
  assert.deepEqual(state2.recent.department, ['采购中心'], '已在顶端不重复');
  assert.notEqual(state2, state1);

  const state3 = addPaymentPresetValue(state2, 'department', '行政部');
  assert.deepEqual(state3.recent.department, ['行政部', '采购中心']);
  const state4 = addPaymentPresetValue(state3, 'department', '采购中心');
  assert.deepEqual(state4.recent.department, ['采购中心', '行政部'], '旧值提到最前');
  assert.deepEqual(state3.recent.department, ['行政部', '采购中心'], '不修改 state3');

  // 空值/非字符串/未知字段
  for (const value of ['', '   ', null, undefined, 42, {}, ['x']]) {
    const next = addPaymentPresetValue(state3, 'department', value);
    assert.deepEqual(next.recent.department, ['行政部', '采购中心']);
    assert.notEqual(next, state3);
  }
  const unknown = addPaymentPresetValue(state3, 'unknown', 'value');
  assert.deepEqual(unknown, normalizePaymentPresetState(state3));
  const proto = addPaymentPresetValue(state3, '__proto__', 'polluted');
  assert.deepEqual(proto, normalizePaymentPresetState(state3));
  const proto2 = addPaymentPresetValue(state3, 'constructor', 'polluted');
  assert.deepEqual(proto2, normalizePaymentPresetState(state3));

  // 内置预置值不重复写入 recent
  const builtinValue = PAYMENT_PRESET_BUILTINS.reason[0];
  const builtinState = addPaymentPresetValue(state3, 'reason', builtinValue);
  assert.deepEqual(builtinState.recent.reason, []);
  const bankBuiltin = addPaymentPresetValue(state3, 'payeeBank', ` ${PAYMENT_PRESET_BUILTINS.payeeBank[1]} `);
  assert.deepEqual(bankBuiltin.recent.payeeBank, []);

  // 签字栏字段允许
  const signState = addPaymentPresetValue(state3, 'signHandler', ' 张三 ');
  assert.deepEqual(signState.recent.signHandler, ['张三']);

  // 上限 20：新值置顶并裁掉最旧
  let manyState = createEmptyPaymentPresetState();
  for (let i = 0; i < 25; i += 1) manyState = addPaymentPresetValue(manyState, 'reason', `自定义-${i}`);
  assert.equal(manyState.recent.reason.length, 20);
  assert.equal(manyState.recent.reason[0], '自定义-24');
  assert.equal(manyState.recent.reason[19], '自定义-5');
  assert.equal(manyState.recent.reason.includes('自定义-0'), false);
});

test('getPaymentPresetOptions：顺序 extras → 内置 → recent；trim/去重/空；未知字段返回空', () => {
  const state = addPaymentPresetValue(
    addPaymentPresetValue(
      addPaymentPresetValue(createEmptyPaymentPresetState(), 'department', '采购中心'),
      'department',
      '财务部',
    ),
    'department',
    '总经办',
  );
  // recent: ['总经办','财务部','采购中心']；内置首项 '总经办'，extras 可含默认值 '财务部'
  const options = getPaymentPresetOptions('department', state, ['  财务部 ', '', '  定制部 ', '财务部', null, 42, '定制部']);
  assert.deepEqual(options.slice(0, 4), ['财务部', '定制部', '总经办', '人事行政部']);
  assert.equal(new Set(options).size, options.length, '结果必须去重');
  assert.equal(options.includes('采购中心'), true);
  assert.equal(options.filter((item) => item === '财务部').length, 1);
  assert.ok(options.every((item) => typeof item === 'string' && item === item.trim() && item.length > 0));

  const bankOptions = getPaymentPresetOptions('payeeBank', createEmptyPaymentPresetState());
  assert.deepEqual(bankOptions, [...PAYMENT_PRESET_BUILTINS.payeeBank]);
  const reasonOptions = getPaymentPresetOptions('reason', state);
  assert.equal(reasonOptions[0], PAYMENT_PRESET_BUILTINS.reason[0]);
  assert.equal(reasonOptions.length, PAYMENT_PRESET_BUILTINS.reason.length);

  const handlerState = addPaymentPresetValue(createEmptyPaymentPresetState(), 'signHandler', '李四');
  assert.deepEqual(getPaymentPresetOptions('signHandler', handlerState, ['张三']), ['张三', '李四']);
  assert.deepEqual(getPaymentPresetOptions('signCashier', createEmptyPaymentPresetState()), []);
  assert.deepEqual(getPaymentPresetOptions('signHandler', handlerState, '张三'), ['张三', '李四'], 'extras 可为字符串');
  assert.deepEqual(getPaymentPresetOptions('unknown', state, ['x']), []);
  assert.deepEqual(getPaymentPresetOptions('__proto__', state, ['x']), []);
  assert.deepEqual(getPaymentPresetOptions('', state), []);
  assert.deepEqual(getPaymentPresetOptions('department', null, []), [...PAYMENT_PRESET_BUILTINS.department]);
});

test('load/save/persist：roundtrip、损坏 JSON 降级、storage 异常安全', () => {
  const storage = createFakeStorage();
  const saved = savePaymentPresetState({
    version: 1,
    recent: { department: [' 财务部 ', '财务部', ''], reason: ['采购货款'] },
  }, storage);
  assert.deepEqual(saved.recent.department, ['财务部']);
  assert.equal(storage.calls.set.length, 1);
  assert.equal(storage.calls.set[0][0], PAYMENT_PRESET_STORAGE_KEY);
  const parsed = JSON.parse(storage.read(PAYMENT_PRESET_STORAGE_KEY));
  assert.equal(parsed.version, 1);
  assert.deepEqual(parsed.recent.department, ['财务部']);
  assert.deepEqual(parsed.recent.reason, ['采购货款']);
  assert.deepEqual(parsed.recent.signHandler, []);

  const loaded = loadPaymentPresetState(storage);
  assert.deepEqual(loaded.recent.department, ['财务部']);
  assert.deepEqual(loaded.recent.reason, ['采购货款']);

  // 损坏 JSON / 错误结构 → 空状态，不抛错
  const broken = createFakeStorage({ [PAYMENT_PRESET_STORAGE_KEY]: '{bad json' });
  assert.deepEqual(loadPaymentPresetState(broken), createEmptyPaymentPresetState());
  const emptyArr = createFakeStorage({ [PAYMENT_PRESET_STORAGE_KEY]: '[]' });
  assert.deepEqual(loadPaymentPresetState(emptyArr), createEmptyPaymentPresetState());
  // 未知键不影响
  const missing = createFakeStorage({ other: 'x' });
  assert.deepEqual(loadPaymentPresetState(missing), createEmptyPaymentPresetState());

  // 读取抛错 → 空
  const failGet = createFakeStorage({}, { failGet: new Error('denied') });
  assert.deepEqual(loadPaymentPresetState(failGet), createEmptyPaymentPresetState());
  // storage 不可用 → 空
  assert.deepEqual(loadPaymentPresetState(null), createEmptyPaymentPresetState());
  assert.deepEqual(loadPaymentPresetState({}), createEmptyPaymentPresetState());

  // 写入失败：save 抛可读中文错误；persist 吞掉返回 false；不破坏现有存储
  const failSet = createFakeStorage({ [PAYMENT_PRESET_STORAGE_KEY]: 'old-value' }, { failSet: new Error('quota') });
  assert.throws(() => savePaymentPresetState(createEmptyPaymentPresetState(), failSet), /保存字段预置失败/);
  assert.equal(persistPaymentPresetState(createEmptyPaymentPresetState(), failSet), false);
  assert.equal(failSet.read(PAYMENT_PRESET_STORAGE_KEY), 'old-value');
  assert.equal(persistPaymentPresetState(createEmptyPaymentPresetState(), null), false);
  assert.equal(persistPaymentPresetState(createEmptyPaymentPresetState(), storage), true);

  // 默认使用 globalThis.localStorage
  withGlobal('localStorage', { configurable: true, writable: true, value: storage }, () => {
    const s = addPaymentPresetValue(createEmptyPaymentPresetState(), 'department', '技术中心');
    assert.equal(persistPaymentPresetState(s), true);
    assert.deepEqual(loadPaymentPresetState().recent.department, ['技术中心']);
  });
  withGlobal('localStorage', { configurable: true, writable: true, value: undefined }, () => {
    assert.deepEqual(loadPaymentPresetState(), createEmptyPaymentPresetState());
    assert.equal(persistPaymentPresetState(createEmptyPaymentPresetState()), false);
  });
});

test('账号 scope 隔离：键随 __PRINT_TOOLBOX_SCOPE__ 动态变化，不同账号读写互不可见；baseInfo 原键不变', () => {
  const storage = createFakeStorage();

  // getScopedStorageKey / getBaseInfoStorageKey 的键计算规则
  assert.equal(getScopedStorageKey(BASE_INFO_STORAGE_KEY), BASE_KEY);
  assert.equal(getBaseInfoStorageKey(), BASE_KEY);
  assert.equal(BASE_INFO_STORAGE_KEY, BASE_KEY);
  assert.equal(getBaseInfoStorageKey(), getScopedStorageKey(BASE_INFO_STORAGE_KEY));
  assert.equal(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY), PAYMENT_PRESET_STORAGE_KEY);

  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-a' }, () => {
    assert.equal(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY), `${PAYMENT_PRESET_STORAGE_KEY}:acct-a`);
    assert.equal(getBaseInfoStorageKey(), `${BASE_KEY}:acct-a`);
    assert.equal(getScopedStorageKey(BASE_INFO_STORAGE_KEY), getBaseInfoStorageKey());
    const a = addPaymentPresetValue(createEmptyPaymentPresetState(), 'department', 'A 部门');
    assert.equal(persistPaymentPresetState(a, storage), true);
    assert.ok(storage.read(`${PAYMENT_PRESET_STORAGE_KEY}:acct-a`));
    assert.equal(storage.read(PAYMENT_PRESET_STORAGE_KEY), null);
  });

  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-b' }, () => {
    assert.equal(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY), `${PAYMENT_PRESET_STORAGE_KEY}:acct-b`);
    // 新账号看不到 acct-a 的 recent
    assert.deepEqual(loadPaymentPresetState(storage), createEmptyPaymentPresetState());
    const b = addPaymentPresetValue(createEmptyPaymentPresetState(), 'department', 'B 部门');
    assert.equal(persistPaymentPresetState(b, storage), true);
    assert.deepEqual(loadPaymentPresetState(storage).recent.department, ['B 部门']);
  });

  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: 'acct-a' }, () => {
    assert.deepEqual(loadPaymentPresetState(storage).recent.department, ['A 部门']);
  });

  withGlobal('__PRINT_TOOLBOX_SCOPE__', { configurable: true, writable: true, value: '../evil name' }, () => {
    assert.equal(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY), `${PAYMENT_PRESET_STORAGE_KEY}:evil_name`);
  });

  // 无 scope 时按基础键读写，互不干扰
  const legacyState = addPaymentPresetValue(createEmptyPaymentPresetState(), 'reason', '旧站理由');
  assert.equal(persistPaymentPresetState(legacyState, storage), true);
  assert.deepEqual(loadPaymentPresetState(storage).recent.reason, ['旧站理由']);
  assert.equal(storage.read(KEY), storage.read(PAYMENT_PRESET_STORAGE_KEY));
});
