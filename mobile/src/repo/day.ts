import { getDb } from '../db';
import { sumCents } from '../utils/money';
import type { DayEntry } from '../day/types';

const LIMIT = 3000;

// Read directly so a ledger merge cannot leave a stale copy in the preferences cache.
export async function passCollection(ledger:number) {
  const db=await getDb();
  const item=await db.getFirstAsync<{value:string}>('SELECT value FROM settings WHERE key=?',[`day_passes:${ledger}`]);
  return item?.value??'[]';
}

// A second screen may have changed the collection or merged the ledger.
export async function savePassCollection(ledger:number,expected:string,next:string) {
  const db=await getDb();
  const key='day_passes:'+ledger;
  const result=await db.runAsync(`INSERT OR REPLACE INTO settings(key,value)
    SELECT ?,? WHERE EXISTS(SELECT 1 FROM ledgers WHERE id=?)
      AND COALESCE((SELECT value FROM settings WHERE key=?),'[]')=?`,
    [key,next,ledger,key,expected]);
  if (result.changes!==1) throw Error('Pass collection changed');
}

// Filter expenses by their date. Later receipts still belong to the original expense.
// No joins to labels or individual receipts that could multiply an expense.
export async function readDayWindow(ledger: number, first: string, last: string) {
  const db = await getDb();
  const rows = await db.getAllAsync<DayEntry>(`
    SELECT t.id, t.date, t.time, t.amount, t.note, t.place, c.id AS categoryId,
           c.icon AS categoryIcon, c.color AS categoryColor,
           COALESCE(c.name,'') AS category, COALESCE(g.id,p.id,c.id) AS groupId,
           COALESCE(g.name,p.name,c.name,'') AS "group",
           COALESCE(r.received,0) AS received, a.kind, a.target
      FROM transactions t
      LEFT JOIN categories c ON c.id=t.category_id
      LEFT JOIN categories p ON p.id=c.parent_id
      LEFT JOIN categories g ON g.id=p.parent_id
      LEFT JOIN claim_receipts r ON r.expense_id=t.id
      LEFT JOIN expense_claims a ON a.expense_id=t.id
     WHERE t.ledger_id=? AND t.type='expense' AND t.status='done' AND t.date BETWEEN ? AND ?
     ORDER BY t.date DESC, NULLIF(t.time,'') IS NULL, t.time, t.id LIMIT ?`,
    [ledger,first,last,LIMIT+1]);
  if (rows.length > LIMIT) return { overflow:true, rows:[] };
  // Every subset total must be representable. Never silently clamp an imported value.
  sumCents(rows, row => {
    if (row.amount<0 || !Number.isSafeInteger(row.received) || row.received<0 || row.received>row.amount ||
        (row.target!=null && (!Number.isSafeInteger(row.target) || row.target<row.received || row.target>row.amount))) {
      throw new RangeError('Invalid settlement');
    }
    return row.amount;
  });
  return { overflow:false, rows };
}
