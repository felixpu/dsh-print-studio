/**
 * 付款申请单金额格式化纯函数（无 DOM / React 依赖，可直接 node:test 导入）。
 *
 * - sanitizeAmountInput：编辑输入用 → 数字 + 首个小数点 + 自动千分位；小数最多 2 位、整数最多 16 位；
 *   保留末尾小数点/1 位小数便于继续输入；忽略逗号、空格、¥/￥、人民币/元、字母、负号等非数字字符。
 * - formatAmountDisplay：预览/打印/失焦用 → 千分位格式；角分均为 0 时隐藏 .00（1,234），
 *   有角或分时保留两位小数（1,234.50）；空/无数字 → ''。
 * - formatAmountWithUppercase：金额单元格用 → 规范数字 + 全角括号中文大写（括号内不含「人民币」）；
 *   空/无数字 → ''。
 * - amountToChineseUppercase：标准中文大写金额，前缀「人民币」；空 → ''。
 *   （最大支持 16 位整数：个/万/亿/万亿分组）。
 */

const CN_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
const CN_INNER_UNITS = ['仟', '佰', '拾', ''];
const CN_GROUP_UNITS = ['', '万', '亿', '万亿'];
const MAX_INTEGER_DIGITS = 16;
const MAX_FRACTION_DIGITS = 2;

function toInputString(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return '';
}

/** 每 3 位插入千分位逗号；入参应只含数字。 */
function groupThousands(digits) {
  let output = '';
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) output += ',';
    output += digits[index];
  }
  return output;
}

/** 扫描原始输入 → { intDigits, fracDigits, hasDot }；只保留数字与第一个小数点。 */
function scanAmount(raw) {
  const text = toInputString(raw);
  let intDigits = '';
  let fracDigits = '';
  let hasDot = false;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      if (hasDot) fracDigits += ch;
      else intDigits += ch;
    } else if ((ch === '.' || ch === '．') && !hasDot) {
      hasDot = true;
    }
  }
  // 整数去前导零（全零保留单个 0），并限制 16 位；小数最多 2 位截断
  let normalizedInt = intDigits.replace(/^0+/, '');
  if (normalizedInt.length === 0) normalizedInt = intDigits.length > 0 || hasDot ? '0' : '';
  if (normalizedInt.length > MAX_INTEGER_DIGITS) normalizedInt = normalizedInt.slice(0, MAX_INTEGER_DIGITS);
  const normalizedFrac = fracDigits.slice(0, MAX_FRACTION_DIGITS);
  return { intDigits: normalizedInt, fracDigits: normalizedFrac, hasDot };
}

/**
 * 把任意输入清洗为可编辑的千分位字符串（输入框 onChange 用）。
 * 例：'12345.6' → '12,345.6'；'1,234.' → '1,234.'；'.5' → '0.5'；'abc' → ''。
 */
export function sanitizeAmountInput(raw) {
  try {
    const { intDigits, fracDigits, hasDot } = scanAmount(raw);
    if (!intDigits && !hasDot) return '';
    if (!intDigits) return ''; // 理论上 scanAmount 已在 hasDot 时给出 '0'，兜底
    const grouped = groupThousands(intDigits);
    if (!hasDot) return grouped;
    return `${grouped}.${fracDigits}`;
  } catch {
    return '';
  }
}

/**
 * 预览/打印/失焦用规范格式：千分位 + 按角分显示；
 * 角分都为 0（无小数、.0、.00、末尾点）时只返回整数千分位，不带 .00；
 * 只要角或分不为 0 就保留固定两位小数。
 * 例：'1234' → '1,234'；'1234.00' → '1,234'；'1234.5' → '1,234.50'；
 *     '¥1,234.5 元' → '1,234.50'；空/无数字 → ''。
 */
