import { getDb } from '../db';
import { todayStr } from '../utils/format';
import { getSetting, setSetting } from './settings';

// 只按实际有记录的日期累计。同日多笔、金额大小、是否连续都不影响进度。
export const MEMENTOS = [
  {id:'start', days:1, icon:'book', title:'第一篇', stage:'初次见面'},
  {id:'friend', days:7, icon:'paw', title:'小脚印', stage:'渐渐熟悉'},
  {id:'lens', days:30, icon:'camera', title:'拾光相机', stage:'日常伙伴'},
  {id:'journey', days:90, icon:'train', title:'春日列车', stage:'同行的朋友'},
  {id:'nest', days:180, icon:'home', title:'温暖小屋', stage:'默契搭档'},
  {id:'year', days:365, icon:'gift', title:'岁月礼盒', stage:'长久相伴'},
] as const;
export type Memento = (typeof MEMENTOS)[number];

interface Stats {
  days: number;
  first: string | null;
  categories: number;
  positiveMonths: number;
}

function key(id: number): `companion_badge:${number}` {
  return `companion_badge:${id}`;
}

export function milestones(days: number) {
  const unlocked = MEMENTOS.filter(item=>item.days<=days);
  return {
    unlocked,
    stage:unlocked[unlocked.length-1]?.stage ?? '等待相遇',
    next:MEMENTOS[unlocked.length] as Memento | undefined,
  };
}

export async function readCompanionBook(ledgerId:number) {
  const db = await getDb();
  const today = todayStr();
  const stats = await db.getFirstAsync<Stats>(`
    WITH entries AS (
      SELECT date,category_id,type,amount FROM transactions
       WHERE ledger_id=? AND status='done' AND date<=?
    ), months AS (
      SELECT substr(date,1,7) AS month FROM entries
      GROUP BY month
      HAVING SUM(CASE type WHEN 'income' THEN amount WHEN 'expense' THEN -amount ELSE 0 END)>0
    )
    SELECT COUNT(DISTINCT date) AS days, MIN(date) AS first,
           COUNT(DISTINCT CASE WHEN type<>'transfer' THEN category_id END) AS categories,
           (SELECT COUNT(*) FROM months) AS positiveMonths
    FROM entries`,[ledgerId,today]);
  if (!stats) throw new Error('暂时无法读取纪念册');
  const progress = milestones(stats.days);
  const selected = await getSetting(key(ledgerId));
  return { ...stats,...progress,ledgerId,equipped:progress.unlocked.find(item=>item.id===selected) };
}

// 默认没有佩戴时只读偏好缓存。已佩戴时最多查找 365 个日期，避免首页重复汇总全本账。
async function eligible(ledgerId:number, item:Memento) {
  const db = await getDb();
  return !!(await db.getFirstAsync<{date:string}>(`
    SELECT DISTINCT date FROM transactions
    WHERE ledger_id=? AND status='done' AND date<=?
    ORDER BY date DESC LIMIT 1 OFFSET ?`,[ledgerId,todayStr(),item.days-1]));
}

export async function readMemento(ledgerId:number) {
  const selected = await getSetting(key(ledgerId));
  const item = MEMENTOS.find(x=>x.id===selected);
  if (!item || !await eligible(ledgerId,item)) return null;
  return item;
}

export async function equipMemento(ledgerId:number, id:Memento['id']|null) {
  if (id!==null) {
    const item = MEMENTOS.find(x=>x.id===id);
    if (!item || !await eligible(ledgerId,item)) throw new Error('这枚纪念章尚未解锁');
  }
  await setSetting(key(ledgerId),id ?? '');
}
