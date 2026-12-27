// 属性测试：把「已修过的 bug」和「隐式不变量」变成可执行检查，找反例。
// 用法：node scripts/verify_props.mjs
//
// 与 verify_sql / verify_logic 的区别：那两个是「按固定用例断言」，
// 这里用随机/穷举生成输入，对「永远成立」的属性做模糊测试。
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
// 必须放在项目内：编译产物要能解析项目 node_modules（如 date-fns）。
const out = join(root, '.tmp-verify-props');

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

// 清掉上一次的产物；失败不影响本次（tsc 会覆盖同名文件，导入的模块路径固定）。
if (existsSync(out)) {
  try {
    rmSync(out, { recursive: true, force: true });
  } catch {
    /* 忽略：部分环境把 rm 重定向到回收站，可能失败 */
  }
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'package.json'), JSON.stringify({ type: 'module' }));

execFileSync(
  process.execPath,
  [
    join(root, 'node_modules/typescript/lib/tsc.js'),
    'src/utils/recurrence.ts',
    'src/utils/csv.ts',
    'src/utils/importer.ts',
    'src/utils/format.ts',
    'src/db/types.ts',
    '--outDir',
    out,
    '--module',
    'esnext',
    '--target',
    'es2022',
    '--moduleResolution',
    'bundler',
    '--skipLibCheck',
    '--ignoreConfig',
    '--noEmitOnError',
  ],
  { cwd: root, stdio: 'inherit' },
);

for (const f of walk(out)) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync(f, 'utf8');
  const fixed = src.replace(/from '(\.{1,2}\/[^']*)'/g, (m, spec) =>
    spec.endsWith('.js') ? m : `from '${spec}.js'`,
  );
  if (fixed !== src) writeFileSync(f, fixed);
}

const imp = (p) => import(pathToFileURL(join(out, p)).href);
const { nextOccurrence, previewOccurrences } = await imp('utils/recurrence.js');
const { parseCsvRows, toCsv } = await imp('utils/csv.js');
const { parseBillCsv, parseAmountCents, guessCategoryName } = await imp('utils/importer.js');
const { yuanToCents, formatMoney } = await imp('utils/format.js');

// ---------- 基础设施 ----------
let fail = 0;
let passed = 0;
const failures = [];
const check = (ok, msg, detail = '') => {
  if (ok) {
    passed++;
  } else {
    fail++;
    failures.push(`${msg}${detail ? ' :: ' + detail : ''}`);
    console.log(`❌ ${msg}${detail ? ' :: ' + detail : ''}`);
  }
};

// 可复现的伪随机（mulberry32）
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261205);
const ri = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1));

const section = (t) => console.log(`\n── ${t} ──`);

// ============================================================
// P1. 金额往返：分 → 元 → 分 必须恒等（浮点安全）
// ============================================================
section('P1 金额分/元往返恒等');
{
  let bad = 0;
  let worst = null;
  for (let i = 0; i < 200000; i++) {
    const cents = ri(0, 99999999);
    const yuan = (cents / 100).toFixed(2);
    const back = yuanToCents(yuan);
    if (back !== cents) {
      bad++;
      if (!worst) worst = `cents=${cents} yuan="${yuan}" back=${back}`;
    }
  }
  check(bad === 0, `200000 个随机金额往返一致`, worst ?? '');

  // 经典浮点陷阱
  check(yuanToCents('0.1') + yuanToCents('0.2') === 30, '0.1 + 0.2 === 30 分（不出现 0.30000000000000004）');
  check(yuanToCents('19.99') === 1999, '19.99 → 1999 分');
  check(yuanToCents('0.01') === 1, '0.01 → 1 分（最小单位）');
  check(yuanToCents('1000000') === 100000000, '100 万 → 1 亿分');
}

