import { getDb } from '../db';
import { daysInMonth, pad2, shiftMonth, todayStr } from '../utils/format';


// 明细是已入账进度的唯一来源。删除某期流水后，下一次补记定位到缺少的那一期。
export type PlanKind = 'installment' | 'subscription' | 'loan';
export interface PlanInput {
  kind: PlanKind;
  ledger_id: number;
  title: string;
  amount: number;
  fee: number;
  periods: number;
  cycle: 1 | 3 | 12;
  start_date: string;
  account_id: number | null;
  category_id: number | null;
  lend: number;
}
type StoredPlan = PlanInput & {
  id: number; archived: number; revision: number; other_id: number | null;
  account_name: string | null; category_name: string | null;
};
type Entry = { plan_id: number; seq: number; tx_id: number; amount: number; date: string };
export type Plan = StoredPlan & { entries: Entry[] };
type Database = Awaited<ReturnType<typeof getDb>>;

function ensure(condition: unknown, tip: string): asserts condition {
  if (!condition) throw new Error(tip);
}

function validDate(date: string) {
  return /^(19|20|21)\d\d-(0[1-9]|1[012])-\d\d$/.test(date)
    && Number(date.slice(-2)) >= 1 && Number(date.slice(-2)) <= daysInMonth(date.slice(0, 7));
}

function validAmount(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 99999999999;
}

export function parsePlanMoney(value: string) {
  const text = value.trim();
  ensure(/^\d{1,9}(?:\.\d{0,2})?$/.test(text), '请输入有效金额，最多九位整数和两位小数');
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function validatePlan(plan: PlanInput) {
  ensure(plan.title.trim() && plan.title.trim().length <= 48, '名称请填写 1 到 48 个字');
  ensure(validAmount(plan.amount) && plan.amount > 0 && validAmount(plan.fee), '请检查金额');
  ensure(validDate(plan.start_date), '日期请填写为 YYYY-MM-DD');
  ensure(plan.account_id, '请选择收付账户');
  ensure(plan.kind === 'installment' || plan.fee === 0, '请检查手续费');
  ensure(plan.kind === 'subscription' || plan.cycle === 1, '请检查扣款周期');
  ensure(plan.lend === 0 || (plan.kind === 'loan' && plan.lend === 1), '请检查借还款方向');
  if (plan.kind === 'loan') {
    ensure(plan.start_date <= todayStr(), '借出或借入日期不能晚于今天');
  }
  if (plan.kind === 'installment') {
    ensure(Number.isInteger(plan.periods) && plan.periods >= 1 && plan.periods <= 120, '期数须为 1 至 120 的整数');
    ensure(plan.amount >= plan.periods, '每期本金至少需要一分钱');
    ensure(validAmount(plan.amount + plan.fee), '含手续费的总额超出上限');
  }
}

// 按首期日期计算，1 月 31 日经过短月后仍会回到 3 月 31 日。分币余数顺次分配到前几期。
export function planPeriod(plan: PlanInput, seq: number) {
  const month = shiftMonth(plan.start_date.slice(0, 7), (seq - 1) * plan.cycle);
  const date = month + '-' + pad2(Math.min(Number(plan.start_date.slice(-2)), daysInMonth(month)));
  const share = (cents: number) =>
    Math.floor(cents / plan.periods) + (seq <= cents % plan.periods ? 1 : 0);
  const fee = plan.kind === 'installment' ? share(plan.fee) : 0;
  const principal = plan.kind === 'installment' ? share(plan.amount) : plan.amount;
  return { seq, date, amount: principal + fee, fee };
}

export function planStatus(p: Plan) {
  const paid = p.entries.reduce((sum, row) => sum + (row.seq > 0 ? row.amount : 0), 0);
  const count = p.entries.filter(e => e.seq > 0).length;
  const remaining = p.kind === 'subscription' ? 0 : p.amount + p.fee - paid;
  if (p.kind === 'loan') {
    const openingMissing = !p.entries.some(e => e.seq === 0);
    const seq = openingMissing ? 0 : 1 + Math.max(0, ...p.entries.map(e => e.seq));
    return { paid, count, remaining, complete: !openingMissing && remaining === 0, openingMissing,
      next: { seq, amount: openingMissing ? p.amount : remaining, date: openingMissing ? p.start_date : todayStr(), fee: 0 } };
  }
  let seq = 1;
  for (const e of p.entries) {
    if (e.seq !== seq) break;
    seq += 1;
  }
  return { paid, count, remaining, complete: p.kind === 'installment' && remaining === 0, openingMissing: false,
    next: planPeriod(p, seq) };
}

export async function listPlans(ledgerId: number | null): Promise<Plan[]> {
  if (!ledgerId) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<StoredPlan>(
    `SELECT p.*, a.name AS account_name, c.name AS category_name FROM bill_plans p
      LEFT JOIN accounts a ON a.id = p.account_id LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.ledger_id = ? ORDER BY p.archived, p.id DESC`, ledgerId);
  const entries = await db.getAllAsync<Entry>(
    `SELECT e.*, t.amount, t.date FROM bill_plan_entries e JOIN transactions t ON e.tx_id=t.id
      WHERE e.ledger_id = ? ORDER BY e.plan_id, e.seq`, ledgerId);
  const groups = new Map<number, Entry[]>();
  for (const item of entries) {
    const list = groups.get(item.plan_id) ?? [];
    list.push(item);
    groups.set(item.plan_id, list);
  }
  return rows.map(row => ({ ...row, entries: groups.get(row.id) ?? [] }));
}

export async function loanAccountIds(): Promise<Set<number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ other_id: number }>(
    'SELECT other_id FROM bill_plans WHERE other_id IS NOT NULL');
  return new Set(rows.map(row => row.other_id));
}

