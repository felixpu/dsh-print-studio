import assert from 'node:assert/strict';
import test from 'node:test';

import {
  amountToChineseUppercase,
  formatAmountDisplay,
  sanitizeAmountInput,
} from '../src/standalone/amountFormat.js';

test('sanitizeAmountInput：只保留数字与首个小数点，忽略符号/文字/逗号/空格/负号', () => {
  assert.equal(sanitizeAmountInput(''), '');
  assert.equal(sanitizeAmountInput('   '), '');
  assert.equal(sanitizeAmountInput('abc'), '');
  assert.equal(sanitizeAmountInput('¥￥人民币 元'), '');
  assert.equal(sanitizeAmountInput(null), '');
  assert.equal(sanitizeAmountInput(undefined), '');
  assert.equal(sanitizeAmountInput({}), '');
  assert.equal(sanitizeAmountInput('-1234'), '1,234');
  assert.equal(sanitizeAmountInput('¥12,345.67 元'), '12,345.67');
  assert.equal(sanitizeAmountInput('人民币 1,234.5 元'), '1,234.5');
  assert.equal(sanitizeAmountInput('￥1 234 567'), '1,234,567');
  assert.equal(sanitizeAmountInput('1,234.5abc'), '1,234.5');
  assert.equal(sanitizeAmountInput(12345.6), '12,345.6');
  assert.equal(sanitizeAmountInput(0), '0');
  // 多小数点：只认第一个，后续点忽略，小数位继续截断到 2 位
  assert.equal(sanitizeAmountInput('12.34.56'), '12.34');
  assert.equal(sanitizeAmountInput('1..2'), '1.2');
  assert.equal(sanitizeAmountInput('1.2.3.4'), '1.23');
});

test('sanitizeAmountInput：前导零、. 开头、末尾点与 1 位小数保留', () => {
  assert.equal(sanitizeAmountInput('00123'), '123');
  assert.equal(sanitizeAmountInput('000'), '0');
  assert.equal(sanitizeAmountInput('000.12'), '0.12');
  assert.equal(sanitizeAmountInput('.5'), '0.5');
  assert.equal(sanitizeAmountInput('.'), '0.');
  assert.equal(sanitizeAmountInput('0.'), '0.');
  assert.equal(sanitizeAmountInput('5.'), '5.');
  assert.equal(sanitizeAmountInput('12345.6'), '12,345.6');
  assert.equal(sanitizeAmountInput('1,234.'), '1,234.');
  assert.equal(sanitizeAmountInput('1,234.50'), '1,234.50');
});

test('sanitizeAmountInput：小数最多 2 位截断、整数最多 16 位截断', () => {
  assert.equal(sanitizeAmountInput('1.234'), '1.23');
  assert.equal(sanitizeAmountInput('1,234.567'), '1,234.56');
  assert.equal(sanitizeAmountInput('0.999'), '0.99');
  assert.equal(sanitizeAmountInput('1234567890123456'), '1,234,567,890,123,456');
  assert.equal(sanitizeAmountInput('12345678901234567'), '1,234,567,890,123,456');
  assert.equal(sanitizeAmountInput('12345678901234567890.5'), '1,234,567,890,123,456.5');
  assert.equal(sanitizeAmountInput('000123456789012345678'), '1,234,567,890,123,456');
  assert.equal(sanitizeAmountInput('0000000000000000001'), '1');
  assert.equal(sanitizeAmountInput('1.2345.6'), '1.23');
});

