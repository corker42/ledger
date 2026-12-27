// 分类仓库：三级分类树、增删改、删除时的三种迁移策略
import { getDb } from '../db';
import type { Category, CategoryNode } from '../db/types';

export async function listCategories(type?: 'expense' | 'income'): Promise<Category[]> {
  const db = await getDb();
  const sql = type
    ? 'SELECT * FROM categories WHERE type = ? ORDER BY parent_id IS NOT NULL, sort_order, id'
    : 'SELECT * FROM categories ORDER BY type, parent_id IS NOT NULL, sort_order, id';
  return db.getAllAsync<Category>(sql, type ? [type] : []);
}

/** 按 ID 连树，排序与 listCategories 一致 */
export async function listCategoryTree(type: 'expense' | 'income'): Promise<CategoryNode[]> {
  const all = await listCategories(type);
  const nodes = new Map<number, CategoryNode>(all.map(c => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];
  for (const c of nodes.values()) {
    if (c.parent_id == null) roots.push(c);
    else nodes.get(c.parent_id)?.children.push(c);
  }
  return roots;
}

export async function getCategory(id: number): Promise<Category | null> {
  const db = await getDb();
  return db.getFirstAsync<Category>('SELECT * FROM categories WHERE id = ?', [id]);
}

export interface CategoryInput {
  name: string;
  type: 'expense' | 'income';
  parent_id?: number | null;
  icon?: string;
  color?: string;
}

function branch(all: Category[], id: number) {
  const nodes = new Set([id]);
  let level = [id];
  let height = 0;
  while (level.length) {
    const parents = new Set(level);
    level = all.filter(c => c.parent_id != null && parents.has(c.parent_id) && !nodes.has(c.id)).map(c => c.id);
    level.forEach(child => nodes.add(child));
    height++;
  }
  return { nodes, height };
}

function validate(all: Category[], name: string, type: Category['type'], parent: number | null, id?: number) {
  if (!name) throw new Error('请填写分类名称');
  if (all.some(c => c.id !== id && c.type === type && c.parent_id === parent &&
    c.name.trim().toLowerCase() === name.toLowerCase())) throw new Error('这一层已有同名分类');
  const subtree = id == null ? { nodes: new Set<number>(), height: 1 } : branch(all, id);
  let depth = subtree.height;
  let cursor = parent;
  while (cursor != null) {
    const node = all.find(c => c.id === cursor);
    if (!node || node.type !== type || subtree.nodes.has(cursor)) throw new Error('上级分类无效');
    if (++depth > 3) throw new Error('最多可设三级分类');
    cursor = node.parent_id;
  }
}

export async function createCategory(input: CategoryInput): Promise<number> {
  const db = await getDb();
  const parent = input.parent_id ?? null;
  const all = await listCategories(input.type);
  const name = input.name.trim();
  validate(all, name, input.type, parent);
  const rank = all.reduce((last, c) => c.parent_id === parent ? Math.max(last, c.sort_order) : last, -1) + 1;
  const result = await db.runAsync(
    `INSERT INTO categories (name, type, parent_id, icon, color, sort_order, is_system)
     VALUES (?,?,?,?,?,?,0)`,
    name, input.type, parent, input.icon ?? 'pricetag', input.color ?? '#8B95A5', rank,
  );
  return result.lastInsertRowId;
}

export async function updateCategory(
  id: number,
  patch: Partial<Pick<Category, 'name' | 'icon' | 'color' | 'sort_order' | 'parent_id'>>,
): Promise<void> {
  const db = await getDb();
  const old = await getCategory(id);
  if (!old) throw new Error('分类已被移除');
  const next = { ...old, ...patch, name: (patch.name ?? old.name).trim() };
  if (old.name !== next.name || old.parent_id !== next.parent_id) {
    validate(await listCategories(old.type), next.name, old.type, next.parent_id, id);
  }
  await db.runAsync(
    'UPDATE categories SET name=?, icon=?, color=?, sort_order=?, parent_id=? WHERE id=?',
    next.name, next.icon, next.color, next.sort_order, next.parent_id, id,
  );
}

/** 迁移时保留交易及周期规则，提升时只移动直属子项。失去目标的预算由外键清除。 */
export async function deleteCategory(
  id: number,
  strategy: 'cascade' | 'migrate' | 'reparent' = 'cascade',
  targetId?: number,
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const all = await listCategories();
    const current = all.find(c => c.id === id);
    if (!current) throw new Error('分类已被移除');
    if (strategy === 'migrate') {
      const { nodes } = branch(all, id);
      const target = all.find(c => c.id === targetId);
      if (!target || target.type !== current.type || nodes.has(target.id)) throw new Error('请选择其他同类型的分类');
      const slots = [...nodes].map(() => '?').join(',');
      for (const table of ['transactions', 'recurring_rules', 'entry_templates']) {
        await db.runAsync(
          `UPDATE ${table} SET category_id = ? WHERE category_id IN (${slots})`,
          [target.id, ...nodes],
        );
      }
      await db.runAsync(
        `UPDATE bill_plans SET category_id=?, revision=revision+1 WHERE category_id IN (${slots})`,
        [target.id, ...nodes],
      );
    } else if (strategy === 'reparent') {
      const remaining = all.filter(c => c.id !== id);
      for (const c of all.filter(c => c.parent_id === id)) {
        validate(remaining, c.name, c.type, current.parent_id, c.id);
      }
      await db.runAsync('UPDATE categories SET parent_id = ? WHERE parent_id = ?', [current.parent_id, id]);
    }
    // categories.parent_id / budgets 使用 CASCADE，交易与周期规则使用 SET NULL。
    await db.runAsync('DELETE FROM categories WHERE id = ?', [id]);
  });
}

export async function countTransactionsInCategory(id: number): Promise<number> {
  const db = await getDb();
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    `WITH RECURSIVE subtree(id) AS (
       SELECT id FROM categories WHERE id = ?
       UNION SELECT c.id FROM categories c JOIN subtree s ON c.parent_id = s.id
     ) SELECT COUNT(*) AS cnt FROM transactions WHERE category_id IN (SELECT id FROM subtree)`,
    [id],
  )) ?? { cnt: 0 };
  return cnt;
}

/** 调整排序：把 id 移到 targetIndex 之前 */
export async function reorderCategories(orderedIds: number[]): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.runAsync('UPDATE categories SET sort_order = ? WHERE id = ?', [i, orderedIds[i]]);
    }
  });
}
