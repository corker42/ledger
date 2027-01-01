import type {LedgerAnswer, TopUp} from '../repo/explore';
import {ask,filterSpend,type Selection,type Spend} from './explore';
import {addDaysStr,daysInMonth} from './format';
import {sumCents} from './money';

export type Flow =
  | {kind:'expense';skipLargest?:boolean;date?:string}
  | {kind:'entry';id:number}
  | {kind:'topup';metric:'saved'|'credited'|'paid';id?:number;date?:string;choose?:boolean}
  | {kind:'income';date?:string;category?:string}
  | {kind:'net';date?:string};
type Result={flow:Flow;selection:Selection;month:string};
export const expense:Flow={kind:'expense'};
export const all:Selection={lens:'place'};

export function topUpTotals(rows:TopUp[]) {
  const credited=sumCents(rows,r=>r.credited),paid=sumCents(rows,r=>r.amount);
  return {credited,paid,saved:credited-paid};
}

export function withoutLargest(rows:Spend[],selection:Selection) {
  const matching=filterSpend(rows,selection);
  const largest=matching.reduce<Spend|undefined>((max,row)=>!max||row.amount>max.amount?row:max,undefined);
  return {largest,rows:largest?rows.filter(row=>row.id!==largest.id):rows};
}

export function forPeriod(flow:Flow):Flow {
  switch(flow.kind) {
    case 'topup':return {kind:'topup',metric:flow.metric};
    case 'income':return {kind:'income',category:flow.category};
    case 'net':return {kind:'net'};
    default:return expense;
  }
}

const period=/上上?个?月|下个?月|这个?月|本月|当月|(?:\d{4}年)?(?:\d{1,2}|[一二三四五六七八九十]{1,2})月|\d{4}-\d{2}|\b(?:last|previous|this|next) month\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: \d{4})?\b/;
const follow=/^(?:那|and|what about|how about)?\s*呢?$/;
const one=/这[一]?笔|刚[才刚]|上一笔|最近一笔|最后一笔|\b(?:this|that|last|latest|recent) (?:one|entry|purchase|transaction|top[ -]?up)\b/;
const topup=/充值|储值|充了|\b(?:top(?:ped)?[ -]?ups?|recharges?)\b/;
const saved=/优惠|折扣|节省|省|赠送|\b(?:save[ds]?|savings|discounts?|bonuses?|bonus)\b/;
const paid=/实付|实际支付|实际付|支付|付款|花费|花了|扣款|\b(?:paid|pay|spend|spent|cost)\b/;
const credited=/到账|入账|面额|\b(?:credited|credit|received)\b/;

function dateOf(day:string,month:string,today:string) {
  if (/^昨|yesterday/.test(day)) return addDaysStr(today,-1);
  if (/^今|today/.test(day)) return today;
  const cn=day.match(/^(?:(\d{4})年)?(\d+)月(\d+)/);
  const d=cn?[cn[1]||month.slice(0,4),cn[2].padStart(2,'0'),cn[3].padStart(2,'0')].join('-'):day;
  if (!/^(19|20|21)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)) return null;
  return Number(d.slice(8))<=daysInMonth(d.slice(0,7))?d:null;
}