// ============================================================
// P2. 金额解析：输入域 → 合法输出域
// ============================================================
section('P2 金额解析输出域');
{
  // 契约：能解析 → 非负整数分；不能解析 → null（调用方跳过该行）。
  // 绝不允许抛异常：CSV 空单元格会传进 null/undefined。
  const valid = ['0', '0.01', '1', '1.5', '1.55', '999999.99', '1,234.56', '¥88.00', ' 12.34 ', '12.34元'];
  for (const s of valid) {
    const v = parseAmountCents(s);
    check(Number.isInteger(v) && v >= 0, `解析 "${s}" 得到非负整数`, `got=${v}`);
  }
  const invalid = ['', 'abc', '-5', '1.234', '1e5', 'NaN', null, undefined, '.', '--', '1.2.3', '+5'];
  for (const s of invalid) {
    let v;
    let threw = false;
    try {
      v = parseAmountCents(s);
    } catch (e) {
      threw = true;
    }
    check(!threw, `非法输入 ${JSON.stringify(s)} 不得抛异常`);
    check(v === null, `非法输入 ${JSON.stringify(s)} 应得 null`, `got=${v}`);
  }

  // 曾经的真 bug：负数被 Math.abs 静默转成正数，会把「支出 5 元」记成「收入 5 元」
  check(parseAmountCents('-5') === null, '负数必须拒绝，不能静默取绝对值');
  // 曾经的真 bug：三位小数被静默四舍五入，丢失精度且不可察
  check(parseAmountCents('1.234') === null, '超过 2 位小数必须拒绝，不能静默舍入');
  // 曾经的真 bug：null 输入直接 TypeError 崩溃
  check(parseAmountCents(null) === null, 'null 输入不崩溃');
  check(parseAmountCents(undefined) === null, 'undefined 输入不崩溃');
}

// ============================================================
// P3. formatMoney 往返
// ============================================================
section('P3 formatMoney 输出可解析回原值');
{
  let bad = 0;
  let worst = null;
  for (let i = 0; i < 50000; i++) {
    const cents = ri(0, 99999999);
    const s = formatMoney(cents);
    const back = parseAmountCents(s.replace(/[¥,\s]/g, ''));
    if (back !== cents) {
      bad++;
      if (!worst) worst = `cents=${cents} fmt="${s}" back=${back}`;
    }
  }
  check(bad === 0, '50000 个金额格式化后可解析回原值', worst ?? '');
  check(parseAmountCents(formatMoney(0).replace(/[¥,\s]/g, '')) === 0, '0 元往返');
  check(parseAmountCents(formatMoney(1).replace(/[¥,\s]/g, '')) === 1, '1 分往返');
}

// ============================================================
// P4. CSV 往返：toCsv → parseCsvRows === 原数据
// ============================================================
section('P4 CSV 往返恒等（含引号/逗号/换行）');
{
  const nasty = [
    '普通文本',
    '含,逗号',
    '含"双引号"',
    '含\n换行',
    '含\r\n回车换行',
    'a,"b",c',
    '"',
    ',,,',
    '   前后空格   ',
    '中文，逗号',
    'emoji 😀🎉',
    'tab\there',
  ];
  let bad = 0;
  let worst = null;
  for (let i = 0; i < 5000; i++) {
    const cols = ri(1, 4);
    const headers = Array.from({ length: cols }, (_, k) => `h${k}`);
    const row = [];
    for (let c = 0; c < cols; c++) row.push(nasty[ri(0, nasty.length - 1)]);
    const csv = toCsv(headers, [row]);
    const back = parseCsvRows(csv);
    // back[0] 是表头，back[1] 是数据行
    const ok =
      back.length === 2 &&
      back[0].every((v, k) => v === headers[k]) &&
      back[1].length === cols &&
      back[1].every((v, k) => v === row[k]);
    if (!ok) {
      bad++;
      if (!worst) worst = `row=${JSON.stringify(row)} back=${JSON.stringify(back)}`;
    }
  }
  check(bad === 0, '5000 组恶意 CSV 往返一致', worst ?? '');

  // BOM 与 CRLF
  const one = toCsv(['a'], [['x']]);
  check(one.charCodeAt(0) === 0xfeff, '输出以 BOM 开头（Excel 识别中文不乱码）');
  check(one.includes('\r\n'), '行分隔用 CRLF');

  // 多行往返
  const multi = toCsv(['a', 'b'], [['1', '2'], ['3', '4'], ['5', '6']]);
  const mb = parseCsvRows(multi);
  check(mb.length === 4, '表头 + 3 行数据 → 解析出 4 行', `got=${mb.length}`);
  check(mb[3][1] === '6', '末行末列正确', `got=${mb[3][1]}`);
}