async function claim(db: Database, plan: Plan) {
  const result = await db.runAsync(
    'UPDATE bill_plans SET revision=revision+1 WHERE id=? AND ledger_id=? AND revision=?',
    plan.id, plan.ledger_id, plan.revision);
  ensure(result.changes === 1, '计划已经变化，请刷新后重试');
}

async function saveEntry(db: Database, plan: PlanInput, planId: number, other: number | null,
  seq: number, date: string, amount: number, interest = 0) {
  const loan = plan.kind === 'loan';
  const outgoing = loan && Boolean(plan.lend) === (seq === 0);
  const title = loan ? (seq === 0 ? (outgoing ? '借出' : '借入') : (outgoing ? '还款' : '收回'))
    : plan.kind === 'subscription' ? '订阅' : '分期';
  const suffix = loan ? '' : plan.kind === 'subscription' ? ' · 第' + seq + '次' : ' · ' + seq + '/' + plan.periods;
  const account = plan.account_id;
  ensure(account && (!loan || (other && other !== account)), '收付账户已变更，请重新选择');
  const result = await db.runAsync(
    `INSERT INTO transactions(type, amount, category_id, account_id, to_account_id, ledger_id, date, note, tags)
      VALUES(?,?,?,?,?,?,?,?,?)`,
    loan ? 'transfer' : 'expense', amount, loan ? null : plan.category_id,
    account, null,
    plan.ledger_id, date, title + ' · ' + plan.title.trim() + suffix, JSON.stringify([title]));
  await db.runAsync(
    'INSERT INTO bill_plan_entries (plan_id, ledger_id, seq, tx_id) VALUES(?,?,?,?)',
    planId, plan.ledger_id, seq, result.lastInsertRowId);
  // 仅已绑定计划的流水可使用应收/应还账户。建立链接与补齐转账双方在同一个数据库事务中完成。
  if (loan) {
    await db.runAsync('UPDATE transactions SET account_id=?,to_account_id=? WHERE id=?',
      outgoing ? account : other, outgoing ? other : account, result.lastInsertRowId);
  }
  // 利息单独作为收支，可在普通流水中单独修改或删除，不抵减未还本金。
  if (loan && interest > 0) {
    await db.runAsync(
      `INSERT INTO transactions(type, amount, account_id, ledger_id, date, note, tags) VALUES(?,?,?,?,?,?,?)`,
      outgoing ? 'expense' : 'income', interest, account, plan.ledger_id, date,
      '利息 · ' + plan.title.trim(), JSON.stringify(['利息']));
  }
}

