import { addDaysStr, todayStr, yuanToCents } from './format';
import { paymentDraft } from './capture';
import type { CategoryNode } from '../db/types';

const keyWords: [RegExp, string[]][] = [
  [/奶茶|咖啡|星巴克|瑞幸|拿铁|茶饮/, ['饮料','饮品','咖啡']],
  [/地铁|公交/,['公交地铁','地铁','公交']],
  [/出租车|打车|滴滴/,['打车']],
  [/早饭|早餐/,['早餐']], [/午饭|午餐/,['午餐']], [/外卖|饿了么/,['外卖']],
  [/晚饭|晚餐|火锅|烧烤/,['晚餐']], [/电影|演出/,['电影演出','电影']],
  [/超市|日用品/,['日用品','日用']], [/工资|薪资/,['工资']],
];
export function guessCategory(text: string, roots: CategoryNode[]) {
  const flat: CategoryNode[] = [];
  const visit = (tree: CategoryNode[]) => tree.forEach(c => {flat.push(c);visit(c.children ?? []);});
  visit(roots);
  const names = keyWords.find(([pattern])=>pattern.test(text))?.[1] ?? [];
  const named = flat.find(c => names.includes(c.name));
  return named ?? flat.filter(c => c.name.length >= 2 && text.includes(c.name))
    .sort((a,b) => b.name.length - a.name.length)[0];
}

// A single amount is required. Do not promote order numbers, times or ambiguous receipts.
export function draftFromText(input: string, today = todayStr()) {
  const text = input.trim().slice(0,4096).replace(/[０-９]/g, c=>String.fromCharCode(c.charCodeAt(0)-65248))
    .replace(/[．。](?=\d)/g,'.');
  const receipt = paymentDraft(text);
  // 单行快捷记账只处理口语短句，不能把凭证中的编号或被拒绝的金额再猜回来。
  if (receipt.amount || receipt.merchant || receipt.when || text.length > 100 || /[\r\n]/.test(text)) return receipt;
  const compact = text.replace(/\s/g, '');
  if (/^(?:paid|amount paid|grand total|total|discount|coupon|order total|order id|order number|invoice|reference|payment amount|subtotal|saved)\b/i.test(text)) return receipt;
  if (/取餐|排队|订单|流水|交易ID|凭证|发票|时间|日期|[号码][：:#-]?[A-Z]*\d/i.test(compact)) return receipt;
  if (/收款方|实付|实际支付|实际付款|金额|合计|小写|优惠|折扣|立减|满减|抵扣|减免|已省|立省|商品说明|商户名称/.test(compact)) return receipt;
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  if(numbers.length !== 1 || !/^\d{1,8}(?:\.\d{1,2})?$/.test(numbers[0])) return receipt;
  if (/\d\s*(?:号|点|个|件|份|杯|斤|公斤|千克|人|位|张|天|岁|月|日|盒|次|瓶|折|公里|米|周|年|小时|分钟|:|：|%|％)/.test(text)) return receipt;
  const desc = text.replace(numbers[0],'').replace(/英镑|美元|欧元|美金|\b(?:usd|gbp|eur|cny|rmb)\b|[£$€]/gi,'').replace(/前天|昨天|今天|消费|花了|花费|支出|收入|买了|支付|元钱|块钱|人民币|[¥￥元块，。]/g,'').trim();
  if (!desc || !/[\u4e00-\u9fffA-Za-z]/.test(desc) || /电话|号$|点钟|[月日]$|个$|折$/.test(desc)) return receipt;
  const relative = text.includes('昨天') ? -1 : text.includes('前天') ? -2 : 0;
  return { amount: yuanToCents(numbers[0]) || null, merchant:desc,
    when: relative ? { date: addDaysStr(today,relative), time:null } : null };
}