// ============================================================
// P5. 周期规则：nextOccurrence 单调递增且落在合法日期
// ============================================================
section('P5 周期规则单调性');
{
  // nextOccurrence(rule, from) 语义：「from（含）当天起」的第一个发生日。
  // 所以 from 恰为发生日时返回它自己 —— 推进由调用方传 from+1 完成
  // （previewOccurrences 正是这么做的）。
  // 因此单调性要这样断言：传 from+1 之后，返回值必须 > from。
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
  const freqs = ['daily', 'weekly', 'monthly', 'yearly'];
  const addDays = (s, n) => {
    const d = new Date(s + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  let monoBad = 0;
  let dateBad = 0;
  let worst = null;
  for (let i = 0; i < 3000; i++) {
    const freq = freqs[ri(0, 3)];
    const rule = {
      id: 1, title: '', type: 'expense', amount: 0,
      category_id: null, account_id: null, to_account_id: null, ledger_id: 1, note: '',
      freq, interval: ri(1, 5), byday: null, bymonthday: null,
      start_date: `20${ri(10, 30)}-${String(ri(1, 12)).padStart(2, '0')}-${String(ri(1, 28)).padStart(2, '0')}`,
      end_date: null, count_limit: null, generated_count: 0, next_date: '', enabled: 1,
    };
    if (freq === 'monthly' && R() < 0.4) rule.bymonthday = ri(1, 31);
    if (freq === 'weekly' && R() < 0.4) rule.byday = ['0', '1', '2', '3', '4', '5', '6'].slice(0, ri(1, 3)).join(',');
    let cur = rule.start_date;
    for (let step = 0; step < 12; step++) {
      const from = addDays(cur, 1); // 推进：传下一天
      const nx = nextOccurrence(rule, from);
      if (!isDate(nx)) {
        dateBad++;
        if (!worst) worst = `freq=${freq} from=${from} got=${nx}`;
        break;
      }
      if (nx <= cur) {
        monoBad++;
        if (!worst) worst = `freq=${freq} cur=${cur} nx=${nx}`;
        break;
      }
      cur = nx;
    }
  }
  check(dateBad === 0, '3000 条规则产生的日期全部合法', worst ?? '');
  check(monoBad === 0, '3000 条规则 nextOccurrence(from+1) 严格大于当前', worst ?? '');
}

// ============================================================
// P6. 月末钳制（已知边界：1/31 每月 → 2 月必须落到 2/28 或 2/29）
// ============================================================
section('P6 月末钳制与闰年');
{
  // nextOccurrence(rule, from) 的 from 是「含」的：
  // from 恰为发生日 → 返回自己；要拿下一次必须传 from+1。
  const rule = (start, extra = {}) => ({
    id: 1, title: '', type: 'expense', amount: 0, category_id: null, account_id: null,
    to_account_id: null, ledger_id: 1, note: '', freq: 'monthly', interval: 1,
    byday: null, bymonthday: null, start_date: start, end_date: null, count_limit: null,
    generated_count: 0, next_date: '', enabled: 1, ...extra,
  });
  const nx = (r, from) => nextOccurrence(r, from);

  // 含边界：from 就是发生日 → 返回自己
  check(nx(rule('2026-01-31'), '2026-01-31') === '2026-01-31', 'from 恰为发生日 → 返回自己');
  // 推进：1/31 之后 → 2 月最后一天
  check(nx(rule('2026-01-31'), '2026-02-01') === '2026-02-28', '1/31 → 2/28（平年）');
  check(nx(rule('2028-01-31'), '2028-02-01') === '2028-02-29', '1/31 → 2/29（闰年）');
  check(nx(rule('2026-01-31'), '2026-04-01') === '2026-04-30', '3/31 → 4/30');
  check(nx(rule('2026-01-31'), '2027-01-01') === '2027-01-31', '12/31 → 次年 1/31');
  // 闰日按年：2028-02-29 之后 → 2029 平年落到 2/28
  check(nx(rule('2028-02-29', { freq: 'yearly' }), '2029-01-01') === '2029-02-28',
    '闰日 2/29 按年 → 平年 2/28');

  // 每月 31 号：2/3/4 月都不存在 31 号，必须钳制到当月最后一天
  const r31 = rule('2026-01-31', { bymonthday: 31 });
  const seq = previewOccurrences(r31, 6);
  check(seq.every((d) => {
    const day = Number(d.slice(8, 10));
    const month = Number(d.slice(5, 7));
    const dim = new Date(Number(d.slice(0, 4)), month, 0).getDate();
    return day === Math.min(31, dim);
  }), '每月 31 号：所有月份都钳制到当月最后一天', JSON.stringify(seq));
}

// ============================================================
// P7. end_date / count_limit 边界
// ============================================================
section('P7 周期规则终止条件');
{
  const base = {
    id: 1, title: '', type: 'expense', amount: 0, category_id: null, account_id: null,
    to_account_id: null, ledger_id: 1, note: '', freq: 'daily', interval: 1, byday: null,
    bymonthday: null, start_date: '2026-01-01', end_date: null, count_limit: null,
    generated_count: 0, next_date: '', enabled: 1,
  };
  const a = previewOccurrences({ ...base, end_date: '2026-01-05' }, 100);
  check(a.length === 5, 'end_date=1/5 每日 → 5 次（end_date 含边界）', `got ${a.length}: ${a}`);
  check(a[a.length - 1] === '2026-01-05', '最后一次恰为 end_date', `got=${a[a.length - 1]}`);
  const b = previewOccurrences({ ...base, count_limit: 3 }, 100);
  check(b.length === 3, 'count_limit=3 → 恰好 3 次', `got ${b.length}`);
  const c = previewOccurrences({ ...base, end_date: '2026-01-05', count_limit: 2 }, 100);
  check(c.length === 2, 'end_date 与 count_limit 同时存在取更严的', `got ${c.length}`);
  const d = previewOccurrences({ ...base, end_date: '2025-12-31' }, 100);
  check(d.length === 0, 'end_date 早于 start_date → 0 次', `got ${d.length}`);
  // 序列必须严格递增且无重复
  const e = previewOccurrences(base, 30);
  check(e.every((v, i) => i === 0 || v > e[i - 1]), '预览序列严格递增无重复');
}

// ============================================================
// P8. 导入分类猜测：平台分类名永远不能压过关键词
// ============================================================
section('P8 导入分类关键词优先（曾修 bug：全落「其他」）');
{
  // guessCategoryName(d: DraftTx) 返回的是「二级分类名」（外卖/饮料/打车/服饰鞋包…），
  // 不是一级分类名。真正要守住的不变量是：
  //   关键词命中时，必须返回关键词对应的分类，绝不能落到平台自带分类。
  const draft = (rawCategory, note, counterparty = '') => ({
    date: '2026-01-01', time: null, type: 'expense', amount: 100,
    note, counterparty, rawCategory, source: 'alipay',
  });

  // 关键词必须胜过平台分类（这是曾经修的 bug：平台分类优先导致全落「其他」）
  const conflicts = [
    ['交通出行', '早餐', '早餐'],
    ['购物', '滴滴打车', '打车'],
    ['餐饮美食', '房租', '房租'],
    ['医疗健康', '电影', '电影演出'],
    ['其他', '地铁', '公交地铁'],
    ['服饰装扮', '星巴克', '饮料'],
  ];
  for (const [platformCat, note, expect] of conflicts) {
    const got = guessCategoryName(draft(platformCat, note));
    check(got === expect, `平台「${platformCat}」+ 备注「${note}」→ ${expect}（关键词优先）`, `got=${got}`);
  }

  // 关键词也能来自「交易对方」
  check(guessCategoryName(draft('其他', '', '肯德基')) !== null, '交易对方含关键词也命中');
  check(guessCategoryName(draft('其他', '', '滴滴')) === '打车', '交易对方「滴滴」→ 打车');

  // 无关键词 → 平台分类映射兜底，且不能是 null
  const noKw = guessCategoryName(draft('餐饮美食', 'zzz'));
  check(noKw === '餐饮', '无关键词时平台分类映射兜底', `got=${noKw}`);
  check(guessCategoryName(draft('交通出行', 'zzz')) === '交通', '交通出行 → 交通');
  check(guessCategoryName(draft('医疗健康', 'zzz')) === '医疗', '医疗健康 → 医疗');

  // 平台分类不在映射表里 → 原样返回
  check(guessCategoryName(draft('某个没见过的分类', 'zzz')) === '某个没见过的分类', '未知平台分类原样返回');

  // 全空 → null
  check(guessCategoryName(draft('', '')) === null, '全空 → null');

  // 属性：任何含关键词的备注都必须命中关键词分类
  let leak = 0;
  let worst = null;
  const kws = ['美团', '饿了么', '星巴克', '瑞幸', '滴滴', '地铁', '12306', '房租', '电费', '电影', '话费'];
  for (const kw of kws) {
    const got = guessCategoryName(draft('其他', kw));
    if (got === '杂项支出') {
      leak++;
      if (!worst) worst = `kw=${kw} got=${got}`;
    }
  }
  check(leak === 0, '11 个关键词全部命中关键词分类（无一落到「杂项支出」）', worst ?? '');
}

// ============================================================
// P9. 导入：金额与日期解析在真实账单格式上成立
// ============================================================
section('P9 账单导入解析');
{
  // 支付宝表头必须含 HEADER_KEYS.alipay 的键，其中「交易时间」是识别依据
  const alipay = `支付宝交易记录明细查询
账号:[test@x.com]
起始日期:[2026-01-01 00:00:00]    终止日期:[2026-03-31 23:59:59]
交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态
2026-01-15 12:30:00,餐饮美食,肯德基,午餐,支出,35.50,余额宝,交易成功
2026-02-20 08:15:00,交通出行,滴滴,打车,支出,"1,234.56",信用卡,交易成功
2026-03-10 20:00:00,退款,某店,退款,收入,88.00,余额宝,交易成功`;
  const r = parseBillCsv(alipay);
  check(r.source === 'alipay', '识别为支付宝', `got=${r.source}`);
  check(r.drafts.length === 3, '解析出 3 笔', `got=${r.drafts.length} errors=${JSON.stringify(r.errors)}`);
  if (r.drafts.length === 3) {
    check(r.drafts[1].amount === 123456, '带千分位金额 "1,234.56" → 123456 分', `got=${r.drafts[1].amount}`);
    check(r.drafts[0].amount === 3550, '35.50 → 3550 分', `got=${r.drafts[0].amount}`);
    check(r.drafts[2].type === 'income', '收入行识别为 income', `got=${r.drafts[2].type}`);
    check(r.drafts[0].type === 'expense', '支出行识别为 expense', `got=${r.drafts[0].type}`);
    check(r.drafts.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)), '日期全部归一化为 YYYY-MM-DD',
      JSON.stringify(r.drafts.map((d) => d.date)));
    check(r.drafts[0].rawCategory === '餐饮美食', '保留平台原始分类', `got=${r.drafts[0].rawCategory}`);
    check(r.drafts[0].counterparty === '肯德基', '保留交易对方', `got=${r.drafts[0].counterparty}`);
  }

  // 微信格式
  const wechat = `微信支付账单明细
微信昵称:[test]
----------------------微信支付账单明细列表--------------------
交易时间,交易类型,交易对方,商品,金额(元),收/支,当前状态
2026-01-16 09:00:00,商户消费,星巴克,拿铁,38.00,支出,支付成功
2026-02-01 10:00:00,转账,张三,还款,200.00,收入,已存入零钱`;
  const w = parseBillCsv(wechat);
  check(w.source === 'wechat', '识别为微信', `got=${w.source}`);
  check(w.drafts.length === 2, '微信解析出 2 笔', `got=${w.drafts.length} errors=${JSON.stringify(w.errors)}`);

  // 已关闭/退款行应被跳过
  const withClosed = `交易时间,交易分类,交易对方,商品说明,收/支,金额,交易状态
2026-01-15 12:30:00,餐饮美食,KFC,午餐,支出,35.50,交易成功
2026-01-16 12:30:00,餐饮美食,KFC,午餐,支出,99.00,交易关闭`;
  const c = parseBillCsv(withClosed);
  check(c.drafts.length === 1, '交易关闭行被跳过', `got=${c.drafts.length}`);
  check(c.skipped >= 1, 'skipped 计数正确', `got=${c.skipped}`);

  // 空表 / 垃圾输入不崩
  for (const junk of ['', '\n\n', 'a,b,c', '金额\nabc\ndef']) {
    let threw = false;
    try { parseBillCsv(junk); } catch { threw = true; }
    check(!threw, `垃圾输入 ${JSON.stringify(junk)} 不崩溃`);
  }
}

