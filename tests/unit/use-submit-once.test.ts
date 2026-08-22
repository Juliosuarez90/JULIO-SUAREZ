import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSubmitOnce } from "@/lib/forms/useSubmitOnce";

describe("useSubmitOnce", () => {
  it("ignores a second call while the first is still running", async () => {
    let resolveFirst: () => void = () => {};
    const handler = vi.fn().mockImplementation(
      () => new Promise<void>((resolve) => (resolveFirst = resolve))
    );
    const { result } = renderHook(() => useSubmitOnce(handler));

    act(() => {
      result.current.run();
      result.current.run();
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(result.current.submitting).toBe(true);

    await act(async () => {
      resolveFirst();
      await Promise.resolve();
    });
    expect(result.current.submitting).toBe(false);
  });
});
