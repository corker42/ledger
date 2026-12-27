import type { TxView } from '../db/types';
import { label } from '../i18n';

// Only the bundled Year Lab rows have translatable free text. Personal notes
// and places must stay verbatim even when they match a built-in label.
export function sampleText(tx: TxView, value: string): string {
  return /^yearlab:[a-f0-9]{32}:\d+$/.test(tx.import_ref ?? '') ? label(value) : value;
}
