import { getDb } from '../db';
import { readUses, type Purchase, type Uses } from '../day/usage';

// Expense IDs are AUTOINCREMENT and unique in a currency DB. Restrict every read and
// write to a current, posted purchase with a wish-list link in the requested ledger.
export async function purchases(ledgerId:number,today:string) {
  const db=await getDb();
  return db.getAllAsync<Purchase>(`
    SELECT t.id, w.title, t.date, t.amount-COALESCE(r.received,0) AS paid,
           COALESCE(s.value,'') AS raw
    FROM wishes w JOIN transactions t ON t.id=w.tx_id AND t.ledger_id=w.ledger_id
    LEFT JOIN claim_receipts r ON r.expense_id=t.id
    LEFT JOIN settings s ON s.key='day_uses:'||t.id
    WHERE w.ledger_id=? AND t.type='expense' AND t.status='done' AND t.date<=?
    ORDER BY t.date DESC, t.id DESC`,[ledgerId,today]);
}

export async function updateUses(ledgerId:number, purchase:Purchase, uses:Uses, today:string) {
  const db=await getDb();
  const key='day_uses:'+purchase.id;
  const raw=JSON.stringify(uses);
  const before=new Set(readUses(purchase.raw).days);
  if (readUses(raw).days.some(d=>!before.has(d)&&(d<purchase.date||d>today))) {
    throw Error('Invalid use date');
  }
  // Compare the last value and link in the same statement to guard stale taps.
  const result=await db.runAsync(`
    INSERT OR REPLACE INTO settings(key,value)
    SELECT ?,? FROM wishes w JOIN transactions t ON t.id=w.tx_id AND t.ledger_id=w.ledger_id
      WHERE w.ledger_id=? AND t.id=? AND t.status='done' AND t.type='expense' AND t.date=?
        AND t.date<=? AND COALESCE((SELECT value FROM settings WHERE key=?),'')=?`,
    [key,raw,ledgerId,purchase.id,purchase.date,today,key,purchase.raw]);
  if(result.changes!==1) throw Error('The purchase changed');
}
