// 本地数据库：打开、迁移、种子、整库导出。
import * as SQLite from 'expo-sqlite';
import {currencies,readFx,type Currency} from '../utils/exchange';
import { MIGRATIONS, SCHEMA_VERSION, seedFruitSql } from './schema';
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_LEDGER,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type SeedCategory,
} from './seed';

const DB_NAME = 'taizhang.db';

let dbPromise:Promise<SQLite.SQLiteDatabase>|undefined;
let deviceDb:Promise<SQLite.SQLiteDatabase>|undefined;
let active:Currency='CNY';
export const activeCurrency=()=>active;

// The original database owns device settings. Every currency has its own account and budget scope.
// A running JS instance always keeps the same connection, including during a switch or an in-flight save.
export function getDeviceDb() {
  return deviceDb??(deviceDb=openAndMigrate('CNY'));
}
export function getDb():Promise<SQLite.SQLiteDatabase> {
  return dbPromise??(dbPromise=openActive());
}
async function openActive() {
  const device=await getDeviceDb();
  const setting=await device.getFirstAsync<{value:Currency}>("SELECT value FROM settings WHERE key='profile_currency'");
  const next=setting?.value??'CNY';
  if(!currencies.includes(next)||next==='CNY')return device;
  const target=await openAndMigrate(next);
  active=next;
  return target;
}

export async function stageCurrency(next:Currency) {
  if(!currencies.includes(next))throw Error('不支持的账本币种');
  const device=await getDeviceDb();
  if(next!=='CNY'&&next!==active) {
    // Validate the destination before changing the startup choice.
    const check=await openAndMigrate(next);
    await check.closeAsync();
  }
  await device.runAsync("INSERT OR REPLACE INTO settings(key,value) VALUES('profile_currency',?)",next);
}

async function openAndMigrate(currency:Currency):Promise<SQLite.SQLiteDatabase> {
  const db=await SQLite.openDatabaseAsync(currency==='CNY'?DB_NAME:'taizhang-'+currency+'.db');
  try {
    await db.execAsync('PRAGMA journal_mode = WAL;');
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await migrate(db);
    await seedIfNeeded(db,currency);
    const base=await db.getFirstAsync<{value:string}>("SELECT value FROM settings WHERE key='currency'");
    if((base?.value??'CNY')!==currency)throw Error('账本币种与数据库不匹配，请检查备份。');
    return db;
  } catch(e) {
    await db.closeAsync();
    throw e;
  }
}

async function migrate(db:SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current < SCHEMA_VERSION) {
    for (const m of MIGRATIONS) {
      if (m.version <= current) continue;
      await db.withTransactionAsync(async () => {
        for (const stmt of m.statements) {
          await db.execAsync(stmt);
        }
        await db.execAsync('PRAGMA user_version = '+m.version);
      });
    }
  }
}

/** 幂等播种：只有完全没有账本时才写入默认数据 */
async function seedIfNeeded(db: SQLite.SQLiteDatabase,currency:Currency): Promise<void> {
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM ledgers',
  )) ?? { cnt: 0 };
  if (cnt > 0) return;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO ledgers (name, icon, color, is_default, sort_order) VALUES (?,?,?,1,0)',
      currency==='CNY'?DEFAULT_LEDGER.name:currency+' · '+DEFAULT_LEDGER.name,
      DEFAULT_LEDGER.icon,
      DEFAULT_LEDGER.color,
    );

    let order = 0;
    const insertTree = async (type: 'expense' | 'income', list: SeedCategory[]) => {
      for (const parent of list) {
        const res = await db.runAsync(
          `INSERT INTO categories (name, type, parent_id, icon, color, sort_order, is_system)
           VALUES (?,?,NULL,?,?,?,1)`,
          parent.name,
          type,
          parent.icon,
          parent.color,
          order++,
        );
        const parentId = res.lastInsertRowId;
        let childOrder = 0;
        for (const child of parent.children) {
          await db.runAsync(
            `INSERT INTO categories (name, type, parent_id, icon, color, sort_order, is_system)
             VALUES (?,?,?,?,?,?,1)`,
            child.name,
            type,
            parentId,
            child.icon ?? parent.icon,
            parent.color,
            childOrder++,
          );
        }
      }
    };
    await insertTree('expense', EXPENSE_CATEGORIES);
    await insertTree('income', INCOME_CATEGORIES);
    await db.execAsync(seedFruitSql());

    let accOrder = 0;
    for (const acc of DEFAULT_ACCOUNTS) {
      await db.runAsync(
        `INSERT INTO accounts (name, type, icon, color, initial_balance, sort_order)
         VALUES (?,?,?,?,0,?)`,
        acc.name,
        acc.type,
        acc.icon,
        acc.color,
        accOrder++,
      );
    }

    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'theme', 'system');
    // 新装体验雪夜。已有账本即使从未手选主题，升级也沿用原来的配色。
    await db.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?,?)', 'theme_id', 'christmas');
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'currency', currency);
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'hide_amount', '0');
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'biometric', '0');
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'month_start_day', '1');
  });
}

