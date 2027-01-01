/** Only the visual fill is clipped. The label and the exact amounts stay uncapped. */
export function lightLevel(value: number | null) {
  return value == null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(1, value));
}

export function lightPercent(used: number, limit: number) {
  if (limit <= 0) return '—';
  if (used <= 0) return '0%';
  const whole = Math.round((used / limit) * 100);
  if (whole === 0) return '<1%';
  if (used < limit && whole === 100) return '99%';
  if (used > limit && whole === 100) return '>100%';
  return whole + '%';
}

export function budgetLevel(spent: number, available: number, hidden: boolean) {
  if (hidden) return { ratio: null, percent: '••••', tone: 'neutral' } as const;
  if (available <= 0) {
    return spent > available
      ? { ratio: 1, percent: '—', tone: 'over' } as const
      : { ratio: 0, percent: '—', tone: 'full' } as const;
  }
  const ratio = spent / available;
  return {
    ratio, percent: lightPercent(spent, available),
    tone: spent > available ? 'over' : spent === available ? 'full' : ratio >= 0.8 ? 'near' : 'normal',
  } as const;
}