export function formatAmountDisplay(raw) {
  try {
    const cleaned = sanitizeAmountInput(raw);
    if (!cleaned) return '';
    const dot = cleaned.indexOf('.');
    const integerPart = dot >= 0 ? cleaned.slice(0, dot) : cleaned;
    const fractionPart = dot >= 0 ? cleaned.slice(dot + 1) : '';
    const paddedFraction = (fractionPart + '00').slice(0, MAX_FRACTION_DIGITS);
    if (paddedFraction === '00') return integerPart;
    return `${integerPart}.${paddedFraction}`;
  } catch {
    return '';
  }
}

/**
 * 金额单元格展示格式：规范数字金额 + 全角括号中文大写，括号内去掉「人民币」前缀。
 * 例：'111111.56' → '111,111.56（壹拾壹万壹仟壹佰壹拾壹元伍角陆分）'；
 *     '1234' → '1,234（壹仟贰佰叁拾肆元整）'；'0' → '0（零元整）'；
 *     空/无数字 → ''。中文大写异常为空时回退为规范数字金额。
 */
export function formatAmountWithUppercase(raw) {
  try {
    const display = formatAmountDisplay(raw);
    if (!display) return '';
    const uppercase = amountToChineseUppercase(raw);
    const cn = typeof uppercase === 'string' ? uppercase.replace(/^人民币/, '') : '';
    if (!cn) return display;
    return `${display}（${cn}）`;
  } catch {
    return '';
  }
}

/** 四位一组的中文大写（内部零不重复、无尾零）。 */
function convertFourDigitGroup(groupText) {
  let result = '';
  let pendingZero = false;
  for (let index = 0; index < 4; index += 1) {
    const digit = Number(groupText[index] || '0');
    const unit = CN_INNER_UNITS[index];
    if (digit === 0) {
      if (result !== '') pendingZero = true;
      continue;
    }
    if (pendingZero && result !== '') result += '零';
    result += CN_DIGITS[digit] + unit;
    pendingZero = false;
  }
  return result;
}

function integerToChineseUppercase(intDigits) {
  if (!intDigits || /^0+$/.test(intDigits)) return '零';
  const normalized = intDigits.replace(/^0+/, '').slice(0, MAX_INTEGER_DIGITS);
  if (!normalized) return '零';
  const groups = [];
  for (let end = normalized.length; end > 0; end -= 4) {
    groups.push(normalized.slice(Math.max(0, end - 4), end));
  }
  // groups 为低位 → 高位；最多 4 组（16 位）：个 / 万 / 亿 / 万亿
  let result = '';
  let zeroPending = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const groupText = groups[index].padStart(4, '0');
    if (/^0+$/.test(groupText)) {
      if (result !== '') zeroPending = true;
      continue;
    }
    const needZero = result !== '' && (zeroPending || groupText[0] === '0');
    result += (needZero ? '零' : '') + convertFourDigitGroup(groupText) + (CN_GROUP_UNITS[index] || '');
    zeroPending = false;
  }
  return result || '零';
}

/**
 * 合法非空金额 → 人民币中文大写；空/无数字 → ''。
 * 例：1234.5 → 人民币壹仟贰佰叁拾肆元伍角整；0.05 → 人民币零元零伍分；0 → 人民币零元整。
 */
export function amountToChineseUppercase(raw) {
  try {
    const cleaned = sanitizeAmountInput(raw);
    if (!cleaned) return '';
    const dot = cleaned.indexOf('.');
    const integerDigits = (dot >= 0 ? cleaned.slice(0, dot) : cleaned).replace(/,/g, '');
    const fractionRaw = dot >= 0 ? cleaned.slice(dot + 1) : '';
    const fraction = (fractionRaw + '00').slice(0, MAX_FRACTION_DIGITS);
    const jiao = Number(fraction[0] || '0');
    const fen = Number(fraction[1] || '0');
    const integerText = integerToChineseUppercase(integerDigits);
    let result = `人民币${integerText}元`;
    if (jiao === 0 && fen === 0) {
      result += '整';
    } else if (jiao > 0) {
      result += `${CN_DIGITS[jiao]}角`;
      result += fen > 0 ? `${CN_DIGITS[fen]}分` : '整';
    } else {
      result += `零${CN_DIGITS[fen]}分`;
    }
    return result;
  } catch {
    return '';
  }
}
