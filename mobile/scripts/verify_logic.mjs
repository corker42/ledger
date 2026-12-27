// 实跑验证纯逻辑：周期日期计算、CSV 解析、账单导入识别、金额/日期格式化。
// 用法：node scripts/verify_logic.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(root, '.tmp-verify');

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

if (existsSync(out)) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'package.json'), JSON.stringify({ type: 'module' }));

// 直接用 node 跑 typescript 的 tsc.js，避免 Windows 上 spawn npx 找不到可执行文件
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
    '.tmp-verify',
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

// tsc 用 bundler 解析会输出无扩展名的相对导入，ESM 运行时需要补 .js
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
const { parseBillCsv, parseDateTime, parseAmountCents, guessCategoryName } = await imp(
  'utils/importer.js',
);
const { yuanToCents, formatMoney, formatMoneyCompact } = await imp('utils/format.js');

let fail = 0;
const check = (ok, msg) => {
  console.log(`${ok ? '✅' : '❌'} ${msg}`);
  if (!ok) fail++;
};

const rule = (o) => ({
  id: 1,
  title: '',
  type: 'expense',
  amount: 0,
  category_id: null,
  account_id: null,
  to_account_id: null,
  ledger_id: 1,
  note: '',
  freq: 'monthly',
  interval: 1,
  byday: null,
  bymonthday: null,
  start_date: '2026-01-31',
  end_date: null,
  count_limit: null,
  generated_count: 0,
  next_date: '2026-01-31',
  enabled: 1,
  created_at: '',
  ...o,
});

/* ---------- 周期：月末规则 ---------- */
const monthEndRule = rule({ bymonthday: 31 });
check(
  nextOccurrence(monthEndRule, '2026-02-01') === '2026-02-28',
  `月末规则 2026-02 → ${nextOccurrence(monthEndRule, '2026-02-01')}（期望 2026-02-28）`,
);
check(
  nextOccurrence(monthEndRule, '2028-02-01') === '2028-02-29',
  `月末规则闰年 2028-02 → ${nextOccurrence(monthEndRule, '2028-02-01')}（期望 2028-02-29）`,
);
check(
  nextOccurrence(monthEndRule, '2026-03-01') === '2026-03-31',
  `月末规则 2026-03 → ${nextOccurrence(monthEndRule, '2026-03-01')}（期望 2026-03-31）`,
);

/* ---------- 周期：每月固定号 ---------- */
const day15 = rule({ start_date: '2026-01-15', bymonthday: 15, next_date: '2026-01-15' });
check(
  nextOccurrence(day15, '2026-01-16') === '2026-02-15',
  `每月 15 号 → ${nextOccurrence(day15, '2026-01-16')}（期望 2026-02-15）`,
);

/* ---------- 周期：每 2 个月 ---------- */
const biMonthly = rule({ start_date: '2026-01-10', bymonthday: 10, interval: 2, next_date: '2026-01-10' });
check(
  nextOccurrence(biMonthly, '2026-01-11') === '2026-03-10',
  `每 2 个月 → ${nextOccurrence(biMonthly, '2026-01-11')}（期望 2026-03-10）`,
);

/* ---------- 周期：每周 ---------- */
const weekly = rule({ freq: 'weekly', start_date: '2026-12-07', byday: '1', next_date: '2026-12-07' });
check(
  nextOccurrence(weekly, '2026-12-08') === '2026-12-14',
  `每周一 → ${nextOccurrence(weekly, '2026-12-08')}（期望 2026-12-14）`,
);
const biWeekly = rule({ freq: 'weekly', start_date: '2026-12-07', byday: '1', interval: 2, next_date: '2026-12-07' });
check(
  nextOccurrence(biWeekly, '2026-12-08') === '2026-12-21',
  `每 2 周 → ${nextOccurrence(biWeekly, '2026-12-08')}（期望 2026-12-21）`,
);