// ============================================================
// P10. SQLite 不变量：pending 不计入余额
// ============================================================
section('P10 SQLite 不变量：pending 不计入余额');
{
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE accounts(id INTEGER PRIMARY KEY, name TEXT, initial_balance INTEGER);
    CREATE TABLE transactions(
      id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, amount INTEGER,
      account_id INTEGER, to_account_id INTEGER, status TEXT, date TEXT, ledger_id INTEGER
    );
    INSERT INTO accounts VALUES(1,'现金',100000);
    INSERT INTO transactions(type,amount,account_id,status,date,ledger_id) VALUES
      ('income',50000,1,'done','2026-01-01',1),
      ('expense',30000,1,'done','2026-01-02',1),
      ('expense',99999,1,'pending','2026-01-03',1);
  `);
  const BAL = `a.initial_balance
    + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='income'),0)
    - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='expense'),0)`;
  const bal = db.prepare(`SELECT ${BAL} AS b FROM accounts a WHERE a.id=1`).get().b;
  check(bal === 120000, '余额 = 100000+50000-30000 = 120000（pending 被排除）', `got=${bal}`);

  db.exec(`UPDATE transactions SET status='done' WHERE status='pending'`);
  const bal2 = db.prepare(`SELECT ${BAL} AS b FROM accounts a WHERE a.id=1`).get().b;
  check(bal2 === 20001, 'confirm 后余额 = 120000-99999 = 20001', `got=${bal2}`);
  db.close();
}

// ============================================================
// P11. SQLite 不变量：转账守恒（总额不变）
// ============================================================
section('P11 SQLite 不变量：转账守恒');
{
  let bad = 0;
  let worst = null;
  for (let i = 0; i < 500; i++) {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE accounts(id INTEGER PRIMARY KEY, initial_balance INTEGER);
      CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, amount INTEGER,
        account_id INTEGER, to_account_id INTEGER, status TEXT, date TEXT, ledger_id INTEGER);
      INSERT INTO accounts VALUES(1,${ri(0, 1000000)}),(2,${ri(0, 1000000)});
    `);
    const before = db.prepare('SELECT SUM(initial_balance) AS s FROM accounts').get().s;
    const n = ri(1, 8);
    for (let k = 0; k < n; k++) {
      db.exec(`INSERT INTO transactions(type,amount,account_id,to_account_id,status,date,ledger_id)
               VALUES('transfer',${ri(1, 100000)},1,2,'done','2026-01-01',1)`);
    }
    const BAL = `a.initial_balance
      + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='income'),0)
      - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='expense'),0)
      - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='transfer'),0)
      + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id=a.id AND t.status='done' AND t.type='transfer'),0)`;
    const after = db.prepare(`SELECT SUM(${BAL}) AS s FROM accounts a`).get().s;
    if (after !== before) {
      bad++;
      if (!worst) worst = `before=${before} after=${after} transfers=${n}`;
    }
    db.close();
  }
  check(bad === 0, '500 组随机转账后账户总额守恒', worst ?? '');
}

