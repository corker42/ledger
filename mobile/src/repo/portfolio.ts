import { getDb } from '../db';
import { eachDate, monthEnd, monthStart, todayStr } from '../utils/format';


export interface Holding {
  id: number;
  account_id: number;
  account_name: string;
  include_networth: number;
  kind: 'stock' | 'fund';
  name: string;
  units: number;  // 万分之一股或份
  cost: number;
  market: number;
  revision: number;
  archived: number;
  as_of: string;
}

export function numberUnits(raw: string, places: 2 | 4 = 2, signed = false): number {
  const input = raw.trim();
  if (!/^-?\d+(?:\.\d*)?$/.test(input) || (!signed && input.startsWith('-'))) {
    throw Error(signed ? '请正确填写金额，欠款填负数。' : '请填写非负数字。');
  }
  const [whole, fraction = ''] = input.split('.');
  if (fraction.length > places) throw Error('最多填写 ' + places + ' 位小数。');
  const scaled = Number(whole + fraction.padEnd(places, '0'));
  if (!Number.isSafeInteger(scaled) || Math.abs(scaled) > 99999999999999) throw Error('数值过大。');
  return scaled;
}

export function decimalInput(scaled: number, places: 2 | 4 = 2) {
  const digits = Math.abs(scaled).toString().padStart(places + 1, '0');
  const fraction = digits.slice(-places).replace(/0+$/, '');
  return (scaled < 0 ? '-' : '') + digits.slice(0, -places) + (fraction ? '.' + fraction : '');
}

// 份额与净值各保留四位。中间乘积可能超过 JS 安全整数，最终才四舍五入到分。
export function quoteValue(units: number, price: string) {
  const value = BigInt(units) * BigInt(numberUnits(price, 4));
  return Number((value + BigInt(500000)) / BigInt(1000000));
}

export async function listHoldings() {
  const db = await getDb();
  return db.getAllAsync<Holding>(
    `SELECT h.*,a.name AS account_name,a.include_networth FROM holdings h
     JOIN accounts a ON a.id=h.account_id ORDER BY h.archived, h.market DESC, h.id`);
}

type Position = Pick<Holding, 'name' | 'kind' | 'units' | 'cost' | 'market'>;

/** 旧投资账户可选择余额已含本笔持仓。后续仅按估值差额调整账户。 */
export async function saveHolding(data: Position, account: number | null, included: boolean, old?: Holding) {
  const { kind, cost, market, units } = data;
  const name = data.name.trim();
  if (!name || name.length > 40) throw Error('请填写 1 至 40 字的名称或代码。');
  if (![market, cost, units].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 99999999999999)
      || !units) throw Error('持有数量须大于 0，金额须在有效范围内。');
  const date = todayStr();
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async txn => {
    let accountId = old?.account_id ?? account;
    let holdingId: number;
    if (accountId == null) {
      const result = await txn.runAsync(
        `INSERT INTO accounts(name,type,icon,sort_order) VALUES (?,'investment','trending-up',
         (SELECT COUNT(*) FROM accounts))`, name + ' · 投资');
      accountId = result.lastInsertRowId;
    } else {
      const a = await txn.getFirstAsync("SELECT id FROM accounts WHERE id=? AND type='investment'",accountId);
      if (!a) throw Error('投资账户已变动，请重新选择。');
    }
    if (old) {
      const result = await txn.runAsync(
        `UPDATE holdings SET name=?,kind=?,units=?,cost=?,market=?,as_of=?,revision=revision+1
         WHERE id=? AND revision=? AND archived=0 AND account_id=? AND market=?`,
        name, kind, units, cost, market, date, old.id, old.revision, accountId, old.market);
      if (!result.changes) throw Error('持仓已变化，请重新打开。');
      holdingId = old.id;
    } else {
      const result = await txn.runAsync(
        'INSERT INTO holdings(name,kind,units,cost,market,account_id,as_of) VALUES(?,?,?,?,?,?,?)',
        name,kind,units,cost,market,accountId,date);
      holdingId = result.lastInsertRowId;
    }
    const delta = old ? market - old.market : account != null && included ? 0 : market;
    const reason = old ? '市值更新' : !delta ? '登记已有持仓' : '新增市值';
    await txn.runAsync(
      'INSERT INTO account_events(account_id,holding_id,delta,date,note) VALUES(?,?,?,?,?)',
      accountId,holdingId,delta,date,reason + ' · ' + name);
  });
}

export async function archiveHolding(item: Holding) {
  const db = await getDb();
  const result = await db.runAsync(
    'UPDATE holdings SET archived=1-archived, revision=revision+1 WHERE id=? AND revision=?',
    item.id,item.revision);
  if (!result.changes) throw Error('持仓已变化，请重新打开。');
}

export async function removeHolding(item: Holding) {
  const db = await getDb();
  const result = await db.runAsync(
    `DELETE FROM holdings WHERE id=? AND revision=? AND NOT EXISTS (
      SELECT 1 FROM account_events WHERE account_id=holdings.account_id AND holding_id IS NULL
        AND id>(SELECT MIN(id) FROM account_events WHERE holding_id=holdings.id))`, item.id,item.revision);
  if (!result.changes) throw Error('持仓已变化或登记后账户已对账，请改为归档。');
}

/** 依当前净资产勾选范围，重算选定月每日收盘余额。转入、转出分别以实际账户判定。 */
export async function assetHistory(month: string, accountId: number | null = null) {
  const db = await getDb();
  const start = monthStart(month);
  const end = month === todayStr().slice(0, 7) ? todayStr() : monthEnd(month);
  const days = await db.getAllAsync<{date: string; delta: number}>(
    `WITH scope AS (
       SELECT id, initial_balance FROM accounts
       WHERE CASE WHEN ? IS NULL THEN include_networth=1 ELSE id=? END
     ), movements AS (
       SELECT '' AS date, initial_balance AS delta FROM scope
       UNION ALL
       SELECT t.date, CASE WHEN type='income' THEN amount ELSE -amount END
       FROM transactions t JOIN scope s ON s.id=t.account_id WHERE t.status='done' AND t.date<=?
       UNION ALL
       SELECT t.date,COALESCE(t.credited,t.amount) FROM transactions t JOIN scope s ON s.id=t.to_account_id
       WHERE t.type='transfer' AND t.status='done' AND t.date<=?
       UNION ALL
       SELECT e.date,e.delta FROM account_events e JOIN scope s ON s.id=e.account_id WHERE e.date<=?
     )
     SELECT CASE WHEN date<? THEN '' ELSE date END AS date,SUM(delta) AS delta FROM movements
     GROUP BY 1`, [accountId, accountId, end, end, end, start]);
  const changes = new Map(days.map(d => [d.date,d.delta]));
  let balance = changes.get('') ?? 0;
  return eachDate(start, end).map(date => {
    balance += changes.get(date) ?? 0;
    return { date, balance };
  });
}
