// 设置仓库（key-value）
import type { Appearance } from '../theme/appearance';
import { getDb, getDeviceDb } from '../db';

export type SettingKey =
  | 'language'
  | 'home_order'
  | 'companion_badge'
  | `companion_badge:${number}`
  | 'theme'
  /** 主题配色方案（qing / graphite / warm / ocean / sakura / night），与 theme 明暗模式正交 */
  | 'theme_id'
  | 'pet_id'
  | 'accent_id'
  | 'motion'
  | `review:${number}:${string}`
  | 'currency'
  | 'hide_amount'
  | 'biometric'
  | 'month_start_day'
  | 'active_ledger_id'
  | 'last_recurring_run'
  | 'onboarded';

const deviceKeys=new Set(['biometric','language','hide_amount']);
const dbFor=(key:string)=>deviceKeys.has(key)?getDeviceDb():getDb();
const cache = new Map<string, string>();
const lockListeners = new Set<() => void>();
export function subscribeLock(listener:()=>void) {
  lockListeners.add(listener);
  return () => { lockListeners.delete(listener); };
}
export function lockEnabled() {
  const value = getSettingSync('biometric','0');
  return value==='1' || value==='true';
}
function notifyLock() {
  lockListeners.forEach(listener=>listener());
}

export async function loadSettings(): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const owner=await getDeviceDb();
  if(owner!==db) {
    const shared=await owner.getAllAsync<{key:string;value:string}>("SELECT key,value FROM settings WHERE key IN ('biometric','language','hide_amount')");
    for(let i=rows.length-1;i>=0;i--)if(deviceKeys.has(rows[i].key))rows.splice(i,1);
    rows.push(...shared);
  }
  cache.clear();
  const out: Record<string, string> = {};
  for (const r of rows) {
    cache.set(r.key, r.value);
    out[r.key] = r.value;
  }
  notifyLock();
  return out;
}

export function getSettingSync(key: SettingKey, fallback = ''): string {
  return cache.get(key) ?? fallback;
}

export async function getSetting(key: SettingKey, fallback = ''): Promise<string> {
  if (cache.has(key)) return cache.get(key)!;
  const db = await dbFor(key);
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
    key,
  ]);
  const v = row?.value ?? fallback;
  cache.set(key, v);
  return v;
}

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  const db = await dbFor(key);
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', [key, value]);
  cache.set(key, value);
  if (key === 'biometric') notifyLock();
}

export async function saveAppearance(style: Appearance) {
  const db = await getDb();
  const entries: [SettingKey,string][] = [
    ['theme_id',style.themeId], ['pet_id',style.pet],
    ['accent_id',style.accent], ['motion',style.motion ? '1' : '0'],
  ];
  await db.runAsync('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?),(?,?),(?,?),(?,?)', entries.flat());
  for (const [key,value] of entries) cache.set(key,value);
}

export async function getBool(key: SettingKey, fallback = false): Promise<boolean> {
  const v = await getSetting(key, fallback ? '1' : '0');
  return v === '1' || v === 'true';
}

export async function setBool(key: SettingKey, value: boolean): Promise<void> {
  await setSetting(key, value ? '1' : '0');
}