/* ---------- 周期：每天 / 每 3 天 ---------- */
const daily = rule({ freq: 'daily', start_date: '2026-12-01', next_date: '2026-12-01' });
check(nextOccurrence(daily, '2026-12-01') === '2026-12-01', '每天：当天即命中');
check(nextOccurrence(daily, '2026-12-02') === '2026-12-02', '每天：次日命中');
const every3 = rule({ freq: 'daily', start_date: '2026-12-01', interval: 3, next_date: '2026-12-01' });
check(
  nextOccurrence(every3, '2026-12-02') === '2026-12-04',
  `每 3 天 → ${nextOccurrence(every3, '2026-12-02')}（期望 2026-12-04）`,
);

/* ---------- 周期：每年 + 2/29 ---------- */
const yearly = rule({ freq: 'yearly', start_date: '2024-02-29', next_date: '2024-02-29' });
check(
  nextOccurrence(yearly, '2025-01-01') === '2025-02-28',
  `每年 2/29 → 2025 → ${nextOccurrence(yearly, '2025-01-01')}（期望 2025-02-28）`,
);

/* ---------- preview：受 end_date / count_limit 约束 ---------- */
const limited = rule({
  freq: 'monthly',
  start_date: '2026-01-01',
  bymonthday: 1,
  next_date: '2026-01-01',
  end_date: '2026-03-31',
});
check(
  JSON.stringify(previewOccurrences(limited, 6)) === JSON.stringify(['2026-01-01', '2026-02-01', '2026-03-01']),
  `preview 受 end_date 约束 → ${previewOccurrences(limited, 6).join(',')}`,
);
const counted = rule({
  freq: 'monthly',
  start_date: '2026-01-01',
  bymonthday: 1,
  next_date: '2026-01-01',
  count_limit: 2,
});
check(
  previewOccurrences(counted, 6).length === 2,
  `preview 受 count_limit 约束 → ${previewOccurrences(counted, 6).length} 次（期望 2）`,
);

/* ---------- CSV 解析：引号 / 内嵌逗号 / 换行 / 转义 ---------- */
const csv = 'a,b,c\r\n"含,逗号","含""引号""","多\n行"\r\n1,2,3';
const rows = parseCsvRows(csv);
check(rows.length === 3, `CSV 行数=${rows.length}（期望 3）`);
check(rows[1][0] === '含,逗号', `引号内逗号 → ${rows[1][0]}`);
check(rows[1][1] === '含"引号"', `转义引号 → ${rows[1][1]}`);
check(rows[1][2] === '多\n行', `引号内换行 → ${JSON.stringify(rows[1][2])}`);

/* ---------- CSV 生成：带 BOM 且正确转义 ---------- */
const gen = toCsv(['日期', '备注'], [['2026-12-05', 'a,b"c']]);
check(gen.charCodeAt(0) === 0xfeff, '生成 CSV 带 BOM');
check(gen.includes('"a,b""c"'), `生成 CSV 正确转义 → ${JSON.stringify(gen.split('\r\n')[1])}`);

