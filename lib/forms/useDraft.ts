"use client";

import { useCallback, useState } from "react";

export function useDraft<T>(key: string, initial: T): [T, (value: T) => void, () => void] {
  const storageKey = `draft:${key}`;
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    const stored = window.sessionStorage.getItem(storageKey);
    return stored ? (JSON.parse(stored) as T) : initial;
  });

  const update = useCallback(
    (next: T) => {
      setValue(next);
      window.sessionStorage.setItem(storageKey, JSON.stringify(next));
    },
    [storageKey]
  );

  const clear = useCallback(() => {
    window.sessionStorage.removeItem(storageKey);
    setValue(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  return [value, update, clear];
}
