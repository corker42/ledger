// 极简异步查询 hook：依赖变化或全局 version 变化时重新取数
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../store/AppContext';

export interface QueryResult<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  reload: () => void;
}

export function useQuery<T>(
  fn: () => Promise<T>,
  deps: readonly unknown[] = [],
  enabled = true,
): QueryResult<T> {
  const { version, ready } = useApp();
  const [data, setData] = useState<T | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fnRef = useRef(fn);
  fnRef.current = fn;

  const [localTick, setLocalTick] = useState(0);
  const reload = useCallback(() => setLocalTick((t) => t + 1), []);

  // 是否已经拿到过数据。刷新时不重置 loading，避免每次写操作后
  // 所有挂载中的查询各多渲染一轮（loading true → false）。
  const hasData = useRef(false);

  useEffect(() => {
    if (!ready || !enabled) return;
    let cancelled = false;
    if (!hasData.current) setLoading(true);
    fnRef
      .current()
      .then((res) => {
        if (cancelled) return;
        hasData.current = true;
        setData(res);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e : new Error(String(e)));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, enabled, version, localTick, ...deps]);

  return { data, loading, error, reload };
}

/** 只在首次加载显示骨架，避免刷新时闪烁 */
export function useFirstLoading<T>(q: QueryResult<T>): boolean {
  return q.loading && q.data === undefined;
}