/* ---------- 账单导入：支付宝格式 ---------- */
const alipay = [
  '支付宝交易记录明细查询',
  '账号:[test]',
  '-------------------------支付宝交易记录明细------------------------',
  '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
  '2026-12-01 12:30:45,餐饮美食,美团,mt@x,美团外卖订单,支出,35.50,余额,交易成功,1,2,',
  '2026-12-02 09:00:00,工资收入,公司,c@x,12月工资,收入,"12,000.00",银行卡,交易成功,3,4,',
  '2026-12-03 10:00:00,退款,商家,s@x,退款,不计收支,10.00,余额,退款成功,5,6,',
].join('\r\n');
const r1 = parseBillCsv(alipay);
check(r1.source === 'alipay', `识别来源 → ${r1.source}`);
check(r1.drafts.length === 2, `支付宝可导入 ${r1.drafts.length} 条（期望 2，「不计收支」应跳过）`);
check(r1.drafts[0].amount === 3550 && r1.drafts[0].type === 'expense', `金额/类型 → ${r1.drafts[0].amount} ${r1.drafts[0].type}`);
check(r1.drafts[1].amount === 1200000 && r1.drafts[1].type === 'income', `带千分位金额 → ${r1.drafts[1].amount}（期望 1200000）`);
check(r1.drafts[0].date === '2026-12-01' && r1.drafts[0].time === '12:30', `日期时间 → ${r1.drafts[0].date} ${r1.drafts[0].time}`);
check(guessCategoryName(r1.drafts[0]) === '外卖', `关键词优先猜分类 → ${guessCategoryName(r1.drafts[0])}（期望 外卖，而不是平台的「餐饮美食」）`);
check(
  guessCategoryName({ note: '', counterparty: '', rawCategory: '交通出行', type: 'expense', amount: 0, date: '', time: null, source: 'alipay' }) === '交通',
  '平台分类映射兜底：交通出行 → 交通',
);
check(
  guessCategoryName({ note: '', counterparty: '', rawCategory: '工资收入', type: 'income', amount: 0, date: '', time: null, source: 'alipay' }) === '工资',
  '平台分类映射兜底：工资收入 → 工资',
);

/* ---------- 账单导入：微信格式 ---------- */
const wechat = [
  '微信支付账单明细',
  '----------------------微信支付账单明细列表--------------------',
  '交易时间,交易类型,交易对方,商品,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
  '2026/12/5 08:15:00,商户消费,瑞幸咖啡,生椰拿铁,¥18.00,零钱,支付成功,W1,M1,',
  '2026/12/6 20:00:00,商户消费,某某,全额退款订单,¥50.00,零钱,已全额退款,W2,M2,',
].join('\n');
const r2 = parseBillCsv(wechat);
check(r2.source === 'wechat', `识别来源 → ${r2.source}`);
check(r2.drafts.length === 1, `微信可导入 ${r2.drafts.length} 条（期望 1，已全额退款应跳过）`);
check(r2.drafts[0].date === '2026-12-05', `斜杠日期 → ${r2.drafts[0].date}`);
check(r2.drafts[0].amount === 1800, `带 ¥ 金额 → ${r2.drafts[0].amount}（期望 1800）`);
check(guessCategoryName(r2.drafts[0]) === '饮料', `关键词猜分类 → ${guessCategoryName(r2.drafts[0])}（期望 饮料）`);

/* ---------- 日期/金额解析边界 ---------- */
check(parseDateTime('2026年12月5日 8:05')?.date === '2026-12-05', '中文日期');
check(parseDateTime('not a date') === null, '非法日期返回 null');
// 负数必须拒绝：旧实现用 Math.abs 静默取绝对值，会把「支出 12.5」错记成「收入 12.5」。
// 属性测试（verify_props.mjs P2）发现后已改为严格拒绝。
check(parseAmountCents('-12.5') === null, '负数金额拒绝（不能静默取绝对值）');
check(parseAmountCents('1.234') === null, '超过 2 位小数拒绝（不能静默舍入）');
check(parseAmountCents(null) === null, 'null 输入不崩溃');
check(parseAmountCents('abc') === null, '非法金额返回 null');
check(yuanToCents('0.1') + yuanToCents('0.2') === 30, `浮点安全：0.1+0.2=${yuanToCents('0.1') + yuanToCents('0.2')} 分（期望 30）`);
check(formatMoney(1234567) === '12,345.67', `formatMoney → ${formatMoney(1234567)}`);
check(formatMoney(1000000) === '10,000', `大额去小数 → ${formatMoney(1000000)}`);
check(formatMoneyCompact(1234500) === '1.23万', `紧凑格式 → ${formatMoneyCompact(1234500)}`);

rmSync(out, { recursive: true, force: true });
console.log(fail ? `\n❌ ${fail} 项失败` : '\n🎉 纯逻辑校验全部通过');
process.exit(fail ? 1 : 0);
