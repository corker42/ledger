import type { Category } from '../db/types';

/** 点击直接选中真实分类。重命名或删除后从现有分类补位，不写入固定分类 ID。 */
export function quickExpenses(categories: Category[]) {
  const parents = new Set(categories.map(c => c.parent_id));
  const leaves = categories.filter(c => c.type === 'expense' && !parents.has(c.id));
  const picks = ['午餐', '饮料', '礼物', '打车', '电影演出']
    .map(name => categories.find(c => c.type === 'expense' && c.name === name && c.parent_id != null) ?? leaves.find(c => c.name === name))
    .filter((c): c is Category => !!c);
  return [...picks, ...leaves.filter(c => !picks.includes(c))].slice(0, 5);
}

/** 同一账本每天至多点亮一盏灯，排除未来日期。 */
export function litDates(recorded: string[], reviewed: string, month: string, today: string) {
  return [...new Set([...recorded, ...reviewed.split(',')])]
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d.slice(0, 7) === month && d <= today)
    .sort();
}
