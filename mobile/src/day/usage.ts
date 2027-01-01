import { MAX_CENTS } from '../utils/money';

export interface Uses {
  days:string[];
  target:number|null;
}

export interface Purchase {
  id:number; // expense ID, scoped to the active currency database
  title:string;
  paid:number; // integer net cents after linked receipts
  date:string;
  raw:string;
}

export function dateValid(day:string) {
  if (typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const ms=Date.parse(day+'T12:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===day;
}

export function readUses(raw:string):Uses {
  if (!raw) return {days:[],target:null};
  const {days,target}=JSON.parse(raw);
  if (!Array.isArray(days) || !days.every(dateValid) || new Set(days).size!==days.length ||
      !(target===null || (Number.isSafeInteger(target)&&target>0&&target<=MAX_CENTS))) {
    throw Error('Invalid use days');
  }
  return {days:days.slice().sort(),target};
}

export function toggleUse(uses:Uses,date:string,from:string,today:string):Uses {
  if(!dateValid(date)||date<from||date>today) return uses;
  return {...uses,days:uses.days.includes(date)?uses.days.filter(d=>d!==date):[...uses.days,date].sort()};
}

export function usageStats(paid:number,uses:Uses,from:string,today:string) {
  if(!Number.isSafeInteger(paid)||paid<0) throw Error('Invalid purchase amount');
  const count=uses.days.filter(day=>day>=from && day<=today).length;
  const cents=BigInt(paid);
  const price=(n:number)=>Number((cents*BigInt(2)+BigInt(n))/(BigInt(n)*BigInt(2)));
  const threshold=uses.target===null?null:BigInt(uses.target);
  const needed=threshold==null?null:Math.max(1,Number((cents+threshold-BigInt(1))/threshold));
  return {count, average:count?price(count):null, next:price(count+1),needed,
    remaining:needed==null?null:Math.max(0,needed-count)};
}

export function calendar(month:string) {
  const first=new Date(month+'-01T12:00:00Z');
  const gap=(first.getUTCDay()+6)%7;
  const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return Array.from({length:gap+count},(_,i)=>i<gap?'':month+'-'+String(i+1-gap).padStart(2,'0'));
}

export function jumpMonth(month:string,step:number) {
  const d=new Date(month+'-01T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth()+step);
  return d.toISOString().slice(0,7);
}

export function illustration(title:string) {
  if (/相机|镜头|拍立得|摄影|camera|lens/i.test(title)) return 'camera';
  if (/耳机|耳麦|headphone|airpod|earbud/i.test(title)) return 'headphones';
  if (/骑行|自行车|单车|bik[e]|cycl/i.test(title)) return 'bike';
  if (/书|诗|册|指南|图鉴|字典|笔记|阅读|book|read|guide|novel/i.test(title)) return 'book';
  return 'bag';
}
