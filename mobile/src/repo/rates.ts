import {getDb} from '../db';
import {readFx,type Currency} from '../utils/exchange';

// Only offer prior rates in this ledger, on or before the date being edited.
export async function recentRate(ledgerId:number,date:string,from:Currency,base:Currency) {
  const db=await getDb();
  const rows=await db.getAllAsync<{date:string;amount:number;fx_json:string}>(
    `SELECT date,amount,fx_json FROM transactions WHERE ledger_id=? AND date<=?
       AND status='done' AND fx_json IS NOT NULL
       AND CASE WHEN json_valid(fx_json) THEN json_extract(fx_json,'$.currency') END=?
       ORDER BY date DESC,time DESC,id DESC LIMIT 1`,ledgerId,date,from);
  const row=rows[0];
  if(!row)return null;
  const fx=readFx(row.fx_json,row.amount,base);
  return fx&&fx.currency===from?{ledgerId,date:row.date,fx}:null;
}
