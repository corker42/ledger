import type { DayEntry } from './types';

export function minuteOf(entry:DayEntry) {
  const value=entry.time?.trim();
  if (!value || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return null;
  return Number(value.slice(0,2))*60+Number(value.slice(3,5));
}

export function clockText(minute:number) {
  return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
}

export interface Film {
  date:string;
  entries:DayEntry[];
  first:number;
  last:number;
  dateOnly:number;
}

export function film(rows:readonly DayEntry[],date:string):Film {
  const all=rows.filter(r=>r.date===date);
  const entries=all.filter(r=>minuteOf(r)!==null)
    .sort((a,b)=>minuteOf(a)!-minuteOf(b)! || a.id-b.id);
  return {date,entries,dateOnly:all.length-entries.length,
    first:entries.length?minuteOf(entries[0])!:1440,
    last:entries.length?minuteOf(entries[entries.length-1])!:-1};
}

export function canJoin(first:Film,second:Film) {
  return first.date!==second.date && first.first<second.last;
}

// A clock time belongs to exactly one reel. If both days record the same minute,
// the day on the right owns that minute. Moving past it changes the whole group.
export function spliceAt(first:Film,second:Film,at:number) {
  const left=first.entries.filter(r=>minuteOf(r)!<at);
  const right=second.entries.filter(r=>minuteOf(r)!>=at);
  return {left,right,all:[...left,...right]};
}

export function initialCut(a:Film,b:Film) {
  const reverse=b.last-a.first<a.last-b.first;
  const [first,second]=reverse?[b,a]:[a,b];
  const at=Math.min(second.last,Math.max(12*60,first.first+1));
  return {reverse,at};
}

// Move to the next actual change, keeping a stop from each day.
export function nextCut(first:Film,second:Film,at:number,step:-1|1) {
  let result:number|null=null;
  for(const row of [...first.entries,...second.entries]) {
    const n=minuteOf(row)!+(step>0?1:0);
    if(n<=first.first||n>second.last||(n-at)*step<=0) continue;
    if(result==null||(n-result)*step<0) result=n;
  }
  return result;
}

// Independent ends allow a gap, e.g. finish at an exhibition and resume at dinner.
// Clamp the other reel to a later/earlier stop when the new choice would overlap.
export function pickEnd(first:Film,second:Film,leftId:number,rightId:number,side:'left'|'right',id:number) {
  let end=first.entries.findIndex(r=>r.id===(side==='left'?id:leftId));
  let start=second.entries.findIndex(r=>r.id===(side==='right'?id:rightId));
  if(end<0||start<0) return null;
  const before=minuteOf(first.entries[end])!;
  const after=minuteOf(second.entries[start])!;
  if(before>=after) {
    if(side==='left') start=second.entries.findIndex(r=>minuteOf(r)!>before);
    else while(end>=0&&minuteOf(first.entries[end])!>=after) end--;
  }
  if(end<0||start<0) return null;
  const left=first.entries.slice(0,end+1);
  const right=second.entries.slice(start);
  const early=minuteOf(left[end])!,late=minuteOf(right[0])!;
  return {at:Math.ceil((early+late)/2),all:[...left,...right],adjusted:before>=after};
}

// A saved cut must remain a possible day after the original records have changed.
export function validCut(rows:readonly DayEntry[],at:number) {
  if(!Number.isInteger(at)||at<=0||at>=1440) return false;
  const sides=new Map<boolean,string>();
  for(const row of rows) {
    const n=minuteOf(row);
    if (n===null) return false;
    const left=n<at;
    if (sides.has(left)&&sides.get(left)!==row.date) return false;
    sides.set(left,row.date);
  }
  return sides.size===2&&sides.get(true)!==sides.get(false);
}