test('formatAmountDisplay：角分都为 0 隐藏 .00，有角/分保留两位小数；空/无数字返回空', () => {
  assert.equal(formatAmountDisplay(''), '');
  assert.equal(formatAmountDisplay('abc'), '');
  assert.equal(formatAmountDisplay('¥￥人民币'), '');
  assert.equal(formatAmountDisplay('   '), '');
  assert.equal(formatAmountDisplay(null), '');
  assert.equal(formatAmountDisplay(undefined), '');

  // 角分都为 0：整数千分位，无 .00（无小数、.0、.00、末尾点）
  assert.equal(formatAmountDisplay('0'), '0');
  assert.equal(formatAmountDisplay('0.0'), '0');
  assert.equal(formatAmountDisplay('0.00'), '0');
  assert.equal(formatAmountDisplay('0.'), '0');
  assert.equal(formatAmountDisplay('.'), '0');
  assert.equal(formatAmountDisplay('000'), '0');
  assert.equal(formatAmountDisplay('000.00'), '0');
  assert.equal(formatAmountDisplay('1234'), '1,234');
  assert.equal(formatAmountDisplay('1234.0'), '1,234');
  assert.equal(formatAmountDisplay('1234.00'), '1,234');
  assert.equal(formatAmountDisplay('1234.'), '1,234');
  assert.equal(formatAmountDisplay('001234'), '1,234');
  assert.equal(formatAmountDisplay('-1234'), '1,234');
  assert.equal(formatAmountDisplay('1,234.00'), '1,234');
  assert.equal(formatAmountDisplay('¥1,234.00 元'), '1,234');
  assert.equal(formatAmountDisplay('人民币 1,234 元'), '1,234');
  assert.equal(formatAmountDisplay('100000001'), '100,000,001');
  assert.equal(formatAmountDisplay(1234), '1,234');

  // 只要角或分不为 0：保留两位小数 + 千分位
  assert.equal(formatAmountDisplay('1234.5'), '1,234.50');
  assert.equal(formatAmountDisplay('1234.50'), '1,234.50');
  assert.equal(formatAmountDisplay('1234.05'), '1,234.05');
  assert.equal(formatAmountDisplay('1234.56'), '1,234.56');
  assert.equal(formatAmountDisplay('1,234.5'), '1,234.50');
  assert.equal(formatAmountDisplay('¥1,234.5 元'), '1,234.50');
  assert.equal(formatAmountDisplay('.5'), '0.50');
  assert.equal(formatAmountDisplay('0.5'), '0.50');
  assert.equal(formatAmountDisplay('0.05'), '0.05');
  assert.equal(formatAmountDisplay('0.50'), '0.50');
  assert.equal(formatAmountDisplay('0.005'), '0');
  assert.equal(formatAmountDisplay(1234.5), '1,234.50');

  // 超过 2 位仍按 sanitize 截断后再套规则
  assert.equal(formatAmountDisplay('1234.567'), '1,234.56');
  assert.equal(formatAmountDisplay('1234.001'), '1,234');
  assert.equal(formatAmountDisplay('1234.999'), '1,234.99');
  assert.equal(formatAmountDisplay('0.999'), '0.99');

  // 16 位上限不变：整数隐藏 .00，有小数保留两位
  assert.equal(formatAmountDisplay('1234567890123456'), '1,234,567,890,123,456');
  assert.equal(formatAmountDisplay('1234567890123456.00'), '1,234,567,890,123,456');
  assert.equal(formatAmountDisplay('1234567890123456.5'), '1,234,567,890,123,456.50');
  assert.equal(formatAmountDisplay('12345678901234567'), '1,234,567,890,123,456');
  assert.equal(formatAmountDisplay('12345678901234567.8'), '1,234,567,890,123,456.80');

  // sanitize（编辑态）保持不变，不因展示规则去掉 .0/.00/末尾点
  assert.equal(sanitizeAmountInput('1234.00'), '1,234.00');
  assert.equal(sanitizeAmountInput('1234.0'), '1,234.0');
  assert.equal(sanitizeAmountInput('1234.'), '1,234.');
  // 中文大写规则不随之改变，且不依赖展示层文本
  assert.equal(amountToChineseUppercase('1234'), '人民币壹仟贰佰叁拾肆元整');
  assert.equal(amountToChineseUppercase('1234.00'), '人民币壹仟贰佰叁拾肆元整');
  assert.equal(amountToChineseUppercase('1234.5'), '人民币壹仟贰佰叁拾肆元伍角整');
  assert.equal(amountToChineseUppercase('1234.05'), '人民币壹仟贰佰叁拾肆元零伍分');
  assert.equal(amountToChineseUppercase(formatAmountDisplay('1234.00')), '人民币壹仟贰佰叁拾肆元整');
});

