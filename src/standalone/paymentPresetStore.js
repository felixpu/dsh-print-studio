/**
 * 付款申请单 · 字段预置候选本地存储（纯数据层，不依赖 DOM / React）。
 *
 * 用途：为「部门 / 开户银行 / 付款理由 / 5 个签字栏」提供
 *   候选顺序 = extras（默认值等）→ 内置预置 → 用户最近自定义值（recent，最新在前）。
 * 存储：localStorage JSON `{ version: 1, recent: { <field>: string[] } }`；
 *   通过 baseInfoStore.getScopedStorageKey 动态加登录账号 scope 后缀，与基础资料同账号隔离。
 * 安全：只接受白名单字段与字符串值；trim、去空、去重、每字段最多 20 条；
 *   损坏数据/未知字段/原型链键(__proto__ 等)一律忽略并安全降级为空；读写失败不向调用方抛出。
 */

import { getScopedStorageKey } from './baseInfoStore.js';

export const PAYMENT_PRESET_STORAGE_KEY = 'print-toolbox:payment-request:field-presets:v1';
export const PAYMENT_PRESET_LIMIT = 20;

export const PAYMENT_PRESET_BUILTINS = Object.freeze({
  department: Object.freeze([
    '总经办', '财务部', '人事行政部', '销售部', '市场部',
    '采购部', '生产部', '技术部', '品质部', '仓储物流部',
  ]),
  payeeBank: Object.freeze([
    '中国工商银行', '中国农业银行', '中国银行', '中国建设银行', '交通银行', '招商银行',
    '中国邮政储蓄银行', '上海浦东发展银行', '中信银行', '兴业银行', '中国民生银行', '平安银行',
  ]),
  reason: Object.freeze([
    '办公用品采购', '差旅费报销', '业务招待费', '房租物业费', '水电费',
    '采购货款', '设备维修费', '培训费', '咨询服务费', '工资社保',
  ]),
  signCashier: Object.freeze([]),
  signGeneralManager: Object.freeze([]),
  signFinanceManager: Object.freeze([]),
  signDepartmentHead: Object.freeze([]),
  signHandler: Object.freeze([]),
});

export const PAYMENT_PRESET_FIELDS = Object.freeze(Object.keys(PAYMENT_PRESET_BUILTINS));

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isPresetField(field) {
  return typeof field === 'string' && PAYMENT_PRESET_FIELDS.includes(field);
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** 创建一份全新的空预设状态（每个字段都有独立的 recent 空数组）。 */
export function createEmptyPaymentPresetState() {
  const recent = {};
  for (const field of PAYMENT_PRESET_FIELDS) recent[field] = [];
  return { version: 1, recent };
}

/**
 * 规范化任意输入为合法预设状态：
 * - 只读取白名单字段（忽略未知字段、原型链属性、__proto__/constructor 等）；
 * - 仅保留字符串值，trim、去空、去重（保留最靠前的顺序）、每字段最多 PAYMENT_PRESET_LIMIT 条；
 * - 任何非法/损坏输入安全降级为空状态，不抛错、不修改入参、不共享引用。
 */
export function normalizePaymentPresetState(raw) {
  const state = createEmptyPaymentPresetState();
  try {
    if (!isRecord(raw)) return state;
    const recentRaw = hasOwn(raw, 'recent') && isRecord(raw.recent) ? raw.recent : null;
    if (!recentRaw) return state;
    for (const field of PAYMENT_PRESET_FIELDS) {
      if (!hasOwn(recentRaw, field)) continue;
      const value = recentRaw[field];
      if (!Array.isArray(value)) continue;
      const seen = new Set();
      const list = [];
      for (const item of value) {
        if (list.length >= PAYMENT_PRESET_LIMIT) break;
        const text = trimString(item);
        if (!text || seen.has(text)) continue;
        seen.add(text);
        list.push(text);
      }
      state.recent[field] = list;
    }
  } catch {
    return createEmptyPaymentPresetState();
  }
  return state;
}

function resolveStorage(storage) {
  return storage === undefined ? globalThis.localStorage : storage;
}

/** 读取当前账号的预置候选；任何错误（storage 不可用/损坏 JSON 等）返回空状态，绝不抛错。 */
export function loadPaymentPresetState(storage) {
  try {
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return createEmptyPaymentPresetState();
    const text = store.getItem(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY));
    if (typeof text !== 'string' || !text) return createEmptyPaymentPresetState();
    return normalizePaymentPresetState(JSON.parse(text));
  } catch {
    return createEmptyPaymentPresetState();
  }
}

