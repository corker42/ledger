import type {LedgerAnswer} from '../repo/explore';
import {EXPENSE_CATEGORIES} from '../db/seed';
import {convertCents} from './exchange';
import {makeYear} from '../yearlab/scenario';
import {shiftMonth} from './format';
import type {Selection, Spend} from './explore';

export const lunch:Selection={lens:'drivers',place:'杭州 · 江陵路',category:'午餐'};
export const demoStart='2025-12';

// Synthetic entries never get real IDs. This module has no connection to the database.
function fixture() {
  const {entries,budgets}=makeYear();
  const parents=new Map(EXPENSE_CATEGORIES.flatMap(c=>c.children.map(sub=>[sub.name,c.name] as const)));
  const expense:Spend[]=[], income:Spend[]=[];
  entries.forEach((entry,i)=>{
    if (entry.type==='transfer') return;
    const {date,note,place,amount,category='未分类'}=entry;
    const parent=parents.get(category);
    const row={id:-(i+1),date,note,amount,tags:entry.tag,place:place||'未填地点',category,ancestors:parent?[parent]:[]};
    (entry.type==='income'?income:expense).push(row);
  });
  const vocabulary=expense.map(({place,category,ancestors})=>({place,category,ancestors:ancestors??[]}));
  return {expense:expense.reverse(),income:income.reverse(),budgets,vocabulary};
}
let cache:ReturnType<typeof fixture>|undefined;

export function readDemo(month:string,usdRate?:string):LedgerAnswer {
  const {expense,income,budgets,vocabulary}=cache??(cache=fixture());
  const prior=shiftMonth(month,-1);
  const project=(value:number)=>{
    if(!usdRate||!value)return value;
    const cents=convertCents(value,usdRate,true);
    if(cents==null)throw Error('示例汇率超出范围');
    return cents;
  };
  const matching=(rows:Spend[],m:string)=>rows.filter(row=>row.date.startsWith(m))
    .map(row=>usdRate?{...row,amount:project(row.amount)}:row);
  const cap=budgets.find(b=>b.month===month&&b.category===null);
  return {
    ledgerId:-1,month,rows:matching(expense,month),previous:matching(expense,prior),
    incomes:matching(income,month),priorIncomes:matching(income,prior),topups:[],priorTopups:[],
    budget:cap?project(cap.amount):null,vocabulary,displayCurrency:usdRate?'USD':'CNY',
  };
}
