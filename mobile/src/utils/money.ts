// Exact decimal input. Keep grouping and currency symbols out of editable fields.
export const MAX_CENTS = 9_999_999_999_999;

export function parseCents(input: string): number | null {
  const value = input.normalize('NFKC').trim();
  const match = /^(?:(\d{1,11})(?:\.(\d{0,2}))?|\.(\d{1,2}))$/.exec(value);
  if (!match) return null;
  const cents = Number((match[1] || '0') + (match[2] ?? match[3] ?? '').padEnd(2,'0'));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

export function decimal(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw RangeError('请输入有效金额');
  const digits = String(cents).padStart(3,'0');
  return digits.slice(0,-2) + '.' + digits.slice(-2);
}

export function topUpMath(credited: number, paid: number) {
  if (![credited,paid].every(n=>Number.isSafeInteger(n) && n>0 && n<=MAX_CENTS) || paid>credited) return null;
  const saved = credited-paid;
  const rate = Number((BigInt(saved)*BigInt(10000)+BigInt(credited)/BigInt(2))/BigInt(credited));
  return {credited, paid, saved, discount: decimal(rate).replace(/\.?0+$/,'')+'%'};
}

export function sumCents<T>(rows: readonly T[], amount: (row:T)=>number) {
  let total = 0;
  for(const row of rows) {
    const value = amount(row);
    const next = total + value;
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(next)) throw RangeError('金额超出可精确计算的范围');
    total = next;
  }
  return total;
}
