// 导出与备份：CSV / JSON / 整库二进制
import {bookCurrency} from '../i18n';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { serializeDb, restoreDb, getDb } from '../db';
import { packBackup, unpackBackup } from './backup';
import { allTransactionsForExport } from '../repo/transactions';
import { allSettlementLinksForExport } from '../repo/settlements';
import { listCategories } from '../repo/categories';
import { listAccounts } from '../repo/accounts';
import { listBudgets } from '../repo/budgets';
import { listGoalViews } from '../repo/goals';
import type { TxView } from '../db/types';
import { csvBook, xlsxBook } from './exportBook';
import { todayStr } from './format';

async function writeAndShare(name: string, content: string | Uint8Array, mimeType: string) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(content as never);
  const can = await Sharing.isAvailableAsync();
  if (can) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
  }
  return file.uri;
}

/** 仅分享用户预览过的筛选结果，不在确认后重新查询。 */
export async function exportSelected(rows: TxView[], format: 'csv'|'xlsx'): Promise<string> {
  if (!rows.length) throw Error('没有可导出的流水。');
  if (!await Sharing.isAvailableAsync()) throw Error('当前系统无法分享文件，请稍后重试。');
  const name = '台账流水_' + bookCurrency()+'_' + todayStr() + '_' + Date.now() + '.' + format;
  return format === 'csv'
    ? writeAndShare(name,csvBook(rows,bookCurrency()),'text/csv')
    : writeAndShare(name,xlsxBook(rows,bookCurrency()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/** 导出流水、AA 关联、分类、账户、本月预算及存钱罐。附件原件由整库备份保存。 */
export async function exportJson(): Promise<string> {
  const [tx, links, cats, accs, budgets, goals] = await Promise.all([
    allTransactionsForExport(),
    allSettlementLinksForExport(),
    listCategories(),
    listAccounts(true),
    listBudgets(todayStr().slice(0, 7)),
    listGoalViews(),
  ]);
  const payload = {
    exported_at: new Date().toISOString(),
    version: 2,
    currency:bookCurrency(),
    transactions: tx,
    settlement_links: links,
    categories: cats,
    accounts: accs,
    budgets,
    goals,
  };
  return writeAndShare(
    `台账数据_${bookCurrency()}_${todayStr()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
  );
}

export async function backupDatabase(): Promise<string> {
  const db=await getDb();
  const names=await db.getAllAsync<{attachments:string}>("SELECT attachments FROM transactions WHERE attachments!='[]'");
  const keys=new Set<string>();
  for(const row of names)for(const n of JSON.parse(row.attachments) as string[])keys.add(n);
  const backup=await packBackup(await serializeDb(),[...keys],bookCurrency());
  if(!await Sharing.isAvailableAsync()) throw Error('当前系统无法分享备份，请稍后重试');
  await Sharing.shareAsync(backup.uri,{mimeType:'application/octet-stream',dialogTitle:'保存台账备份'});
  return backup.uri;
}

export async function restoreDatabase(uri: string): Promise<void> {
  await unpackBackup(new File(uri),restoreDb);
}

/** 读取文本文件（CSV 等） */
export async function readTextFile(uri: string): Promise<string> {
  const src = new File(uri);
  return src.text();
}
