import { t } from '../i18n';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthAbbr(month: number): string {
  return t(month + '月', months[month - 1] ?? String(month));
}
