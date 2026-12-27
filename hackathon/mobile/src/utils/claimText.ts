import { t } from '../i18n';
import { CLAIM_LABELS, claimStatus, type ClaimKind } from '../repo/claims';

const kinds: Record<ClaimKind, string> = { refund: 'Refund', reimburse: 'Reimbursement', aa: 'Bill split' };
const statuses: Record<ReturnType<typeof claimStatus>, string> = {
  '历史关联': 'Past link', '待申请': 'Not submitted', '已收齐': 'Paid',
  '部分到账': 'Partly paid', '待回款': 'Outstanding',
};

export function claimKindText(kind: ClaimKind): string {
  return t(CLAIM_LABELS[kind], kinds[kind]);
}

export function claimStatusText(row: Parameters<typeof claimStatus>[0]): string {
  const status = claimStatus(row);
  return t(status, statuses[status]);
}