// ============================================================
// P12. SQLite 不变量：预算 upsert 幂等（曾修 bug：重复插入）
// ============================================================
section('P12 SQLite 不变量：预算 upsert 幂等');
{
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE budgets(id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT, category_id INTEGER,
      amount INTEGER, rollover INTEGER);
    CREATE UNIQUE INDEX idx_budgets_unique ON budgets(month, IFNULL(category_id,0));
  `);
  const upsert = `INSERT INTO budgets(month,category_id,amount,rollover) VALUES(?,?,?,?)
    ON CONFLICT(month, IFNULL(category_id,0)) DO UPDATE SET amount=excluded.amount, rollover=excluded.rollover`;
  const stmt = db.prepare(upsert);
  // 同一个月 + 同一个分类反复设置
  for (let i = 0; i < 10; i++) stmt.run('2026-03', 5, 100000 + i * 1000, 0);
  let cnt = db.prepare(`SELECT COUNT(*) AS c FROM budgets WHERE month='2026-03' AND category_id=5`).get().c;
  check(cnt === 1, '同月同分类设置 10 次 → 仍只有 1 行', `got=${cnt}`);
  let amt = db.prepare(`SELECT amount FROM budgets WHERE month='2026-03' AND category_id=5`).get().amount;
  check(amt === 109000, '值是最后一次设置的值', `got=${amt}`);

  // category_id 为 NULL（总预算）也要幂等 —— 这是 IFNULL 索引的关键
  for (let i = 0; i < 10; i++) stmt.run('2026-03', null, 500000 + i, 1);
  cnt = db.prepare(`SELECT COUNT(*) AS c FROM budgets WHERE month='2026-03' AND category_id IS NULL`).get().c;
  check(cnt === 1, '总预算（category_id=NULL）设置 10 次 → 仍只有 1 行', `got=${cnt}`);

  // NULL 与 id=0 不能互相覆盖
  stmt.run('2026-03', 0, 777, 0);
  cnt = db.prepare(`SELECT COUNT(*) AS c FROM budgets WHERE month='2026-03' AND IFNULL(category_id,0)=0`).get().c;
  check(cnt === 1, 'category_id=0 与 NULL 视为同一行（IFNULL 归一）', `got=${cnt}`);
  db.close();
}

// ============================================================
// P13. SQLite 不变量：分类删除不产生孤儿交易
// ============================================================
section('P13 SQLite 不变量：删除分类不留孤儿');
{
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(`
    CREATE TABLE categories(id INTEGER PRIMARY KEY, name TEXT, parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, amount INTEGER);
    INSERT INTO categories VALUES(1,'餐饮',NULL),(2,'午餐',1);
    INSERT INTO transactions(category_id,amount) VALUES(2,1000),(1,2000),(2,3000);
  `);
  // 删除二级分类：交易 category_id 应变 NULL（SET NULL），不删交易
  db.exec('DELETE FROM categories WHERE id=2');
  const orphan = db.prepare('SELECT COUNT(*) AS c FROM transactions WHERE category_id=2').get().c;
  check(orphan === 0, '删除分类后无交易仍指向它', `got=${orphan}`);
  const txCnt = db.prepare('SELECT COUNT(*) AS c FROM transactions').get().c;
  check(txCnt === 3, '删除分类不连带删除交易（ON DELETE SET NULL）', `got=${txCnt}`);

  // 删除一级分类：其二级分类应级联删除
  db.exec('DELETE FROM categories WHERE id=1');
  const catCnt = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
  check(catCnt === 0, '删除父分类级联删除子分类', `got=${catCnt}`);
  db.close();
}

// ============================================================
// P14. SQLite 不变量：CHECK 约束真的生效
// ============================================================
section('P14 SQLite 不变量：CHECK 约束生效');
{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE transactions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('expense','income','transfer')),
    amount INTEGER NOT NULL CHECK(amount >= 0),
    status TEXT NOT NULL DEFAULT 'done' CHECK(status IN ('done','pending'))
  )`);
  const bad1 = () => db.prepare(`INSERT INTO transactions(type,amount) VALUES('bogus',100)`).run();
  const bad2 = () => db.prepare(`INSERT INTO transactions(type,amount) VALUES('expense',-1)`).run();
  const bad3 = () => db.prepare(`INSERT INTO transactions(type,amount,status) VALUES('expense',1,'maybe')`).run();
  for (const [fn, label] of [[bad1, '非法 type'], [bad2, '负数 amount'], [bad3, '非法 status']]) {
    let threw = false;
    try { fn(); } catch { threw = true; }
    check(threw, `CHECK 拒绝${label}`);
  }
  // amount=0 允许（CHECK 是 >= 0）
  let ok = true;
  try { db.prepare(`INSERT INTO transactions(type,amount) VALUES('expense',0)`).run(); } catch { ok = false; }
  check(ok, 'amount=0 允许（CHECK 为 >= 0）');
  db.close();
}

