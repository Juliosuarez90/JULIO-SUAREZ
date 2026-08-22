"use client";

import { useCallback, useRef, useState } from "react";

export function useSubmitOnce<Args extends unknown[]>(
  handler: (...args: Args) => Promise<void>
) {
  const [submitting, setSubmitting] = useState(false);
  const runningRef = useRef(false);

  const run = useCallback(
    async (...args: Args) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setSubmitting(true);
      try {
        await handler(...args);
      } finally {
        runningRef.current = false;
        setSubmitting(false);
      }
    },
    [handler]
  );

  return { submitting, run };
}
