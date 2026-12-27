import { useCallback, useEffect, useRef, useState } from 'react';
import type { TxFilter, TxView } from '../db/types';
import { listTransactions, filteredDailyStats, type FilteredDay } from '../repo/transactions';
import { useApp } from '../store/AppContext';

const PAGE_SIZE = 100;
interface Page {
  filter: TxFilter | null;
  summaryFilter?: TxFilter;
  days?: FilteredDay[];
  items: TxView[];
  hasMore: boolean;
  error: boolean;
}

const EMPTY: Page = { filter: null, items: [], hasMore: false, error: false };

export function useTxPages(filter: TxFilter | null, summaryFilter?: TxFilter) {
  const { version } = useApp();
  const [page, setPage] = useState(EMPTY);
  const current = useRef(EMPTY);
  const request = useRef(0);
  const loading = useRef(false);

  const load = useCallback(async (append: boolean) => {
    if (!filter && !summaryFilter) return;
    const prior = current.current.filter === filter && current.current.summaryFilter === summaryFilter
      ? current.current : EMPTY;
    if (append && (loading.current || !prior.hasMore || prior.error)) return;
    const id = ++request.current;
    const offset = append ? prior.items.length : 0;
    const limit = append ? PAGE_SIZE : Math.max(PAGE_SIZE, prior.items.length);
    loading.current = true;
    try {
      // 明细与汇总在同一次渲染中发布。翻页只读明细，日历未点选时只读汇总。
      const [rows, days] = await Promise.all([
        filter ? listTransactions({ ...filter, limit: limit + 1, offset }) : [],
        summaryFilter && !append ? filteredDailyStats(summaryFilter) : prior.days,
      ]);
      if (id !== request.current) return;
      const slice = rows.slice(0, limit);
      current.current = { filter, summaryFilter, days, items: append ? prior.items.concat(slice) : slice, hasMore: rows.length > limit, error: false };
    } catch {
      if (id !== request.current) return;
      current.current = { ...prior, filter, summaryFilter, error: true };
    }
    loading.current = false;
    setPage(current.current);
  }, [filter, summaryFilter]);

  useEffect(() => {
    if (filter || summaryFilter) void load(false);
    else {
      current.current = EMPTY;
      setPage(EMPTY);
    }
    return () => { request.current++; };
  }, [filter, summaryFilter, load, version]);

  const matches = page.filter === filter && page.summaryFilter === summaryFilter;
  const visible = matches ? page : EMPTY;
  return {
    days: visible.days,
    items: visible.items,
    error: visible.error,
    loading: !!(filter || summaryFilter) && !matches,
    hasMore: visible.hasMore,
    loadMore: () => load(true),
    retry: () => load(false),
  };
}
