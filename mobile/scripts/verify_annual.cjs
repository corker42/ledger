// 与分期测试共用独立内存库初始化，不运行分期测试本身。
const assert = require('node:assert/strict');
const {db, load} = require('./verify_plans.cjs');
const { annualOverview, saveAnnualLimit, copyMonthBudgets } = load('repo/annual');
const { listBudgetViews, listBudgets } = load('repo/budgets');

async function test() {
  db.exec(`
    INSERT INTO categories(name,type) VALUES('餐饮','expense'),('购物','expense');
    INSERT INTO budgets(month,category_id,amount,rollover) VALUES
      ('2023-12',NULL,40000,0),('2024-01',NULL,10000,1),('2024-01',1,3000,0),
      ('2024-01',2,7000,1),('2024-02',NULL,8777,1),('2024-02',1,123,1);
    INSERT INTO transactions(ledger_id,type,amount,date,status) VALUES
      (1,'expense',35000,'2023-12-25','done'),
      (1,'income',60123,'2024-01-01','done'),
      (1,'expense',7600,'2024-01-04','done'),
      (1,'expense',40000,'2024-01-05','pending'),
      (1,'transfer',600,'2024-01-06','done'),
      (1,'expense',900,'2024-02-29','done'),
      (1,'expense',500,'2024-12-31','done'),
      (1,'expense',200,'2025-01-01','done'),
      (2,'expense',300,'2024-12-31','done');
  `);
  await assert.rejects(saveAnnualLimit(1,'2024',10.5));
  await assert.rejects(saveAnnualLimit(1,'2024',0));
  await assert.rejects(saveAnnualLimit(1,'2024-01',100));
  await saveAnnualLimit(1,'2024',100000);
  await saveAnnualLimit(1,'2024',250000);
  const year = await annualOverview(1,'2024');
  assert.equal(year.limit,250000);
  assert.equal(year.income,60123);
  assert.equal(year.expense,9000);
  assert.equal(year.rows.length,12);
  assert.equal(year.rows[0].available,15000);
  assert.equal(year.rows[1].available,11177);
  assert.equal(year.rows[2].available,null);
  assert.equal(year.rows[11].spent,500);
  for (const row of year.rows) {
    const views=await listBudgetViews(row.month,1);
    assert.equal(row.available, views.find(b=>b.category_id===null)?.available ?? null);
  }
  const other=await annualOverview(2,'2024');
  assert.equal(other.limit,null);
  assert.equal(other.expense,300);
  assert.equal(other.income,105);
  assert.equal((await annualOverview(1,'2025')).limit,null);
  await saveAnnualLimit(1,'2024',null);
  assert.equal((await annualOverview(1,'2024')).limit,null);
  await assert.rejects(copyMonthBudgets('2024-01','2024-01'));
  await assert.rejects(copyMonthBudgets('2024-01','2024-13'));
  assert.equal(await copyMonthBudgets('2024-01','2024-02'),1);
  assert.equal(await copyMonthBudgets('2024-01','2024-02'),0);
  assert.deepEqual((await listBudgets('2024-02')).map(b=>[b.amount,b.rollover]),[[8777,1],[123,1],[7000,1]]);
  assert.equal(await copyMonthBudgets('2024-01','2025-03'),3);
  assert.equal(await copyMonthBudgets('2024-03','2025-03'),0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Annual OK. 12 months, ledger and year isolation, cross-year carry, leap day, hidden transfers and pending, safe budget copy.');
}
test().catch(e=>{ console.error(e); process.exitCode=1; });

