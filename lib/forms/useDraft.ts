"use client";

import { useCallback, useEffect, useState } from "react";

export function useDraft<T>(key: string, initial: T): [T, (value: T) => void, () => void] {
  const storageKey = `draft:${key}`;
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    const stored = window.sessionStorage.getItem(storageKey);
    // One-time draft restore on mount, intentionally deferred to a post-mount
    // effect (not read synchronously during render) so the initial client
    // render always matches the server-rendered HTML for this "use client"
    // page, avoiding a hydration mismatch when a draft is present.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored) setValue(JSON.parse(stored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
