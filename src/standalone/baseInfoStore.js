/**
 * 付款申请单「基础资料」本地存储模块。
 *
 * 纯数据层：不依赖 DOM、React 或任何打包工具，可直接被独立 PWA 与单测导入。
 * - 保存内容：付款单位（我方）列表、收款单位（供应商）列表、默认填写项。
 * - 存储位置：浏览器 localStorage 的单个 key（JSON 字符串），数据只留在本机。
 * - 读写分离：loadBaseInfo 遇到任何问题都安全降级为空数据；saveBaseInfo 失败时抛出
 *   中文 Error，交给界面提示；其余函数均为纯函数，不读写 storage、不修改入参。
 *
 * 安全约定：
 * - 只复制白名单内的字符串字段与数组，不展开原始对象，避免原型污染与类型怪异；
 * - 所有输出字符串均为纯文本，可能包含 <、>、& 等字符，界面必须以文本方式渲染
 *   （React 文本节点 / textContent），不要拼进 innerHTML。
 */

/** localStorage 中保存付款申请单基础资料的唯一键。 */
export const BASE_INFO_STORAGE_KEY = 'print-toolbox:payment-request:base-info:v1';

/**
 * 读取当前登录账号的数据隔离 scope（由主入口登录校验通过后设置；
 * DSH 插件 / 未登录静态环境 / 测试中不存在时为无 scope，沿用原键）。
 */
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

/** 生成安全的存储键后缀：只保留字母数字点下划线连字符，去首尾点/下划线，限长 80。 */
function sanitizeScopeSuffix(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(0, 80);
}

/**
 * 通用 scope 隔离存储键：无 scope 返回 baseKey 本身；有 scope 返回 `${baseKey}:${safeScope}`。
 * 每次调用动态读取全局 scope，不固化在模块加载期；供基础资料、字段预设等模块共用。
 */
export function getScopedStorageKey(baseKey) {
  if (typeof baseKey !== 'string' || baseKey === '') return baseKey;
  const safe = sanitizeScopeSuffix(readPrintToolboxScope());
  return safe ? `${baseKey}:${safe}` : baseKey;
}

/**
 * 动态生成当前账号的基础资料存储键：
 * - 无 scope：原 BASE_INFO_STORAGE_KEY（兼容旧静态站 / DSH / 测试）；
 * - 有 scope：`${BASE_INFO_STORAGE_KEY}:${safeScope}`（同一浏览器不同账号互不可见）。
 * 每次 load/save 都重新计算，不固化在模块加载期。
 */
export function getBaseInfoStorageKey() {
  return getScopedStorageKey(BASE_INFO_STORAGE_KEY);
}

/** 每种单位列表最多保存的条数（过滤、去重后的前 N 条生效）。 */
export const BASE_INFO_LIMIT = 200;

const PAYER_FIELDS = ['name', 'taxNo', 'addressPhone'];
const PAYEE_FIELDS = ['name', 'bank', 'bankAccount'];
const DEFAULT_FIELDS = ['payerId', 'payeeId', 'department', 'handler'];

const SAVE_UNAVAILABLE_MESSAGE = '保存基础资料失败：当前环境不支持本地存储（localStorage 不可用）。';
const SAVE_WRITE_FAILED_MESSAGE = '保存基础资料失败：写入本地存储时出错，可能是存储空间不足或浏览器禁用了本地存储。';

/** 回退 ID 的进程内序号：即使时间与随机数相同，也能保证同一次会话内不重复。 */
let fallbackSequence = 0;

/** 仅接受普通对象（排除 null、数组与函数等），不信任原型链上的字段。 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** 仅接受字符串并 trim；其它类型一律视为空字符串。 */
function toTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function ownString(object, key) {
  return hasOwn(object, key) ? toTrimmedString(object[key]) : '';
}

function defaultStorage() {
  return globalThis.localStorage;
}

/** 显式传入 storage 时使用它；未传（undefined）时取当前环境的 localStorage。 */
function resolveStorage(storage) {
  return storage === undefined ? defaultStorage() : storage;
}

/** 创建一份全新的空基础资料（每次返回新对象，避免共享引用被意外修改）。 */
export function createEmptyBaseInfo() {
  return {
    version: 1,
    payers: [],
    payees: [],
    defaults: {
      payerId: '',
      payeeId: '',
      department: '',
      handler: '',
    },
  };
}

