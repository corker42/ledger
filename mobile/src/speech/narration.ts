import type {Currency} from '../utils/exchange';
import type {Language} from '../i18n';

const zhDigits = '零一二三四五六七八九';
const short = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

// Speak integer groups only. Never feed the TTS front end a formatted balance or currency symbol.
function chinese(n: number, leading = true): string {
  if (n < 10) return zhDigits[n];
  for (const [base, unit] of [[1e12,'万亿'],[1e8,'亿'],[10000,'万'],[1000,'千'],[100,'百'],[10,'十']] as const) {
    if (n < base) continue;
    const lead = Math.floor(n / base);
    const rest = n % base;
    const prefix = base === 10 && lead === 1 && leading ? '' : chinese(lead, leading);
    if (!rest) return prefix + unit;
    return prefix + unit + (rest < base / 10 ? '零' : '') + chinese(rest, false);
  }
  throw RangeError('Unexpected whole number');
}

function english(n: number): string {
  if (n < 20) return short[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + short[n % 10] : '');
  for (const [base, unit] of [[1e12,'trillion'],[1e9,'billion'],[1e6,'million'],[1000,'thousand'],[100,'hundred']] as const) {
    if (n >= base) return english(Math.floor(n / base)) + ' ' + unit + (n % base ? ' ' + english(n % base) : '');
  }
  throw RangeError('Unexpected whole number');
}

const units = {
  CNY: ['元','分','yuan','yuan','fen','fen'],
  USD: ['美元','美分','dollar','dollars','cent','cents'],
  EUR: ['欧元','欧分','euro','euros','cent','cents'],
  GBP: ['英镑','便士','pound','pounds','penny','pence'],
} as const;

export function speakMoney(cents:number, currency:Currency, lang:Language): string {
  if (!Number.isSafeInteger(cents)) throw RangeError('Expected safe integer cents');
  const digits = String(Math.abs(cents)).padStart(3,'0');
  const major = Number(digits.slice(0,-2));
  const minor = Number(digits.slice(-2));
  const [zhUnit, zhPart, one, many, penny, pennies] = units[currency];
  if (lang === 'en') {
    const whole = major || !minor ? english(major)+' '+(major===1?one:many) : '';
    const part = minor ? english(minor)+' '+(minor===1?penny:pennies) : '';
    // The major unit distinguishes a small dollar amount from the same number of euro cents.
    const before = !whole && (currency==='USD'||currency==='EUR') ? 'zero '+many : whole;
    return (cents<0?'minus ':'')+[before,part].filter(Boolean).join(' and ');
  }
  let amount = major || !minor ? chinese(major) + zhUnit : '';
  if (minor) {
    if (currency === 'CNY') {
      const jiao = Math.floor(minor/10), fen = minor%10;
      amount += jiao ? chinese(jiao)+'角' : major ? '零' : '';
      if (fen) amount += chinese(fen)+'分';
    } else {
      amount += (major && minor<10 ? '零' : '') + chinese(minor) + zhPart;
    }
  }
  return (cents < 0 ? '负' : '') + amount;
}

type Metric = 'expense'|'income'|'salary'|'net'|'entry'|'saved'|'credited'|'paid';
type Reading =
  | {kind:'summary'; metric:Metric; value:number; month:string; day?:boolean; filtered?:boolean;
     comparison?:number; empty?:boolean; trial?:boolean}
  | {kind:'trip'; value:number; paid:number; received:number; pending:number}
  | {kind:'plan'; value:number; original:number}
  | {kind:'preview'};
export type Narration = Reading & {demo?:boolean; currency?:Currency};

const zhLabels:Record<Metric,string> = {
  expense:'支出', income:'收入', salary:'工资收入', net:'收支结余', entry:'这笔支出',
  saved:'充值优惠', paid:'充值实付', credited:'充值到账',
};
const enLabels:Record<Metric,string> = {
  expense:'spending',income:'income',salary:'salary',net:'net cash flow',entry:'this purchase',
  saved:'top up savings',paid:'amount paid for top ups',credited:'credit received',
};
const months='January February March April May June July August September October November December'.split(' ');

export function narrationLines(item:Narration, currency:Currency, lang:Language):string[] {
  const en = lang === 'en';
  const money = (n:number) => speakMoney(n,item.currency ?? currency,lang);
  const lines:string[] = [];
  if (item.kind === 'preview') return en
    ? ['This is a sample.', 'You spent one thousand two hundred eight yuan and thirty fen.']
    : ['这是一段试听。','本月支出一千二百零八元三角。'];
  if (item.demo) lines.push(en?'Sample data.':'示例账单。');
  if (item.kind === 'trip') {
    if (item.received > 0) {
      lines.push(en?'You paid '+money(item.paid)+'.':'这趟付了'+money(item.paid)+'。');
      lines.push(en?'You got back '+money(item.received)+'.':'已收回'+money(item.received)+'。');
    }
    lines.push(en?'Your share is '+money(item.value)+'.':'这趟你自己花了'+money(item.value)+'。');
    if (item.pending > 0) lines.push(en?'Pending payments are not deducted.':'未到账的款项还没有扣除。');
    return lines;
  }
  if (item.kind === 'plan') {
    lines.push(en?'Estimated cost is '+money(item.value)+'.':'这趟预计花费'+money(item.value)+'。');
    const diff=item.value-item.original;
    if (diff && Number.isSafeInteger(diff)) lines.push(en
      ? money(Math.abs(diff)) + (diff<0?' less than before.':' more than before.')
      : (diff<0?'比原来少了':'比原来多了')+money(Math.abs(diff))+'。');
    return lines;
  }
  if (item.trial) lines.push(en?'Estimate only.':'以下是试算。');
  const month = Number(item.month.slice(5,7));
  const period = item.metric==='entry' ? '' : item.day ? (en?'That day, ':'当天，')
    : month>=1 && month<=12 ? (en?'In '+months[month-1]+', ':chinese(month)+'月，') : '';
  if (item.empty) return [...lines,period+(en?'No matching entries.':'没有符合条件的记录。')];
  const zh = item.filtered && item.metric==='expense' ? '筛选后的支出' : zhLabels[item.metric];
  const head = item.filtered && item.metric==='expense' ? 'filtered spending' : enLabels[item.metric];
  lines.push(period+(en?head+' totaled '+money(item.value)+'.':zh+'是'+money(item.value)+'。'));
  if (item.comparison == null) return lines;
  const delta=item.value-item.comparison;
  if (!Number.isSafeInteger(delta)) return lines;
  if (en) {
    const before=item.day?'the previous day.':'the previous month.';
    lines.push(delta===0?'No change from '+before:money(Math.abs(delta))+(delta>0?' more than ':' less than ')+before);
  } else {
    lines.push((item.day?'比前一天':'比上个月')+(delta===0?'没有变化':(delta>0?'多了':'少了')+money(Math.abs(delta)))+'。');
  }
  return lines;
}