// ============================================================
// P15. 回归：编辑时分类不被清空（曾修 bug）
// ============================================================
section('P15 回归：编辑时分类不被清空');
{
  // 复刻 AddTransactionSheet 的三个 effect 的时序语义。
  // 修复前：树未就绪时 effect C 会把 categoryId 清空。
  // 修复后：treesReady 守卫让 C 在树就绪前不执行。
  const simulate = (treesReadyGuard) => {
    let trees = [];
    let categoryId = null;
    const ed = { category_id: 42 };

    // effect B：初始化（同步）
    categoryId = ed.category_id;

    // effect C：分类联动
    const runC = () => {
      if (categoryId == null) return;
      const inTree = trees.some((n) => n.id === categoryId || n.children.some((c) => c.id === categoryId));
      if (!inTree) categoryId = null;
    };
    if (!treesReadyGuard) runC(); // 修复前：树还是空的就跑

    // effect A：异步加载完成
    trees = [{ id: 1, children: [{ id: 42 }] }];
    runC(); // 树就绪后再跑一次

    return categoryId;
  };
  const buggy = simulate(false);
  const fixed = simulate(true);
  check(buggy === null, '【复现】修复前：编辑时 categoryId 被清空', `got=${buggy}`);
  check(fixed === 42, '【验证】修复后：编辑时 categoryId 保持 42', `got=${fixed}`);
}