/**
 * 保存预设状态（规范化后写入当前账号 scope 键）。
 * 与 baseInfoStore.saveBaseInfo 风格一致：storage 不可用/写入失败会抛出可读 Error；
 * 界面应使用 persistPaymentPresetState（永不抛）或在 save 外加 try/catch。
 */
export function savePaymentPresetState(state, storage) {
  const normalized = normalizePaymentPresetState(state);
  let store;
  try {
    store = resolveStorage(storage);
  } catch (error) {
    throw new Error('保存字段预置失败：当前环境不支持本地存储（localStorage 不可用）。', { cause: error });
  }
  if (!store || typeof store.setItem !== 'function') {
    throw new Error('保存字段预置失败：当前环境不支持本地存储（localStorage 不可用）。');
  }
  try {
    store.setItem(getScopedStorageKey(PAYMENT_PRESET_STORAGE_KEY), JSON.stringify(normalized));
  } catch (error) {
    throw new Error('保存字段预置失败：写入本地存储时出错，可能是存储空间不足或浏览器禁用了本地存储。', { cause: error });
  }
  return normalized;
}

/** 非抛持久化 helper：成功返回 true，任何失败吞掉返回 false（当前会话内存状态仍可继续使用）。 */
export function persistPaymentPresetState(state, storage) {
  try {
    savePaymentPresetState(state, storage);
    return true;
  } catch {
    return false;
  }
}

/**
 * 把用户自定义输入加入 recent（最新在最前）；纯函数，不修改入参，返回新的规范化 state。
 * - 未知字段 / 非字符串 / trim 后为空 → 原样返回一份新规范化 state；
 * - 已是内置预置值 → 不重复写入 recent（内置候选始终出现在 options 中）；
 * - 已在 recent 顶端 → 跳过；在 recent 较低位置 → 提到最前；
 * - 每字段最多 PAYMENT_PRESET_LIMIT 条。
 */
export function addPaymentPresetValue(state, field, value) {
  const base = normalizePaymentPresetState(state);
  if (!isPresetField(field)) return base;
  const text = trimString(value);
  if (!text) return base;
  if (PAYMENT_PRESET_BUILTINS[field].includes(text)) return base;
  const recent = base.recent[field];
  if (recent[0] === text) return base;
  const nextList = [text, ...recent.filter((item) => item !== text)].slice(0, PAYMENT_PRESET_LIMIT);
  return {
    version: 1,
    recent: {
      ...base.recent,
      [field]: nextList,
    },
  };
}

/**
 * 计算某字段的候选列表：extras → 内置预置 → recent；trim、去空、保持首次出现顺序去重。
 * 未知/非 ASCII 白名单字段返回 []。
 */
export function getPaymentPresetOptions(field, state, extras = []) {
  if (!isPresetField(field)) return [];
  const normalized = normalizePaymentPresetState(state);
  let extraList;
  if (Array.isArray(extras)) extraList = extras;
  else if (typeof extras === 'string') extraList = [extras];
  else extraList = [];
  const seen = new Set();
  const options = [];
  for (const source of [extraList, PAYMENT_PRESET_BUILTINS[field], normalized.recent[field]]) {
    for (const item of source) {
      const text = trimString(item);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      options.push(text);
    }
  }
  return options;
}
