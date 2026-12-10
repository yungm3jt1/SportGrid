"use client";

import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";

export interface QueryState<T> {
  data: T | undefined;
  error: unknown;
  /** true tylko przy pierwszym ładowaniu (brak danych) — odświeżanie nie miga szkieletem */
  loading: boolean;
  refreshing: boolean;
  refetch: () => Promise<void>;
  setData: (updater: (prev: T | undefined) => T | undefined) => void;
}

/**
 * Minimalny hook danych (bez zewnętrznych bibliotek).
 * - anuluje nieaktualne żądania przy zmianie zależności,
 * - opcjonalny polling (`pollMs`) wstrzymywany, gdy karta jest w tle,
 * - przy odświeżaniu zachowuje poprzednie dane.
 */
export function useQuery<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  opts: { pollMs?: number; enabled?: boolean } = {},
): QueryState<T> {
  const { pollMs, enabled = true } = opts;
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const ctrl = useRef<AbortController | null>(null);
  const hasData = useRef(false);

  const run = useCallback(async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    if (hasData.current) setRefreshing(true);
    else setLoading(true);
    try {
      const v = await fnRef.current(c.signal);
      if (c.signal.aborted) return;
      hasData.current = true;
      setDataState(v);
      setError(undefined);
    } catch (e) {
      if (c.signal.aborted || (e as Error)?.name === "AbortError") return;
      setError(e);
    } finally {
      if (!c.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    hasData.current = false;
    setDataState(undefined);
    void run();
    return () => ctrl.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);

  useEffect(() => {
    if (!enabled || !pollMs) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void run();
    }, pollMs);
    return () => clearInterval(t);
  }, [enabled, pollMs, run]);

  const setData = useCallback((u: (prev: T | undefined) => T | undefined) => setDataState(u), []);

  return { data, error, loading, refreshing, refetch: run, setData };
}