// Interpret only supported read-only scopes. Unknown slots cannot silently expand to the whole ledger.
export function localQuestion(raw:string,data:LedgerAnswer,selection:Selection,current:Flow,today:string):Result|'unsupported'|null {
  const text=raw.normalize('NFKC').trim().toLowerCase().replace(/[?。!.,，]/g,'').replace(/\s+/g,' ');
  if (!text || raw.length>120 || /删除|清空账单|改成|修改|转账|新增|记一笔|上周|本周|今年|去年|季度|\b(?:delete|edit|add|transfer|week|year)\b/.test(text)) return 'unsupported';
  let month=data.month;
  const result=(flow:Flow,scope:Selection=all):Result=>({flow,month,selection:scope});
  const entry=current.kind==='entry'?data.rows.find(r=>r.id===current.id):undefined;
  const context=entry?{lens:'drivers' as const,category:entry.category,exactCategory:true,place:entry.place}:selection;
  const compare=/^(?:那|再)?(?:(?:和|跟|与)上个?月(?:相比|比|对比)|对比上个?月|相比上个?月|环比)(?:呢|怎么样|如何)?$|^(?:and )?(?:compare (?:it |that )?(?:with |to )?|compared (?:with|to) |vs )(?:last|previous) month$/;
  if (compare.test(text)) {
    if(current.kind==='entry'&&!entry) return 'unsupported';
    if(current.kind!=='expense'&&current.kind!=='entry') return result(forPeriod(current));
    return result(current.kind==='expense'&&!current.date?current:expense,{...context,lens:'drivers'});
  }
  if (/^(?:如果|那|假如)?(?:去掉|不算|除去|排除|扣掉)(?:金额)?最大(?:的)?(?:一笔|那笔)(?:支出|消费)?(?:呢|的话|会怎样)?$|^(?:what if (?:i |we )?)?(?:without|exclude|remove|ignore|skip|excluding) (?:the |my )?(?:biggest|largest) (?:expense|purchase|entry|one|transaction)$/.test(text)) {
    if (current.kind!=='expense'||current.date||selection.lens==='budget') return 'unsupported';
    return result({kind:'expense',skipLargest:true},selection);
  }
  if (/^(?:最近|这个月|本月)?(?:哪类|哪些|什么|哪种)(?:支出|消费|开销)(?:增加|上涨|涨|增长)(?:得|了)?最多$|^what (?:expenses |spending )?(?:grew|increased|rose) (?:the )?most(?: recently)?$/.test(text))
    return result(expense,{lens:'change'});
  if (/^(?:这笔钱|这笔消费|这笔)(?:是)?(?:花在|花到|在哪里|在哪儿|在哪)(?:哪里|哪儿|哪)?(?:花的|了|的|去了)?$|^where did (?:this money|it|this purchase) go$/.test(text))
    return entry?result({kind:'entry',id:entry.id}):'unsupported';

  const day=text.match(/today|yesterday|\d{4}-\d{2}-\d{2}|今天|今日|昨天|昨日|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]/g);
  if(day&&day.length!==1) return 'unsupported';
  let rest=text, date:string|undefined;
  if(day) {
    date=dateOf(day[0],month,today)??undefined;
    rest=text.replace(day[0],'').trim();
    if(!date||period.test(rest)||/预算|环比|budget|compare/.test(rest))return 'unsupported';
    month=date.slice(0,7);
  }
  const token=rest.match(period)?.[0];
  if(token) {
    const found=ask(token,all,[],month);
    if(!found)return null;
    month=found.month;
    rest=rest.replace(token,'').trim();
    if(period.test(rest)&&!/^比\d{1,2}月/.test(rest)) return null;
  }
  if((token||date)&&follow.test(rest)) {
    if (date&&selection.lens==='budget')return 'unsupported';
    const next=forPeriod(current);
    return result(date&&next.kind!=='entry'?{...next,date}:next,current.kind==='entry'?context:selection);
  }

  // Keep literal merchant names ahead of translated keywords such as "coffee".
  const exactName=rest.replace(/^(?:(?:how much (?:did i spend|have i spent)|spending|expenses|show) (?:in|at|on) |在)/,'')
    .replace(/(?:花了多少钱|花了多少|支出多少|消费多少)$/,'').trim();
  const place=data.vocabulary.find(r=>!!r.place&&r.place.toLowerCase()===exactName)?.place;
  if(place)return result({kind:'expense',date},{lens:'category',place});
  if(/^(?:我|我在)?游戏充值(?:花了多少|多少|支出|消费)?钱?$/.test(rest)&&data.vocabulary.some(r=>r.category==='游戏充值'))
    return result({kind:'expense',date},{lens:'place',category:'游戏充值',exactCategory:true});
  if(/^(?:(?:那|我)?(?:喝|买)?咖啡(?:开销|支出|消费|花费|花了多少|多少)?钱?呢?|(?:how much (?:did i spend|have i spent) on |what about )?coffee(?: spending| expenses)?(?: in)?)$/.test(rest))
    return result({kind:'expense',date},{lens:'category',coffee:true});
  if(/^(?:那|我|的)*(?:总)?(?:支出|消费|花了多少|花费多少)(?:多少|钱|呢)*$|^(?:how much (?:have i spent|did i spend)(?: so far)?|what about expenses|and how much did i spend|all spending|expenses)$/.test(rest))
    return result({kind:'expense',date},all);

  const named=topup.test(rest),single=one.test(rest);
  const metric=saved.test(rest)?'saved':paid.test(rest)?'paid':credited.test(rest)?'credited':null;
  if(named || (metric && (single || (current.kind==='topup'&&!/花了|花费|\b(?:spend|spent)\b/.test(rest))||metric==='saved')&&!/消费|支出|开销/.test(rest))) {
    const unknown=rest.replace(topup,' ').replace(saved,'').replace(paid,'').replace(credited,'')
      .replace(/这[一]?笔|刚才(?:那笔)?|刚刚(?:那笔)?|上一笔|最近一笔|最后一笔|总共|一共|合计|累计|总额|多少|金额|实际|记录|查看|明细|[那我总共了的钱有呢是元]/g,'')
      .replace(/\b(?:how|what|much|did|i|have|my|was|were|is|the|total|amount|actually|show|me|and|about|on|in|for|to|from|money|this|that|one|last|latest|recent|entry|transaction)\b/g,'')
      .replace(/\s/g,'');
    if(unknown || (single&&(token||date)))return 'unsupported';
    const focus=metric??(single?'saved':named?'credited':current.kind==='topup'?current.metric:'credited');
    const anchor=current.kind==='topup'?current.id:undefined;
    if(single) {
      const latest=/刚才|刚刚|上一笔|最近一笔|最后一笔|last|latest|recent/.test(rest);
      const last=data.topups.reduce<number|undefined>((id,row)=>id==null||row.id>id?row.id:id,undefined);
      if (!named) {
        if (!latest && current.kind==='entry') return metric==='paid' && entry ? result(current) : 'unsupported';
        if (latest && (!last || data.rows.some(row=>row.id>last) || data.incomes.some(row=>row.id>last)))
          return 'unsupported';
      }
      const id=latest?last:anchor??(data.topups.length===1?last:undefined);
      return result({kind:'topup',metric:focus,id,choose:id==null});
    }
    const keep=!named&&!date&&!token&&current.kind==='topup'&&!/一共|合计|累计|总共|total/.test(rest);
    return result({kind:'topup',metric:focus,id:keep?anchor:undefined,date:keep?current.date:date});
  }
  if(/^(?:我|我的)?(?:的)?(?:收支)?结余(?:有|是)?(?:多少)?(?:钱)?$|^(?:what(?: is| was|['’]s) )?(?:my )?net(?: cash flow| balance| savings)?$/.test(rest))
    return result({kind:'net',date});
  const salary=/工资|\b(?:salary|paycheck)\b/.test(rest);
  if (salary || /收入|赚了|进账|\b(?:income|earn|earned|earnings)\b/.test(rest)) {
    if(!/^(?:我|我的)?(?:的)?(?:基本工资|工资)?(?:收入|赚了|进账)?(?:一共|总共|有|是|了|共|为)*(?:多少)?(?:钱)?$|^(?:how much did i |what (?:is|was) my |my |show )?(?:income|earn|earned|earnings|salary|paycheck)$/.test(rest))
      return 'unsupported';
    return result({kind:'income',date,category:salary?'工资':undefined});
  }
  const adjacent=rest.match(/^比(\d{1,2})月(?:多花|少花)(?:了)?(?:多少)?(?:钱)?$/);
  if(token&&adjacent&&Number(month.slice(5))===Number(adjacent[1])+1)return result(expense,{lens:'change'});
  if (date) {
    const q=ask(rest,all,data.vocabulary,month);
    if (q && ['place','category'].includes(q.selection.lens))return result({kind:'expense',date},q.selection);
    return /^(?:(?:我|我共)?(?:消费|支出|花|开销|花费)(?:了)?(?:多少)?(?:钱)?|how much did i spend|spending|expenses)$/.test(rest)
      ?result({kind:'expense',date}):'unsupported';
  }
  return null;
}
