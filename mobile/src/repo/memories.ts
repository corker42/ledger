import { getDb } from '../db';

export interface JourneyItem {
  id:number; note:string; place:string; amount:number;
  category:string; icon:string; attachments:string; date:string; time:string|null;
}
const from = `FROM transactions t LEFT JOIN categories c ON t.category_id=c.id
  WHERE t.ledger_id=? AND t.type='expense' AND t.status='done' AND t.date BETWEEN ? AND ?`;

export async function readYearbook(ledgerId:number,year:string) {
  const db=await getDb();
  const args=[ledgerId,year+'-01-01',year+'-12-31'];
  const [monthly, places, categories, summary] = await Promise.all([
    db.getAllAsync<{month:string;amount:number;count:number}>(
      'SELECT substr(t.date,1,7) AS month, SUM(t.amount) AS amount, COUNT(*) AS count '+from+' GROUP BY month ORDER BY month',args),
    db.getAllAsync<{place:string; amount:number; count:number; days:number}>(
      'SELECT t.place,SUM(t.amount) amount,COUNT(*) count,COUNT(DISTINCT t.date) days '+from+
      " AND trim(t.place)<>'' GROUP BY t.place ORDER BY days DESC,count DESC,amount DESC LIMIT 120",args),
    db.getAllAsync<{id:number|null;name:string;amount:number;count:number;days:number}>(
      "SELECT t.category_id id,COALESCE(c.name,'未分类') name,SUM(t.amount) amount,COUNT(*) count,COUNT(DISTINCT t.date) days "+from+
      ' GROUP BY t.category_id ORDER BY days DESC,count DESC,amount DESC LIMIT 5',args),
    db.getFirstAsync<{days:number;places:number;amount:number;weekends:number;photos:number}>(
      `SELECT COUNT(DISTINCT t.date) days,COUNT(DISTINCT NULLIF(TRIM(t.place),'')) places,
        COALESCE(SUM(t.amount),0) amount,
        COALESCE(SUM(CASE WHEN strftime('%w',t.date) IN ('6','0') THEN t.amount ELSE 0 END),0) weekends,
        COUNT(CASE WHEN t.attachments<>'[]' THEN 1 END) photos `+from,args),
  ]);
  return {year,ledgerId,monthly,places,categories,summary};
}

export type MemoryFilter = {place:string}|{month:string}|{category:number|null}|{photos:true}|{weekend:true};
export async function readMemories(ledgerId:number,year:string,filter:MemoryFilter,limit:number) {
  const db=await getDb();
  const params:(number|string|null)[]=[ledgerId,year+'-01-01',year+'-12-31'];
  let selector:string;
  if ('place' in filter) {selector='t.place=?';params.push(filter.place);}
  else if ('category' in filter){selector='t.category_id IS ?';params.push(filter.category);}
  else if ('month' in filter){selector='substr(t.date,1,7)=?';params.push(filter.month);}
  else if ('weekend' in filter) selector="strftime('%w',t.date) IN ('6','0')";
  else selector="t.attachments<>'[]'";
  return db.getAllAsync<JourneyItem>(
    `SELECT t.id,t.note,t.place,t.amount,t.attachments,t.date,t.time,COALESCE(c.name,'未分类') category,c.icon
    ${from} AND ${selector} ORDER BY t.date DESC,t.time DESC,t.id DESC LIMIT ?`, [...params,limit+1]);
}
