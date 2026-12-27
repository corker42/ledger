// node scripts/verify_templates.cjs — actual migrations and TypeScript repositories on SQLite.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const db = new DatabaseSync(':memory:');
const adapter = {
  runAsync: async (sql, args = []) => { const r = db.prepare(sql).run(...args); return { ...r, lastInsertRowId:r.lastInsertRowid }; },
  getAllAsync: async (sql, args = []) => db.prepare(sql).all(...args),
  getFirstAsync: async (sql, args = []) => db.prepare(sql).get(...args) ?? null,
  withExclusiveTransactionAsync: async task => {
    db.exec('BEGIN');
    try {
      await task(adapter);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};
adapter.withTransactionAsync = adapter.withExclusiveTransactionAsync;

function load(name) {
  const src = readFileSync(join(__dirname, '../src', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    if (id === '../db') return { getDb: async () => adapter };
    if (id === '../utils/format') return { todayStr: () => '2026-12-13' };
    throw new Error('Unexpected import ' + id);
  }, exports);
  return exports;
}

async function main() {
  const {MIGRATIONS} = load('db/schema');
  const {listTemplates,saveTemplate,removeTemplate,templateDraft,templateFromTx,needsRepair} = load('repo/templates');
  const {getTransaction} = load('repo/transactions');
  const {mergeLedger} = load('repo/ledgers');
  db.exec('PRAGMA foreign_keys=ON');
  for (const migration of MIGRATIONS) for (const statement of migration.statements) db.exec(statement);
  db.exec(`
    INSERT INTO ledgers(name) VALUES ('日常'),('共同');
    INSERT INTO accounts(name) VALUES ('银行'),('微信');
    INSERT INTO categories(type,name) VALUES ('expense','午餐'),('income','工资');
    INSERT INTO transactions(type,amount,category_id,account_id,ledger_id,date,time,note,place,tags,attachments,import_ref)
      VALUES ('expense',2179,1,2,1,'2025-12-01','12:36','私人备注','家附近','["朋友"]','["合同.pdf"]','单号');
  `);
  const expense = templateFromTx(await getTransaction(1));
  assert.deepEqual(expense,{name:'午餐',type:'expense',amount:2179,account_id:2,to_account_id:null,category_id:1,note:''});
  const id = await saveTemplate(1,expense);
  assert.deepEqual(await templateDraft(1,id),{type:'expense',amount:2179,ledger_id:1,account_id:2,to_account_id:null,category_id:1,note:''});
  const income = {...expense,type:'income',category_id:2,amount:0,name:'每月工资',note:'主动填写'};
  const wages = await saveTemplate(1,income);
  assert.equal((await templateDraft(1,wages)).amount,undefined);
  await assert.rejects(saveTemplate(1,{...expense,category_id:2}));
  await assert.rejects(saveTemplate(1,{...income,amount:12.3}));
  await assert.rejects(saveTemplate(1,{...income,account_id:3}));
  const transfer = {...income,type:'transfer',amount:3,to_account_id:1,name:'提现'};
  const transferId = await saveTemplate(1,transfer);
  await assert.rejects(saveTemplate(1,{...transfer,to_account_id:2}));
  await assert.rejects(saveTemplate(1,{...transfer,to_account_id:null}));
  assert.equal((await templateDraft(1,transferId)).category_id,null);
  assert.deepEqual(await listTemplates(2),[]);
  await assert.rejects(templateDraft(2,id));
  await assert.rejects(removeTemplate(2,id));
  await assert.rejects(saveTemplate(2,expense,id));
  await saveTemplate(1,{...expense,name:'工作午餐'},id);
  assert.equal((await listTemplates(1)).find(t=>t.id===id).name,'工作午餐');
  db.exec('UPDATE accounts SET is_hidden=1 WHERE id=1');
  await assert.rejects(templateDraft(1,transferId));
  assert.ok(needsRepair((await listTemplates(1)).find(t=>t.id===transferId)));
  db.exec('UPDATE accounts SET is_hidden=0 WHERE id=1; DELETE FROM categories WHERE id=1;');
  await assert.rejects(templateDraft(1,id));
  await removeTemplate(1,id);
  assert.equal((await getTransaction(1)).amount,2179);
  await mergeLedger(1,2);
  assert.equal((await listTemplates(2)).length,2);
  assert.equal((await templateDraft(2,wages)).note,'主动填写');
  db.exec('DELETE FROM accounts WHERE id=1');
  await assert.rejects(templateDraft(2,transferId));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions').get().n,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Templates OK. Expense, income, transfer, variable amount, draft privacy, labels, hidden or missing accounts, deleted categories, ledger isolation, merge, no extra writes.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.close());
