// 数据库迁移。PRAGMA user_version 记录当前版本，每次启动按序补齐。

export const SCHEMA_VERSION = 8;

export interface Migration {
  version: number;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS ledgers (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        icon        TEXT    NOT NULL DEFAULT 'book',
        color       TEXT    NOT NULL DEFAULT '#2F6BFF',
        is_default  INTEGER NOT NULL DEFAULT 0,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,

      `CREATE TABLE IF NOT EXISTS categories (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        type        TEXT    NOT NULL CHECK (type IN ('expense','income')),
        parent_id   INTEGER REFERENCES categories(id) ON DELETE CASCADE,
        icon        TEXT    NOT NULL DEFAULT 'pricetag',
        color       TEXT    NOT NULL DEFAULT '#8B95A5',
        sort_order  INTEGER NOT NULL DEFAULT 0,
        is_system   INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX IF NOT EXISTS idx_categories_type   ON categories(type, sort_order)`,
      `CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories(parent_id)`,

      `CREATE TABLE IF NOT EXISTS accounts (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        name              TEXT    NOT NULL,
        type              TEXT    NOT NULL DEFAULT 'other',
        icon              TEXT    NOT NULL DEFAULT 'wallet',
        color             TEXT    NOT NULL DEFAULT '#8B95A5',
        initial_balance   INTEGER NOT NULL DEFAULT 0,
        include_networth  INTEGER NOT NULL DEFAULT 1,
        sort_order        INTEGER NOT NULL DEFAULT 0,
        is_hidden         INTEGER NOT NULL DEFAULT 0,
        created_at        TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,

      `CREATE TABLE IF NOT EXISTS transactions (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        type           TEXT    NOT NULL CHECK (type IN ('expense','income','transfer')),
        amount         INTEGER NOT NULL CHECK (amount >= 0),
        category_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        account_id     INTEGER REFERENCES accounts(id)   ON DELETE SET NULL,
        to_account_id  INTEGER REFERENCES accounts(id)   ON DELETE SET NULL,
        ledger_id      INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
        date           TEXT    NOT NULL,
        time           TEXT,
        note           TEXT    NOT NULL DEFAULT '',
        status         TEXT    NOT NULL DEFAULT 'done' CHECK (status IN ('done','pending')),
        tags           TEXT    NOT NULL DEFAULT '[]',
        recurring_id   INTEGER,
        created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
        updated_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX IF NOT EXISTS idx_tx_date     ON transactions(date DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_ledger   ON transactions(ledger_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_account  ON transactions(account_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_toacc    ON transactions(to_account_id)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_status   ON transactions(status)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_recurring ON transactions(recurring_id)`,

      `CREATE TABLE IF NOT EXISTS budgets (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        month       TEXT    NOT NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
        amount      INTEGER NOT NULL CHECK (amount >= 0),
        rollover    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_unique
         ON budgets(month, IFNULL(category_id, 0))`,

      `CREATE TABLE IF NOT EXISTS goals (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT    NOT NULL,
        target_amount INTEGER NOT NULL CHECK (target_amount > 0),
        deadline      TEXT,
        icon          TEXT    NOT NULL DEFAULT 'flag',
        color         TEXT    NOT NULL DEFAULT '#2F6BFF',
        mode          TEXT    NOT NULL DEFAULT 'flexible',
        status        TEXT    NOT NULL DEFAULT 'active',
        plan_params   TEXT    NOT NULL DEFAULT '{}',
        created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,

      `CREATE TABLE IF NOT EXISTS goal_contributions (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        goal_id    INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
        amount     INTEGER NOT NULL CHECK (amount > 0),
        date       TEXT    NOT NULL,
        note       TEXT    NOT NULL DEFAULT '',
        created_at TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX IF NOT EXISTS idx_contrib_goal ON goal_contributions(goal_id, date DESC)`,

      `CREATE TABLE IF NOT EXISTS recurring_rules (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        title           TEXT    NOT NULL DEFAULT '',
        type            TEXT    NOT NULL CHECK (type IN ('expense','income','transfer')),
        amount          INTEGER NOT NULL CHECK (amount >= 0),
        category_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        account_id      INTEGER REFERENCES accounts(id)   ON DELETE SET NULL,
        to_account_id   INTEGER REFERENCES accounts(id)   ON DELETE SET NULL,
        ledger_id       INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
        note            TEXT    NOT NULL DEFAULT '',
        freq            TEXT    NOT NULL CHECK (freq IN ('daily','weekly','monthly','yearly')),
        interval        INTEGER NOT NULL DEFAULT 1,
        byday           TEXT,
        bymonthday      INTEGER,
        start_date      TEXT    NOT NULL,
        end_date        TEXT,
        count_limit     INTEGER,
        generated_count INTEGER NOT NULL DEFAULT 0,
        next_date       TEXT    NOT NULL,
        enabled         INTEGER NOT NULL DEFAULT 1,
        created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_rules(enabled, next_date)`,

      `CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    ],
  },
  {
    // v2：账单附件（照片）+ 性能索引
    version: 2,
    statements: [
      // 附件以 JSON 数组存相对文件名，例如 ["a1b2c3.jpg","d4e5f6.jpg"]。
      // 真实文件放在应用沙盒 attachments/ 目录下，导出/备份时一并打包。
      `ALTER TABLE transactions ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]'`,

      // 列表页按账本+日期倒序翻页，这是最热的查询路径。
      // 复合索引让 SQLite 直接走索引有序扫描，省掉一次临时排序。
      `CREATE INDEX IF NOT EXISTS idx_tx_ledger_date_id
         ON transactions(ledger_id, date DESC, id DESC)`,

      // 账户余额是每次列表/资产页都要算的子查询，按账户聚合。
      `CREATE INDEX IF NOT EXISTS idx_tx_account_status_type
         ON transactions(account_id, status, type)`,
      `CREATE INDEX IF NOT EXISTS idx_tx_toacc_status
         ON transactions(to_account_id, status)`,

      // 报表按分类聚合
      `CREATE INDEX IF NOT EXISTS idx_tx_ledger_type_date
         ON transactions(ledger_id, type, date)`,

      // 待确认列表
      `CREATE INDEX IF NOT EXISTS idx_tx_pending
         ON transactions(status, ledger_id, date DESC)`,
    ],
  },
  {
    version: 3,
    statements: [
      `ALTER TABLE transactions ADD COLUMN place TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE transactions ADD COLUMN import_ref TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_unique_bill ON transactions(ledger_id, import_ref) WHERE import_ref IS NOT NULL`,
      `CREATE INDEX IF NOT EXISTS idx_tx_recent ON transactions(ledger_id,date DESC,time DESC,id DESC)`,
    ],
  },
  {
    version: 4,
    statements: [
      // 每个账本只留最近一次实际新增流水的批次。令牌防止旧确认框误撤销下一批。
      `CREATE TABLE latest_imports (
        ledger_id  INTEGER PRIMARY KEY REFERENCES ledgers(id) ON DELETE CASCADE,
        token      TEXT NOT NULL DEFAULT (hex(randomblob(16))),
        source     TEXT NOT NULL,
        imported   INTEGER NOT NULL CHECK (imported > 0),
        created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
      )`,
      `CREATE TABLE import_undo_rows (
        tx_id      INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
        ledger_id  INTEGER NOT NULL REFERENCES latest_imports(ledger_id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_undo_ledger ON import_undo_rows(ledger_id)`,
      // 同秒改动、改分类、换账本、补附件等均永久取消这条流水的批量撤销资格。
      `CREATE TRIGGER keep_edited_import AFTER UPDATE ON transactions
         BEGIN DELETE FROM import_undo_rows WHERE tx_id = OLD.id; END`,
    ],
  },
  {
    version: 5,
    statements: [
      // 两条复合外键共享账本。只移动一笔会失败，整本合并时随双方一起迁移。
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_id_ledger ON transactions(id, ledger_id)`,
      `CREATE TABLE settlement_links (
        income_id INTEGER PRIMARY KEY,
        expense_id INTEGER NOT NULL,
        ledger_id INTEGER NOT NULL,
        FOREIGN KEY (expense_id, ledger_id) REFERENCES transactions(id, ledger_id)
          ON DELETE CASCADE ON UPDATE CASCADE,
        FOREIGN KEY (income_id, ledger_id) REFERENCES transactions(id, ledger_id)
          ON DELETE CASCADE ON UPDATE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_settlement_expense ON settlement_links(expense_id)`,
      // 每笔收入只能整笔关联一次。逐行校验，批量操作也不能超额。
      `CREATE TRIGGER validate_settlement BEFORE INSERT ON settlement_links
       WHEN NOT EXISTS (
         SELECT 1 FROM transactions e JOIN transactions i ON i.ledger_id = e.ledger_id
         WHERE e.id = NEW.expense_id AND i.id = NEW.income_id AND e.ledger_id = NEW.ledger_id
           AND e.type = 'expense' AND i.type = 'income' AND e.status = 'done' AND i.status = 'done'
           AND i.amount > 0 AND i.amount <= e.amount - COALESCE((
             SELECT SUM(t.amount) FROM settlement_links s JOIN transactions t ON t.id = s.income_id
             WHERE s.expense_id = e.id
           ), 0)
       )
       BEGIN SELECT RAISE(ABORT, 'invalid_settlement'); END`,
      `CREATE TRIGGER keep_settled_import AFTER INSERT ON settlement_links
       BEGIN DELETE FROM import_undo_rows WHERE tx_id IN (NEW.expense_id, NEW.income_id); END`,
      // 允许编辑备注、凭证及有效金额。更改收支类型、改为待确认或造成回款超额时阻止写入。
      `CREATE TRIGGER validate_settled_edit AFTER UPDATE OF type, status, amount ON transactions
       WHEN (NEW.type <> OLD.type OR NEW.status <> OLD.status OR NEW.amount <> OLD.amount)
         AND EXISTS (
           SELECT 1 FROM settlement_links s JOIN transactions e ON e.id = s.expense_id
           WHERE (s.expense_id = NEW.id OR s.income_id = NEW.id)
             AND (NEW.type <> OLD.type OR NEW.status <> 'done' OR NEW.amount <= 0
               OR e.amount < (
                 SELECT SUM(i.amount) FROM settlement_links other
                 JOIN transactions i ON i.id = other.income_id WHERE other.expense_id = e.id
               ))
         )
       BEGIN SELECT RAISE(ABORT, 'invalid_settlement_edit'); END`,
    ],
  },
  { version: 6, statements: [seedFruitSql()] },
  { version: 7, statements: [
    `CREATE TABLE entry_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ledger_id INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
      name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('expense','income','transfer')),
      amount INTEGER NOT NULL CHECK(amount>=0), category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      to_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL, note TEXT NOT NULL DEFAULT ''
    )`,
  `CREATE TABLE bill_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ledger_id INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('installment','subscription','loan')),
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    fee INTEGER NOT NULL DEFAULT 0 CHECK(fee >= 0),
    periods INTEGER NOT NULL,
    cycle INTEGER NOT NULL CHECK(cycle IN (1,3,12)),
    start_date TEXT NOT NULL,
    account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    other_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    lend INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 0,
    UNIQUE(id, ledger_id)
  )`,
  `CREATE INDEX idx_bill_plans_ledger ON bill_plans(ledger_id, kind, archived)`,
  `CREATE TABLE bill_plan_entries (
    plan_id INTEGER NOT NULL,
    ledger_id INTEGER NOT NULL,
    seq INTEGER NOT NULL CHECK(seq >= 0),
    tx_id INTEGER PRIMARY KEY,
    UNIQUE(plan_id, seq),
    FOREIGN KEY(plan_id, ledger_id) REFERENCES bill_plans(id, ledger_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY(tx_id, ledger_id) REFERENCES transactions(id, ledger_id) ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TRIGGER plan_entry_remove AFTER DELETE ON bill_plan_entries
    BEGIN UPDATE bill_plans SET revision = revision + 1 WHERE id = OLD.plan_id; END`,
  `CREATE INDEX idx_plan_counter ON bill_plans(other_id) WHERE other_id IS NOT NULL`,
  `CREATE TRIGGER loan_counter_insert BEFORE INSERT ON transactions
    WHEN EXISTS (SELECT 1 FROM bill_plans WHERE other_id IN (NEW.account_id,NEW.to_account_id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER loan_counter_change BEFORE UPDATE OF account_id,to_account_id ON transactions
    WHEN EXISTS (SELECT 1 FROM bill_plans p WHERE p.other_id IN (NEW.account_id,NEW.to_account_id)
       AND NOT EXISTS (SELECT 1 FROM bill_plan_entries e WHERE e.tx_id=OLD.id AND e.plan_id=p.id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER loan_rule_insert BEFORE INSERT ON recurring_rules
    WHEN EXISTS (SELECT 1 FROM bill_plans WHERE other_id IN (NEW.account_id,NEW.to_account_id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER loan_rule_change BEFORE UPDATE OF account_id,to_account_id ON recurring_rules
    WHEN EXISTS (SELECT 1 FROM bill_plans WHERE other_id IN (NEW.account_id,NEW.to_account_id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER loan_template_insert BEFORE INSERT ON entry_templates
    WHEN EXISTS (SELECT 1 FROM bill_plans WHERE other_id IN (NEW.account_id,NEW.to_account_id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER loan_template_change BEFORE UPDATE OF account_id,to_account_id ON entry_templates
    WHEN EXISTS (SELECT 1 FROM bill_plans WHERE other_id IN (NEW.account_id,NEW.to_account_id))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TRIGGER plan_entry_edit BEFORE UPDATE OF type,status,amount,account_id,to_account_id,date ON transactions
    WHEN EXISTS (SELECT 1 FROM bill_plan_entries link JOIN bill_plans p ON p.id=link.plan_id
      WHERE link.tx_id=OLD.id AND (NEW.type<>OLD.type OR NEW.status<>OLD.status OR NEW.amount<=0
        OR (p.kind <> 'subscription' AND NEW.amount<>OLD.amount)
        OR (p.kind='loan' AND (NEW.date<>OLD.date OR (OLD.to_account_id IS NOT NULL AND
          (NEW.account_id IS NOT OLD.account_id OR NEW.to_account_id IS NOT OLD.to_account_id))))))
    BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  `CREATE TABLE holdings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('stock', 'fund')),
    units INTEGER NOT NULL CHECK (units>0),
    cost INTEGER NOT NULL CHECK (cost>=0),
    market INTEGER NOT NULL CHECK (market>=0),
    revision INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    as_of TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX idx_active_holding ON holdings(account_id, kind, name COLLATE NOCASE) WHERE archived=0`,
  `CREATE TABLE account_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    holding_id INTEGER REFERENCES holdings(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    note TEXT NOT NULL,
    date TEXT NOT NULL
  )`,
  `CREATE INDEX idx_account_events ON account_events(account_id, date, id)`,
  `CREATE INDEX idx_holding_events ON account_events(holding_id)`,
  `CREATE TRIGGER keep_investment BEFORE UPDATE OF type ON accounts
   WHEN NEW.type <> 'investment' AND EXISTS(SELECT 1 FROM holdings WHERE account_id=OLD.id)
   BEGIN SELECT RAISE(ABORT,'holding_account'); END`,
  `CREATE TABLE expense_claims (
    expense_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('refund','reimburse','aa')),
    target INTEGER NOT NULL CHECK (typeof(target) = 'integer' AND target > 0),
    memo TEXT NOT NULL DEFAULT '',
    submitted INTEGER NOT NULL CHECK (submitted IN (0,1)),
    token TEXT NOT NULL DEFAULT (hex(randomblob(16)))
  )`,
  `CREATE VIEW claim_receipts AS
    SELECT s.expense_id, SUM(i.amount) AS received
      FROM settlement_links s JOIN transactions i ON i.id=s.income_id
     GROUP BY s.expense_id`,
  `CREATE TRIGGER validate_claim BEFORE INSERT ON expense_claims
    WHEN NOT EXISTS (
      SELECT 1 FROM transactions e LEFT JOIN claim_receipts r ON r.expense_id=e.id
       WHERE e.id=NEW.expense_id AND e.type='expense' AND e.status='done'
         AND NEW.target BETWEEN COALESCE(r.received,0) AND e.amount
         AND (NEW.submitted=1 OR r.received IS NULL)
    ) BEGIN SELECT RAISE(ABORT,'invalid_claim'); END`,
  `CREATE TRIGGER validate_claim_update BEFORE UPDATE ON expense_claims
    WHEN NEW.expense_id <> OLD.expense_id OR NOT EXISTS (
      SELECT 1 FROM transactions e LEFT JOIN claim_receipts r ON r.expense_id=e.id
       WHERE e.id=NEW.expense_id AND e.type='expense' AND e.status='done'
         AND NEW.target BETWEEN COALESCE(r.received,0) AND e.amount
         AND (NEW.submitted=1 OR r.received IS NULL)
    ) BEGIN SELECT RAISE(ABORT,'invalid_claim'); END`,
  `CREATE TRIGGER retain_claim_import AFTER INSERT ON expense_claims
    BEGIN DELETE FROM import_undo_rows WHERE tx_id=NEW.expense_id; END`,
  `CREATE TRIGGER limit_claim_collection AFTER INSERT ON settlement_links
    WHEN EXISTS (
      SELECT 1 FROM expense_claims c WHERE c.expense_id=NEW.expense_id
       AND (c.submitted=0 OR c.target < (
         SELECT SUM(i.amount) FROM settlement_links s JOIN transactions i ON i.id=s.income_id
          WHERE s.expense_id=NEW.expense_id))
    ) BEGIN SELECT RAISE(ABORT,'invalid_claim'); END`,
  `CREATE TRIGGER limit_claim_edit AFTER UPDATE OF amount,type,status ON transactions
    WHEN EXISTS (
      SELECT 1 FROM expense_claims c WHERE c.expense_id=NEW.id
       AND (NEW.type<>'expense' OR NEW.status<>'done' OR NEW.amount<c.target)
    ) OR EXISTS (
      SELECT 1 FROM settlement_links s JOIN expense_claims c ON c.expense_id=s.expense_id
       WHERE s.income_id=NEW.id AND c.target < (
         SELECT SUM(i.amount) FROM settlement_links x JOIN transactions i ON i.id=x.income_id
          WHERE x.expense_id=s.expense_id)
    ) BEGIN SELECT RAISE(ABORT,'invalid_settlement_edit'); END`,
    `CREATE TABLE annual_limits(
 ledger_id INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
 year TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0 AND typeof(amount)='integer'),
 PRIMARY KEY(ledger_id,year))`,
    `CREATE TABLE wishes(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 ledger_id INTEGER NOT NULL REFERENCES ledgers(id) ON DELETE CASCADE,
 title TEXT NOT NULL, expected INTEGER NOT NULL CHECK(expected>0 AND typeof(expected)='integer'),
 tx_id INTEGER UNIQUE REFERENCES transactions(id) ON DELETE SET NULL,
 goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT (date('now','localtime')))`,
    `CREATE INDEX idx_wishes_ledger ON wishes(ledger_id,tx_id)`,
    `CREATE TRIGGER unbind_wish AFTER UPDATE OF type,ledger_id,status ON transactions
 WHEN NEW.type<>'expense' OR NEW.status<>'done' OR NEW.ledger_id<>OLD.ledger_id
 BEGIN UPDATE wishes SET tx_id=NULL WHERE tx_id=OLD.id AND (NEW.ledger_id<>ledger_id OR NEW.type<>'expense' OR NEW.status<>'done'); END`,
    `CREATE TRIGGER check_purchase BEFORE UPDATE OF tx_id ON wishes
 WHEN NEW.tx_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id=NEW.tx_id AND t.type='expense' AND t.status='done' AND t.ledger_id=NEW.ledger_id)
 BEGIN SELECT RAISE(ABORT,'invalid_purchase'); END`,
    `CREATE TRIGGER retain_purchase AFTER UPDATE OF tx_id ON wishes WHEN NEW.tx_id IS NOT NULL
 BEGIN DELETE FROM import_undo_rows WHERE tx_id=NEW.tx_id; END`,
  ] },
  // 普通转账继续使用同一个金额。充值只在转入侧使用到账额，差额不生成收入。
  { version: 8, statements: [
    // The previous daily app was Chinese-only. New installations still follow the device.
    `INSERT OR IGNORE INTO settings(key,value) SELECT 'language','zh' WHERE EXISTS (SELECT 1 FROM ledgers)`,
    `ALTER TABLE transactions ADD COLUMN credited INTEGER
       CHECK (credited IS NULL OR (type='transfer' AND category_id IS NULL
         AND account_id IS NOT NULL AND to_account_id IS NOT NULL AND account_id<>to_account_id
         AND typeof(amount)='integer' AND amount>0 AND typeof(credited)='integer'
         AND credited BETWEEN amount AND 9999999999999))`,
    `ALTER TABLE transactions ADD COLUMN fx_json TEXT
       CHECK (fx_json IS NULL OR (credited IS NULL AND typeof(fx_json)='text'
         AND length(fx_json) BETWEEN 2 AND 512 AND amount>0))`,
    `ALTER TABLE entry_templates ADD COLUMN credited INTEGER
       CHECK (credited IS NULL OR (type='transfer' AND typeof(credited)='integer'
         AND credited>0 AND credited>=amount))`,
    `CREATE INDEX idx_topups ON transactions(ledger_id,date,id) WHERE credited IS NOT NULL`,
    `CREATE TRIGGER protect_plan_amounts BEFORE UPDATE OF credited,fx_json ON transactions
       WHEN (NEW.credited IS NOT NULL OR NEW.fx_json IS NOT NULL)
         AND EXISTS (SELECT 1 FROM bill_plan_entries WHERE tx_id=OLD.id)
       BEGIN SELECT RAISE(ABORT,'linked_plan_edit'); END`,
  ] },
];

// 新装在基础分类播种后执行。升级只为保留原名的内置「餐饮 › 水果」补齐细分，不改历史账单。
export function seedFruitSql() {
  return `INSERT INTO categories (name, type, parent_id, icon, color, sort_order, is_system)
    SELECT f.name, c.type, c.id, 'tz-fruit-' || f.mark, c.color, f.pos, 1
    FROM categories c JOIN categories p ON p.id = c.parent_id
    CROSS JOIN (
      SELECT '苹果' AS name, 'apple' AS mark, 0 AS pos
      UNION ALL SELECT '香蕉','banana',1
      UNION ALL SELECT '橙子','orange',2
      UNION ALL SELECT '葡萄','grapes',3
      UNION ALL SELECT '草莓','strawberry',4
      UNION ALL SELECT '混合水果','mix',5
    ) f
    WHERE c.type = 'expense' AND c.name = '水果' AND c.is_system = 1
      AND p.parent_id IS NULL AND p.is_system = 1 AND p.name = '餐饮'
      AND NOT EXISTS (SELECT 1 FROM categories old WHERE old.parent_id = c.id AND old.name = f.name)`;
}