/** 导出整库为字节数组（用于备份） */
export async function serializeDb(): Promise<Uint8Array> {
  const db = await getDb();
  return db.serializeAsync();
}

/** 从字节数组恢复整库（会覆盖当前数据） */
export async function restoreDb(data: Uint8Array, rename?:Map<string,string>): Promise<void> {
  // 在临时连接中完成校验与迁移，再由 SQLite 原子地复制到磁盘，避免先删本地库。
  const copy = data.slice();
  if (copy.length < 100 || String.fromCharCode(...copy.slice(0,15))!=='SQLite format 3') throw new Error('请选择台账的数据库备份');
  // 序列化快照包含所有已提交页，在内存连接上以非 WAL 方式打开。
  copy[18]=copy[19]=1;
  const source = await SQLite.deserializeDatabaseAsync(copy);
  try {
    const version = (await source.getFirstAsync<{user_version:number}>('PRAGMA user_version'))?.user_version;
    if(!version || version>SCHEMA_VERSION) throw new Error('暂不支持此备份版本');
    const valid = await source.getFirstAsync<{integrity_check:string}>('PRAGMA integrity_check(1)');
    if(valid?.integrity_check!=='ok') throw new Error('数据库文件损坏');
    for(const table of ['settings','ledgers','accounts','categories','transactions','budgets','recurring_rules','goals']) {
      const present=await source.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table);
      if(!present) throw new Error('备份缺少数据表 '+table);
    }
    await migrate(source);
    const base=await source.getFirstAsync<{value:string}>("SELECT value FROM settings WHERE key='currency'");
    const target=await getDb();
    if((base?.value??'CNY')!==active)throw Error('备份币种不同。请先切换到对应的币种账本。');
    // Restoring a book must never redirect the next launch to an unrelated database.
    await source.runAsync("DELETE FROM settings WHERE key='profile_currency'");
    const converted=await source.getAllAsync<{fx_json:string;amount:number}>('SELECT fx_json,amount FROM transactions WHERE fx_json IS NOT NULL');
    if(converted.some(row=>!readFx(row.fx_json,row.amount,active)))throw Error('备份中的外币账单金额或汇率无效。');
    await source.getAllAsync('SELECT amount, credited, fx_json, ledger_id, date, place, attachments, import_ref FROM transactions LIMIT 0');
    await source.getAllAsync('SELECT credited FROM entry_templates LIMIT 0');
    await source.getAllAsync('SELECT ledger_id, token, source, imported, created_at FROM latest_imports LIMIT 0');
    await source.getAllAsync('SELECT ledger_id, tx_id FROM import_undo_rows LIMIT 0');
    await source.getAllAsync('SELECT ledger_id, income_id, expense_id FROM settlement_links LIMIT 0');
    if (await source.getFirstAsync('PRAGMA foreign_key_check')) throw new Error('备份中存在失效的数据关联');
    if(rename) {
      const items=await source.getAllAsync<{id:number;attachments:string}>("SELECT id,attachments FROM transactions WHERE attachments!='[]'");
      await source.withTransactionAsync(async()=>{
        for(const row of items) {
          const files=JSON.parse(row.attachments) as string[];
          if(!Array.isArray(files)||files.some(name=>!rename.has(name)))throw Error('备份内缺少关联附件');
          await source.runAsync('UPDATE transactions SET attachments=? WHERE id=?',JSON.stringify(files.map(n=>rename.get(n))),row.id);
        }
      });
    }
    // 设备认证由当前手机管理，恢复账本时保留本机开关。
    const localLock = await target.getFirstAsync<{value:string}>('SELECT value FROM settings WHERE key=?', 'biometric');
    await source.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'biometric', (localLock?.value === '1' || localLock?.value === 'true') ? '1' : '0');
    await SQLite.backupDatabaseAsync({sourceDatabase:source,destDatabase:target});
  } finally {
    await source.closeAsync();
  }
}

export const DB_FILE_NAME = DB_NAME;
