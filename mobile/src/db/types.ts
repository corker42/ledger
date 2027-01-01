// 领域类型定义
// 金额一律以「分」为单位的整数存储，避免浮点误差。

export type TxType = 'expense' | 'income' | 'transfer';
export type TxStatus = 'done' | 'pending';
export type AccountType =
  | 'cash'
  | 'bank'
  | 'alipay'
  | 'wechat'
  | 'credit'
  | 'investment'
  | 'other';

export interface Ledger {
  id: number;
  name: string;
  icon: string;
  color: string;
  is_default: number;
  sort_order: number;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  type: 'expense' | 'income';
  parent_id: number | null;
  icon: string;
  color: string;
  sort_order: number;
  is_system: number;
  created_at: string;
}

/** 带子分类的树形节点 */
export interface CategoryNode extends Category {
  children: CategoryNode[];
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  icon: string;
  color: string;
  initial_balance: number; // 分
  include_networth: number;
  sort_order: number;
  is_hidden: number;
  created_at: string;
}

/** 账户 + 计算出的当前余额 */
export interface AccountWithBalance extends Account {
  balance: number; // 分
}

export interface Transaction {
  id: number;
  type: TxType;
  amount: number; // 分
  credited?: number | null; // 充值到账额。amount 始终是实付分。
  fx_json?: string | null; // 外币原额、实际采用的汇率及可选报价时间
  category_id: number | null;
  account_id: number | null;
  to_account_id: number | null;
  ledger_id: number;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:mm
  note: string;
  status: TxStatus;
  tags: string; // JSON string[]
  /** JSON string[]：附件文件名（真实文件在沙盒 attachments/ 目录） */
  attachments: string;
  place?: string;
  import_ref?: string | null;
  recurring_id: number | null;
  created_at: string;
  updated_at: string;
}

/** 列表/详情展示用：交易 + 关联引用 */
export interface TxView extends Transaction {
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  parent_category_id: number | null;
  parent_category_name: string | null;
  root_category_id: number | null;
  root_category_name: string | null;
  account_name: string | null;
  account_icon: string | null;
  to_account_name: string | null;
  ledger_name: string | null;
}

export interface Budget {
  id: number;
  month: string; // YYYY-MM
  category_id: number | null; // null = 总预算
  amount: number; // 分
  rollover: number;
  created_at: string;
}

export interface BudgetView extends Budget {
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  spent: number; // 分
  available: number; // 含结转后的可用额度
}

export type GoalMode = 'flexible' | 'arbitrary' | 'random' | 'decreasing';

export interface Goal {
  id: number;
  name: string;
  target_amount: number; // 分
  deadline: string | null;
  icon: string;
  color: string;
  mode: GoalMode;
  status: 'active' | 'done' | 'archived';
  plan_params: string; // JSON：{startAmount, step, count}
  created_at: string;
}

export interface GoalView extends Goal {
  saved: number; // 分
  count: number;
  last_date: string | null;
}

export interface GoalContribution {
  id: number;
  goal_id: number;
  amount: number; // 分
  date: string;
  note: string;
  created_at: string;
}

export interface RecurringRule {
  id: number;
  title: string;
  type: TxType;
  amount: number; // 分
  category_id: number | null;
  account_id: number | null;
  to_account_id: number | null;
  ledger_id: number;
  note: string;
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  byday: string | null; // weekly 用，逗号分隔 0-6
  bymonthday: number | null; // monthly 用
  start_date: string;
  end_date: string | null;
  count_limit: number | null;
  generated_count: number;
  next_date: string;
  enabled: number;
  created_at: string;
}

export interface RecurringRuleView extends RecurringRule {
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  account_name: string | null;
}

/** 汇总统计 */
export interface PeriodSummary {
  income: number;
  expense: number;
  net: number;
  txCount: number;
}

export interface CategoryStat {
  category_id: number | null;
  name: string;
  icon: string;
  color: string;
  parent_id: number | null;
  amount: number;
  count: number;
  ratio: number;
}

export interface DailyStat {
  date: string;
  income: number;
  expense: number;
}

export interface TagStat {
  tag: string;
  amount: number;
  count: number;
}

/** 交易筛选条件 */
export interface TxFilter {
  onlyTopUps?: boolean;
  excludeTopUps?: boolean;
  keyword?: string;
  type?: TxType | 'all';
  categoryId?: number | null;
  includeChildren?: boolean;
  accountId?: number | null;
  ledgerId?: number | null;
  status?: TxStatus | 'all';
  tag?: string | null;
  minAmount?: number | null; // 分
  maxAmount?: number | null; // 分
  startDate?: string | null;
  endDate?: string | null;
  limit?: number;
  offset?: number;
}
