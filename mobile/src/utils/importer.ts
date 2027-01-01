// 账单导入：识别微信 / 支付宝 / 通用 CSV，映射成待导入的交易草稿
import { parseCsvRows, type CsvRow } from './csv';
import { pad2 } from './format';

export interface DraftTx {
  date: string; // YYYY-MM-DD
  time: string | null;
  type: 'expense' | 'income';
  amount: number; // 分
  note: string;
  counterparty: string;
  rawCategory: string;
  reference?: string;
  source: 'wechat' | 'alipay' | 'generic';
}

export interface ImportParseResult {
  source: 'wechat' | 'alipay' | 'generic' | 'unknown';
  drafts: DraftTx[];
  skipped: number;
  errors: string[];
  currencies?: string[];
}

// Only inspect money fields in spreadsheets. Merchant names and notes are not denominations.
export function moneyUnits(input: string): string[] {
  const s = input.toUpperCase().replace(/[０-９]/g, c=>String.fromCharCode(c.charCodeAt(0)-65248));
  const units: string[] = [];
  const other = /(?:^|[^A-Z])(?:HKD|CAD|AUD|NZD|SGD|JPY|TWD|KRW|INR|THB|CHF|MYR|IDR|VND)(?![A-Z])|日元|日圆|港币|港元|台币|韩元|澳元|澳币|加元|新加坡元|新币|[₩₹฿]|(?:HK|CA|AU|NT|SG)\$/.test(s);
  if (other) units.push('other');
  if (/[￥¥]|人民币|(?:^|[^A-Z])(?:CNY|RMB)(?![A-Z])|\d\s*[元块]|[(（]元[)）]/.test(s)) units.push('CNY');
  if (/\$|美元|美金|(?:^|[^A-Z])USD(?![A-Z])/.test(s)) units.push('USD');
  if (/€|欧元|(?:^|[^A-Z])EUR(?![A-Z])/.test(s)) units.push('EUR');
  if (/£|英镑|(?:^|[^A-Z])GBP(?![A-Z])/.test(s)) units.push('GBP');
  return units;
}

const HEADER_KEYS = {
  wechat: ['交易时间', '交易类型', '交易对方', '商品', '金额(元)', '收/支', '当前状态'],
  alipay: ['交易时间', '交易分类', '交易对方', '商品说明', '收/支', '金额', '交易状态'],
  generic: ['日期', 'date', '金额', 'amount', '备注', 'note', '类型', 'type'],
};

function norm(s: string): string {
  return s.replace(/\s|\u3000/g, '').toLowerCase();
}

/** 在前 40 行里找到表头行 */
function findHeader(rows: CsvRow[]): { index: number; headers: string[] } | null {
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const cells = rows[i].map(norm);
    if (cells.some((c) => c.includes('交易时间') || c === '日期' || c === 'date')) {
      return { index: i, headers: rows[i].map((c) => c.trim()) };
    }
  }
  return null;
}

function pick(headers: string[], ...candidates: string[]): number {
  const n = headers.map(norm);
  for (const cand of candidates) {
    const c = norm(cand);
    const idx = n.findIndex((h) => h === c || h.includes(c));
    if (idx >= 0) return idx;
  }
  return -1;
}

/** 解析各种日期写法 → YYYY-MM-DD + HH:mm */
export function parseDateTime(raw: string): { date: string; time: string | null } | null {
  const s = raw.trim();
  if (!s) return null;
  const m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})[日]?(?:\s+(\d{1,2}):(\d{1,2}))?/);
  if (m) {
    const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]);
    if(mo<1||mo>12||day<1||day>new Date(y,mo,0).getDate()||Number(m[4])>23||Number(m[5])>59) return null;
    return {
      date: `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`,
      time: m[4] ? `${pad2(Number(m[4]))}:${pad2(Number(m[5]))}` : null,
    };
  }
  // 纯数字时间戳（秒或毫秒）
  if (/^\d{10,13}$/.test(s)) {
    const ms = s.length === 10 ? Number(s) * 1000 : Number(s);
    const d = new Date(ms);
    return {
      date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
    };
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return {
      date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
    };
  }
  return null;
}