/**
 * 规范化单位列表：
 * - 非数组 → []；非对象项、空 id、重复 id（保留第一条有效项）、空名称项丢弃；
 * - 只保留 id 与白名单字段，全部 trim，字符串字段按空白字符串处理；
 * - 最多保留 BASE_INFO_LIMIT 条。
 */
function normalizePartyList(rawList, fields) {
  if (!Array.isArray(rawList)) return [];

  const seenIds = new Set();
  const result = [];

  for (let index = 0; index < rawList.length; index += 1) {
    if (result.length >= BASE_INFO_LIMIT) break;

    const item = rawList[index];
    if (!isRecord(item)) continue;

    const id = ownString(item, 'id');
    if (!id || seenIds.has(id)) continue;

    const entry = { id };
    for (const field of fields) entry[field] = ownString(item, field);

    // 名称是必填展示字段：空名称（包括全部字段空白）的项没有使用价值，直接丢弃。
    if (!entry.name) continue;

    seenIds.add(id);
    result.push(entry);
  }

  return result;
}

/**
 * 容错规范化任意输入为合法的 BaseInfo。
 * - 非对象/损坏输入 → createEmptyBaseInfo()；
 * - 过滤非法项、去重、trim、限制条数；缺省/非法字段回落为空字符串；
 * - defaults 中引用了不存在的单位 id 时清空该默认 ID；
 * - version 恒为 1；只输出白名单字段，不携带任何额外属性。
 */
export function normalizeBaseInfo(raw) {
  try {
    if (!isRecord(raw)) return createEmptyBaseInfo();

    const rawPayers = hasOwn(raw, 'payers') ? raw.payers : undefined;
    const rawPayees = hasOwn(raw, 'payees') ? raw.payees : undefined;
    const rawDefaults = hasOwn(raw, 'defaults') ? raw.defaults : undefined;

    const payers = normalizePartyList(rawPayers, PAYER_FIELDS);
    const payees = normalizePartyList(rawPayees, PAYEE_FIELDS);

    const defaults = {
      payerId: '',
      payeeId: '',
      department: '',
      handler: '',
    };

    if (isRecord(rawDefaults)) {
      for (const field of DEFAULT_FIELDS) {
        defaults[field] = ownString(rawDefaults, field);
      }
    }

    const payerIds = new Set(payers.map((item) => item.id));
    const payeeIds = new Set(payees.map((item) => item.id));
    if (!payerIds.has(defaults.payerId)) defaults.payerId = '';
    if (!payeeIds.has(defaults.payeeId)) defaults.payeeId = '';

    return {
      version: 1,
      payers,
      payees,
      defaults,
    };
  } catch {
    // 例如带抛错 getter 的恶意对象：整体降级为空数据，绝不向调用方抛错。
    return createEmptyBaseInfo();
  }
}

/**
 * 从 localStorage 读取并规范化基础资料。任何失败（storage 不可用、getItem 抛错、
 * 没存过、JSON 损坏、结构不对）都返回空数据，不抛错、不写入 storage。
 */
export function loadBaseInfo(storage) {
  try {
    const store = resolveStorage(storage);
    if (!store || typeof store.getItem !== 'function') return createEmptyBaseInfo();

    const text = store.getItem(getBaseInfoStorageKey());
    if (typeof text !== 'string') return createEmptyBaseInfo();

    return normalizeBaseInfo(JSON.parse(text));
  } catch {
    return createEmptyBaseInfo();
  }
}

/**
 * 规范化后整体写入 localStorage。
 * @returns {object} 规范化后的基础资料（实际写入的内容）
 * @throws {Error} storage 不可用或写入失败（如配额不足）时抛出中文可读 Error
 */
export function saveBaseInfo(info, storage) {
  const normalized = normalizeBaseInfo(info);

  let store;
  try {
    store = resolveStorage(storage);
  } catch (error) {
    throw new Error(SAVE_UNAVAILABLE_MESSAGE, { cause: error });
  }
  if (!store || typeof store.setItem !== 'function') {
    throw new Error(SAVE_UNAVAILABLE_MESSAGE);
  }

  try {
    store.setItem(getBaseInfoStorageKey(), JSON.stringify(normalized));
  } catch (error) {
    throw new Error(SAVE_WRITE_FAILED_MESSAGE, { cause: error });
  }

  return normalized;
}

/**
 * 生成新的基础资料 ID：优先 crypto.randomUUID，不可用或异常时回退为「时间 + 序号 + 随机」。
 * 纯函数，不依赖 DOM；prefix 为空/非字符串时回落为 'id'。
 */