export async function savePlan(input: PlanInput, previous?: Plan) {
  validatePlan(input);
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const account = await db.getFirstAsync(
      `SELECT id FROM accounts WHERE id=? AND is_hidden=0 AND id NOT IN
          (SELECT other_id FROM bill_plans WHERE other_id IS NOT NULL)`, input.account_id);
    ensure(account, '请重新选择实际收付账户');
    if (previous) {
      ensure(previous.kind === input.kind && previous.ledger_id === input.ledger_id, '请检查账本');
      if (previous.kind === 'loan' || (previous.kind === 'installment' && previous.entries.length)) {
        ensure(input.amount === previous.amount && input.fee === previous.fee && input.periods === previous.periods
          && input.start_date === previous.start_date && input.lend === previous.lend, '已入账的本金和期数无法修改');
      }
      if (previous.entries.length && previous.kind === 'subscription') {
        ensure(previous.cycle === input.cycle && previous.start_date === input.start_date, '已扣款的订阅无法更改周期');
      }
      ensure(previous.other_id !== input.account_id, '请选择实际收付账户');
      await claim(db, previous);
      await db.runAsync(
        `UPDATE bill_plans SET title=?, amount=?, fee=?, periods=?, start_date=?, account_id=?, category_id=?, cycle=? WHERE id=?`,
        input.title.trim(), input.amount, input.fee, input.periods, input.start_date, input.account_id, input.category_id, input.cycle, previous.id);
      return;
    }
    let other: number | null = null;
    if (input.kind === 'loan') {
      const counter = await db.runAsync(
        `INSERT INTO accounts(name, type, icon, sort_order, include_networth)
         SELECT ?, 'other', 'swap-horizontal', 999, include_networth FROM accounts WHERE id=?`,
        (input.lend ? '应收 · ' : '应还 · ') + input.title.trim(), input.account_id);
      ensure(counter.changes === 1, '收付账户已不存在');
      other = counter.lastInsertRowId;
    }
    const result = await db.runAsync(
      `INSERT INTO bill_plans(ledger_id,kind,title,amount,fee,periods,cycle,start_date,account_id,category_id,other_id,lend)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      input.ledger_id, input.kind, input.title.trim(), input.amount, input.fee, input.periods, input.cycle,
      input.start_date, input.account_id, input.category_id, other, input.lend);
    if (other) await saveEntry(db, input, result.lastInsertRowId, other, 0, input.start_date, input.amount);
  });
}

export async function postPlan(plan: Plan, date: string, amount: number, interest = 0) {
  const { next, complete, openingMissing } = planStatus(plan);
  ensure(!plan.archived && !complete, '这项计划已经结束');
  ensure(validDate(date) && date <= todayStr(), '请填写已经发生的实际扣款日期');
  ensure(validAmount(interest) && validAmount(amount) && amount > 0, '请检查金额');
  if (plan.kind === 'loan' && !openingMissing) {
    ensure(date >= plan.start_date && amount <= next.amount, '还款日期不能早于借款日，本金不能超过剩余金额');
  } else {
    ensure(!interest && amount === next.amount, '本期金额和计划不一致');
  }
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await claim(db, plan);
    await saveEntry(db, plan, plan.id, plan.other_id, next.seq, date, amount, interest);
  });
}

export async function archivePlan(plan: Plan) {
  const db = await getDb();
  const result = await db.runAsync(
    `UPDATE bill_plans SET archived=1-archived, revision=revision+1 WHERE id=? AND ledger_id=? AND revision=?`,
    plan.id, plan.ledger_id, plan.revision);
  ensure(result.changes === 1, '计划已经变化，请刷新后重试');
}

export async function deleteEmptyPlan(plan: Plan) {
  const db = await getDb();
  const result = await db.runAsync(
    `DELETE FROM bill_plans WHERE id=? AND ledger_id=? AND revision=? AND kind <> 'loan'
      AND NOT EXISTS (SELECT 1 FROM bill_plan_entries WHERE plan_id=bill_plans.id)`,
    plan.id, plan.ledger_id, plan.revision);
  ensure(result.changes === 1, '已有入账记录，请改用归档');
}