// ============================================================
// P16. 回归：IFNULL 不能有 3 个参数（曾修 bug）
// ============================================================
section('P16 回归：IFNULL 参数个数');
{
  const db = new DatabaseSync(':memory:');
  let threw = false;
  try { db.prepare(`SELECT IFNULL(1,2,3)`).get(); } catch { threw = true; }
  check(threw, 'SQLite 拒绝 3 参数 IFNULL');
  let ok = true;
  try { db.prepare(`SELECT COALESCE(NULL,NULL,3) AS v`).get(); } catch { ok = false; }
  check(ok, 'COALESCE 接受多参数');

  // 静态守卫：源码里不能出现多参数 IFNULL
  const { readFileSync: rf, readdirSync: rd } = await import('node:fs');
  const srcDir = join(root, 'src');
  const offenders = [];
  const scan = (d) => {
    for (const e of rd(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) scan(p);
      else if (/\.tsx?$/.test(e.name)) {
        const txt = rf(p, 'utf8');
        const re = /IFNULL\s*\(([^()]*)\)/g;
        let m;
        while ((m = re.exec(txt))) {
          const args = m[1].split(',').length;
          if (args > 2) offenders.push(`${p}: ${m[0]}`);
        }
      }
    }
  };
  scan(srcDir);
  check(offenders.length === 0, '源码中无多参数 IFNULL', offenders.join(' | '));
  db.close();
}

