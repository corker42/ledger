/** A settled expense, scoped to a single ledger and a single book currency. */
export interface DayEntry {
  id: number;
  date: string; // local YYYY-MM-DD
  time: string | null;
  categoryId: number | null;
  category: string;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  groupId: number | null;
  group: string;
  note: string;
  place: string;
  amount: number;
  received: number; // linked receipts across all months
  kind: 'aa' | 'refund' | 'reimburse' | null;
  target: number | null; // requested, never subtracted
}

export interface DayPreview {
  Slip: React.ComponentType<{item:DayEntry;money:(cents:number)=>string;close:()=>void}>;
  Items: React.ComponentType<{motion:boolean;onChoosingChange?:(close:(()=>void)|null)=>void}>;
  firstTopic: readonly [number,number];
  focus: number;
  passTitle: string;
  sessionHint: string;
}

export interface StageProps {
  rows: readonly DayEntry[];
  webPreview?: DayPreview;
  motion: boolean;
  money: (cents: number) => string;
  title: (item: DayEntry) => string;
  onDay: (date: string) => void;
  onEntry: (id: number) => void;
}

export const share = (row: DayEntry) => row.amount - row.received;
