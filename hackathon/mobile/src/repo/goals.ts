// 存钱罐仓库：目标 + 存入记录，支持四种存钱模式
import { getDb } from '../db';
import type { Goal, GoalContribution, GoalMode, GoalView } from '../db/types';
import { todayStr } from '../utils/format';

export interface GoalInput {
  name: string;
  target_amount: number; // 分
  deadline?: string | null;
  icon?: string;
  color?: string;
  mode?: GoalMode;
  plan_params?: Record<string, number>;
}

export async function listGoalViews(): Promise<GoalView[]> {
  const db = await getDb();
  return db.getAllAsync<GoalView>(
    `SELECT g.*,
            IFNULL((SELECT SUM(c.amount) FROM goal_contributions c WHERE c.goal_id = g.id), 0) AS saved,
            (SELECT COUNT(*) FROM goal_contributions c WHERE c.goal_id = g.id) AS count,
            (SELECT MAX(c.date) FROM goal_contributions c WHERE c.goal_id = g.id) AS last_date
     FROM goals g
     ORDER BY g.status = 'active' DESC, g.created_at DESC`,
  );
}

export async function getGoal(id: number): Promise<GoalView | null> {
  const db = await getDb();
  return db.getFirstAsync<GoalView>(
    `SELECT g.*,
            IFNULL((SELECT SUM(c.amount) FROM goal_contributions c WHERE c.goal_id = g.id), 0) AS saved,
            (SELECT COUNT(*) FROM goal_contributions c WHERE c.goal_id = g.id) AS count,
            (SELECT MAX(c.date) FROM goal_contributions c WHERE c.goal_id = g.id) AS last_date
     FROM goals g WHERE g.id = ?`,
    [id],
  );
}

export async function createGoal(input: GoalInput): Promise<number> {
  const db = await getDb();
  const res = await db.runAsync(
    `INSERT INTO goals (name, target_amount, deadline, icon, color, mode, plan_params)
     VALUES (?,?,?,?,?,?,?)`,
    input.name.trim(),
    input.target_amount,
    input.deadline ?? null,
    input.icon ?? 'flag',
    input.color ?? '#2F6BFF',
    input.mode ?? 'flexible',
    JSON.stringify(input.plan_params ?? {}),
  );
  return res.lastInsertRowId;
}

export async function updateGoal(
  id: number,
  patch: Partial<{
    name: string;
    target_amount: number;
    deadline: string | null;
    icon: string;
    color: string;
    mode: GoalMode;
    status: string;
    plan_params: Record<string, number>;
  }>,
): Promise<void> {
  const db = await getDb();
  const body: Record<string, unknown> = { ...patch };
  if (body.plan_params) body.plan_params = JSON.stringify(body.plan_params);
  const keys = Object.keys(body);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  await db.runAsync(`UPDATE goals SET ${sets} WHERE id = ?`, [
    ...keys.map((k) => body[k]),
    id,
  ] as never);
}

export async function deleteGoal(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM goals WHERE id = ?', [id]);
}

export async function listContributions(goalId: number, limit = 200): Promise<GoalContribution[]> {
  const db = await getDb();
  return db.getAllAsync<GoalContribution>(
    'SELECT * FROM goal_contributions WHERE goal_id = ? ORDER BY date DESC, id DESC LIMIT ?',
    [goalId, limit],
  );
}

export async function addContribution(
  goalId: number,
  amount: number,
  date: string = todayStr(),
  note = '',
): Promise<number> {
  const db = await getDb();
  const res = await db.runAsync(
    'INSERT INTO goal_contributions (goal_id, amount, date, note) VALUES (?,?,?,?)',
    [goalId, amount, date, note],
  );
  // 存满自动标记完成
  const goal = await getGoal(goalId);
  if (goal && goal.saved >= goal.target_amount && goal.status === 'active') {
    await db.runAsync(`UPDATE goals SET status = 'done' WHERE id = ?`, [goalId]);
  }
  return res.lastInsertRowId;
}

export async function deleteContribution(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM goal_contributions WHERE id = ?', [id]);
}

/* ---------------- 存钱计划 ---------------- */

export interface PlanParams {
  startAmount?: number; // 递减模式：首期金额（分）
  step?: number; // 递减模式：每期递减额（分）
  count?: number; // 期数
}

/** 递减模式：生成每期应存金额 */
export function decreasingAmounts(startAmount: number, step: number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(Math.max(0, startAmount - step * i));
  }
  return out;
}

/** 经典 52 周阶梯：第 1 周 52 元 → 第 52 周 1 元，合计 1378 元 */
export function fiftyTwoWeekPlan(): { amounts: number[]; total: number } {
  const amounts = Array.from({ length: 52 }, (_, i) => (52 - i) * 100);
  return { amounts, total: amounts.reduce((a, b) => a + b, 0) };
}

/**
 * 随机模式：把剩余金额随机切成 count 份。
 * 用「先均分再抖动」保证总和精确等于目标，且每份为整 100 分。
 */
export function randomSplit(total: number, count: number, rng: () => number = Math.random): number[] {
  if (count <= 0 || total <= 0) return [];
  const unit = 100; // 以元为单位抖动
  const units = Math.floor(total / unit);
  if (units < count) {
    // 金额太小，无法切分，退化为均分（允许 0）
    const base = Math.floor(total / count);
    const rest = total - base * count;
    return Array.from({ length: count }, (_, i) => base + (i === 0 ? rest : 0));
  }
  const base = Math.floor(units / count);
  let extra = units - base * count;
  const parts = Array.from({ length: count }, () => base);
  // 把余数随机分配
  while (extra > 0) {
    parts[Math.floor(rng() * count)] += 1;
    extra--;
  }
  // 随机抖动 ±30%，保持总和不变
  for (let i = 0; i < count; i++) {
    const delta = Math.floor(parts[i] * 0.3 * (rng() * 2 - 1));
    const j = Math.floor(rng() * count);
    if (i !== j && parts[i] - delta > 0 && parts[j] + delta > 0) {
      parts[i] -= delta;
      parts[j] += delta;
    }
  }
  return parts.map((p) => p * unit);
}

/** 解析 goals.plan_params */
export function parsePlanParams(goal: Goal): PlanParams {
  try {
    return JSON.parse(goal.plan_params || '{}') as PlanParams;
  } catch {
    return {};
  }
}
