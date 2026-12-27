import type { CategoryBucket } from '../repo/transactions';
import { chartColors } from '../theme/tokens';

// 子分类常会继承相同的颜色。优先保留自选色，重复时从图表色板依次补齐。
export function colorize(rows: CategoryBucket[], parentId?: number) {
  const used = new Set<string>();
  let last = '';
  return rows.map((row, i) => {
    const candidates = chartColors.map((_, j) => chartColors[(i + j) % chartColors.length]);
    const color = [row.color, ...candidates].find(c => c && !used.has(c.toLowerCase()))
      ?? candidates.find(c => c !== last && c !== rows[0]?.color) ?? candidates[0];
    used.add(color.toLowerCase());
    last = color;
    return {
      ...row, color, key: String(row.category_id ?? 'none'),
      name: row.category_id === parentId ? '直接记在本级' : row.name,
      hint: row.has_children ? '查看子分类构成' : '查看账单明细',
    };
  });
}

