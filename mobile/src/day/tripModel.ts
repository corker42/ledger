import { decimal, MAX_CENTS, sumCents } from '../utils/money';
import { share, type DayEntry } from './types';
import { validCut } from './splice';

export function exactMoney(cents:number, symbol:string) {
  const [units, fraction] = decimal(Math.abs(cents)).split('.');
  return (cents<0?'−':'') + symbol + units.replace(/\B(?=(\d{3})+(?!\d))/g,',') + '.' + fraction;
}

export function tally(rows: readonly DayEntry[]) {
  const paid = sumCents(rows,r=>r.amount);
  const returned = sumCents(rows,r=>r.received);
  return { paid, returned, net:paid-returned, pending:sumCents(rows,r=>(r.target??r.received)-r.received) };
}

// Source prices and personal notes always stay in the original ledger. Only a user-set
// cap or manually overridden price is a literal amount, in integer cents.
type Change={from:number;source:number}|{from:number;price:number};
export interface Plan { changes:Change[]; locks:number[]; cap:number|null; cut?:number }
export interface Pass { month:string; span:1|3; ids:number[]; plan?:Plan }
export function passKey(pass:Pass) {
  // Sliding the seam across an empty hour does not create a different ticket.
  const plan=pass.plan;
  const detail=plan?JSON.stringify([plan.changes,plan.locks,plan.cap,plan.cut!=null]):'';
  return pass.ids.slice().sort((a,b)=>a-b).join('/')+(detail?'@'+detail:'');
}
const isPrice=(value:number)=>Number.isSafeInteger(value)&&value>=0&&value<=MAX_CENTS;

function validPlan(plan:Plan, ids:number[]) {
  if (!plan || !Array.isArray(plan.locks) || !Array.isArray(plan.changes) ||
      plan.changes.length>ids.length || plan.locks.length>ids.length ||
      !(plan.cap===null || isPrice(plan.cap)) ||
      (plan.cut!==undefined&&(!Number.isInteger(plan.cut)||plan.cut<=0||plan.cut>=1440))) return false;
  const base=new Set(ids), used=new Set(ids),changed=new Set<number>();
  if (!plan.locks.every(key=>base.has(key))) return false;
  for (const c of plan.changes) {
    if (!c || typeof c!=='object' || !base.has(c.from) || changed.has(c.from)) return false;
    changed.add(c.from);
    if ('source' in c) {
      if ('price' in c || !Number.isSafeInteger(c.source) || c.source<=0 || used.has(c.source)) return false;
      used.add(c.source);
    } else if (!isPrice(c.price)) return false;
  }
  return true;
}

