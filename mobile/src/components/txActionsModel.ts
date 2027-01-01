import type { TxView } from '../db/types';
import { yuanToCents } from '../utils/format';
import type { AddTxPreset } from './AddTransactionSheet';

export const TRAY_WIDTH = 208;

export function shouldDragTray(dx: number, dy: number, open: boolean) {
  return (open || dx < 0) && Math.abs(dx) > 10 && Math.abs(dx) > 1.65 * Math.abs(dy);
}

export function shouldOpenTray(dx: number, vx: number, open: boolean) {
  if (Math.abs(vx) > 0.48 && Math.abs(dx) > 24) return vx < 0;
  return open ? dx < TRAY_WIDTH * 0.36 : dx < -TRAY_WIDTH * 0.36;
}

export function parseTxAmount(text: string): number | null {
  const amount = text.trim();
  if (!/^(?:\d{1,11}(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount)) return null;
  return yuanToCents(amount) || null;
}

export function enterAmountKey(text: string, key: string): string {
  if (key === 'del') return text.slice(0, -1);
  if (!/^[0-9.]$/.test(key)) return text;
  const candidate = (text === '' && key === '.' ? '0.' : text + key).replace(/^0+(?=\d)/, '');
  return /^\d{1,11}(?:\.\d{0,2})?$/.test(candidate) ? candidate : text;
}

export function txTags(raw: string): string[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(t => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export function copyPreset(tx: TxView): AddTxPreset {
  return {
    type: tx.type,
    amount: tx.amount,
    ...(tx.credited != null ? { credited:tx.credited } : {}),
    ...(tx.fx_json ? { fx_json:tx.fx_json } : {}),
    category_id: tx.category_id,
    parent_id: tx.parent_category_id,
    account_id: tx.account_id,
    to_account_id: tx.to_account_id,
    ledger_id: tx.ledger_id,
    note: tx.note,
    date: tx.date,
    place: tx.place,
    pending: tx.status === 'pending',
    tags: txTags(tx.tags),
  };
}