/**
 * 把账单里的金额文本解析成整数「分」。
 * 返回 null 表示无法解析（调用方应跳过该行）。
 *
 * 严格拒绝：负数（账单里负号通常已被「收/支」列表达，负值多为解析错位）、
 * 超过 2 位小数（分是最小单位，多出的位数属于噪声）、科学计数法。
 * 崩溃防护：raw 可能是 null/undefined（CSV 空单元格），不能抛异常。
 */
export function parseAmountCents(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/^(?:USD|CNY|RMB|EUR|GBP|人民币|[¥￥$€£])\s*/i,'')
    .replace(/\s*(?:美元|欧元|英镑|元|USD|CNY|RMB|EUR|GBP)$/i,'').replace(/[,，\s]/g,'');
  if (!s) return null;
  // 必须是 数字[.数字] 形式；拒绝 -5 / 1e5 / 1.234 / . / NaN 等
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ''] = s.split('.');
  const cents = Number(whole + fraction.padEnd(2,'0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

function detectSource(headers: string[]): 'wechat' | 'alipay' | 'generic' {
  const cells = headers.map(norm);
  const joined = cells.join('|');
  const has = (k: string) => joined.includes(norm(k));

  // 支付宝：标志是「交易分类」或「商家订单号」
  if (has('交易分类') || (has('商家订单号') && !has('当前状态'))) return 'alipay';

  // 微信：真实账单表头是「交易时间/交易类型/交易对方/商品/金额(元)/收/支/当前状态」，
  // 并没有「交易单号」。旧实现要求「交易单号」+「金额(元)」，导致真实微信账单永远
  // 落到 generic。改为按「当前状态」+「金额(元)」，或「交易类型」+「商品」判定。
  if (has('当前状态') && has('金额(元)')) return 'wechat';
  if (has('交易类型') && has('商品')) return 'wechat';
  if (has('微信支付') || has('wechat')) return 'wechat';

  // 兜底：老版微信导出带「交易单号」
  if (has('交易单号') && has('金额(元)')) return 'wechat';

  return 'generic';
}

const SKIP_STATUS = ['已全额退款', '退款成功', '交易关闭', '已关闭', '失败', '已取消'];

export function billIdentity(source: string,raw?:string) {
  const value=raw?.trim().replace(/^['"]|['"]$/g,'');
  if(!value || source==='generic' || value.length<6 || value.length>120 || !/^[0-9a-z_-]+$/i.test(value))return undefined;
  return source+':'+value;
}

export function parseBillCsv(text: string): ImportParseResult {
  return parseBillRows(parseCsvRows(text));
}

export function parseBillRows(rows: CsvRow[]): ImportParseResult {
  const result: ImportParseResult = { source: 'unknown', drafts: [], skipped: 0, errors: [] };
  if (rows.length === 0) {
    result.errors.push('文件是空的');
    return result;
  }
  const header = findHeader(rows);
  if (!header) {
    result.errors.push('找不到表头（需要包含「交易时间」或「日期」列）');
    return result;
  }
  const { headers, index } = header;
  const source = detectSource(headers);
  result.source = source;

  const iDate = pick(headers, '交易时间', '日期', 'date', '时间');
  const iAmount = pick(headers, '金额(元)', '金额', 'amount', '发生额');
  const iType = pick(headers, '收/支', '收支', '类型', 'type');
  const iStatus = pick(headers, '当前状态', '交易状态', '状态', 'status');
  const iCounter = pick(headers, '交易对方', '对方', 'counterparty', '商户');
  const iGoods = pick(headers, '商品说明', '商品', '说明', 'description');
  const iCategory = pick(headers, '交易分类', '分类', 'category');
  // 商户之间可能复用相同订单号，只有明确的平台流水号可用于自动去重。
  const platformHeaders = ['交易单号', '交易订单号', '交易号', '支付宝交易号', '微信支付交易单号', '微信支付订单号'];
  const iRef = headers.findIndex((h) => platformHeaders.includes(norm(h)));
  const iNote = pick(headers, '备注', 'note', 'remark');
  const iCurrency = headers.findIndex(h => /^(?:本位币|币种|货币|currency|basecurrency)$/.test(norm(h)));
  const units = new Set(source === 'generic' ? moneyUnits(headers[iAmount] ?? '') : ['CNY']);
  if (source === 'generic') {
    const unit = /^(?:金额|amount)[(（]([^()（）]+)[)）]$/i.exec(norm(headers[iAmount] ?? ''))?.[1];
    if (unit && !units.size) units.add('other');
  }

  if (iDate < 0 || iAmount < 0) {
    result.errors.push('表头缺少「日期/交易时间」或「金额」列');
    return result;
  }

  for (let r = index + 1; r < rows.length; r++) {
    const row = rows[r];
    const rawDate = row[iDate] ?? '';
    const rawAmount = row[iAmount] ?? '';
    if (!rawDate.trim() && !rawAmount.trim()) continue;

    const dt = parseDateTime(rawDate);
    const cents = parseAmountCents(rawAmount);
    if (!dt || cents == null || cents === 0) {
      result.skipped++;
      continue;
    }

    if (iStatus >= 0) {
      const st = row[iStatus] ?? '';
      if (SKIP_STATUS.some((k) => st.includes(k)) || /^(?:待确认|pending)$/i.test(st.trim())) {
        result.skipped++;
        continue;
      }
    }

    let type: 'expense' | 'income' = 'expense';
    if (iType >= 0) {
      const t = (row[iType] ?? '').trim();
      if (t.includes('收入') || t.toLowerCase() === 'income' || t === '收') type = 'income';
      else if (t.includes('支出') || t.toLowerCase() === 'expense' || t === '支' || (source==='wechat' && t==='商户消费')) type = 'expense';
      else if (source !== 'generic' || t.includes('不计') || t.includes('转账') || /^(充值|储值|top[ -]?up|transfer)$/i.test(t)) {
        result.skipped++;
        continue;
      }
    } else if (rawAmount.trim().startsWith('-')) {
      type = 'expense';
    }

    const code = (row[iCurrency] ?? '').trim().toUpperCase();
    if (code) {
      const known = moneyUnits(code === '元' ? 'CNY' : code);
      for (const unit of known.length ? known : ['other']) units.add(unit);
    }
    for (const unit of moneyUnits(rawAmount)) units.add(unit);
    const goods = iGoods >= 0 ? (row[iGoods] ?? '').trim() : '';
    const counter = iCounter >= 0 ? (row[iCounter] ?? '').trim() : '';
    const note = iNote >= 0 ? (row[iNote] ?? '').trim() : '';
    const rawCategory = iCategory >= 0 ? (row[iCategory] ?? '').trim() : '';

    result.drafts.push({
      date: dt.date,
      time: dt.time,
      type,
      amount: cents,
      note: Array.from(new Set([counter, goods, note].filter(s=>s&&s!=='/'&&s!=='-'))).join(' · '),
      reference: iRef >= 0 ? billIdentity(source,row[iRef]) : undefined,
      counterparty: counter,
      rawCategory,
      source,
    });
  }

  result.currencies = [...units];
  return result;
}

/* ---------------- 关键词自动分类 ---------------- */

/** 关键词 → 分类名（匹配到二级分类名或一级分类名都可） */
export const CATEGORY_KEYWORDS: { keyword: string; category: string }[] = [
  { keyword: '美团', category: '外卖' },
  { keyword: '饿了么', category: '外卖' },
  { keyword: '外卖', category: '外卖' },
  { keyword: '早餐', category: '早餐' },
  { keyword: '咖啡', category: '饮料' },
  { keyword: '奶茶', category: '饮料' },
  { keyword: '星巴克', category: '饮料' },
  { keyword: '瑞幸', category: '饮料' },
  { keyword: '水果', category: '水果' },
  { keyword: '超市', category: '日用百货' },
  { keyword: '便利店', category: '日用百货' },
  { keyword: '全家', category: '日用百货' },
  { keyword: '罗森', category: '日用百货' },
  { keyword: '淘宝', category: '服饰鞋包' },
  { keyword: '天猫', category: '服饰鞋包' },
  { keyword: '京东', category: '数码电器' },
  { keyword: '拼多多', category: '日用百货' },
  { keyword: '滴滴', category: '打车' },
  { keyword: '高德打车', category: '打车' },
  { keyword: '地铁', category: '公交地铁' },
  { keyword: '公交', category: '公交地铁' },
  { keyword: '12306', category: '火车机票' },
  { keyword: '铁路', category: '火车机票' },
  { keyword: '航空', category: '火车机票' },
  { keyword: '加油', category: '加油' },
  { keyword: '中石化', category: '加油' },
  { keyword: '中石油', category: '加油' },
  { keyword: '停车', category: '停车过路' },
  { keyword: '房租', category: '房租' },
  { keyword: '租金', category: '房租' },
  { keyword: '电费', category: '水电燃气' },
  { keyword: '水费', category: '水电燃气' },
  { keyword: '燃气', category: '水电燃气' },
  { keyword: '物业', category: '物业取暖' },
  { keyword: '话费', category: '宽带话费' },
  { keyword: '宽带', category: '宽带话费' },
  { keyword: '电影', category: '电影演出' },
  { keyword: '猫眼', category: '电影演出' },
  { keyword: '游戏', category: '游戏充值' },
  { keyword: '腾讯充值', category: '游戏充值' },
  { keyword: '健身', category: '运动健身' },
  { keyword: '游泳', category: '运动健身' },
  { keyword: '酒店', category: '旅行度假' },
  { keyword: '携程', category: '旅行度假' },
  { keyword: '医院', category: '门诊挂号' },
  { keyword: '药房', category: '药品' },
  { keyword: '药店', category: '药品' },
  { keyword: '体检', category: '体检' },
  { keyword: '保险', category: '保险' },
  { keyword: '书', category: '书籍资料' },
  { keyword: '课程', category: '课程培训' },
  { keyword: '红包', category: '红包' },
  { keyword: '转账', category: '杂项支出' },
  { keyword: '工资', category: '基本工资' },
  { keyword: '薪', category: '基本工资' },
  { keyword: '奖金', category: '奖金补贴' },
  { keyword: '报销', category: '报销退款' },
  { keyword: '退款', category: '报销退款' },
  { keyword: '利息', category: '利息收益' },
  { keyword: '基金', category: '基金股票' },
  { keyword: '股票', category: '基金股票' },
  { keyword: '分红', category: '分红' },
];

/**
 * 平台自带分类 → 本应用分类名。
 * 支付宝/微信的分类体系和自己建的不一样，直接用会导致全部落到「其他」。
 */
export const PLATFORM_CATEGORY_MAP: Record<string, string> = {
  餐饮美食: '餐饮',
  餐饮: '餐饮',
  美食: '餐饮',
  交通出行: '交通',
  交通: '交通',
  出行: '交通',
  服饰装扮: '服饰鞋包',
  日用百货: '日用百货',
  数码电器: '数码电器',
  家用电器: '数码电器',
  家居家装: '家居家装',
  美容美发: '美妆护肤',
  文化娱乐: '电影演出',
  休闲娱乐: '电影演出',
  运动户外: '运动健身',
  医疗健康: '医疗',
  医药保健: '医疗',
  教育培训: '课程培训',
  住房物业: '居住',
  住房: '居住',
  生活缴费: '水电燃气',
  通讯物流: '宽带话费',
  通讯: '宽带话费',
  充值缴费: '宽带话费',
  投资理财: '理财',
  保险: '保险',
  工资收入: '工资',
  工资: '工资',
  奖金: '奖金补贴',
  退款: '报销退款',
  红包: '红包',
  转账红包: '红包',
  人情往来: '人情',
  亲友代付: '人情',
  信用卡还款: '杂项支出',
  其他: '杂项支出',
};

/** 给一条草稿猜分类名（返回二级/一级分类名，猜不到返回 null） */
export function guessCategoryName(d: DraftTx): string | null {
  // 1) 备注 / 交易对方里的关键词最准，优先
  const hay = `${d.note} ${d.counterparty}`.toLowerCase();
  for (const { keyword, category } of CATEGORY_KEYWORDS) {
    if (hay.includes(keyword.toLowerCase())) return category;
  }
  // 2) 平台自带分类做映射兜底
  if (d.rawCategory) {
    const mapped = PLATFORM_CATEGORY_MAP[d.rawCategory.trim()];
    if (mapped) return mapped;
    return d.rawCategory.trim();
  }
  return null;
}