export function parsePasses(raw:string): Pass[] {
  const list: unknown = JSON.parse(raw);
  // Merging ledgers may retain more than the usual 36. Never silently discard one.
  if (!Array.isArray(list)) throw new Error('Invalid pass collection');
  const parsed=list.map((p:unknown)=>{
    if (!p || typeof p!=='object') throw new Error('Invalid pass');
    const {month,span,ids,plan}=p as Pass;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !(span===1||span===3) ||
      !Array.isArray(ids) || ids.length<1 || ids.length>3000 ||
      !ids.every(id=>Number.isSafeInteger(id) && id>0) || new Set(ids).size!==ids.length) {
      throw new Error('Invalid pass');
    }
    if (plan!==undefined && !validPlan(plan,ids)) throw new Error('Invalid plan');
    return plan?{month,span,ids,plan}:{month,span,ids};
  });
  const seen=new Set<string>();
  // A single transaction could have been bookmarked on both sides of a ledger move.
  return parsed.filter(pass=>{
    const key=passKey(pass);
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface Layout {
  // One source ID per stop. A numeric override never becomes a real transaction.
  changes: Map<number, DayEntry | number>;
  locked: Set<number>;
}

export function freshLayout(anchor?:number):Layout {
  return { changes:new Map(), locked:new Set(anchor==null?[]:[anchor]) };
}

export function remember(layout:Layout,cap:number|null,cut?:number):Plan {
  const changes=Array.from(layout.changes,([from,item])=>
    typeof item==='number'?{from,price:item}:{from,source:item.id});
  return {changes:changes.sort((a,b)=>a.from-b.from),locks:[...layout.locked].sort((a,b)=>a-b),cap,...(cut!=null?{cut}:{})};
}

// A user can drop a coffee or add another day after arranging the trip.
// Keep the compatible edits, but never use an included stop as its own price source.
// Resolve each history entry from IDs again, including when returning from editing a bill.
export function adaptHistory(plans:Plan[], pass:Pass, byId:ReadonlyMap<number,DayEntry>) {
  const selected=new Set(pass.ids);
  const history:Layout[]=[];
  let previous='';
  for (const plan of plans) {
    const next:Plan={
      locks:plan.locks.filter(id=>selected.has(id)),
      changes:plan.changes.filter(c=>selected.has(c.from) && !('source' in c && selected.has(c.source))),
      cap:null
    };
    const key=JSON.stringify(next);
    if (key===previous) continue;
    const layout=resolvePass({...pass,plan:next},byId);
    if (layout) { history.push(layout);previous=key; }
    else if (plan===plans[plans.length-1]) return [];
  }
  return history;
}

// Resolve references against the current ledger and window, including later edits.
// Don't reinterpret a vanished stop or silently use a newly refunded entry as a price.
export function resolvePass(pass:Pass,byId:ReadonlyMap<number,DayEntry>):Layout|null {
  if (pass.ids.some(id=>!byId.has(id))) return null;
  const layout=freshLayout();
  if (!pass.plan) return layout;
  if (pass.plan.cut!=null&&!validCut(pass.ids.map(id=>byId.get(id)!),pass.plan.cut)) return null;
  layout.locked=new Set(pass.plan.locks);
  for(const change of pass.plan.changes) {
    if ('price' in change) layout.changes.set(change.from,change.price);
    else {
      const other=byId.get(change.source);
      if (!other || other.target || other.received || other.amount<=0 ||
          other.groupId==null || other.groupId!==byId.get(change.from)?.groupId) return null;
      layout.changes.set(change.from,other);
    }
  }
  try { total(pass.ids.map(id=>byId.get(id)!), layout); }
  catch {return null;}
  return layout;
}

export function joinDates(rows:readonly DayEntry[],dates:string[],selected:Set<number>,next:string[]) {
  return rows.filter(r=>next.includes(r.date) && (!dates.includes(r.date)||selected.has(r.id))).map(r=>r.id);
}

export function cost(layout:Layout, row:DayEntry) {
  const item=layout.changes.get(row.id)??row;
  return typeof item==='number'?item:share(item);
}

export function total(rows:readonly DayEntry[],layout:Layout) {
  return sumCents(rows,row=>cost(layout,row));
}

export function substitute(layout:Layout, id:number, next:DayEntry|number|null):Layout {
  if (layout.locked.has(id)) return layout;
  const changes=new Map(layout.changes);
  if (next===null) changes.delete(id);
  else changes.set(id,next);
  return {...layout,changes};
}

export function toggleLock(layout:Layout,id:number):Layout {
  const locked=new Set(layout.locked);
  if (locked.has(id)) locked.delete(id);
  else locked.add(id);
  return {...layout,locked};
}

// Reuse each historical record at most once. A later refund must not look like a bargain.
// Expense groups are IDs, never matched by merchant names or text in notes.
export function spareStops(pool:readonly DayEntry[], chosen:readonly DayEntry[],layout:Layout) {
  const used=new Set(chosen.map(r=>r.id));
  for (const next of layout.changes.values()) if (typeof next!=='number') used.add(next.id);
  return pool.filter(r=>r.groupId!==null && !used.has(r.id) && !r.received && !r.target && r.amount>0);
}

export function optionsFor(row:DayEntry,spare:readonly DayEntry[]) {
  const hour=(r:DayEntry)=>r.time?Number(r.time.slice(0,2)):null;
  const h=hour(row);
  const distance=(r:DayEntry)=>h==null || hour(r)==null ? 24 : Math.abs(hour(r)!-h);
  return spare.filter(other=>other.groupId===row.groupId)
    .sort((a,b)=>Number(b.categoryId===row.categoryId)-Number(a.categoryId===row.categoryId) ||
      distance(a)-distance(b) || b.date.localeCompare(a.date));
}

// Automatic swaps compare like activities. Different modes of transport may substitute
// for each other; two kinds of food (say, breakfast and dinner) should not.
function eligible(from:DayEntry,to:DayEntry) {
  if (from.groupId==null || from.groupId!==to.groupId) return false;
  const transit=/^(交通|出行|交通出行|公共交通|transit|transport|transportation)$/i.test(from.group.trim());
  if (from.categoryId!==to.categoryId && !transit) return false;
  if (!from.time || !to.time) return from.categoryId===to.categoryId;
  const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
  const gap=Math.abs(minutes(from.time)-minutes(to.time));
  return Math.min(gap,1440-gap)<=180;
}

function candidates(from:DayEntry, spare:readonly DayEntry[], current:number) {
  return spare.filter(to=>to.amount<current && eligible(from,to));
}

export function quickPick(from:DayEntry, spare:readonly DayEntry[], current:number) {
  const matches=candidates(from,spare,current);
  return matches.find(to=>to.categoryId!==from.categoryId)??matches[0];
}

export type Suggestion={from:DayEntry; to:DayEntry; next:number};
// Prefer a single feasible change with least disruption to the day. If the cap is
// unattainable, return the largest *one-stop* reduction and show the remaining gap.
export function suggest(chosen:readonly DayEntry[],spare:readonly DayEntry[],layout:Layout,cap:number|null) {
  const now=total(chosen,layout);
  if (cap!=null && now<=cap) return null;
  let best:Suggestion|null=null;
  for (const from of chosen) {
    if (layout.locked.has(from.id)) continue;
    const old=cost(layout,from);
    for (const to of candidates(from,spare,old)) {
      const next=now-old+to.amount;
      if (best===null || (cap!=null && best.next<=cap
          ? next<=cap && next>best.next : next<best.next)) best={from,to,next};
    }
  }
  return best;
}
