import { createParser, isElementNode, type ElementNode } from '@openuidev/lang-core';
import { filterSpend, rank, type Selection, type Spend } from './explore';
import { placeTerm } from './amap';

export type AnswerData = { displayCurrency?:'USD'|'CNY'; month: string; rows: Spend[]; previous: Spend[]; budget: number | null };
const number = { type: 'integer' };
const list = { type: 'array', items: {} };
const defs = {
  Answer: { children: list },
  Balance: { spent: number, last: number, entries: number },
  Drivers: { beforeCount: number, count: number, beforeMean: number, mean: number,
    countEffect: number, meanEffect: number },
  MapPanel: { pins: list },
  Pin: { index: number, amount: number },
  Nearby: {},
  Changes: { rows: list },
  Ranking: { rows: list },
  Bar: { index: number, amount: number, prior: number },
  Forecast: { limit: number, spent: number },
  Originals: { count: number },
  Empty: {},
};
const schema = {
  properties: Object.fromEntries(Object.keys(defs).map(name => [name, { $ref: '#/$defs/' + name }])),
  $defs: Object.fromEntries(Object.entries(defs).map(([name, props]) => [name, {
    type: 'object', properties: props, required: Object.keys(props),
  }])),
};
const parser = createParser(schema, 'Answer');
export const sum = (rows: Spend[]) => rows.reduce((total, row) => total + row.amount, 0);
export const isLocalPlace = (name: string) => !!placeTerm(name) &&
  !/未填地点|手机银行|网购|线上|在线|平台|官方商城|小程序|App|网店|支付宝|微信支付|京东|淘宝|天猫|拼多多|网上|电商|^(服装旗舰店|品牌旗舰店|数码自营店|游戏商店)$/i.test(name);

export function childrenOf(value: unknown) {
  if (!Array.isArray(value) || !value.every(isElementNode)) throw new Error('无效的问账组件');
  return value as ElementNode[];
}

// 对未舍入的上月均额先替换笔数，再替换单笔均额。仅在换算成分时四舍五入。
// 用整数乘除避免累加已舍入的均额，第二项取余差，保证两项始终合计为实际差额。
function driverBlock(last: number, beforeCount: number, spent: number, count: number) {
  function scale(total: number, denominator: number, units: number) {
    const d = BigInt(denominator);
    const cents = Number((BigInt(total) * BigInt(units) + d / BigInt(2)) / d);
    if (!Number.isSafeInteger(cents)) throw new Error('按笔数折算的金额超出了可精确计算的范围。');
    return cents;
  }
  const beforeMean = beforeCount ? scale(last, beforeCount, 1) : 0;
  const mean = count ? scale(spent, count, 1) : 0;
  const comparable = beforeCount > 0 && count > 0;
  const projected = comparable ? scale(last, beforeCount, count) : 0;
  return 'Drivers(' + [beforeCount, count, beforeMean, mean,
    comparable ? projected - last : 0, comparable ? spent - projected : 0].join(',') + ')';
}

// 只允许受控的组件名、整数分和数组下标进入 OpenUI Lang。
// 未经信任的地名、备注和问句都留在本地数据中，不拼接为程序。
export function compose(data: AnswerData, selection: Selection, limit = 5) {
  const { lens } = selection;
  const scoped: Selection = lens === 'budget' ? { lens } : selection;
  const rows = filterSpend(data.rows, scoped);
  const previous = filterSpend(data.previous, scoped);
  const invalid = (row: Spend) => !Number.isSafeInteger(row.amount) || row.amount < 0;
  if (rows.some(invalid) || previous.some(invalid)) throw new Error('账单金额需要用非负整数分表示。');
  const spent = sum(rows), last = sum(previous);
  if (![spent, last, data.budget ?? 0].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('金额超出了可精确计算的范围。');
  }
  const by = lens === 'place' ? 'place' : 'category';
  const groups = rank(rows, previous, by)
    .filter(item => lens === 'change' || item.count > 0);
  if (lens === 'change') {
    groups.sort((a,b) => Math.abs(b.amount-b.before) - Math.abs(a.amount-a.before));
  }
  const pins = by === 'place'
    ? groups.map((group,index) => ({group,index})).filter(({group}) => isLocalPlace(group.name)).slice(0,4)
    : [];
  const parts = ['Balance(' + [spent,last,rows.length].join(',') + ')'];
  if (lens === 'drivers') parts.push(driverBlock(last, previous.length, spent, rows.length));
  if (scoped.place && isLocalPlace(scoped.place)) parts.push('Nearby()');
  if (lens === 'budget') {
    parts.push('Forecast(' + (data.budget ?? 0) + ',' + spent + ')');
  } else if (pins.length && !scoped.place) {
    parts.push('MapPanel([' + pins.map(({group,index}) => 'Pin(' + index + ',' + group.amount + ')').join(',') + '])');
  }
  if (groups.length && lens !== 'drivers') {
    const bars = groups.slice(0, Math.min(limit, 60)).map((g,i) =>
      'Bar(' + [i, g.amount, g.before].join(',') + ')');
    parts.push((lens === 'change' ? 'Changes' : 'Ranking') + '([' + bars.join(',') + '])');
  }
  if (rows.length) parts.push('Originals(' + rows.length + ')');
  else if (lens !== 'budget') parts.push('Empty()');
  const program = 'root = Answer([' + parts.join(',') + '])';
  const result = parser.parse(program);
  if (!result.root || result.meta.errors?.length || result.meta.incomplete) {
    throw new Error('无法生成本月视图，请重新选择月份。');
  }
  // 变化榜按绝对值排列。分别找出两个方向的第一项，即使其中一项不在榜单首屏。
  const increase = lens === 'change' ? groups.find(g => g.amount > g.before) : undefined;
  const decrease = lens === 'change' ? groups.find(g => g.amount < g.before) : undefined;
  return { blocks: childrenOf(result.root.props.children), rows, groups, by, program, previous, increase, decrease } as const;
}

export function estimate(limit: number, spent: number, offset: number) {
  if (![limit, spent, offset].every(Number.isSafeInteger) || spent < 0 || limit < 0) throw new Error('金额异常');
  const base = limit || spent;
  const cap = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, base + offset));
  return { cap, left: cap - spent };
}
