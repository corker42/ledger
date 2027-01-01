// Import only the public AskLedger personal backup format. No web code or scripts are executed.
import {EXPENSE_CATEGORIES,INCOME_CATEGORIES} from '../db/seed';
import {currencies,readFx,type Currency} from './exchange';
import {t} from '../i18n';

export const WEB_LIMIT=48*1024*1024;
export const pockets=['wallet','bank','savings','prepaid'] as const;
export type Pocket=typeof pockets[number];
export type WebRow={
  id:number;date:string;time:string;type:'expense'|'income'|'transfer';
  amount:number;account:Pocket;to:Pocket|null;credited:number|null;fxJson:string|null;
  path:string[];note:string;place:string;tag:string;
};
export type WebBook={currency:Currency;rows:WebRow[];budgets:Map<string,number>};

const categories=new Map<string,string[]>();
for(const [type,groups] of [['expense',EXPENSE_CATEGORIES],['income',INCOME_CATEGORIES]] as const) {
  for(const group of groups) {
    categories.set(type+'/'+group.name,[group.name]);
    for(const child of group.children)categories.set(type+'/'+child.name,[group.name,child.name]);
  }
}
for(const fruit of ['混合水果','苹果','香蕉','葡萄'])categories.set('expense/'+fruit,['餐饮','水果',fruit]);

function check(condition:unknown):asserts condition {
  if(!condition)throw Error(t('无法核对网页备份，请使用网页版导出的原始 JSON 文件。','Invalid backup. Select the original JSON exported by AskLedger on the web.'));
}
function isRecord(value:unknown):value is Record<string,unknown> {
  return value!==null && typeof value==='object' && !Array.isArray(value);
}
function field(value:unknown,max:number) {
  if(value==null)return '';
  check(typeof value==='string'&&value.length<=max&&!value.includes('\0'));
  return value;
}
function cents(value:unknown):value is number {
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=99999999;
}
function pocket(value:unknown):value is Pocket {
  return pockets.some(key=>key===value);
}
const month=/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/;
function dateValid(date:unknown):date is string {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!month.test(date.slice(0,7)))return false;
  const day=Number(date.slice(8));
  return day>0 && day<=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).getUTCDate();
}

function parseRow(raw:unknown,base:Currency,prepaid:boolean):WebRow {
  check(isRecord(raw)&&!raw.sample);
  const {id,date,time,type,amount,account,to,credited,category,fx}=raw;
  check(typeof id==='number'&&Number.isSafeInteger(id)&&id>=1&&id<1e9);
  check(dateValid(date)&&typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time));
  check(type==='expense'||type==='income'||type==='transfer');
  check(cents(amount)&&pocket(account));
  if(!prepaid)check(account!=='prepaid'&&to!=='prepaid'&&credited===undefined);
  let target:Pocket|null=null;
  let path:string[]=[];
  if(type==='transfer'){
    check(pocket(to)&&to!==account);
    if(prepaid||category!=null)check(category===(credited===undefined?'转账':'充值'));
    target=to;
  }else{
    check(typeof category==='string'&&to==null);
    const found=categories.get(type+'/'+category);
    check(found);
    path=found;
  }
  if(credited!==undefined)check(type==='transfer'&&fx===undefined&&cents(credited)&&credited>=amount);
  let fxJson:string|null=null;
  if(fx!==undefined){
    check(isRecord(fx)&&cents(fx.amount)&&typeof fx.inverse==='boolean');
    check(typeof fx.rate==='string'&&/^(?:\d{1,6}(?:\.\d{1,8})?|\.\d{1,8})$/.test(fx.rate));
    const record=readFx(JSON.stringify(fx),amount,base);
    check(record&&(!record.observed||record.observed.at<Date.UTC(2200,0,1)));
    fxJson=JSON.stringify(record);
  }
  return {id,date,time,type,amount,account,to:target,credited:credited??null,path,fxJson,
    note:field(raw.note,180),place:field(raw.place,80),tag:field(raw.tag,32)};
}

export function readWebBook(raw:string):WebBook {
  check(raw.length<=WEB_LIMIT && new TextEncoder().encode(raw).length<=WEB_LIMIT);
  let value:unknown;
  try{value=JSON.parse(raw.replace(/^\uFEFF/,''));}catch{throw Error(t('请选网页版导出的 JSON 备份。','Select the web app’s JSON backup.'));}
  check(isRecord(value)&&typeof value.format==='string'&&/^AskLedger\/[123]$/.test(value.format));
  const currency=currencies.find(code=>code===value.currency);
  check(currency&&isRecord(value.budgets)&&Array.isArray(value.rows)&&value.rows.length<=20000);
  if(!value.rows.length)throw Error(t('此备份没有流水，未新建账本。','There are no entries to import.'));
  const budgets=new Map<string,number>();
  for(const [key,amount] of Object.entries(value.budgets)) {
    check(month.test(key)&&cents(amount));
    budgets.set(key,amount);
  }
  const ids=new Set<number>();
  const prepaid=value.format==='AskLedger/3';
  const rows=value.rows.map((item:unknown)=>{
    const row=parseRow(item,currency,prepaid);
    check(!ids.has(row.id));ids.add(row.id);
    return row;
  });
  // Newest IDs remain last on Android. This keeps "last top-up" stable across a file round trip.
  rows.sort((a,b)=>a.id-b.id);
  return {currency,rows,budgets};
}

export function webTotals(book:WebBook) {
  const values={expenses:0,income:0,credited:0,saved:0,topups:0,foreign:0};
  const used=new Set<Pocket>();
  let first=book.rows[0].date,last=first;
  for(const row of book.rows){
    if(row.date<first)first=row.date;
    if(row.date>last)last=row.date;
    used.add(row.account);
    if(row.to)used.add(row.to);
    if(row.fxJson)values.foreign++;
    if(row.type==='expense')values.expenses+=row.amount;
    else if(row.type==='income')values.income+=row.amount;
    else if(row.credited!==null) {
      values.credited+=row.credited;values.saved+=row.credited-row.amount;values.topups++;
    }
  }
  return {...values,first,last,used:[...used]};
}
