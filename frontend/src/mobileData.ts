import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useStore } from "./store";
export function useMobileList<T extends { id: string }>(
  endpoint: string,
  filters: Record<string, string> = {},
) {
  const { state } = useStore();
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const params = JSON.stringify(filters);
  const load = useCallback(
    async (next?: string) => {
      const current = ++generation.current;
      setBusy(true);
      setError("");
      try {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(
          JSON.parse(params) as Record<string, string>,
        ))
          if (value) query.set(key, value);
        if (next) query.set("cursor", next);
        const data = await api<{
          items: T[];
          nextCursor: string | null;
          total?: number;
        }>(`${endpoint}?${query}`);
        if (current !== generation.current) return;
        setItems((previous) =>
          next
            ? [
                ...previous,
                ...data.items.filter(
                  (item) => !previous.some((row) => row.id === item.id),
                ),
              ]
            : data.items,
        );
        setCursor(data.nextCursor);
        setTotal(data.total);
      } catch (e) {
        if (current === generation.current) setError((e as Error).message);
      } finally {
        if (current === generation.current) setBusy(false);
      }
    },
    [endpoint, params],
  );
  // Debounce typed filters; re-read after a successful command or screen refresh.
  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 180);
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
  }, [load, state]);
  return {
    items,
    total,
    busy,
    error,
    hasMore: !!cursor,
    refresh: () => load(),
    more: () => (cursor ? load(cursor) : Promise.resolve()),
  };
}