test('amountToChineseUppercase：需求给定样例全部精确匹配', () => {
  const cases = [
    ['1', '人民币壹元整'],
    ['10', '人民币壹拾元整'],
    ['101', '人民币壹佰零壹元整'],
    ['1001', '人民币壹仟零壹元整'],
    ['10000', '人民币壹万元整'],
    ['10001', '人民币壹万零壹元整'],
    ['100000', '人民币壹拾万元整'],
    ['100000001', '人民币壹亿零壹元整'],
    ['100010000', '人民币壹亿零壹万元整'],
    ['1234567890.01', '人民币壹拾贰亿叁仟肆佰伍拾陆万柒仟捌佰玖拾元零壹分'],
    ['1234.5', '人民币壹仟贰佰叁拾肆元伍角整'],
    ['1234.56', '人民币壹仟贰佰叁拾肆元伍角陆分'],
    ['1.01', '人民币壹元零壹分'],
    ['0.5', '人民币零元伍角整'],
    ['0.05', '人民币零元零伍分'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(amountToChineseUppercase(input), expected, `input=${input}`);
  }
});

test('amountToChineseUppercase：零、空值、内部连续零/跨组零/组末零、万亿大数', () => {
  assert.equal(amountToChineseUppercase(''), '');
  assert.equal(amountToChineseUppercase('   '), '');
  assert.equal(amountToChineseUppercase('abc'), '');
  assert.equal(amountToChineseUppercase(null), '');
  assert.equal(amountToChineseUppercase('0'), '人民币零元整');
  assert.equal(amountToChineseUppercase('0.00'), '人民币零元整');
  assert.equal(amountToChineseUppercase('000'), '人民币零元整');
  assert.equal(amountToChineseUppercase('0.50'), '人民币零元伍角整');
  assert.equal(amountToChineseUppercase('0.05'), '人民币零元零伍分');
  assert.equal(amountToChineseUppercase('0.55'), '人民币零元伍角伍分');
  assert.equal(amountToChineseUppercase('1.50'), '人民币壹元伍角整');
  assert.equal(amountToChineseUppercase('1.05'), '人民币壹元零伍分');
  assert.equal(amountToChineseUppercase('1.00'), '人民币壹元整');

  assert.equal(amountToChineseUppercase('1002'), '人民币壹仟零贰元整');
  assert.equal(amountToChineseUppercase('1010'), '人民币壹仟零壹拾元整');
  assert.equal(amountToChineseUppercase('1100'), '人民币壹仟壹佰元整');
  assert.equal(amountToChineseUppercase('1001001'), '人民币壹佰万壹仟零壹元整');
  assert.equal(amountToChineseUppercase('1000000'), '人民币壹佰万元整');
  assert.equal(amountToChineseUppercase('10000000'), '人民币壹仟万元整');
  assert.equal(amountToChineseUppercase('100000000'), '人民币壹亿元整');
  assert.equal(amountToChineseUppercase('1000000000'), '人民币壹拾亿元整');
  assert.equal(amountToChineseUppercase('10000000000'), '人民币壹佰亿元整');
  assert.equal(amountToChineseUppercase('1000000000000'), '人民币壹万亿元整');
  assert.equal(amountToChineseUppercase('1000000000001'), '人民币壹万亿零壹元整');
  assert.equal(amountToChineseUppercase('100000000000000'), '人民币壹佰万亿元整');
  assert.equal(amountToChineseUppercase('1000000000000000'), '人民币壹仟万亿元整');
  assert.equal(amountToChineseUppercase('9000000000000000'), '人民币玖仟万亿元整');
  assert.equal(amountToChineseUppercase('10000000000000000'), '人民币壹仟万亿元整'); // 超过 16 位按截断后值

  // 含货币符号/逗号/文字的输入先清洗再转大写
  assert.equal(amountToChineseUppercase('¥1,234.50 元'), '人民币壹仟贰佰叁拾肆元伍角整');
  assert.equal(amountToChineseUppercase('人民币 12,345.67 元'), '人民币壹万贰仟叁佰肆拾伍元陆角柒分');
  assert.equal(amountToChineseUppercase('1234.567'), '人民币壹仟贰佰叁拾肆元伍角陆分');
  assert.equal(amountToChineseUppercase('.5'), '人民币零元伍角整');

  // 不出现“零零”
  const samples = ['1001', '10001', '100001', '1001001', '100010001', '1000000001', '1200340056'];
  for (const sample of samples) {
    const text = amountToChineseUppercase(sample);
    assert.equal(text.includes('零零'), false, `${sample} → ${text}`);
    assert.ok(text.startsWith('人民币'));
    assert.ok(text.endsWith('元整'));
  }
});

test('纯函数：不修改入参、不抛错、重复调用结果稳定', () => {
  const raw = '  ¥1,234.567 元 ';
  const snapshot = raw;
  const cleaned = sanitizeAmountInput(raw);
  const display = formatAmountDisplay(raw);
  const upper = amountToChineseUppercase(raw);
  assert.equal(raw, snapshot);
  assert.equal(sanitizeAmountInput(raw), cleaned);
  assert.equal(formatAmountDisplay(raw), display);
  assert.equal(amountToChineseUppercase(raw), upper);
  assert.equal(cleaned, '1,234.56');
  assert.equal(display, '1,234.56');
  assert.equal(upper, '人民币壹仟贰佰叁拾肆元伍角陆分');
  // 任意怪异输入不抛错
  for (const value of [undefined, null, 0, -1, NaN, Infinity, [], {}, Symbol('x'), 10n]) {
    assert.doesNotThrow(() => sanitizeAmountInput(value));
    assert.doesNotThrow(() => formatAmountDisplay(value));
    assert.doesNotThrow(() => amountToChineseUppercase(value));
  }
});
