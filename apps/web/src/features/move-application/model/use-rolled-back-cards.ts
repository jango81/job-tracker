import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a card that was put back stays marked. The border then fades by its CSS transition. */
const ROLLED_BACK_MS = 2000;

export interface RolledBackCards {
  /** The cards that are marked now. */
  ids: ReadonlySet<string>;
  /** Marks a card, for the full time even when it is marked already. */
  show: (id: string) => void;
  /** Removes the mark at once. */
  clear: (id: string) => void;
}

/** The cards that a failed save has just put back. Each one has its own timer. */
export function useRolledBackCards(): RolledBackCards {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const running = timers.current;
    return () => {
      running.forEach((timer) => clearTimeout(timer));
      running.clear();
    };
  }, []);

  const clear = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }, []);

  const show = useCallback(
    (id: string) => {
      clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        setTimeout(() => clear(id), ROLLED_BACK_MS),
      );
      setIds((current) => new Set(current).add(id));
    },
    [clear],
  );

  return { ids, show, clear };
}