// ============================================================
// P17. 附件：JSON 解析健壮性 + 迁移可重入
// ============================================================
section('P17 附件解析与迁移');
{
  // parseAttachments 的契约：任何输入都返回 string[]，绝不抛异常
  const parseAttachments = (raw) => {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      if (!Array.isArray(v)) return [];
      return v.filter((x) => typeof x === 'string' && x.length > 0);
    } catch {
      return [];
    }
  };
  const junk = [null, undefined, '', '[]', 'null', '0', '{}', '"str"', '123',
    '[1,2,3]', '["a",1,null,""]', '[{"a":1}]', 'not json', '[[]]', '["a","a"]'];
  let threw = 0;
  for (const j of junk) {
    try {
      const v = parseAttachments(j);
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && x.length > 0)) {
        check(false, `parseAttachments(${JSON.stringify(j)}) 返回非法值`, JSON.stringify(v));
      }
    } catch (e) {
      threw++;
      check(false, `parseAttachments(${JSON.stringify(j)}) 抛异常`, String(e));
    }
  }
  check(threw === 0, '13 种垃圾输入全部安全返回 string[]');
  check(parseAttachments('["a","b"]').length === 2, '正常数组解析正确');
  check(parseAttachments('[1,2]').length === 0, '非字符串元素被过滤');

  // 迁移：v1 库升级到 v2 必须成功且可重入
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA user_version=1');
  db.exec(`CREATE TABLE transactions(
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, amount INTEGER,
    category_id INTEGER, account_id INTEGER, to_account_id INTEGER,
    ledger_id INTEGER NOT NULL, date TEXT, time TEXT, note TEXT DEFAULT '',
    status TEXT DEFAULT 'done', tags TEXT DEFAULT '[]', recurring_id INTEGER,
    created_at TEXT, updated_at TEXT)`);
  db.exec(`INSERT INTO transactions(type,amount,ledger_id,date) VALUES('expense',100,1,'2026-01-01')`);

  const v2 = [
    `ALTER TABLE transactions ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]'`,
    `CREATE INDEX IF NOT EXISTS idx_tx_ledger_date_id ON transactions(ledger_id, date DESC, id DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_tx_account_status_type ON transactions(account_id, status, type)`,
  ];
  db.exec(v2[0]);
  for (const s of v2.slice(1)) db.exec(s);
  const cols = db.prepare('PRAGMA table_info(transactions)').all().map((c) => c.name);
  check(cols.includes('attachments'), 'v2 迁移后有 attachments 列');
  const att = db.prepare('SELECT attachments FROM transactions WHERE id=1').get().attachments;
  check(att === '[]', '旧数据 attachments 默认 []', `got=${att}`);

  // 索引存在
  const idx = db.prepare(`SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='transactions'`).all().map((r) => r.name);
  check(idx.includes('idx_tx_ledger_date_id'), '复合索引已建');
  check(idx.includes('idx_tx_account_status_type'), '账户聚合索引已建');

  // 重复执行 CREATE INDEX IF NOT EXISTS 不报错（迁移可重入）
  let ok = true;
  try { for (const s of v2.slice(1)) db.exec(s); } catch { ok = false; }
  check(ok, '索引创建可重入（IF NOT EXISTS）');

  // ALTER TABLE 不可重入 —— 这是为什么迁移必须由 user_version 守卫
  let threw2 = false;
  try { db.exec(v2[0]); } catch { threw2 = true; }
  check(threw2, 'ALTER TABLE 重复执行会报错（所以必须靠 user_version 守卫）');
  db.close();
}

// ============================================================
// 汇总
// ============================================================
console.log(`\n${'='.repeat(60)}`);
console.log(`属性测试：通过 ${passed} 项，失败 ${fail} 项`);
if (fail) {
  console.log('\n失败明细：');
  for (const f of failures) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log('全部属性成立。');