export function makeBaseId(prefix = 'id') {
  const safePrefix = typeof prefix === 'string' && prefix.trim() ? prefix.trim() : 'id';

  try {
    const cryptoApi = globalThis.crypto;
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
      const uuid = cryptoApi.randomUUID();
      if (typeof uuid === 'string' && uuid) return `${safePrefix}_${uuid}`;
    }
  } catch {
    // randomUUID 不可用或被禁用：继续走下面的回退逻辑。
  }

  fallbackSequence += 1;
  const time = Date.now().toString(36);
  const sequence = fallbackSequence.toString(36);
  const random = Math.random().toString(36).slice(2, 10);
  return `${safePrefix}_${time}_${sequence}_${random}`;
}

/**
 * 新增或替换一个单位条目。入参 info / input 均不会被修改。
 * - 输入 id 为非空字符串 → 按该 id 查找：存在则原位替换，否则追加；
 * - 输入没有有效 id → 用 makeBaseId(prefix) 生成新 id 后追加（同名不会自动合并）；
 * - name 必填（trim 后非空），否则抛中文 Error；
 * - 新增时若已达 BASE_INFO_LIMIT 上限，抛中文 Error（替换不受限）；
 * - 返回重新规范化后的新 info（会一并清掉原数据里的非法项与悬空默认 ID）。
 */
function upsertEntry(info, input, { prefix, fields, label, listKey, limitMessage }) {
  if (!isRecord(input)) throw new Error(`${label}信息格式无效，无法保存。`);

  const name = ownString(input, 'name');
  if (!name) throw new Error(`${label}名称不能为空。`);

  const base = normalizeBaseInfo(info);
  const inputId = ownString(input, 'id');
  const id = inputId || makeBaseId(prefix);

  const entry = { id };
  for (const field of fields) entry[field] = ownString(input, field);

  const list = base[listKey];
  const existingIndex = list.findIndex((item) => item.id === id);

  if (existingIndex >= 0) {
    list[existingIndex] = entry;
  } else {
    if (list.length >= BASE_INFO_LIMIT) throw new Error(limitMessage);
    list.push(entry);
  }

  return normalizeBaseInfo(base);
}

export function upsertPayer(info, payer) {
  return upsertEntry(info, payer, {
    prefix: 'payer',
    fields: PAYER_FIELDS,
    label: '付款单位',
    listKey: 'payers',
    limitMessage: `最多只能保存 ${BASE_INFO_LIMIT} 条付款单位，请先删除不用的记录。`,
  });
}

export function upsertPayee(info, payee) {
  return upsertEntry(info, payee, {
    prefix: 'payee',
    fields: PAYEE_FIELDS,
    label: '收款单位',
    listKey: 'payees',
    limitMessage: `最多只能保存 ${BASE_INFO_LIMIT} 条收款单位，请先删除不用的记录。`,
  });
}

/** 删除单位条目并同步清掉对应的默认 ID；入参不变，返回新的规范化 info。 */
function removeEntry(info, id, { listKey, defaultKey }) {
  const base = normalizeBaseInfo(info);
  const targetId = typeof id === 'string' ? id.trim() : '';
  if (!targetId) return base;

  base[listKey] = base[listKey].filter((item) => item.id !== targetId);
  if (base.defaults[defaultKey] === targetId) base.defaults[defaultKey] = '';

  return normalizeBaseInfo(base);
}

export function removePayer(info, id) {
  return removeEntry(info, id, { listKey: 'payers', defaultKey: 'payerId' });
}

export function removePayee(info, id) {
  return removeEntry(info, id, { listKey: 'payees', defaultKey: 'payeeId' });
}

/**
 * 合并默认填写项：只处理 defaults 白名单里的字段。
 * - 提供了且值为字符串 → trim 后覆盖（空字符串表示清空该项默认值）；
 * - 未提供、或值不是字符串 → 忽略，保留原值；
 * - 未知字段（含 __proto__ 之类）一律忽略；
 * - 规范化会清掉引用不存在单位 id 的默认 ID。
 */
export function setBaseDefaults(info, patch) {
  const base = normalizeBaseInfo(info);

  if (isRecord(patch)) {
    for (const field of DEFAULT_FIELDS) {
      if (!hasOwn(patch, field)) continue;
      const value = patch[field];
      if (typeof value === 'string') base.defaults[field] = value.trim();
    }
  }

  return normalizeBaseInfo(base);
}
