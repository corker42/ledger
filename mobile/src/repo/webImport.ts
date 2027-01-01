import {activeCurrency,getDb} from '../db';
import {t} from '../i18n';
import {readWebBook,webTotals,type Pocket,type WebBook,type WebRow} from '../utils/webLedger';

type Db=Awaited<ReturnType<typeof getDb>>;
const pocketFields:Record<Pocket,[string,string,string,string]>={
  wallet:['钱包','Wallet','cash','wallet'],bank:['银行卡','Bank','bank','card'],
  savings:['储蓄','Savings','bank','business'],prepaid:['储值卡','Prepaid','other','card'],
};

// IDs are local to one browser, so ID alone is not a reliable duplicate marker.
function reference(row:WebRow) {
  return ['askledger',row.id,row.date,row.time,row.type,row.account,row.to??'',row.amount].join('/');
}
async function inspect(db:Db,book:WebBook) {
  if(book.currency!==activeCurrency())throw Error(t(
    '这是 '+book.currency+' 账本。请先到「我的 → 账本管理」切换成相同币种。未导入任何流水。',
    'Switch to '+book.currency+' in Me → Ledgers before importing. No entries were added.'));
  const refs=await db.getAllAsync<{import_ref:string}>(
    "SELECT import_ref FROM transactions WHERE import_ref GLOB 'askledger/*'");
  const known=new Set(refs.map(r=>r.import_ref));
  if(book.rows.some(row=>known.has(reference(row))))throw Error(t(
    '这份备份含已迁入的网页流水。为避免重复记账，没有导入。','Some web entries have already been imported. The whole file was skipped to prevent duplicates.'));
  const totals=webTotals(book);
  const used=new Set((await db.getAllAsync<{name:string}>('SELECT name FROM ledgers UNION SELECT name FROM accounts')).map(row=>row.name.toLowerCase()));
  const accountLabels=totals.used.map(key=>{
    const [zh,en]=pocketFields[key];
    return {key,label:t(zh,en)};
  });
  const prefix=t('网页账本','Web book');
  let name=prefix,n=1;
  while(used.has(name.toLowerCase())||accountLabels.some(({label})=>used.has((name+' · '+label).toLowerCase())))name=prefix+' '+(++n);
  const accounts=accountLabels.map(({key,label})=>({key,name:name+' · '+label}));
  const existing=new Set((await db.getAllAsync<{month:string}>('SELECT month FROM budgets WHERE category_id IS NULL')).map(row=>row.month));
  const missing=[...book.budgets.keys()].filter(month=>!existing.has(month));
  return {book,name,accounts,totals,missing};
}

export async function previewWebImport(raw:string) {
  const book=readWebBook(raw);
  return inspect(await getDb(),book);
}
export type WebPreview=Awaited<ReturnType<typeof previewWebImport>>;

// Resolve the full original path (e.g. 餐饮 > 水果 > 苹果). Never rename or move an existing category.
async function categoryIndex(tx:Db,rows:WebRow[]) {
  const index=new Map<string,number>();
  const key=(type:string,parent:number|null,name:string)=>[type,parent??0,name].join('/');
  const existing=await tx.getAllAsync<{id:number;name:string;type:string;parent_id:number|null}>(
    'SELECT id,name,type,parent_id FROM categories ORDER BY is_system, id DESC');
  for (const row of existing)index.set(key(row.type,row.parent_id,row.name),row.id);
  const leaves=new Map<string,number>();
  for(const row of rows){
    const leaf=row.type+'/'+row.path.join('/');
    if(row.type==='transfer'||leaves.has(leaf))continue;
    let parent:number|null=null;
    for(const name of row.path){
      const id=key(row.type,parent,name);
      if(!index.has(id)){
        const record=await tx.runAsync(
          'INSERT INTO categories(name,type,parent_id,sort_order) SELECT ?,?,?,coalesce(max(sort_order),0)+1 FROM categories',
          name,row.type,parent);
        index.set(id,record.lastInsertRowId);
      }
      parent=index.get(id)!;
    }
    if(parent==null)throw Error(t('无法匹配分类。','Could not match a category.'));
    leaves.set(leaf,parent);
  }
  return leaves;
}

export async function importWebBook(preview:WebPreview,withBudget:boolean,includeNetWorth:boolean) {
  const db=await getDb();
  let ledgerId=0,addedBudgets=0;
  await db.withExclusiveTransactionAsync(async tx=>{
    // Recheck after confirmation so two previews cannot both insert the same history.
    const {book,name,accounts,missing}=await inspect(tx,preview.book);
    if(name!==preview.name)throw Error(t('账本已变化，请重新选择文件。','The ledger list changed. Select the file again.'));
    ledgerId=(await tx.runAsync(
      'INSERT INTO ledgers(name,sort_order) SELECT ?,coalesce(max(sort_order),0)+1 FROM ledgers',name)).lastInsertRowId;
    const ids=new Map<Pocket,number>();
    for(const account of accounts){
      const [,,type,icon]=pocketFields[account.key];
      const result=await tx.runAsync(
        `INSERT INTO accounts(name,type,icon,include_networth,sort_order)
          SELECT ?,?,?,?,coalesce(max(sort_order),0)+1 FROM accounts`,
        account.name,type,icon,includeNetWorth?1:0);
      ids.set(account.key,result.lastInsertRowId);
    }
    const leaves=await categoryIndex(tx,book.rows);
    // 40 × 14 parameters fit even on older SQLite builds. One transaction covers all chunks.
    for(let start=0;start<book.rows.length;start+=40) {
      const chunk=book.rows.slice(start,start+40);
      const args=chunk.flatMap(row=>[
        row.type,row.amount,row.type==='transfer'?null:leaves.get(row.type+'/'+row.path.join('/'))!,
        ids.get(row.account)!,row.to?ids.get(row.to)!:null,ledgerId,row.date,row.time,row.note,
        JSON.stringify(row.tag?[row.tag]:[]),row.place,row.credited,row.fxJson,reference(row),
      ]);
      const placeholders=chunk.map(()=>'(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',');
      const result=await tx.runAsync(
        `INSERT INTO transactions(type,amount,category_id,account_id,to_account_id,ledger_id,date,time,
          note,tags,place,credited,fx_json,import_ref) VALUES `+placeholders,args);
      if(result.changes!==chunk.length)throw Error(t('导入未完成，已回滚。','Incomplete import. All changes rolled back.'));
    }
    if(withBudget){
      const approved=new Set(preview.missing);
      for(const month of missing){
        if(!approved.has(month))continue;
        const result=await tx.runAsync('INSERT INTO budgets(month,amount) VALUES (?,?)',month,book.budgets.get(month)!);
        addedBudgets+=result.changes;
      }
    }
  });
  return {ledgerId,addedBudgets};
}
